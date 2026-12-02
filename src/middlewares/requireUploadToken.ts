import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { verifyUploadToken } from '../utils/mediaSigning.js';

/** Requires a short-lived HMAC upload token minted by the main backend. */
export const requireUploadToken: RequestHandler = (req, _res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw ApiError.unauthorized('Upload token required', 'UPLOAD_TOKEN_REQUIRED');
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token) throw ApiError.unauthorized('Upload token required', 'UPLOAD_TOKEN_REQUIRED');

    req.mediaToken = verifyUploadToken(token, env.MEDIA_SIGNING_SECRET);
    next();
  } catch (error) {
    next(error);
  }
};
