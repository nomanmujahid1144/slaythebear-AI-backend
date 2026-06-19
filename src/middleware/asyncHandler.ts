import { Request, Response, NextFunction, RequestHandler } from 'express';

/**
 * Wraps an async Express handler or middleware so that any rejected promise is
 * forwarded to next() — and therefore to the central errorHandler — instead of
 * becoming an unhandledRejection that crashes the Node.js process.
 *
 * Accepts handlers typed against Request subtypes (e.g. AuthenticatedRequest)
 * without friction, hence the permissive parameter type.
 */
export const asyncHandler = (
  fn: (req: any, res: Response, next: NextFunction) => unknown
): RequestHandler => {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

export default asyncHandler;
