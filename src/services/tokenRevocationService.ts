import redis from '../config/redis';
import { REDIS_PREFIX, SESSION_TTL_SECONDS } from '../config/constants';

/**
 * Token revocation backed by Redis.
 *
 * Two mechanisms:
 *  - Per-token denylist: a token's `jti` is stored until it would have expired
 *    anyway, so a logged-out token is rejected for the rest of its lifetime.
 *  - Per-user cutoff: an epoch-second timestamp; any token issued (`iat`)
 *    before it is rejected. This is "log out everywhere" (e.g. password change).
 *
 * Redis is the source of truth. If Redis is unreachable the checks fail open
 * (the token is treated as valid) to match the rest of the service's
 * degrade-don't-crash behavior — revocation is best-effort during an outage.
 */
export class TokenRevocationService {
  private static jtiKey(jti: string): string {
    return `${REDIS_PREFIX}:revoked:jti:${jti}`;
  }

  private static userKey(userId: string): string {
    return `${REDIS_PREFIX}:revoked:user:${userId}`;
  }

  /**
   * Revoke a single token by its jti. ttlSeconds should be the token's
   * remaining lifetime so the denylist entry expires with the token.
   */
  public static async revokeToken(jti: string, ttlSeconds: number): Promise<void> {
    const ttl = Math.max(1, Math.floor(ttlSeconds));
    try {
      await redis.set(this.jtiKey(jti), '1', 'EX', ttl);
    } catch (err) {
      console.warn('[REVOCATION] revokeToken failed (Redis unavailable):', err);
    }
  }

  /**
   * Revoke every token issued to a user before now ("log out everywhere").
   */
  public static async revokeAllForUser(userId: string): Promise<void> {
    const nowSeconds = Math.floor(Date.now() / 1000);
    try {
      await redis.set(this.userKey(userId), String(nowSeconds), 'EX', SESSION_TTL_SECONDS);
    } catch (err) {
      console.warn('[REVOCATION] revokeAllForUser failed (Redis unavailable):', err);
    }
  }

  /**
   * True if this specific token (by jti) has been revoked.
   * Fails open (returns false) if Redis is unreachable.
   */
  public static async isTokenRevoked(jti: string): Promise<boolean> {
    try {
      return (await redis.exists(this.jtiKey(jti))) === 1;
    } catch (err) {
      console.warn('[REVOCATION] isTokenRevoked check failed (Redis unavailable), allowing:', err);
      return false;
    }
  }

  /**
   * The per-user revocation cutoff (epoch seconds), or null if none / Redis
   * unreachable. A token with iat < cutoff is revoked.
   */
  public static async getUserRevocationCutoff(userId: string): Promise<number | null> {
    try {
      const value = await redis.get(this.userKey(userId));
      return value ? parseInt(value, 10) : null;
    } catch (err) {
      console.warn('[REVOCATION] getUserRevocationCutoff failed (Redis unavailable), allowing:', err);
      return null;
    }
  }
}

export default TokenRevocationService;
