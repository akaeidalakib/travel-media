import crypto from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';

const root = path.join(os.tmpdir(), `travel-media-test-${process.pid}-${crypto.randomUUID()}`);
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });

process.env.NODE_ENV = 'test';
process.env.PUBLIC_BASE_URL = 'http://localhost:4100';
process.env.MEDIA_SIGNING_SECRET = 'test-signing-secret'.padEnd(64, 'a');
process.env.MEDIA_SERVICE_SECRET = '';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.LOG_LEVEL = 'silent';

// No env-based storage path: point the service at an isolated folder for tests.
const { setStorageRootForTests } = await import('../src/services/storage.service.js');
setStorageRootForTests(root);

afterAll(() => {
  setStorageRootForTests(null);
  rmSync(root, { recursive: true, force: true });
});
