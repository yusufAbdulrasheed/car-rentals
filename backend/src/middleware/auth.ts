import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import type { AuthPayload, Role } from '../types.js';
import { HttpError } from '../utils/errors.js';

declare module 'express-serve-static-core' {
  interface Request {
    auth?: { userId: string; role: Role };
  }
}

function readToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function verify(token: string): AuthPayload {
  const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  if (typeof decoded === 'string' || !decoded.sub || !decoded['role']) throw new Error('bad payload');
  return decoded as unknown as AuthPayload;
}

export function signToken(userId: string, role: Role): string {
  return jwt.sign({ role }, config.jwtSecret, {
    subject: userId,
    expiresIn: config.jwtExpiresIn,
    algorithm: 'HS256',
  });
}

/** Requires a valid Bearer token. */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = readToken(req);
  if (!token) throw HttpError.unauthorized();
  try {
    const p = verify(token);
    req.auth = { userId: p.sub, role: p.role };
    next();
  } catch {
    throw HttpError.unauthorized('Invalid or expired token');
  }
}

/** Attaches req.auth when a valid token is present, but never rejects. */
export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const token = readToken(req);
  if (token) {
    try {
      const p = verify(token);
      req.auth = { userId: p.sub, role: p.role };
    } catch {
      /* ignore — treated as anonymous */
    }
  }
  next();
}

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) throw HttpError.unauthorized();
    if (!roles.includes(req.auth.role)) throw HttpError.forbidden();
    next();
  };
