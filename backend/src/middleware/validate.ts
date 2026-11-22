import type { NextFunction, Request, Response } from 'express';
import type { Schema } from 'joi';
import { HttpError } from '../utils/errors.js';

type Source = 'body' | 'query' | 'params';

/**
 * Validates + sanitises (strips unknown keys, coerces types) a request part with Joi.
 * Express 5 makes `req.query` read-only, so validated query values are exposed on `res.locals.query`.
 * Body and params are replaced in place.
 */
export const validate =
  (schema: Schema, source: Source = 'body') =>
  (req: Request, res: Response, next: NextFunction) => {
    const { value, error } = schema.validate(req[source], {
      abortEarly: false,
      stripUnknown: true,
      convert: true,
    });
    if (error) {
      throw HttpError.badRequest(
        'Validation failed',
        error.details.map((d) => ({ field: d.path.join('.'), message: d.message.replace(/"/g, '') })),
      );
    }
    if (source === 'query') res.locals['query'] = value;
    else (req as unknown as Record<Source, unknown>)[source] = value;
    next();
  };
