import crypto from 'crypto';
import redis from '../config/redis';
import { REDIS_PREFIX, REFRESH_TOKEN_TTL_SECONDS } from '../config/constants';

/**
 * Rotating refresh tokens with reuse detection.
 *
 * - A refresh token is an opaque random string; only its SHA-256 hash is stored.
 * - Each use ("rotate") issues a NEW token in the same family and marks the old
 *   one used. Presenting an already-used token means it was stolen and replayed,
 *   so the entire family is revoked.
 * - A family corresponds to one login. logout revokes its family; logout-all
 *   revokes every family for the user.
 *
 * Redis is authoritative. If Redis is down, refresh operations fail closed
 * (the client must log in again) — acceptable, since the short-lived access
 * token is what carries the request in the meantime.
 */
export interface RotateResult {
  ok: boolean;
  reason?: 'invalid' | 'reuse';
  user_id?: string;
  token?: string;
}

export class RefreshTokenService {
  private static recKey(hash: string): string {
    return `${REDIS_PREFIX}:refresh:${hash}`;
  }
  private static famKey(family: string): string {
    return `${REDIS_PREFIX}:refreshfam:${family}`;
  }
  private static userKey(userId: string): string {
    return `${REDIS_PREFIX}:refreshuser:${userId}`;
  }

  private static hash(raw: string): string {
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  /** Issue a brand-new refresh token in a new family. Returns the raw token + family. */
  public static async issue(userId: string): Promise<{ token: string; family: string }> {
    const family = crypto.randomUUID();
    const token = await this.mint(userId, family);
    return { token, family };
  }

  /** Mint a token within an existing family (used on rotation). */
  private static async mint(userId: string, family: string): Promise<string> {
    const raw = `${family}.${crypto.randomBytes(32).toString('hex')}`;
    const hash = this.hash(raw);
    const rec = JSON.stringify({ user_id: userId, family, used: false });
    await redis.set(this.recKey(hash), rec, 'EX', REFRESH_TOKEN_TTL_SECONDS);
    await redis.sadd(this.famKey(family), hash);
    await redis.expire(this.famKey(family), REFRESH_TOKEN_TTL_SECONDS);
    await redis.sadd(this.userKey(userId), family);
    await redis.expire(this.userKey(userId), REFRESH_TOKEN_TTL_SECONDS);
    return raw;
  }

  /**
   * Validate + rotate a refresh token. On success returns a fresh token. If the
   * presented token was already rotated (reuse/theft), revokes the whole family.
   */
  public static async rotate(raw: string): Promise<RotateResult> {
    const hash = this.hash(raw);
    const recRaw = await redis.get(this.recKey(hash));
    if (!recRaw) {
      return { ok: false, reason: 'invalid' };
    }

    const rec = JSON.parse(recRaw) as { user_id: string; family: string; used: boolean };

    if (rec.used) {
      // A rotated token was replayed — treat as theft and revoke the family.
      await this.revokeFamily(rec.family);
      return { ok: false, reason: 'reuse', user_id: rec.user_id };
    }

    // Mark the presented token used (kept for the rest of its TTL so a replay is
    // detectable), then mint its successor in the same family.
    const ttl = await redis.ttl(this.recKey(hash));
    await redis.set(this.recKey(hash), JSON.stringify({ ...rec, used: true }), 'EX', ttl > 0 ? ttl : 60);
    const token = await this.mint(rec.user_id, rec.family);
    return { ok: true, user_id: rec.user_id, token };
  }

  /** Revoke every token in a family (one login chain). */
  public static async revokeFamily(family: string): Promise<void> {
    try {
      const hashes = await redis.smembers(this.famKey(family));
      if (hashes.length) {
        await redis.del(...hashes.map((h) => this.recKey(h)));
      }
      await redis.del(this.famKey(family));
    } catch (err) {
      console.warn('[REFRESH] revokeFamily failed (Redis unavailable):', (err as Error).message);
    }
  }

  /** Revoke every refresh family for a user ("log out everywhere"). */
  public static async revokeAllForUser(userId: string): Promise<void> {
    try {
      const families = await redis.smembers(this.userKey(userId));
      for (const family of families) {
        await this.revokeFamily(family);
      }
      await redis.del(this.userKey(userId));
    } catch (err) {
      console.warn('[REFRESH] revokeAllForUser failed (Redis unavailable):', (err as Error).message);
    }
  }
}

export default RefreshTokenService;
