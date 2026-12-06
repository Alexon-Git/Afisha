import test from 'node:test';
import assert from 'node:assert/strict';
import { LANDINGS, availableLandings, landingByCategory, landingForPath, landingIndexable, landingMetadata, landingPageQuery, landingPath, MIN_INDEXABLE_EVENTS } from '../src/domain/landing.ts';
import { buildFile, SitemapUnavailable, resetSitemapCache } from '../src/domain/sitemapData.ts';

const saved = { ...process.env };
const realFetch = globalThis.fetch;
test.afterEach(() => { process.env = { ...saved }; globalThis.fetch = realFetch; resetSitemapCache(); });
const cat = (slug: string, is_active = true) => ({ id: 1, name: slug, slug, is_active });

test('config: five unique landings, valid paths, related links point to configured landings', () => {
  assert.deepEqual(LANDINGS.map(l => l.path).sort(), ['business-breakfasts', 'business-meetings', 'conferences', 'forums', 'networking']);
  assert.equal(new Set(LANDINGS.map(l => l.title)).size, 5);
  assert.equal(new Set(LANDINGS.map(l => l.h1)).size, 5);
  for (const l of LANDINGS) {
    assert.equal(l.path, l.categorySlug);
    assert.ok(!/^\d+$/.test(l.path), 'must not collide with /events/[id]');
    assert.ok(!/Бизнес Афиша/.test(l.title), 'brand is not duplicated');
    for (const r of l.related) assert.ok(landingForPath(r), `${l.path} -> ${r}`);
  }
  assert.equal(landingForPath('business-meetings')?.title, 'Бизнес-встречи в Новосибирске — расписание деловых встреч');
  assert.equal(landingForPath('business-meetings')?.h1, 'Бизнес-встречи в Новосибирске');
  assert.equal(landingByCategory('workshops'), undefined);
  assert.equal(landingForPath('workshops'), undefined);
});

test('availability follows active categories by slug only', () => {
  const list = [cat('conferences'), cat('networking', false), cat('business-meetings'), cat('workshops'), cat('business_meetings')];
  assert.deepEqual(availableLandings(list).map(l => l.path).sort(), ['business-meetings', 'conferences']);
  assert.deepEqual(availableLandings([]), []);
  assert.deepEqual(availableLandings([cat('forums'), cat('business-breakfasts')]).map(l => l.path), ['forums', 'business-breakfasts']);
});

test('indexing readiness threshold', () => {
  assert.equal(landingIndexable(MIN_INDEXABLE_EVENTS - 1), false);
  assert.equal(landingIndexable(MIN_INDEXABLE_EVENTS), true);
  for (const bad of [NaN, -1, 1.5, Infinity]) assert.equal(landingIndexable(bad), false);
});

test('page query: unknown params ignored, invalid page rejected', () => {
  assert.deepEqual(landingPageQuery({}), { page: 1, error: false });
  assert.deepEqual(landingPageQuery({ utm_source: 'x', page: '3' }), { page: 3, error: false });
  for (const bad of ['0', 'abc', '-1', '01', ['1', '2']]) assert.equal(landingPageQuery({ page: bad as string }).error, true);
});

test('metadata: self canonical, page suffix, noindex when not ready, no brand duplication', () => {
  Object.assign(process.env, { SITE_URL: 'https://afisha.example.test', SITE_INDEXING: 'production' });
  const l = landingForPath('conferences')!;
  const ready = landingMetadata(l, 1, true);
  assert.equal(ready.title, l.title);
  assert.equal((ready.alternates as { canonical: string }).canonical, 'https://afisha.example.test/events/conferences');
  assert.deepEqual(ready.robots, { index: true, follow: true });
  const deep = landingMetadata(l, 2, true);
  assert.equal((deep.alternates as { canonical: string }).canonical, 'https://afisha.example.test/events/conferences?page=2');
  assert.match(String(deep.title), /страница 2/);
  assert.deepEqual(landingMetadata(l, 1, false).robots, { index: false, follow: true });
  assert.equal(landingPath(l, 1), '/events/conferences');
  process.env.SITE_NOINDEX = '1';
  assert.deepEqual(landingMetadata(l, 1, true).robots, { index: false, follow: false });
});

/** Backend stub: categories + per-category published totals. */
function stub(categories: unknown[], totals: Record<string, number>, fail = false) {
  process.env.INTERNAL_API_URL = 'http://backend:8039';
  const calls: URL[] = [];
  globalThis.fetch = (async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(url);
    if (fail) return new Response('{}', { status: 503 });
    if (url.pathname === '/categories/') return new Response(JSON.stringify(categories));
    const total = totals[url.searchParams.get('category') ?? ''] ?? 0;
    const page = Number(url.searchParams.get('page')), limit = Number(url.searchParams.get('limit'));
    const count = Math.max(0, Math.min(limit, total - (page - 1) * limit));
    return new Response(JSON.stringify({ items: Array.from({ length: count }, (_, i) => ({ id: i + 1, publication_status: 'published' })), page, limit, total_items: total, total_pages: total ? Math.ceil(total / limit) : 0 }));
  }) as typeof fetch;
  return calls;
}
const locs = (xml: string | null) => [...(xml ?? '').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].replace('https://x.test', ''));

test('sitemap: only active AND ready landings, no lastmod, workshops never listed', async () => {
  stub([cat('conferences'), cat('networking'), cat('business-meetings', false), cat('workshops')], { conferences: 5, networking: 2, workshops: 50, 'business-meetings': 9 });
  const xml = await buildFile('https://x.test', { kind: 'static' });
  assert.deepEqual(locs(xml), ['/', '/events', '/blog', '/events/conferences']);
  assert.doesNotMatch(xml!, /lastmod/);
});

test('sitemap: no categories means static pages only; new category appears without code change', async () => {
  stub([], {});
  assert.deepEqual(locs(await buildFile('https://x.test', { kind: 'static' })), ['/', '/events', '/blog']);
  stub([cat('forums'), cat('business-breakfasts')], { forums: 3, 'business-breakfasts': 4 });
  assert.deepEqual(locs(await buildFile('https://x.test', { kind: 'static' })).slice(3), ['/events/forums', '/events/business-breakfasts']);
});

test('sitemap: API failure is never a partial file', async () => {
  stub([], {}, true);
  await assert.rejects(() => buildFile('https://x.test', { kind: 'static' }));
  void SitemapUnavailable;
});
