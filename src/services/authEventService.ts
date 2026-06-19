import redis from '../config/redis';
import { REDIS_PREFIX } from '../config/constants';
import { AuthEvent, AuthEventType } from '../models/AuthEvent';

// Brute-force lockout policy: N failed attempts for the same identity+IP within
// the window blocks further attempts from that pair until the window expires.
const LOCKOUT_THRESHOLD = 5;
const LOCKOUT_WINDOW_SECONDS = 15 * 60;

export interface AuthEventInput {
  event_type: AuthEventType;
  identity: string;
  user_id?: string;
  ip?: string;
  user_agent?: string;
  reason?: string;
}

export class AuthEventService {
  private static failKey(identity: string, ip: string): string {
    return `${REDIS_PREFIX}:authfail:${identity.toLowerCase()}:${ip}`;
  }

  /**
   * Persist a structured auth event for audit / anomaly detection.
   * Non-fatal: a logging failure must never break the auth flow.
   */
  public static async record(event: AuthEventInput): Promise<void> {
    try {
      await AuthEvent.create(event);
    } catch (err) {
      console.warn('[AUTH-EVENT] failed to persist auth event (non-fatal):', (err as Error).message);
    }
  }

  /**
   * True once an identity+IP pair has hit the failed-attempt threshold.
   * Fails open (returns false) if Redis is unreachable, matching the rest of
   * the service's degrade-don't-crash behavior.
   */
  public static async isLockedOut(identity: string, ip: string): Promise<boolean> {
    try {
      const count = await redis.get(this.failKey(identity, ip));
      return count !== null && parseInt(count, 10) >= LOCKOUT_THRESHOLD;
    } catch (err) {
      console.warn('[AUTH-EVENT] lockout check failed (Redis unavailable), allowing:', (err as Error).message);
      return false;
    }
  }

  /**
   * Record a failed attempt; returns the running count. The window TTL is set
   * on the first failure so the counter auto-clears.
   */
  public static async registerFailure(identity: string, ip: string): Promise<number> {
    try {
      const key = this.failKey(identity, ip);
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, LOCKOUT_WINDOW_SECONDS);
      }
      return count;
    } catch (err) {
      console.warn('[AUTH-EVENT] registerFailure failed (Redis unavailable):', (err as Error).message);
      return 0;
    }
  }

  /** Clear the failed-attempt counter (called on a successful login). */
  public static async clearFailures(identity: string, ip: string): Promise<void> {
    try {
      await redis.del(this.failKey(identity, ip));
    } catch (err) {
      console.warn('[AUTH-EVENT] clearFailures failed (Redis unavailable):', (err as Error).message);
    }
  }
}

export default AuthEventService;
