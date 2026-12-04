import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import config from '../next.config.ts';
import { pageMetadata } from '../src/domain/seo.ts';

const internal = process.env.INTERNAL_API_URL;
const noindex = process.env.SITE_NOINDEX;
const site = process.env.SITE_URL;

afterEach(() => {
  if (internal === undefined) delete process.env.INTERNAL_API_URL; else process.env.INTERNAL_API_URL = internal;
  if (noindex === undefined) delete process.env.SITE_NOINDEX; else process.env.SITE_NOINDEX = noindex;
  if (site === undefined) delete process.env.SITE_URL; else process.env.SITE_URL = site;
});

test('Vercel rewrites API and uploads to one validated HTTPS backend', async () => {
  process.env.INTERNAL_API_URL = 'https://backend.example.test';
  const rewrites = await config.rewrites!() as { beforeFiles: object[]; fallback: object[] };
  assert.deepEqual(rewrites.beforeFiles, [
    { source: '/api/:path*', destination: 'https://backend.example.test/:path*' },
    { source: '/static/uploads/:path*', destination: 'https://backend.example.test/static/uploads/:path*' },
  ]);
  assert.deepEqual(rewrites.fallback, [{ source: '/admin/:path*', destination: '/admin/index.html' }]);
});

test('unsafe backend origins are never used as a proxy target', async () => {
  for (const value of ['http://backend.example.test', 'https://user:pass@example.test', 'https://example.test/private', 'file:///tmp/x']) {
    process.env.INTERNAL_API_URL = value;
    const rewrites = await config.rewrites!() as { beforeFiles: object[] };
    assert.deepEqual(rewrites.beforeFiles, []);
  }
});

test('demo noindex overrides a valid public canonical origin', () => {
  process.env.SITE_URL = 'https://demo.example.test';
  process.env.SITE_NOINDEX = '1';
  const metadata = pageMetadata('Demo', 'Demo', '/');
  assert.deepEqual(metadata.robots, { index: false, follow: false });
  assert.equal(metadata.alternates?.canonical, 'https://demo.example.test/');
});
