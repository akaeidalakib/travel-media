import rateLimit from 'express-rate-limit';
import type { RequestHandler } from 'express';
import { env } from '../config/env.js';

type LimiterOptions = {
  windowMs: number;
  max: number;
  message: string;
};

export function createLimiter({ windowMs, max, message }: LimiterOptions): RequestHandler {
  return rateLimit({
    windowMs,
    limit: env.isTest ? 100_000 : max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      success: false,
      error: { code: 'RATE_LIMITED', message },
    },
  });
}

export const uploadLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: env.UPLOAD_RATE_LIMIT_MAX,
  message: 'Too many uploads. Please try again later.',
});
