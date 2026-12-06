import test from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS_PER_FILE, fileCount, parseSitemapName, renderIndex, renderUrlset } from '../src/domain/sitemap.ts';
import { SitemapUnavailable, buildFile, buildIndex, cached, resetSitemapCache } from '../src/domain/sitemapData.ts';
import { attendanceMode } from '../src/domain/format.ts';
import { novosibirskIso } from '../src/domain/dates.ts';
import { catalogSeo } from '../src/domain/catalog.ts';
import { eventJsonLd } from '../src/domain/seo.ts';
import type { Event } from '../src/api/types.ts';

const saved = { ...process.env };
const realFetch = globalThis.fetch;
test.afterEach(() => { process.env = { ...saved }; globalThis.fetch = realFetch; resetSitemapCache(); });

/** Synthetic API: totals are declared, items are generated per page, so 25 000 "events" cost nothing. */
function fakeApi(events: number, articles = 0, hook: (url: URL) => Response | null = () => null) {
  process.env.INTERNAL_API_URL = 'http://backend:8039';
  const calls: URL[] = [];
  globalThis.fetch = (async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(url);
    const forced = hook(url);
    if (forced) return forced;
    const total = url.pathname.startsWith('/articles') ? articles : events;
    const page = Number(url.searchParams.get('page')), limit = Number(url.searchParams.get('limit'));
    const from = (page - 1) * limit;
    const count = Math.max(0, Math.min(limit, total - from));
    const items = Array.from({ length: count }, (_, i) => url.pathname.startsWith('/articles')
      ? { slug: `a-${from + i + 1}`, title: 't', published_at: '2026-11-26T10:00:00Z', updated_at: '2026-11-27T10:00:00Z' }
      : { id: from + i + 1, publication_status: 'published' });
    return new Response(JSON.stringify({ items, page, limit, total_items: total, total_pages: total ? Math.ceil(total / limit) : 0 }));
  }) as typeof fetch;
  return calls;
}

test('file count boundaries: no silent truncation, no empty files', () => {
  for (const [total, files] of [[0, 0], [1, 1], [9999, 1], [10000, 1], [10001, 2], [50000, 5], [50001, 6]]) assert.equal(fileCount(total, EVENTS_PER_FILE), files, String(total));
  assert.ok(EVENTS_PER_FILE <= 50000);
});

test('urlset deduplicates, escapes, and refuses instead of truncating', () => {
  const xml = renderUrlset([{ loc: 'https://x.test/a?b=1&c=<2>' }, { loc: 'https://x.test/a?b=1&c=<2>' }, { loc: 'https://x.test/b', lastmod: '2026-11-27T10:00:00.000Z' }]);
  assert.equal((xml.match(/<url>/g) || []).length, 2);
  assert.match(xml, /a\?b=1&amp;c=&lt;2&gt;/);
  const limits = { maxUrls: 3, maxBytes: 1_000_000 };
  assert.doesNotThrow(() => renderUrlset([{ loc: 'a' }, { loc: 'b' }, { loc: 'c' }], limits));
  assert.throws(() => renderUrlset([{ loc: 'a' }, { loc: 'b' }, { loc: 'c' }, { loc: 'd' }], limits));
  assert.throws(() => renderUrlset([{ loc: 'x'.repeat(200) }], { maxUrls: 10, maxBytes: 150 }));
  assert.equal(renderUrlset([]).includes('<url>'), false);
  assert.match(renderIndex(['https://x.test/s.xml', 'https://x.test/s.xml']), /^(?:(?!s\.xml[\s\S]*s\.xml)[\s\S])*$/);
});

test('sitemap file names are a closed set', () => {
  assert.deepEqual(parseSitemapName('events-12.xml'), { kind: 'events', n: 12 });
  assert.deepEqual(parseSitemapName('static.xml'), { kind: 'static' });
  for (const bad of ['events-0.xml', 'events-01.xml', 'events-.xml', '../events-1.xml', 'events-1.xml.gz', 'x-1.xml', 'events-12345.xml']) assert.equal(parseSitemapName(bad), null, bad);
});

test('index and files at the 10 000 boundary, with request counts', async () => {
  for (const [total, files] of [[0, 1], [10000, 2], [10001, 3], [25000, 4]]) {
    const calls = fakeApi(total);
    const index = await buildIndex('https://x.test');
    assert.equal((index.match(/<sitemap>/g) || []).length, files, `files for ${total}`);
    assert.equal(calls.length, 2, 'index costs two requests (limit=1) at any size');
  }
  const calls = fakeApi(10001);
  const first = (await buildFile('https://x.test', { kind: 'events', n: 1 }))!;
  assert.equal((first.match(/<url>/g) || []).length, 10000);
  assert.equal(calls.length, 100, '10 000 events = 100 requests of 100');
  const second = (await buildFile('https://x.test', { kind: 'events', n: 2 }))!;
  assert.equal((second.match(/<url>/g) || []).length, 1);
  assert.match(second, /\/events\/10001</);
  assert.equal(await buildFile('https://x.test', { kind: 'events', n: 3 }), null);
  fakeApi(0);
  assert.equal(await buildFile('https://x.test', { kind: 'events', n: 1 }), null);
});

test('articles carry lastmod, events do not', async () => {
  fakeApi(3, 2);
  assert.match((await buildFile('https://x.test', { kind: 'articles', n: 1 }))!, /<loc>https:\/\/x\.test\/blog\/a-1<\/loc><lastmod>2026-11-27T10:00:00\.000Z<\/lastmod>/);
  assert.doesNotMatch((await buildFile('https://x.test', { kind: 'events', n: 1 }))!, /lastmod/);
});

test('an unexpected API failure never yields a partial file', async () => {
  fakeApi(300, 0, url => (url.pathname === '/events/' && url.searchParams.get('page') === '2' ? new Response('{}', { status: 500 }) : null));
  await assert.rejects(buildFile('https://x.test', { kind: 'events', n: 1 }));
  // The catalog shrank mid-build: totals differ between pages.
  let n = 0;
  fakeApi(300, 0, url => {
    if (url.pathname !== '/events/' || url.searchParams.get('page') === '1') return null;
    n++;
    return new Response(JSON.stringify({ items: [], page: Number(url.searchParams.get('page')), limit: 100, total_items: 100, total_pages: 1 }));
  });
  await assert.rejects(buildFile('https://x.test', { kind: 'events', n: 1 }), SitemapUnavailable);
  assert.ok(n > 0);
  fakeApi(300, 0, url => (url.pathname === '/events/' ? new Response(JSON.stringify({ items: [{ id: 1, publication_status: 'published' }], page: 1, limit: 100, total_items: 300, total_pages: 3 })) : null));
  await assert.rejects(buildFile('https://x.test', { kind: 'events', n: 1 }), SitemapUnavailable);
});

test('time budget stops generation', async () => {
  fakeApi(1000);
  process.env.SITEMAP_BUDGET_MS = '0';
  await assert.rejects(buildFile('https://x.test', { kind: 'events', n: 1 }), SitemapUnavailable);
});

test('concurrent requests share one build; failures are not memoized', async () => {
  let runs = 0;
  const slow = async () => { runs++; await new Promise(resolve => setTimeout(resolve, 20)); return '<x/>'; };
  const results = await Promise.all(Array.from({ length: 10 }, () => cached('k', slow)));
  assert.equal(runs, 1);
  assert.ok(results.every(value => value === '<x/>'));
  await cached('k', slow);
  assert.equal(runs, 1, 'memo hit');
  process.env.SITEMAP_MEMO_TTL_MS = '0';
  await cached('k', slow);
  assert.equal(runs, 2, 'ttl expired');
  let attempts = 0;
  const failing = async () => { attempts++; throw new Error('boom'); };
  await assert.rejects(cached('f', failing));
  await assert.rejects(cached('f', failing));
  assert.equal(attempts, 2);
});

test('attendance mode is conservative', () => {
  const cases: [string, ReturnType<typeof attendanceMode>][] = [
    ['Новосибирск, Красный проспект 1', 'offline'], ['Новосибирск, ул. Ленина, д. 5', 'offline'], ['Онлайн (Zoom)', 'online'],
    ['Вебинар', 'online'], ['Гибрид: ул. Ленина 1 и онлайн', 'mixed'], ['Очно и онлайн, Красный проспект 1', 'mixed'],
    ['Новосибирск', null], ['Уточняется', null], ['', null], ['Новосибирск, ул. Ленина 1, онлайн-трансляция', null],
  ];
  for (const [location, expected] of cases) assert.equal(attendanceMode(location), expected, location);
});

test('Novosibirsk notation keeps the instant', () => {
  for (const iso of ['2026-11-26T03:00:00Z', '2026-12-31T17:30:00Z', '2026-06-15T20:00:00.500Z', '2099-12-15T11:30:00Z']) {
    const text = novosibirskIso(new Date(iso))!;
    assert.match(text, /\+07:00$/);
    assert.equal(Date.parse(text), Math.floor(Date.parse(iso) / 1000) * 1000);
  }
  assert.equal(novosibirskIso(new Date('2026-11-26T03:00:00Z')), '2026-11-26T10:00:00+07:00');
  assert.equal(novosibirskIso(new Date('2026-12-31T17:30:00Z')), '2027-01-01T00:30:00+07:00');
  assert.equal(novosibirskIso(new Date('x')), null);
});

const base = { id: 7, title: 'Встреча', description: null, location: 'Новосибирск, Красный проспект 1', image_url: null, price_kind: 'unknown',
  organizer: null, event_url: 'https://example.com/reg', publication_status: 'published', event_status: 'scheduled', end_at: null } as unknown as Event;

test('event JSON-LD dates: offset, UTC and naive inputs', () => {
  Object.assign(process.env, { SITE_URL: 'https://afisha.example.test' });
  const startOf = (datetime: string) => { const out = eventJsonLd({ ...base, datetime }); return out ? JSON.parse(out).startDate : null; };
  assert.equal(startOf('2026-12-15T11:30:00Z'), '2026-12-15T18:30:00+07:00');
  assert.equal(startOf('2026-12-15T18:30:00+07:00'), '2026-12-15T18:30:00+07:00');
  assert.equal(startOf('2026-12-15T13:30:00+02:00'), '2026-12-15T18:30:00+07:00');
  assert.equal(startOf('2026-12-15T18:30:00'), null, 'naive wall-clock time is never given an invented offset');
  assert.equal(startOf('not a date'), null);
});

test('event JSON-LD format and location', () => {
  Object.assign(process.env, { SITE_URL: 'https://afisha.example.test' });
  const ld = (location: string) => JSON.parse(eventJsonLd({ ...base, datetime: '2026-12-15T11:30:00Z', location })!);
  const offline = ld('Новосибирск, Красный проспект 1');
  assert.equal(offline.eventAttendanceMode, 'https://schema.org/OfflineEventAttendanceMode');
  assert.equal(offline.location['@type'], 'Place');
  const online = ld('Онлайн (Zoom)');
  assert.equal(online.eventAttendanceMode, 'https://schema.org/OnlineEventAttendanceMode');
  assert.equal(online.location['@type'], 'VirtualLocation');
  const mixed = ld('Гибрид: ул. Ленина 1 и онлайн');
  assert.equal(mixed.eventAttendanceMode, 'https://schema.org/MixedEventAttendanceMode');
  assert.deepEqual(mixed.location.map((x: { '@type': string }) => x['@type']), ['Place', 'VirtualLocation']);
  const unknown = ld('Новосибирск');
  assert.equal(unknown.eventAttendanceMode, undefined);
  assert.equal(unknown.location['@type'], 'Place');
});

test('catalog canonical and indexing rules', () => {
  Object.assign(process.env, { SITE_URL: 'https://afisha.example.test' });
  const rows: [Record<string, string>, boolean, boolean, string][] = [
    [{}, true, true, '/events'], [{ page: '1' }, true, true, '/events'], [{ page: '2' }, true, true, '/events?page=2'],
    [{ utm_source: 'x', gclid: 'y', page: '2' }, true, true, '/events?page=2'], [{ sort: 'asc' }, true, true, '/events'],
    [{ category: 'meetings' }, true, false, '/events?category=meetings'], [{ category: 'meetings', page: '2' }, true, false, '/events?category=meetings&page=2'],
    [{ sort: 'desc' }, true, false, '/events?sort=desc'], [{ date: 'today' }, true, false, '/events?date=today'],
    [{ date_to: '2026-12-16', date_from: '2026-12-15', category: 'meetings', sort: 'desc' }, true, false, '/events?date_from=2026-12-15&date_to=2026-12-16&category=meetings&sort=desc'],
    [{ page: 'abc' }, false, false, '/events'], [{ page: '0' }, false, false, '/events'], [{ foo: '1' }, true, true, '/events'], [{ date: 'yesterday' }, false, false, '/events'],
  ];
  for (const [search, valid, index, path] of rows) {
    const seo = catalogSeo(search);
    assert.equal(seo.valid, valid, JSON.stringify(search));
    if (valid) { assert.equal(seo.index, index, JSON.stringify(search)); assert.equal(seo.path, path, JSON.stringify(search)); }
  }
});

test('A2: analytics and unknown params neither 404 nor reach the canonical; bad known filters still 404', () => {
  for (const q of [{ utm_source: 'a', utm_medium: 'b', utm_campaign: 'c' }, { yclid: '1', gclid: '2', ref: 'x', _ga: '2.1' }, { anything: 'goes' }, { foo: ['a', 'b'] }]) {
    const seo = catalogSeo(q);
    assert.equal(seo.valid, true, JSON.stringify(q));
    assert.equal(seo.index, true);
    assert.equal(seo.path, '/events');
  }
  assert.equal(catalogSeo({ ref: 'x', page: '2' }).path, '/events?page=2');
  assert.equal(catalogSeo({ ref: 'x', category: 'a$b' }).valid, false);
  assert.equal(catalogSeo({ category: ['a', 'b'] }).valid, false);
  assert.equal(catalogSeo({ page: '0' }).valid, false);
});

test('A4: 404 metadata is noindex, has no canonical and its own title/description', async () => {
  const { notFoundMetadata } = await import('../src/domain/seo.ts');
  Object.assign(process.env, { SITE_URL: 'https://afisha.example.test', SITE_INDEXING: 'production' });
  const meta = notFoundMetadata();
  assert.deepEqual(meta.robots, { index: false, follow: false });
  assert.equal(meta.alternates, undefined);
  assert.match(String(meta.title), /не найдена/i);
  assert.ok(meta.description && !/Находите встречи/.test(meta.description));
  assert.equal((meta.openGraph as { url?: string }).url, undefined);
});

test('A1: attendance mode is not inferred from digits alone; registration link is not sameAs', () => {
  assert.equal(attendanceMode('Зал 5'), null);
  assert.equal(attendanceMode('Новосибирск, 2026'), null);
  assert.equal(attendanceMode('Новосибирск, ул. Ленина, 5'), 'offline');
  assert.equal(attendanceMode('Красный проспект 25'), 'offline');
  assert.equal(attendanceMode('Онлайн, Zoom'), 'online');
  Object.assign(process.env, { SITE_URL: 'https://afisha.example.test' });
  const json = eventJsonLd({ id: 1, title: 'T', description: 'D', datetime: '2026-12-15T10:00:00+07:00', location: 'Новосибирск, ул. Ленина, 5', image_url: null,
    publication_status: 'published', event_status: 'scheduled', event_url: 'https://reg.example.com/e/1', price: 0 } as unknown as Event);
  assert.ok(json);
  assert.equal('sameAs' in JSON.parse(json!), false);
});

test('A3: blog filters use self canonical + noindex,follow like the catalog', async () => {
  const { blogListMetadata } = await import('../src/domain/blog.ts');
  Object.assign(process.env, { SITE_URL: 'https://afisha.example.test', SITE_INDEXING: 'production' });
  const canonical = (m: { alternates?: unknown }) => (m.alternates as { canonical?: string } | undefined)?.canonical;
  const rows: [number, string | undefined, boolean, string][] = [
    [1, undefined, true, '/blog'], [2, undefined, true, '/blog?page=2'],
    [1, 'news', false, '/blog?category=news'], [3, 'news', false, '/blog?category=news&page=3'],
  ];
  for (const [page, category, index, path] of rows) {
    const meta = blogListMetadata(page, category);
    assert.equal(canonical(meta), `https://afisha.example.test${path}`, path);
    assert.deepEqual(meta.robots, { index, follow: true }, path);
  }
});
