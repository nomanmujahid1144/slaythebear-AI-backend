/**
 * Auth middleware for the educational paper-trading simulator.
 *
 * The simulator is a self-contained mock with no connection to any real
 * brokerage or third-party trading service.
 */

import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface ISimulatorAuthenticatedRequest extends Request {
  simulatorUserId?: string;
  simulatorAccountNumber?: string;
}

export function simulatorAuthMiddleware(req: ISimulatorAuthenticatedRequest, res: Response, next: NextFunction): void | Response {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      errors: {
        error: 'Unauthorized',
        description: 'Missing or invalid Authorization header. Must be a Bearer token.'
      }
    });
  }

  const token = authHeader.substring(7).trim();

  // E1 fix: in production, require a valid signed JWT and derive identity from
  // its subject — never trust the raw token as the user id. Mock extraction is
  // dev/test-only.
  let user_id = 'developer_sandbox';
  if (process.env.NODE_ENV === 'production') {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET || '', { algorithms: ['HS256'] }) as { sub?: string };
      if (!decoded.sub) {
        return res.status(401).json({ errors: { error: 'Unauthorized', description: 'Invalid token: subject missing.' } });
      }
      user_id = decoded.sub;
    } catch {
      return res.status(401).json({ errors: { error: 'Unauthorized', description: 'Invalid or expired token.' } });
    }
  } else if (token.startsWith('mock_simulator_')) {
    user_id = token.replace('mock_simulator_', '');
  } else if (token.length > 0) {
    user_id = token;
  }

  req.simulatorUserId = user_id;
  // Generate a predictable account number based on the user_id
  req.simulatorAccountNumber = `SIM-MOCK-${user_id.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'SANDBOX'}`;
  
  next();
}
