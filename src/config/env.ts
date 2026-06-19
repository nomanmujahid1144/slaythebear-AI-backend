import { z } from 'zod';
import dotenv from 'dotenv';

// Load .env values prior to parsing
dotenv.config();

const envSchema = z.object({
  PORT: z.string().default('4000').transform((val) => parseInt(val, 10)),

  MONGO_URL: z.string().min(1, 'MONGO_URL connection string is required.').url('MONGO_URL must be a valid URL (e.g. mongodb://...).'),
  REDIS_URL: z.string().min(1, 'REDIS_URL connection string is required.').url('REDIS_URL must be a valid URL (e.g. redis://...).'),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET signature key must be at least 16 characters long.'),

  AUDIT_LOG_ENCRYPTION_KEY: z.string().length(64, 'AUDIT_LOG_ENCRYPTION_KEY must be exactly a 32-byte hex string (64 characters long).'),

  // LLM config
  LLM_API_KEY: z.string().min(1, 'LLM_API_KEY must be configured for conversational completion support.'),
  LLM_API_BASE_URL: z.string().url('LLM_API_BASE_URL must be a valid HTTP URL.').optional(),
  DEFAULT_MODEL: z.string().default('gpt-4o-mini'),
  FALLBACK_MODEL: z.string().default('gpt-4o'),

  SENTRY_DSN: z.string().url('SENTRY_DSN must be a valid Sentry URL.').or(z.literal('')).optional(),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().optional().transform((val) => val ? parseInt(val, 10) : undefined),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),

  // Feature toggles
  HEALTH_CHECK_ENABLED: z.enum(['true', 'false']).default('false'),
  CACHE_ENABLED: z.enum(['true', 'false']).default('false'),
  CIRCUIT_BREAKER_ENABLED: z.enum(['true', 'false']).default('false'),
  INPUT_SANITIZATION_ENABLED: z.enum(['true', 'false']).default('false'),
  RATE_LIMITER_ENABLED: z.enum(['true', 'false']).default('false'),
  CACHE_TTL_MINUTES: z.string().default('120').transform((val) => parseInt(val, 10)),
  SEMANTIC_CACHE_THRESHOLD: z.string().default('0.85').transform((val) => parseFloat(val)),
});

// Safe parsing execution on bootstrap
const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Environment validation failed on startup. The server will not run with an invalid config.');

  parsedEnv.error.issues.forEach((issue) => {
    console.error(`[ENV ERROR] Field "${issue.path.join('.')}": ${issue.message}`);
  });

  console.error('Copy env.template to .env and set the missing variables, then restart.');
  process.exit(1);
}

// Production safety: these protective controls must be ON in production. They
// default off for local/dev convenience, so force them on (with a warning)
// rather than trusting the deploy environment to set them. The middleware reads
// process.env directly, so we set it there.
if (process.env.NODE_ENV === 'production') {
  for (const flag of ['RATE_LIMITER_ENABLED', 'INPUT_SANITIZATION_ENABLED'] as const) {
    if (process.env[flag] !== 'true') {
      console.warn(`[ENV] ${flag} was not 'true'; forcing it on because NODE_ENV=production.`);
      process.env[flag] = 'true';
    }
  }
}

export const env = parsedEnv.data;
export default env;
