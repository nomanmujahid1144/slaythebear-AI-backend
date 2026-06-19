import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { Request } from 'express';
import { TokenRevocationService } from '../services/tokenRevocationService';

// Define a custom authenticated request type
export interface AuthenticatedRequest extends Request {
  user_id?: string;
  user_role?: string;
  jti?: string;
  token_exp?: number;
}

interface JWTPayload {
  sub: string; // The user_id
  email?: string;
  role?: string;
  jti?: string;
  iat?: number;
  exp?: number;
}

export const authMiddleware = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    res.status(401).json({
      error: 'Access denied. No authorization header provided.',
      code: 40101,
    });
    return;
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    res.status(401).json({
      error: 'Access denied. Invalid authorization format. Must be Bearer <token>.',
      code: 40102,
    });
    return;
  }

  const token = parts[1];
  const jwtSecret = process.env.JWT_SECRET;

  if (!jwtSecret) {
    // If JWT_SECRET is missing, log a critical system error (without exposing secrets)
    console.error('CRITICAL: JWT_SECRET environment variable is missing.');
    res.status(500).json({
      error: 'Internal system authentication configuration error.',
      code: 50001,
    });
    return;
  }

  try {
    const decoded = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] }) as JWTPayload;
    
    if (!decoded.sub) {
      res.status(401).json({
        error: 'Access denied. Invalid token structure: sub field missing.',
        code: 40103,
      });
      return;
    }

    // Reject this specific token if it has been logged out / revoked.
    if (decoded.jti && (await TokenRevocationService.isTokenRevoked(decoded.jti))) {
      res.status(401).json({
        error: 'Access denied. Token has been revoked.',
        code: 40106,
      });
      return;
    }

    // Reject tokens issued before a "log out everywhere" cutoff for this user.
    if (typeof decoded.iat === 'number') {
      const cutoff = await TokenRevocationService.getUserRevocationCutoff(decoded.sub);
      if (cutoff !== null && decoded.iat < cutoff) {
        res.status(401).json({
          error: 'Access denied. Session has been revoked. Please log in again.',
          code: 40107,
        });
        return;
      }
    }

    // Attach user_id strictly following our compliance constraints
    req.user_id = decoded.sub;
    req.user_role = decoded.role;
    req.jti = decoded.jti;
    req.token_exp = decoded.exp;
    next();
  } catch (error: any) {
    let errorMessage = 'Access denied. Invalid or expired token.';
    let errorCode = 40104;

    if (error.name === 'TokenExpiredError') {
      errorMessage = 'Access denied. Authentication token has expired.';
      errorCode = 40105;
    }

    res.status(401).json({
      error: errorMessage,
      code: errorCode,
    });
  }
};

export default authMiddleware;
