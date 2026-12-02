import pino from 'pino';
import { env } from './env.js';

export const logger = pino({
  level: env.isTest ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-media-service-secret"]',
      'res.headers["set-cookie"]',
      'token',
      '*.token',
    ],
    censor: '[redacted]',
  },
});
