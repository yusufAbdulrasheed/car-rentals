import rateLimit from 'express-rate-limit';

const handler = (message: string) => ({
  standardHeaders: 'draft-7' as const,
  legacyHeaders: false,
  message: { error: { message } },
});

/** Location pings and the live map poll every few seconds, so they get their own, larger budget. */
const TRACKING = /^\/(driver\/location|drivers(\/[^/]+\/trail)?)\/?$/;
export const trackingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 900,
  ...handler('Too many requests, please slow down'),
});

/** General API limiter. */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  skip: (req) => req.method === 'GET' || req.method === 'POST' ? TRACKING.test(req.path) : false,
  ...handler('Too many requests, please try again later'),
});

/** Strict limiter for credential endpoints — slows brute-force attempts. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true, // only failed attempts count
  ...handler('Too many attempts, please try again in a few minutes'),
});
