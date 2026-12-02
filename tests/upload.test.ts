import request from 'supertest';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { verifyReceipt } from '../src/utils/mediaSigning.js';
import { makeToken } from './helpers.js';

const app = createApp();
const SECRET = process.env.MEDIA_SIGNING_SECRET as string;

async function png(): Promise<Buffer> {
  return sharp({
    create: { width: 32, height: 24, channels: 3, background: { r: 200, g: 30, b: 30 } },
  })
    .png()
    .toBuffer();
}

describe('POST /v1/upload (images)', () => {
  it('requires an upload token', async () => {
    const response = await request(app)
      .post('/v1/upload')
      .attach('file', await png(), 'photo.png');
    expect(response.status).toBe(401);
  });

  it('processes a PNG into webp + thumbnail and returns a verifiable receipt', async () => {
    const response = await request(app)
      .post('/v1/upload')
      .set('Authorization', `Bearer ${makeToken({ kind: 'image', visibility: 'public' })}`)
      .attach('file', await png(), 'photo.png');

    expect(response.status).toBe(201);
    const data = response.body.data;
    expect(data.key).toMatch(/^media\/[a-f0-9-]+\.webp$/);
    expect(data.url).toBe(`/${data.key}`);
    expect(data.thumbUrl).toMatch(/^\/media\/[a-f0-9-]+-thumb\.webp$/);
    expect(data.mimeType).toBe('image/webp');
    expect(data.width).toBe(32);
    expect(data.height).toBe(24);

    const receipt = verifyReceipt(data.receipt, SECRET);
    expect(receipt).toMatchObject({
      key: data.key,
      size: data.size,
      mimeType: 'image/webp',
      checksum: data.checksum,
    });

    const served = await request(app).get(data.url);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toContain('image/webp');
    expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin');

    const thumb = await request(app).get(data.thumbUrl);
    expect(thumb.status).toBe(200);
  });

  it('rejects a non-image for an image token', async () => {
    const response = await request(app)
      .post('/v1/upload')
      .set('Authorization', `Bearer ${makeToken({ kind: 'image' })}`)
      .attach('file', Buffer.from('just some text, definitely not an image'), 'note.txt');

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('UNSUPPORTED_FILE_TYPE');
  });

  it('rejects a declared/content type mismatch', async () => {
    const response = await request(app)
      .post('/v1/upload')
      .set('Authorization', `Bearer ${makeToken({ kind: 'image' })}`)
      .attach('file', await png(), { filename: 'note.txt', contentType: 'text/plain' });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('FILE_TYPE_MISMATCH');
  });
});
