import { Request, Response, NextFunction } from 'express';

/**
 * Strips HTML tags from a string.
 */
export const stripHtml = (str: string): string => {
  return str.replace(/<[^>]*>/g, '');
};

/**
 * Deeply scans an object for keys starting with '$' to prevent MongoDB operator injection.
 */
export const hasMongoOperator = (obj: any): boolean => {
  if (!obj || typeof obj !== 'object') {
    return false;
  }
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$')) {
      return true;
    }
    if (hasMongoOperator(obj[key])) {
      return true;
    }
  }
  return false;
};

/**
 * Deeply sanitizes all string fields in an object: stripping HTML and enforcing character limit.
 * Clones the object immutably without side effects on the original object references.
 */
export const sanitizeData = (obj: any, maxLength: number = 2000): any => {
  if (!obj || typeof obj !== 'object') {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map(item => sanitizeData(item, maxLength));
  }

  const cleanedObj: any = {};
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (typeof val === 'string') {
      let cleaned = stripHtml(val);
      if (cleaned.length > maxLength) {
        cleaned = cleaned.substring(0, maxLength);
      }
      cleanedObj[key] = cleaned;
    } else if (typeof val === 'object' && val !== null) {
      cleanedObj[key] = sanitizeData(val, maxLength);
    } else {
      cleanedObj[key] = val;
    }
  }
  return cleanedObj;
};

/**
 * Middleware to sanitize inputs: strips HTML, limits messages to 2000 chars,
 * and blocks MongoDB query operators in user input.
 * Stores sanitized values securely in res.locals rather than mutating req fields directly.
 */
export const inputSanitizationMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  console.log('[REQUEST]', req.method, req.url);
  if (process.env.INPUT_SANITIZATION_ENABLED !== 'true') {
    res.locals.cleanBody = req.body;
    res.locals.cleanQuery = req.query;
    // Don't set cleanParams here — req.params is empty at global middleware level.
    // Route handlers read req.params directly.
    next();
    return;
  }

  // 1. Block MongoDB operator injection in body, query, or params
  if (
    hasMongoOperator(req.body) ||
    hasMongoOperator(req.query) ||
    hasMongoOperator(req.params)
  ) {
    res.status(400).json({
      error: 'Security alert: Invalid characters or MongoDB operators detected in request payload.',
      code: 40010,
    });
    return;
  }

  // 2. Sanitize and limit all string fields in body, query, and params to 2000 chars immutably
  res.locals.cleanBody = sanitizeData(req.body, 2000);
  res.locals.cleanQuery = sanitizeData(req.query, 2000);
  // Don't set cleanParams here — req.params is empty at global middleware level.
  // Route handlers should read req.params directly.

  next();
};

export default inputSanitizationMiddleware;
