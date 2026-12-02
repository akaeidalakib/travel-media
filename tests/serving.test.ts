import request from 'supertest';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { signDownload, verifyReceipt } from '../src/utils/mediaSigning.js';
import { makeToken, SERVICE_SECRET } from './helpers.js';

const app = createApp();
const SECRET = process.env.MEDIA_SIGNING_SECRET as string;

const PDF = Buffer.from(
  '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  'latin1',
);

async function png(): Promise<Buffer> {
  return sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 10, g: 120, b: 200 } } })
    .png()
    .toBuffer();
}

describe('private files', () => {
  it('stores a private document and serves it only with a valid signed URL', async () => {
    const upload = await request(app)
      .post('/v1/upload')
      .set('Authorization', `Bearer ${makeToken({ kind: 'document', visibility: 'private' })}`)
      .attach('file', PDF, { filename: 'passport.pdf', contentType: 'application/pdf' });

    expect(upload.status).toBe(201);
    const data = upload.body.data;
    expect(data.key).toMatch(/^private\/[a-f0-9-]+\.pdf$/);
    expect(data.url).toBeNull();
    expect(data.mimeType).toBe('application/pdf');
    expect(verifyReceipt(data.receipt, SECRET).key).toBe(data.key);

    const exp = Date.now() + 60_000;
    const sig = signDownload(data.key, exp, SECRET);
    const good = await request(app).get(`/v1/files/${data.key}?exp=${exp}&sig=${sig}`);
    expect(good.status).toBe(200);
    expect(good.headers['content-type']).toContain('application/pdf');
    expect(good.headers['cache-control']).toContain('no-store');

    const bad = await request(app).get(`/v1/files/${data.key}?exp=${exp}&sig=${'0'.repeat(64)}`);
    expect(bad.status).toBe(401);

    const expired = await request(app).get(
      `/v1/files/${data.key}?exp=${Date.now() - 1}&sig=${sig}`,
    );
    expect(expired.status).toBe(401);
  });

  it('refuses to serve arbitrary keys', async () => {
    const exp = Date.now() + 60_000;
    const key = 'tmp/secret';
    const sig = signDownload(key, exp, SECRET);
    const response = await request(app).get(`/v1/files/${key}?exp=${exp}&sig=${sig}`);
    expect(response.status).toBe(403);
  });
});

describe('service endpoints', () => {
  it('requires the service secret to list files', async () => {
    expect((await request(app).get('/v1/admin/files')).status).toBe(403);

    const response = await request(app)
      .get('/v1/admin/files')
      .set('x-media-service-secret', SERVICE_SECRET);
    expect(response.status).toBe(200);
    expect(Array.isArray(response.body.data)).toBe(true);
  });

  it('lets the service delete a file', async () => {
    const upload = await request(app)
      .post('/v1/upload')
      .set('Authorization', `Bearer ${makeToken({ kind: 'image', visibility: 'public' })}`)
      .attach('file', await png(), 'photo.png');
    expect(upload.status).toBe(201);
    const key = upload.body.data.key as string;

    expect(
      (
        await request(app)
          .delete(`/v1/admin/files/${key}`)
          .set('x-media-service-secret', 'wrong-secret-wrong-secret')
      ).status,
    ).toBe(403);

    const removed = await request(app)
      .delete(`/v1/admin/files/${key}`)
      .set('x-media-service-secret', SERVICE_SECRET);
    expect(removed.status).toBe(204);

    expect((await request(app).get(`/${key}`)).status).toBe(404);
  });
});
