import crypto from 'node:crypto';
import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

/** Requires the shared server-to-server secret used by the main backend. */
export const requireService: RequestHandler = (req, _res, next) => {
  const provided = req.headers['x-media-service-secret'];
  const expected = Buffer.from(env.serviceSecret, 'utf8');
  const actual = Buffer.from(typeof provided === 'string' ? provided : '', 'utf8');

  if (
    actual.length !== expected.length ||
    !crypto.timingSafeEqual(actual, expected)
  ) {
    next(ApiError.forbidden('Invalid service credentials', 'INVALID_SERVICE_SECRET'));
    return;
  }

  next();
};
