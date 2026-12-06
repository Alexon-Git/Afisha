import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import config from '../next.config.ts';
import { indexingAllowed, robotsRules as robots, robotsTagHeader } from '../src/domain/safety.ts';
import { pageMetadata } from '../src/domain/seo.ts';

const KEYS = ['INTERNAL_API_URL', 'SITE_NOINDEX', 'SITE_URL', 'SITE_INDEXING', 'VERCEL_ENV', 'ALLOW_LOCAL_SITE_URL'] as const;
const saved = Object.fromEntries(KEYS.map(key => [key, process.env[key]]));

afterEach(() => {
  for (const key of KEYS) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
});

function env(values: Partial<Record<typeof KEYS[number], string>>) {
  for (const key of KEYS) delete process.env[key];
  Object.assign(process.env, values);
}
const robotsHeader = () => robotsTagHeader();

test('Vercel rewrites API and uploads to one validated HTTPS backend', async () => {
  process.env.INTERNAL_API_URL = 'https://backend.example.test';
  const rewrites = await config.rewrites!() as { beforeFiles: object[]; fallback: object[] };
  assert.deepEqual(rewrites.beforeFiles, [
    { source: '/api/:path*/', destination: 'https://backend.example.test/:path*/' },
    { source: '/api/:path*', destination: 'https://backend.example.test/:path*' },
    { source: '/static/uploads/:path*', destination: 'https://backend.example.test/static/uploads/:path*' },
  ]);
  assert.deepEqual(rewrites.fallback, [{ source: '/admin/:path*', destination: '/admin/index.html' }]);
});

test('unsafe backend origins are never used as a proxy target', async () => {
  for (const value of ['http://backend.example.test', '[REDACTED_CONN_STRING]://example.test', 'https://example.test/private', 'file:///tmp/x']) {
    process.env.INTERNAL_API_URL = value;
    const rewrites = await config.rewrites!() as { beforeFiles: object[] };
    assert.deepEqual(rewrites.beforeFiles, []);
  }
});

test('demo noindex overrides a valid public canonical origin', () => {
  env({ SITE_URL: 'https://demo.example.test', SITE_NOINDEX: '1' });
  const metadata = pageMetadata('Demo', 'Demo', '/');
  assert.deepEqual(metadata.robots, { index: false, follow: false });
  assert.equal(metadata.alternates?.canonical, 'https://demo.example.test/');
});

test('vercel.json has no static X-Robots-Tag that would override the runtime policy', () => {
  const json = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const keys = json.headers.flatMap((rule: { headers: { key: string }[] }) => rule.headers.map(header => header.key.toLowerCase()));
  assert.ok(!keys.includes('x-robots-tag'));
  assert.ok(keys.includes('x-content-type-options'));
});

test('public production alone may be indexed: no X-Robots-Tag, robots allow, index meta', () => {
  for (const vercel of [undefined, 'production']) {
    env({ SITE_URL: 'https://afisha.example.test', SITE_INDEXING: 'production', ...(vercel ? { VERCEL_ENV: vercel } : {}) });
    assert.equal(indexingAllowed(), true);
    assert.equal(robotsHeader(), null);
    assert.deepEqual(pageMetadata('T', 'D', '/events/1').robots, { index: true, follow: true });
    assert.equal(pageMetadata('T', 'D', '/events/1').alternates?.canonical, 'https://afisha.example.test/events/1');
    assert.deepEqual(robots(), { rules: { userAgent: '*', allow: '/' }, sitemap: 'https://afisha.example.test/sitemap.xml' });
  }
  // Filter/pagination pages keep noindex even in production.
  assert.deepEqual(pageMetadata('T', 'D', '/events', false).robots, { index: false, follow: false });
});

test('service paths are noindex even in public production, public pages are not', () => {
  env({ SITE_URL: 'https://afisha.example.test', SITE_INDEXING: 'production' });
  for (const path of ['/admin', '/admin/login', '/api/events/', '/api/health', '/health']) assert.equal(robotsTagHeader(path), 'noindex, nofollow, noarchive', path);
  for (const path of ['/', '/events', '/events/1', '/blog', '/blog/x', '/robots.txt', '/sitemap.xml', '/static/uploads/a.png', '/administrator', '/apiary']) assert.equal(robotsTagHeader(path), null, path);
});

test('conflicting variables always resolve to closed', () => {
  const base = { SITE_URL: 'https://afisha.example.test', SITE_INDEXING: 'production' };
  for (const extra of [{ SITE_NOINDEX: '1' }, { VERCEL_ENV: 'preview' }, { VERCEL_ENV: 'development' }, { VERCEL_ENV: '' }, { VERCEL_ENV: 'Production' }, { SITE_INDEXING: 'Production' }, { SITE_INDEXING: '' }]) {
    env({ ...base, ...extra });
    assert.equal(indexingAllowed(), false, JSON.stringify(extra));
  }
  env({ ...base, SITE_NOINDEX: '0' });
  assert.equal(indexingAllowed(), true);
  // localhost is never indexable without the explicit test-only flag.
  env({ SITE_URL: 'http://127.0.0.1:3001', SITE_INDEXING: 'production' });
  assert.equal(indexingAllowed(), false);
  env({ SITE_URL: 'https://afisha.invalid', SITE_INDEXING: 'production' });
  assert.equal(indexingAllowed(), false);
});

test('demo, preview, staging and misconfiguration are closed by every signal', () => {
  const closed: Record<string, Partial<Record<typeof KEYS[number], string>>> = {
    'demo (SITE_NOINDEX=1)': { SITE_URL: 'https://demo.example.test', SITE_INDEXING: 'production', SITE_NOINDEX: '1' },
    'vercel preview': { SITE_URL: 'https://afisha.example.test', SITE_INDEXING: 'production', VERCEL_ENV: 'preview' },
    'vercel development': { SITE_URL: 'https://afisha.example.test', SITE_INDEXING: 'production', VERCEL_ENV: 'development' },
    'valid origin without explicit opt-in': { SITE_URL: 'https://afisha.example.test' },
    'wrong opt-in value': { SITE_URL: 'https://afisha.example.test', SITE_INDEXING: 'true' },
    'staging (empty SITE_URL)': { SITE_URL: '', SITE_INDEXING: 'production' },
    'missing SITE_URL': { SITE_INDEXING: 'production' },
    'http origin': { SITE_URL: 'http://afisha.example.test', SITE_INDEXING: 'production' },
    'origin with path': { SITE_URL: 'https://afisha.example.test/app', SITE_INDEXING: 'production' },
    'localhost without allow flag': { SITE_URL: 'http://localhost:3001', SITE_INDEXING: 'production' },
  };
  for (const [name, values] of Object.entries(closed)) {
    env(values);
    assert.equal(indexingAllowed(), false, name);
    assert.equal(robotsHeader(), 'noindex, nofollow, noarchive', `${name}: header`);
    assert.deepEqual(pageMetadata('T', 'D', '/').robots, { index: false, follow: false }, `${name}: meta`);
    assert.deepEqual(robots(), { rules: { userAgent: '*', disallow: '/' } }, `${name}: robots.txt`);
  }
});
