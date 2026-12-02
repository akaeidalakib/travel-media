import { describe, expect, it } from 'vitest';
import {
  makeReceipt,
  signDownload,
  signUploadToken,
  verifyDownload,
  verifyReceipt,
  verifyUploadToken,
  type UploadTokenPayload,
} from '../src/utils/mediaSigning.js';

const SECRET = 'test-signing-secret'.padEnd(64, 'a');

function token(overrides: Partial<UploadTokenPayload> = {}): UploadTokenPayload {
  return {
    sub: 'user-1',
    kind: 'image',
    visibility: 'public',
    nonce: 'nonce-1',
    exp: Date.now() + 60_000,
    ...overrides,
  };
}

describe('mediaSigning', () => {
  it('round-trips an upload token', () => {
    const payload = token();
    const signed = signUploadToken(payload, SECRET);
    expect(verifyUploadToken(signed, SECRET)).toMatchObject({
      sub: 'user-1',
      kind: 'image',
      visibility: 'public',
      nonce: 'nonce-1',
    });
  });

  it('rejects an expired upload token', () => {
    const signed = signUploadToken(token({ exp: Date.now() - 1 }), SECRET);
    expect(() => verifyUploadToken(signed, SECRET)).toThrowError(/expired/i);
  });

  it('rejects a tampered upload token', () => {
    const signed = signUploadToken(token(), SECRET);
    const [encoded, signature] = signed.split('.');
    const forged = `${encoded}.${signature?.slice(0, -1)}0`;
    expect(() => verifyUploadToken(forged, SECRET)).toThrowError(/Invalid media token/i);
  });

  it('round-trips a receipt and rejects tampering', () => {
    const receipt = makeReceipt(
      {
        sub: 'user-1',
        key: 'media/abc.webp',
        size: 1234,
        mimeType: 'image/webp',
        checksum: 'deadbeef',
        nonce: 'nonce-1',
        exp: Date.now() + 60_000,
      },
      SECRET,
    );
    expect(verifyReceipt(receipt, SECRET)).toMatchObject({
      key: 'media/abc.webp',
      size: 1234,
    });

    expect(() => verifyReceipt(`${receipt}x`, SECRET)).toThrowError(/Invalid media token/i);
  });

  it('verifies download signatures and expiry', () => {
    const exp = Date.now() + 60_000;
    const signature = signDownload('private/doc.pdf', exp, SECRET);
    expect(() => verifyDownload('private/doc.pdf', exp, signature, SECRET)).not.toThrow();
    expect(() => verifyDownload('private/doc.pdf', exp, 'deadbeef', SECRET)).toThrowError(
      /Invalid download signature/i,
    );
    expect(() =>
      verifyDownload('private/doc.pdf', Date.now() - 1, signature, SECRET),
    ).toThrowError(/expired/i);
  });
});
