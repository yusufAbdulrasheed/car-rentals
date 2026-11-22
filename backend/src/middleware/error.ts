import type { ErrorRequestHandler, RequestHandler } from 'express';
import { config } from '../config/index.js';
import { HttpError } from '../utils/errors.js';

export const notFound: RequestHandler = (req, _res, next) => {
  next(HttpError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { message: err.message, details: err.details } });
    return;
  }
  // body-parser errors (malformed JSON, payload too large) carry a 4xx status
  const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error('[error]', err);
  res.status(status).json({
    error: {
      message:
        status === 500
          ? 'Internal server error'
          : err.type === 'entity.parse.failed'
            ? 'Malformed JSON body'
            : err.message,
      ...(status === 500 && !config.isProd ? { details: String(err?.stack ?? err) } : {}),
    },
  });
};
