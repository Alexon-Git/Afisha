import { getCategories, getPublishedArticles, getPublishedEvents } from '../api/server.ts';
import { availableLandings, landingIndexable } from './landing.ts';
import { blogDate } from './blog.ts';
import {
  ARTICLES_PER_FILE, ARTICLE_PAGE, EVENTS_PER_FILE, EVENT_PAGE, fileCount, fileName, renderIndex, renderUrlset,
  type Entry, type SitemapName,
} from './sitemap.ts';

/** Any failure to build a complete, consistent sitemap. Callers answer 503; a partial file is never returned. */
export class SitemapUnavailable extends Error {}

const CONCURRENCY = 5;
const number = (value: string | undefined, fallback: number) => {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

interface Paged<T> { items: T[]; page: number; limit: number; total_items: number; total_pages: number }

/** Strict contract check: a short or shifted page means the catalog changed under us, so fail instead of guessing. */
function checked<T>(result: Paged<T>, page: number, limit: number, head?: Paged<T>): Paged<T> {
  const ok = result && Array.isArray(result.items) && result.page === page && result.limit === limit &&
    Number.isInteger(result.total_items) && result.total_items >= 0 &&
    Number.isInteger(result.total_pages) && result.total_pages === Math.ceil(result.total_items / limit) &&
    (!head || (result.total_items === head.total_items && result.total_pages === head.total_pages));
  if (!ok) throw new SitemapUnavailable('inconsistent API page');
  const expected = page < result.total_pages ? limit : page === result.total_pages ? result.total_items - (page - 1) * limit : 0;
  if (result.items.length !== expected) throw new SitemapUnavailable('unexpected page size');
  return result;
}

/** Items of one sitemap file, or null when the file does not exist. Requests: 1 + (pages in file - 1), at most CONCURRENCY at a time. */
async function collect<T>(fetchPage: (page: number) => Promise<Paged<T>>, pageSize: number, perFile: number, file: number, deadline: number): Promise<T[] | null> {
  const perFilePages = perFile / pageSize;
  const first = (file - 1) * perFilePages + 1;
  const head = checked(await fetchPage(first), first, pageSize);
  if (head.total_pages < first) return null;
  const last = Math.min(head.total_pages, first + perFilePages - 1);
  const items = [...head.items];
  const rest: number[] = [];
  for (let page = first + 1; page <= last; page++) rest.push(page);
  for (let i = 0; i < rest.length; i += CONCURRENCY) {
    if (Date.now() >= deadline) throw new SitemapUnavailable('time budget exceeded');
    const batch = await Promise.all(rest.slice(i, i + CONCURRENCY).map(page => fetchPage(page).then(result => checked(result, page, pageSize, head))));
    for (const result of batch) items.push(...result.items);
  }
  if (Date.now() >= deadline) throw new SitemapUnavailable('time budget exceeded');
  return items;
}

/** Thematic landings: only active categories whose page is ready to be indexed. No invented lastmod. API errors propagate (503), never a partial list. */
async function landingEntries(origin: string): Promise<Entry[]> {
  const entries: Entry[] = [];
  for (const landing of availableLandings(await getCategories())) {
    const total = checked(await getPublishedEvents(1, 1, { category: landing.categorySlug }), 1, 1).total_items;
    if (landingIndexable(total)) entries.push({ loc: `${origin}/events/${landing.path}` });
  }
  return entries;
}

export async function buildFile(origin: string, name: SitemapName): Promise<string | null> {
  if (name.kind === 'static') return renderUrlset([{ loc: `${origin}/` }, { loc: `${origin}/events` }, { loc: `${origin}/blog` }, ...await landingEntries(origin)]);
  const deadline = Date.now() + number(process.env.SITEMAP_BUDGET_MS, 8000);
  if (name.kind === 'events') {
    const events = await collect(page => getPublishedEvents(page, EVENT_PAGE), EVENT_PAGE, EVENTS_PER_FILE, name.n, deadline);
    if (!events) return null;
    // Events carry no reliable modification time (verified_at is an editorial check), so no lastmod is invented.
    return renderUrlset(events.filter(event => event.publication_status === 'published' && Number.isSafeInteger(event.id) && event.id > 0)
      .map(event => ({ loc: `${origin}/events/${event.id}` })));
  }
  const articles = await collect(page => getPublishedArticles(page, ARTICLE_PAGE), ARTICLE_PAGE, ARTICLES_PER_FILE, name.n, deadline);
  if (!articles) return null;
  const entries: Entry[] = [];
  for (const article of articles) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article.slug)) continue;
    entries.push({ loc: `${origin}/blog/${article.slug}`, lastmod: blogDate(article.updated_at || article.published_at)?.iso });
  }
  return renderUrlset(entries);
}

/** Index: 2 API requests (limit=1, only totals) regardless of catalog size. */
export async function buildIndex(origin: string): Promise<string> {
  const [events, articles] = await Promise.all([getPublishedEvents(1, 1), getPublishedArticles(1, 1)]);
  const eventTotal = checked(events, 1, 1).total_items;
  const articleTotal = checked(articles, 1, 1).total_items;
  const names: SitemapName[] = [{ kind: 'static' },
    ...Array.from({ length: fileCount(eventTotal, EVENTS_PER_FILE) }, (_, i) => ({ kind: 'events' as const, n: i + 1 })),
    ...Array.from({ length: fileCount(articleTotal, ARTICLES_PER_FILE) }, (_, i) => ({ kind: 'articles' as const, n: i + 1 }))];
  return renderIndex(names.map(name => `${origin}/sitemaps/${fileName(name)}`));
}

interface Flight { promise: Promise<string | null>; done: boolean; at: number }
const flights = new Map<string, Flight>();
export const resetSitemapCache = () => flights.clear();

/**
 * Per-instance single-flight plus a short memo: concurrent requests share one build, a finished build is reused for
 * SITEMAP_MEMO_TTL_MS. Failures and 404s are never memoized. Serverless instances do not share memory, so this only
 * bounds work per instance; cross-instance reuse comes from the CDN Cache-Control below.
 */
export function cached(key: string, run: () => Promise<string | null>): Promise<string | null> {
  const ttl = number(process.env.SITEMAP_MEMO_TTL_MS, 30_000);
  const hit = flights.get(key);
  if (hit && (!hit.done || Date.now() - hit.at < ttl)) return hit.promise;
  const flight: Flight = { done: false, at: 0, promise: Promise.resolve(null) };
  flight.promise = run().then(
    value => { if (value === null) flights.delete(key); else { flight.done = true; flight.at = Date.now(); } return value; },
    error => { if (flights.get(key) === flight) flights.delete(key); throw error; });
  flights.delete(key);
  flights.set(key, flight);
  while (flights.size > 64) flights.delete(flights.keys().next().value as string);
  return flight.promise;
}

const XML = 'application/xml; charset=utf-8';
/** CDN-cached 10 min, then served stale for up to 1 h while revalidating; the browser never caches. */
const OK = { 'Content-Type': XML, 'Cache-Control': 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600' };
const NO_STORE = { 'Content-Type': XML, 'Cache-Control': 'no-store' };

export const sitemapClosed = () => new Response('<error>Sitemap disabled</error>', { status: 503, headers: NO_STORE });
export const sitemapNotFound = () => new Response('<error>Not found</error>', { status: 404, headers: NO_STORE });

export async function sitemapReply(run: () => Promise<string | null>): Promise<Response> {
  try {
    const xml = await run();
    return xml === null ? sitemapNotFound() : new Response(xml, { headers: OK });
  } catch {
    return new Response('<error>Temporarily unavailable</error>', { status: 503, headers: { ...NO_STORE, 'Retry-After': '60' } });
  }
}
