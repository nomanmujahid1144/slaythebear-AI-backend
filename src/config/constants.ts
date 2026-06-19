import type { SignOptions } from 'jsonwebtoken';

export const REDIS_PREFIX = 'stb';

export const AUDIT_QUEUE_KEY = `${REDIS_PREFIX}:audit_queue`;

export const RATE_LIMIT_PREFIX = `${REDIS_PREFIX}:ratelimit:`;

export const SESSION_TTL_SECONDS = 24 * 60 * 60; // 24 hours

// Access tokens are short-lived (revocable via the jti denylist); clients use a
// rotating refresh token to obtain new ones. Override per environment.
export const ACCESS_TOKEN_TTL: SignOptions['expiresIn'] =
  (process.env.ACCESS_TOKEN_TTL || '15m') as SignOptions['expiresIn'];
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export const TARGET_ALERT_EMAIL = process.env.SMTP_ALERT_RECIPIENT || 'compliance@slaythebear.com';

export const INITIAL_TICKER_CONFIG = [
  { symbol: 'TSLA', base: 175.50, volatility: 0.0015 },
  { symbol: 'AAPL', base: 189.20, volatility: 0.0008 },
  { symbol: 'NVDA', base: 920.10, volatility: 0.0025 },
  { symbol: 'SPY',  base: 510.40, volatility: 0.0005 },
  { symbol: 'MSFT', base: 415.80, volatility: 0.0007 },
  { symbol: 'BTC',  base: 65000.00, volatility: 0.0035 }
] as const;
