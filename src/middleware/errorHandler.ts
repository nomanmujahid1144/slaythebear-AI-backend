import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

// Simple interface for Custom Errors with HTTP status code and system error codes
export interface AppError extends Error {
  statusCode?: number;
  code?: number;
}

export const errorHandler = (
  err: AppError,
  req: Request,
  res: Response,
  _next: NextFunction
): void => {
  const isProduction = process.env.NODE_ENV === 'production';
  const statusCode = err.statusCode || 500;
  const errorCode = err.code || 50000;
  const requestId = res.locals?.requestId;

  // Log error via the structured logger.
  // Programmatic protection: NEVER expose potential PII or JWT/secrets inside logs
  logger.error('request_error', {
    requestId,
    message: err.message,
    stack: isProduction ? undefined : err.stack,
    url: req.originalUrl,
    method: req.method,
    statusCode,
    errorCode,
  });

  // If Sentry is installed and DSN is configured, capture the exception
  const sentryDsn = process.env.SENTRY_DSN;
  if (sentryDsn) {
    try {
      const Sentry = require('@sentry/node');
      Sentry.captureException(err, {
        tags: {
          endpoint: req.originalUrl,
          method: req.method,
          errorCode: errorCode.toString(),
        },
      });
    } catch (sentryError) {
      console.error('Sentry failed to capture exception:', sentryError);
    }
  }

  // Consistent, compliance-safe response. Never expose the stack trace in production.
  res.status(statusCode).json({
    error: statusCode === 500 && isProduction ? 'An unexpected internal server error occurred.' : err.message,
    code: errorCode,
    ...(requestId ? { request_id: requestId } : {}),
    ...(isProduction ? {} : { stack: err.stack }),
  });
};

export default errorHandler;
