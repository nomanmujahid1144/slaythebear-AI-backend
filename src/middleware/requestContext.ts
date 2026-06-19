import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import * as Sentry from '@sentry/node';
import { logger } from '../utils/logger';
import { recordRequest } from '../utils/metrics';

// Routes whose traffic would only add noise to logs/metrics (scrapes, probes).
const SKIP_PATHS = new Set(['/health', '/metrics']);

/**
 * Assigns a correlation id to every request and exposes it as:
 *   - req.id / res.locals.requestId  (for handlers, audit logging, errorHandler)
 *   - the X-Request-ID response header (honoured if the client sends one)
 *   - a Sentry tag (so captured exceptions line up with structured logs)
 *
 * On response finish it emits one structured access-log line and records the
 * request in the Prometheus registry, labelled by the matched route pattern
 * (e.g. /api/lessons/:slug) to keep label cardinality bounded.
 */
export const requestContext = (req: Request, res: Response, next: NextFunction): void => {
  const incoming = req.headers['x-request-id'];
  const requestId = (Array.isArray(incoming) ? incoming[0] : incoming) || randomUUID();

  (req as any).id = requestId;
  res.locals.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);

  try {
    Sentry.configureScope((scope) => scope.setTag('request_id', requestId));
  } catch {
    /* Sentry optional — never block the request on telemetry */
  }

  const startNs = process.hrtime.bigint();

  res.on('finish', () => {
    if (SKIP_PATHS.has(req.path)) return;
    const durationSeconds = Number(process.hrtime.bigint() - startNs) / 1e9;
    // Prefer the matched route pattern over the raw URL to bound cardinality.
    const route = (req.route && (req.baseUrl || '') + req.route.path) || req.path || 'unmatched';

    try {
      recordRequest(req.method, route, res.statusCode, durationSeconds);
    } catch {
      /* metrics must never break a request */
    }

    logger.info('http_request', {
      requestId,
      method: req.method,
      route,
      status: res.statusCode,
      duration_ms: Math.round(durationSeconds * 1000),
    });
  });

  next();
};

export default requestContext;
