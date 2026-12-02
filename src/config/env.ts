import 'dotenv/config';
import { z } from 'zod';

const booleanish = z
  .union([z.boolean(), z.string()])
  .transform((value) =>
    typeof value === 'boolean' ? value : ['1', 'true', 'yes', 'on'].includes(value.toLowerCase()),
  );

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().max(65535).default(4100),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),

  PUBLIC_BASE_URL: z.string().url('PUBLIC_BASE_URL must be an absolute URL').default('http://localhost:4100'),

  MEDIA_SIGNING_SECRET: z
    .string()
    .min(32, 'MEDIA_SIGNING_SECRET must be at least 32 characters'),
  MEDIA_SERVICE_SECRET: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().min(16).optional(),
  ),

  CORS_ORIGINS: z.string().min(1, 'CORS_ORIGINS is required'),

  IMAGE_MAX_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  DOCUMENT_MAX_BYTES: z.coerce.number().int().positive().default(20 * 1024 * 1024),
  VIDEO_MAX_BYTES: z.coerce.number().int().positive().default(200 * 1024 * 1024),

  IMAGE_MAX_DIMENSION: z.coerce.number().int().positive().default(2400),
  IMAGE_THUMB_DIMENSION: z.coerce.number().int().positive().default(480),

  MEDIA_DISK_LIMIT_BYTES: z.coerce.number().int().positive().default(100 * 1024 * 1024 * 1024),

  UPLOAD_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const [field, messages] of Object.entries(parsed.error.flatten().fieldErrors)) {
    console.error(`  - ${field}: ${messages?.join(', ')}`);
  }
  process.exit(1);
}

const raw = parsed.data;

export const env = {
  ...raw,
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  isDevelopment: raw.NODE_ENV === 'development',
  serviceSecret: raw.MEDIA_SERVICE_SECRET ?? raw.MEDIA_SIGNING_SECRET,
  corsOrigins: raw.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
} as const;

export type Env = typeof env;
