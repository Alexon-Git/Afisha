import test from 'node:test';
import assert from 'node:assert/strict';
import { eventJsonLd } from '../src/domain/seo.ts';
import { eventPeriod } from '../src/domain/dates.ts';
import type { Event } from '../src/api/types.ts';

const saved = { ...process.env };
test.afterEach(() => { process.env = { ...saved }; });

// 2099-01-10 00:00 Novosibirsk (+07:00) is 2099-01-09T17:00:00Z.
const event = { id: 9, title: 'Форум', description: null, datetime: '2099-01-09T17:00:00Z', end_at: '2099-01-09T19:00:00Z',
  time_specified: false, location: 'Новосибирск', image_url: null, price_kind: 'unknown', price_amount: null, currency: null,
  category: null, organizer: null, event_url: null, publication_status: 'published', event_status: 'scheduled' } as unknown as Event;

test('date-only event shows the Novosibirsk calendar day without an invented time', () => {
  const period = eventPeriod(event.datetime, event.end_at, false)!;
  assert.equal(period.label, period.date);
  assert.match(period.date, /^10 января 2099/);
  assert.doesNotMatch(period.label, /\d{2}:\d{2}/);
});

test('date-only event JSON-LD has a plain date and no end time', () => {
  Object.assign(process.env, { SITE_URL: 'https://afisha.example.test', SITE_INDEXING: 'production' });
  delete process.env.SITE_NOINDEX; delete process.env.VERCEL_ENV;
  const ld = JSON.parse(eventJsonLd(event)!);
  assert.equal(ld.startDate, '2099-01-10');
  assert.equal(ld.endDate, undefined);
  const timed = JSON.parse(eventJsonLd({ ...event, time_specified: true } as Event)!);
  assert.match(timed.startDate, /^2099-01-10T00:00:00\+07:00$/);
});
