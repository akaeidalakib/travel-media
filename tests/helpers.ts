import { signUploadToken, type UploadTokenPayload } from '../src/utils/mediaSigning.js';

const SECRET = process.env.MEDIA_SIGNING_SECRET as string;

export function makeToken(overrides: Partial<UploadTokenPayload> = {}): string {
  return signUploadToken(
    {
      sub: 'user-1',
      kind: 'image',
      visibility: 'public',
      nonce: 'nonce-1',
      exp: Date.now() + 60_000,
      ...overrides,
    },
    SECRET,
  );
}

export const SERVICE_SECRET = process.env.MEDIA_SERVICE_SECRET || SECRET;
