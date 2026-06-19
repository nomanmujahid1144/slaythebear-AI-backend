import { Response, NextFunction } from 'express';
import { AuditLog } from '../models/AuditLog';
import { AuthenticatedRequest } from './auth';
import redis from '../config/redis';

interface AuditLogParams {
  user_id: string;
  session_id: string;
  endpoint: string;
  request_body: Record<string, unknown>;
  response_body: Record<string, unknown>;
  prompt_version: string;
  model_version: string;
  system_prompt_hash: string;
  guardrail_decisions: {
    rules_checked: string[];
    rules_fired: string[];
    blocked: boolean;
  };
  disclosure_version: string;
  language: string;
  response_time_ms: number;
  cached: boolean;
}

/**
 * Audit logger helper.
 * Queues entries on a Redis FIFO stream (sub-millisecond), and falls back to a
 * synchronous database write if Redis is offline so no log is lost.
 */
export const writeAuditLog = async (params: AuditLogParams): Promise<void> => {
  try {
    // Attempt rapid queue enqueue (under 1ms performance path)
    await redis.rpush('stb:audit_queue', JSON.stringify(params));
  } catch (queueError) {
    console.warn('[AUDIT-LOGGER] Redis queue unavailable. Cascading to synchronous database write fallback:', queueError);
    
    try {
      // Retry on duplicate sequence_number (E11000): a concurrent writer won the
      // ledger tip, so re-create the block to chain against the advanced tip.
      const MAX_LEDGER_RETRIES = 5;
      let attempt = 0;
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const log = new AuditLog({
          user_id: params.user_id,
          session_id: params.session_id,
          endpoint: params.endpoint,
          request_body: params.request_body,
          response_body: params.response_body,
          prompt_version: params.prompt_version,
          model_version: params.model_version,
          system_prompt_hash: params.system_prompt_hash,
          guardrail_decisions: params.guardrail_decisions,
          disclosure_version: params.disclosure_version,
          language: params.language,
          response_time_ms: params.response_time_ms,
          cached: params.cached,
        });

        try {
          await log.save();
          break;
        } catch (saveErr: any) {
          if (saveErr?.code === 11000 && attempt < MAX_LEDGER_RETRIES) {
            attempt += 1;
            continue;
          }
          throw saveErr;
        }
      }
    } catch (dbError) {
      console.error('CRITICAL: Failed to write to append-only AuditLog database on direct fallback.', dbError);
      
      const sentryDsn = process.env.SENTRY_DSN;
      if (sentryDsn) {
        try {
          const Sentry = require('@sentry/node');
          Sentry.captureException(dbError, {
            tags: {
              logType: 'audit_log_fallback_failure',
              user_id: params.user_id,
            },
          });
        } catch (sentryErr) {
          console.error('Sentry failed to capture audit log exception:', sentryErr);
        }
      }
      
      throw new Error('Audit logging failure. Request cannot be processed for compliance reasons.');
    }
  }
};

/**
 * Generic Express Middleware to track request-response lifecycle duration
 * and store start time in res.locals for audit purposes.
 */
export const auditTimerMiddleware = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  res.locals.startTime = Date.now();
  next();
};
