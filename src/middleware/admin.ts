import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './auth';

export const adminMiddleware = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  const user_id = req.user_id;

  if (!user_id) {
    res.status(401).json({ error: 'Unauthorized context.', code: 40113 });
    return;
  }

  // X-Admin-Bypass header removed — it was a trivial auth bypass. The "admin"
  // user_id convention is honored only in non-production (keeps dev/test suites
  // working). Production admin must be wired to a signed role claim (RBAC) and
  // is denied here until that exists.
  const isAdmin = 
    req.user_role === 'admin' || 
    (process.env.NODE_ENV !== 'production' && user_id.toLowerCase().includes('admin'));

  if (!isAdmin) {
    res.status(403).json({
      error: 'Forbidden. Access restricted to compliance administrators.',
      code: 40301,
    });
    return;
  }

  next();
};

export default adminMiddleware;
