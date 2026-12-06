import test from 'node:test';
import assert from 'node:assert/strict';
import { breadcrumbJsonLd, eventJsonLd, pageMetadata, siteJsonLd } from '../src/domain/seo.ts';
import { eventOffer } from '../src/domain/price.ts';
import { blogListMetadata } from '../src/domain/blog.ts';
import type { Event } from '../src/api/types.ts';

const saved = { ...process.env };
function open() {
  Object.assign(process.env, { SITE_URL: 'https://afisha.example.test', SITE_INDEXING: 'production' });
  delete process.env.SITE_NOINDEX; delete process.env.VERCEL_ENV;
}
test.afterEach(() => { process.env = { ...saved }; });

const event = { id: 7, title: 'Встреча', description: 'Описание', datetime: '2026-12-15T18:30:00+07:00', end_at: null, location: 'Новосибирск, Красный проспект 1',
  image_url: '/static/uploads/' + 'a'.repeat(32) + '.png', price: null, price_kind: 'fixed', price_amount: '1500.00', price_max: null, currency: 'RUB', category: null,
  organizer: { name: 'Орг' }, event_url: 'https://example.com/reg', publication_status: 'published', event_status: 'scheduled' } as unknown as Event;

test('event JSON-LD carries image, offers and attendance mode from real data only', () => {
  open();
  const ld = JSON.parse(eventJsonLd(event)!);
  assert.deepEqual(ld.image, ['https://afisha.example.test/static/uploads/' + 'a'.repeat(32) + '.png']);
  assert.equal(ld.eventAttendanceMode, 'https://schema.org/OfflineEventAttendanceMode');
  assert.deepEqual(ld.offers, { '@type': 'Offer', price: '1500', priceCurrency: 'RUB', url: 'https://example.com/reg' });
  const bare = JSON.parse(eventJsonLd({ ...event, image_url: null, price_kind: 'unknown', price_amount: null, currency: null } as Event)!);
  assert.equal(bare.image, undefined);
  assert.equal(bare.offers, undefined);
  assert.equal(JSON.parse(eventJsonLd({ ...event, location: 'Онлайн (Zoom)' } as Event)!).eventAttendanceMode, 'https://schema.org/OnlineEventAttendanceMode');
});

test('offers never invent prices or currencies', () => {
  assert.equal(eventOffer({ price_kind: 'by_request' }), null);
  assert.equal(eventOffer({ price_kind: 'fixed', price_amount: '100', currency: null }), null);
  assert.equal(eventOffer({ price_kind: 'fixed', price_amount: '100', currency: 'XYZ' }), null);
  assert.equal(eventOffer({ price_kind: 'range', price_amount: '200', price_max: '100', currency: 'RUB' }), null);
  assert.deepEqual(eventOffer({ price_kind: 'range', price_amount: '100.50', price_max: '200', currency: 'RUB' }), { '@type': 'AggregateOffer', lowPrice: '100.5', highPrice: '200', priceCurrency: 'RUB' });
  assert.deepEqual(eventOffer({ price_kind: 'free' }), { '@type': 'Offer', price: '0' });
  assert.deepEqual(eventOffer({ price: 0 }), { '@type': 'Offer', price: '0' });
});

test('pagination metadata: plain deeper pages self-canonical and indexable, filtered ones noindex,follow', () => {
  open();
  const plain = blogListMetadata(2);
  assert.equal(plain.alternates?.canonical, 'https://afisha.example.test/blog?page=2');
  assert.deepEqual(plain.robots, { index: true, follow: true });
  const filtered = blogListMetadata(1, 'news');
  assert.equal(filtered.alternates?.canonical, 'https://afisha.example.test/blog?category=news');
  assert.deepEqual(filtered.robots, { index: false, follow: true });
  assert.deepEqual(pageMetadata('T', 'D', '/x', false).robots, { index: false, follow: false });
});

test('Organization, WebSite and BreadcrumbList are absolute and XSS-safe', () => {
  open();
  const site = JSON.parse(siteJsonLd()!);
  assert.deepEqual(site['@graph'].map((n: { '@type': string }) => n['@type']), ['Organization', 'WebSite']);
  assert.equal(site['@graph'][1].url, 'https://afisha.example.test/');
  const raw = breadcrumbJsonLd([{ name: '</script><script>alert(1)</script>', path: '/blog/x' }])!;
  assert.doesNotMatch(raw, /<\/script/i);
  assert.equal(JSON.parse(raw).itemListElement[0].item, 'https://afisha.example.test/blog/x');
  delete process.env.SITE_URL;
  assert.equal(siteJsonLd(), null);
  assert.equal(breadcrumbJsonLd([{ name: 'a', path: '/' }]), null);
});
