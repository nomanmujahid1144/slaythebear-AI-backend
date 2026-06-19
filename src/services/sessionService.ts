import { randomUUID } from 'crypto';
import redis from '../config/redis';
import { SESSION_TTL_SECONDS, REDIS_PREFIX } from '../config/constants';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
}

export class SessionService {
  private static readonly SESSION_TTL = SESSION_TTL_SECONDS;

  /**
   * Generates a new unique session identifier.
   */
  public static generateSessionId(): string {
    return `sess_${randomUUID()}`;
  }

  /**
   * Stores a dynamic session object in Redis.
   */
  public static async saveSession(sessionId: string, sessionData: Record<string, any>): Promise<void> {
    const key = `${REDIS_PREFIX}:session:${sessionId}`;
    try {
      await redis.set(key, JSON.stringify(sessionData), 'EX', this.SESSION_TTL);
    } catch (err) {
      console.warn('[SESSION] saveSession failed (Redis unavailable, non-fatal):', err);
    }
  }

  /**
   * Retrieves a dynamic session object from Redis.
   * Degrades to null if Redis is unavailable rather than throwing.
   */
  public static async getSession(sessionId: string): Promise<Record<string, any> | null> {
    const key = `${REDIS_PREFIX}:session:${sessionId}`;
    try {
      const data = await redis.get(key);
      return data ? JSON.parse(data) : null;
    } catch (err) {
      console.warn('[SESSION] getSession failed (Redis unavailable), returning null:', err);
      return null;
    }
  }

  /**
   * Appends a message to the conversation history, preserving only the last 10 messages.
   * Enforces strict 24-hour TTL.
   */
  public static async appendToHistory(sessionId: string, message: ChatMessage): Promise<void> {
    const key = `${REDIS_PREFIX}:chat:${sessionId}`;

    // Fetch, parse, append, and slice to last 10 messages
    const currentHistory = await this.getHistory(sessionId);
    currentHistory.push(message);
    const trimmedHistory = currentHistory.slice(-10);

    // Write back and reset TTL. A Redis blip must not crash the chat request.
    try {
      await redis.set(key, JSON.stringify(trimmedHistory), 'EX', this.SESSION_TTL);
    } catch (err) {
      console.warn('[SESSION] appendToHistory failed (Redis unavailable, non-fatal):', err);
    }
  }

  /**
   * Retrieves the conversation history from Redis.
   * Degrades to an empty history if Redis is unavailable rather than throwing.
   */
  public static async getHistory(sessionId: string): Promise<ChatMessage[]> {
    const key = `${REDIS_PREFIX}:chat:${sessionId}`;
    try {
      const data = await redis.get(key);
      return data ? JSON.parse(data) : [];
    } catch (err) {
      console.warn('[SESSION] getHistory failed (Redis unavailable), returning empty history:', err);
      return [];
    }
  }

  /**
   * Clear all session data strictly (useful on logout/reset)
   */
  public static async clearSession(sessionId: string): Promise<void> {
    const sessionKey = `${REDIS_PREFIX}:session:${sessionId}`;
    const chatKey = `${REDIS_PREFIX}:chat:${sessionId}`;
    await redis.del(sessionKey, chatKey);
  }
}
