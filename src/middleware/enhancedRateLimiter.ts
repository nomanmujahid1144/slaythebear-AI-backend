import { Request, Response, NextFunction } from 'express';
import redis from '../config/redis';

export interface RateLimiterOptions {
  limitMax: number;
  routeName: string;
}

/**
 * Creates a route-specific, Redis-backed rate limiter.
 * Keys by user_id if present (from JWT verification), otherwise falls back to client IP.
 */
export const createRateLimiter = (limitMax: number, routeName: string) => {
  return async (
    req: Request & { user_id?: string },
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    if (process.env.RATE_LIMITER_ENABLED !== 'true') {
      next();
      return;
    }

    // Secure development/test bypass for bulk test runs
    if (process.env.NODE_ENV !== 'production' && req.headers?.['x-bypass-rate-limit'] === 'true') {
      next();
      return;
    }

    // Key by user_id from JWT claims, fallback to client IP
    const identifier = req.user_id || req.ip || 'anonymous';
    const redisKey = `stb:ratelimit:${routeName}:${identifier}`;

    try {
      const multi = redis.multi();
      multi.incr(redisKey);
      multi.ttl(redisKey);

      const results = await multi.exec();

      if (!results || results.length !== 2) {
        throw new Error('Redis rate limiter transaction failed.');
      }

      // Check results
      const incrResult = results[0];
      const ttlResult = results[1];

      const count = incrResult[1] as number;
      const ttl = ttlResult[1] as number;

      // Set key expiration (60 seconds) on creation or if lost
      if (count === 1 || ttl === -1) {
        await redis.expire(redisKey, 60);
      }

      // Set rate limit headers
      res.setHeader('X-RateLimit-Limit', limitMax);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, limitMax - count));

      if (count > limitMax) {
        res.status(429).json({
          error: `Too many requests on ${routeName}. Please slow down and try again in a minute.`,
          code: 42900,
        });
        return;
      }

      next();
    } catch (error) {
      console.error(`Rate limiter Redis error on ${routeName}, failing open:`, error);
      // High availability path: fail open if Redis is down
      next();
    }
  };
};

export default createRateLimiter;
