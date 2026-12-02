import crypto from 'node:crypto';
import { ApiError } from './ApiError.js';

export const MEDIA_KINDS = ['image', 'document', 'video'] as const;
export const MEDIA_VISIBILITIES = ['public', 'private'] as const;

export type MediaKind = (typeof MEDIA_KINDS)[number];
export type MediaVisibility = (typeof MEDIA_VISIBILITIES)[number];

export type UploadTokenPayload = {
  sub: string;
  kind: MediaKind;
  visibility: MediaVisibility;
  nonce: string;
  exp: number;
};

export type MediaReceiptPayload = {
  sub: string;
  key: string;
  size: number;
  mimeType: string;
  checksum: string;
  nonce: string;
  exp: number;
};

function key(secret: string): Buffer {
  return Buffer.from(secret, 'utf8');
}

function hmac(secret: string, value: string): string {
  return crypto.createHmac('sha256', key(secret)).update(value).digest('hex');
}

function invalidToken(message = 'Invalid media token'): ApiError {
  return ApiError.unauthorized(message, 'INVALID_MEDIA_TOKEN');
}

/** HMAC-SHA256 signatures are always 64 hex characters. */
function isHexSignature(value: string): boolean {
  return /^[0-9a-fA-F]{64}$/.test(value);
}

/** Signs an arbitrary JSON payload into `base64url(json).hex(hmac)`. */
export function signEnvelope(payload: object, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${encoded}.${hmac(secret, encoded)}`;
}

/** Verifies signature + expiry and returns the parsed payload. */
export function verifyEnvelope<T extends { exp?: unknown }>(
  token: string,
  secret: string,
  now = Date.now(),
): T {
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw invalidToken();
  const [encoded, signature] = parts;
  if (!isHexSignature(signature)) throw invalidToken();

  const expected = Buffer.from(hmac(secret, encoded), 'hex');
  const provided = Buffer.from(signature, 'hex');
  if (
    provided.length !== expected.length ||
    !crypto.timingSafeEqual(provided, expected)
  ) {
    throw invalidToken();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    throw invalidToken();
  }
  if (!parsed || typeof parsed !== 'object') throw invalidToken();

  const exp = (parsed as { exp?: unknown }).exp;
  if (typeof exp !== 'number' || exp < now) {
    throw ApiError.unauthorized('Media token has expired', 'MEDIA_TOKEN_EXPIRED');
  }

  return parsed as T;
}

export function signUploadToken(payload: UploadTokenPayload, secret: string): string {
  return signEnvelope(payload, secret);
}

export function verifyUploadToken(
  token: string,
  secret: string,
  now = Date.now(),
): UploadTokenPayload {
  const payload = verifyEnvelope<UploadTokenPayload>(token, secret, now);
  if (
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    !MEDIA_KINDS.includes(payload.kind) ||
    !MEDIA_VISIBILITIES.includes(payload.visibility) ||
    typeof payload.nonce !== 'string' ||
    !payload.nonce
  ) {
    throw invalidToken();
  }
  return payload;
}

export function makeReceipt(payload: MediaReceiptPayload, secret: string): string {
  return signEnvelope(payload, secret);
}

export function verifyReceipt(
  receipt: string,
  secret: string,
  now = Date.now(),
): MediaReceiptPayload {
  const payload = verifyEnvelope<MediaReceiptPayload>(receipt, secret, now);
  if (
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    typeof payload.key !== 'string' ||
    !payload.key ||
    typeof payload.size !== 'number' ||
    payload.size < 0 ||
    typeof payload.mimeType !== 'string' ||
    !payload.mimeType ||
    typeof payload.checksum !== 'string' ||
    !payload.checksum ||
    typeof payload.nonce !== 'string'
  ) {
    throw invalidToken('Invalid media receipt');
  }
  return payload;
}

/** Signature for private download URLs: HMAC over `key\nexp`. */
export function signDownload(keyValue: string, exp: number, secret: string): string {
  return hmac(secret, `${keyValue}\n${exp}`);
}

export function verifyDownload(
  keyValue: string,
  exp: number,
  signature: string,
  secret: string,
  now = Date.now(),
): void {
  if (!Number.isFinite(exp) || exp < now) {
    throw ApiError.unauthorized('Download link has expired', 'DOWNLOAD_EXPIRED');
  }
  if (!isHexSignature(signature)) {
    throw ApiError.unauthorized('Invalid download signature', 'INVALID_DOWNLOAD_SIGNATURE');
  }
  const expected = Buffer.from(signDownload(keyValue, exp, secret), 'hex');
  const provided = Buffer.from(signature, 'hex');
  if (
    provided.length !== expected.length ||
    !crypto.timingSafeEqual(provided, expected)
  ) {
    throw ApiError.unauthorized('Invalid download signature', 'INVALID_DOWNLOAD_SIGNATURE');
  }
}

export function newNonce(): string {
  return crypto.randomBytes(16).toString('hex');
}
