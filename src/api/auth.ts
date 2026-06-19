import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { SessionService } from '../services/sessionService';
import { TokenRevocationService } from '../services/tokenRevocationService';
import { RefreshTokenService } from '../services/refreshTokenService';
import { AuthEventService } from '../services/authEventService';
import { AuthenticatedRequest } from '../middleware/auth';
import { User } from '../models/User';
import { UserProgress } from '../models/UserProgress';
import { ModuleModel } from '../models/Module';
import { hashPassword, verifyPassword } from '../utils/auth';
import { ACCESS_TOKEN_TTL } from '../config/constants';

/**
 * POST /api/auth/session
 * Generates a mock JWT and a fresh session ID for standard testing.
 * Gated in production to enforce real registration and login.
 */
export const createSession = async (req: Request, res: Response): Promise<void> => {
  // Credential-less session minting is a dev/test convenience only. In
  // production, clients must obtain a token through /api/auth/login.
  if (process.env.NODE_ENV === 'production') {
    res.status(403).json({
      error: 'Credential-less session minting is disabled in production. Use /api/auth/login.',
      code: 40310,
    });
    return;
  }

  const { user_id } = res.locals?.cleanBody || req.body;

  if (!user_id) {
    res.status(400).json({
      error: 'Missing user_id in request body.',
      code: 40001,
    });
    return;
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is not set.');
  }
  // Refuse the committed placeholder secret in production (A2).
  if (process.env.NODE_ENV === 'production' && secret.includes('change-me')) {
    res.status(500).json({ error: 'Server misconfigured: insecure JWT secret.', code: 50005 });
    return;
  }

  try {
    // Generate valid session ID
    const sessionId = SessionService.generateSessionId();

    // Default to 'admin' role in dev/test if user_id contains admin
    const role = (process.env.NODE_ENV !== 'production' && user_id.toLowerCase().includes('admin')) 
      ? 'admin' 
      : 'user';

    // Sign the token with subject = user_id
    const token = jwt.sign(
      {
        sub: user_id,
        email: `${user_id}@slaythebear.com`,
        role,
      },
      secret,
      { expiresIn: ACCESS_TOKEN_TTL, algorithm: 'HS256', jwtid: sessionId }
    );

    // Initialize session structure in Redis
    await SessionService.saveSession(sessionId, {
      user_id,
      created_at: new Date().toISOString(),
      active: true,
    });

    res.status(200).json({
      token,
      session_id: sessionId,
    });
  } catch (error: any) {
    console.error('Session generation failure:', error);
    res.status(500).json({
      error: 'Failed to initialize session.',
      code: 50002,
    });
  }
};

const RegisterSchema = z.object({
  email: z.string().email('Invalid email address.').trim().toLowerCase(),
  username: z.string().min(3, 'Username must be at least 3 characters.').max(30, 'Username must not exceed 30 characters.').trim(),
  password: z.string()
    .min(8, 'Password must be at least 8 characters.')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter.')
    .regex(/[0-9]/, 'Password must contain at least one digit.')
    .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character.'),
});

/**
 * POST /api/auth/register
 * Production-ready user registration with password complexity check, hashing, and UserProgress initialization.
 */
export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const parseResult = RegisterSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: parseResult.error.issues.map((e) => e.message).join(' '),
        code: 40010,
      });
      return;
    }

    const { email, username, password } = parseResult.data;

    // Check if user already exists
    const existingUser = await User.findOne({ $or: [{ email }, { username }] });
    if (existingUser) {
      res.status(400).json({
        error: 'A user with this email or username already exists.',
        code: 40011,
      });
      return;
    }

    // Hash the password
    const password_hash = hashPassword(password);

    // Determine role (enforce 'user' strictly in production unless set via secure means,
    // support admin mapping for dev convenience if name pattern matches)
    const role = (process.env.NODE_ENV !== 'production' && username.toLowerCase().includes('admin')) 
      ? 'admin' 
      : 'user';

    const newUser = await User.create({
      email,
      username,
      password_hash,
      role,
    });

    // Initialize UserProgress
    const firstModule = await ModuleModel.findOne({ level_slug: 'beginner' }).sort({ order: 1 });
    const fallbackModuleSlug = firstModule ? firstModule.slug : 'money-management-fundamentals';

    await UserProgress.create({
      user_id: username,
      xp: 0,
      streak: 0,
      badges: [],
      completed_lessons: [],
      current_module: fallbackModuleSlug,
      current_level: 'Beginner',
      language: 'en',
      last_active: new Date(),
    });

    await AuthEventService.record({
      event_type: 'register', identity: username, user_id: username,
      ip: req.ip, user_agent: req.headers['user-agent'],
    });

    res.status(201).json({
      success: true,
      user: {
        username: newUser.username,
        email: newUser.email,
        role: newUser.role,
      },
    });
  } catch (error: any) {
    console.error('Registration failure:', error);
    res.status(500).json({
      error: 'Failed to complete registration.',
      code: 50010,
    });
  }
};

const LoginSchema = z.object({
  identity: z.string().min(1, 'Email or username is required.').trim(),
  password: z.string().min(1, 'Password is required.'),
});

/**
 * POST /api/auth/login
 * Production-ready login endpoint checking hashed credentials and minting active JWT tokens.
 */
export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const parseResult = LoginSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: parseResult.error.issues.map((e) => e.message).join(' '),
        code: 40020,
      });
      return;
    }

    const { identity, password } = parseResult.data;
    const ip = req.ip || 'unknown';
    const userAgent = req.headers['user-agent'];

    // Block brute-force: too many recent failures from this identity+IP.
    if (await AuthEventService.isLockedOut(identity, ip)) {
      await AuthEventService.record({
        event_type: 'lockout', identity, ip, user_agent: userAgent, reason: 'too_many_failed_attempts',
      });
      res.status(429).json({
        error: 'Too many failed login attempts. Please try again later.',
        code: 42910,
      });
      return;
    }

    // Search user by email (lowercased) or username
    const user = await User.findOne({
      $or: [
        { email: identity.toLowerCase() },
        { username: identity },
      ],
    });

    if (!user || !verifyPassword(password, user.password_hash)) {
      await AuthEventService.registerFailure(identity, ip);
      await AuthEventService.record({
        event_type: 'login_failed', identity, ip, user_agent: userAgent, reason: 'invalid_credentials',
      });
      res.status(401).json({
        error: 'Invalid email/username or password.',
        code: 40120,
      });
      return;
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET environment variable is not set.');
    }
    // Refuse placeholder secret in production (A2)
    if (process.env.NODE_ENV === 'production' && secret.includes('change-me')) {
      res.status(500).json({ error: 'Server misconfigured: insecure JWT secret.', code: 50005 });
      return;
    }

    // Generate valid session ID
    const sessionId = SessionService.generateSessionId();

    // Sign JWT with subject = username and user.role
    const token = jwt.sign(
      {
        sub: user.username,
        email: user.email,
        role: user.role,
      },
      secret,
      { expiresIn: ACCESS_TOKEN_TTL, algorithm: 'HS256', jwtid: sessionId }
    );

    // Issue a rotating refresh token; link its family to this session so a
    // single logout can revoke the whole refresh chain.
    const refresh = await RefreshTokenService.issue(user.username);

    // Save session in Redis
    await SessionService.saveSession(sessionId, {
      user_id: user.username,
      created_at: new Date().toISOString(),
      active: true,
      refresh_family: refresh.family,
    });

    // Successful login: clear the failure counter and log the event.
    await AuthEventService.clearFailures(identity, ip);
    await AuthEventService.record({
      event_type: 'login_success', identity, user_id: user.username, ip, user_agent: userAgent,
    });

    res.status(200).json({
      token,
      refresh_token: refresh.token,
      session_id: sessionId,
      user: {
        username: user.username,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error: any) {
    console.error('Login failure:', error);
    res.status(500).json({
      error: 'Failed to complete login.',
      code: 50020,
    });
  }
};

/**
 * POST /api/auth/logout
 * Revokes the current token (by jti) for the remainder of its lifetime and
 * clears its backing session. Requires authentication.
 */
export const logout = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const jti = req.jti;
    if (!jti) {
      // Older tokens minted without a jti can't be individually revoked.
      res.status(400).json({ error: 'Token is not revocable (missing id).', code: 40030 });
      return;
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    const remaining = req.token_exp ? req.token_exp - nowSeconds : 0;
    await TokenRevocationService.revokeToken(jti, remaining > 0 ? remaining : 1);

    // Revoke the refresh-token family tied to this session, if any.
    const session = await SessionService.getSession(jti);
    if (session?.refresh_family) {
      await RefreshTokenService.revokeFamily(session.refresh_family);
    }

    // jti is the session id, so this also clears the session + chat history.
    await SessionService.clearSession(jti);

    await AuthEventService.record({
      event_type: 'logout', identity: req.user_id || 'unknown', user_id: req.user_id,
      ip: req.ip, user_agent: req.headers['user-agent'],
    });

    res.status(200).json({ success: true, message: 'Logged out. Token revoked.' });
  } catch (error: any) {
    console.error('Logout failure:', error);
    res.status(500).json({ error: 'Failed to complete logout.', code: 50030 });
  }
};

/**
 * POST /api/auth/logout-all
 * Revokes every token issued to the user before now ("log out everywhere").
 * Requires authentication.
 */
export const logoutAll = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user_id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized context.', code: 40131 });
      return;
    }

    await TokenRevocationService.revokeAllForUser(userId);
    await RefreshTokenService.revokeAllForUser(userId);

    await AuthEventService.record({
      event_type: 'logout_all', identity: userId, user_id: userId,
      ip: req.ip, user_agent: req.headers['user-agent'],
    });

    res.status(200).json({ success: true, message: 'All sessions revoked. Please log in again.' });
  } catch (error: any) {
    console.error('Logout-all failure:', error);
    res.status(500).json({ error: 'Failed to revoke sessions.', code: 50031 });
  }
};

const RefreshSchema = z.object({
  refresh_token: z.string().min(1, 'refresh_token is required.'),
});

/**
 * POST /api/auth/refresh
 * Exchanges a valid refresh token for a new short-lived access token and a
 * rotated refresh token. Replaying an already-rotated token is treated as theft
 * and revokes every session for the user.
 */
export const refresh = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = RefreshSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues.map((e) => e.message).join(' '), code: 40040 });
      return;
    }

    const result = await RefreshTokenService.rotate(parsed.data.refresh_token);
    if (!result.ok) {
      if (result.reason === 'reuse' && result.user_id) {
        // A rotated token was replayed — likely theft. Kill all access tokens too.
        await TokenRevocationService.revokeAllForUser(result.user_id);
        await AuthEventService.record({
          event_type: 'logout_all', identity: result.user_id, user_id: result.user_id,
          ip: req.ip, user_agent: req.headers['user-agent'], reason: 'refresh_reuse_detected',
        });
        res.status(401).json({
          error: 'Refresh token reuse detected. All sessions revoked; please log in again.',
          code: 40141,
        });
        return;
      }
      res.status(401).json({ error: 'Invalid or expired refresh token.', code: 40140 });
      return;
    }

    const user = await User.findOne({ username: result.user_id });
    if (!user) {
      res.status(401).json({ error: 'User no longer exists.', code: 40142 });
      return;
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET environment variable is not set.');
    }
    if (process.env.NODE_ENV === 'production' && secret.includes('change-me')) {
      res.status(500).json({ error: 'Server misconfigured: insecure JWT secret.', code: 50005 });
      return;
    }

    const sessionId = SessionService.generateSessionId();
    const token = jwt.sign(
      { sub: user.username, email: user.email, role: user.role },
      secret,
      { expiresIn: ACCESS_TOKEN_TTL, algorithm: 'HS256', jwtid: sessionId }
    );

    // The rotated token is "<family>.<secret>"; keep the new access session tied
    // to the same refresh family so logout still revokes the whole chain.
    const family = result.token ? result.token.split('.')[0] : undefined;
    await SessionService.saveSession(sessionId, {
      user_id: user.username,
      created_at: new Date().toISOString(),
      active: true,
      refresh_family: family,
    });

    res.status(200).json({
      token,
      refresh_token: result.token,
      session_id: sessionId,
    });
  } catch (error: any) {
    console.error('Token refresh failure:', error);
    res.status(500).json({ error: 'Failed to refresh token.', code: 50040 });
  }
};

export default { createSession, register, login, logout, logoutAll, refresh };
