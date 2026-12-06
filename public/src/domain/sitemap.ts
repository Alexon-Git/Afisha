/** Pure sitemap building blocks: limits, naming, XML rendering. No I/O, so boundaries are unit-testable. */
export const MAX_URLS = 50_000;
export const MAX_BYTES = 50 * 1024 * 1024;
export const EVENT_PAGE = 100;
export const ARTICLE_PAGE = 50;
/**
 * URLs per file: a whole number of API pages and far below both sitemap limits.
 * One events file costs at most EVENTS_PER_FILE / EVENT_PAGE = 100 API requests, one articles file 200.
 */
export const EVENTS_PER_FILE = 10_000;
export const ARTICLES_PER_FILE = 10_000;

export interface Entry { loc: string; lastmod?: string }
export type SitemapName = { kind: 'static' } | { kind: 'events' | 'articles'; n: number };

export const escapeXml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export const fileCount = (total: number, perFile: number) => (total > 0 ? Math.ceil(total / perFile) : 0);

export function parseSitemapName(value: string): SitemapName | null {
  if (value === 'static.xml') return { kind: 'static' };
  const match = /^(events|articles)-([1-9]\d{0,3})\.xml$/.exec(value);
  return match ? { kind: match[1] as 'events' | 'articles', n: Number(match[2]) } : null;
}

export const fileName = (name: SitemapName) => (name.kind === 'static' ? 'static.xml' : `${name.kind}-${name.n}.xml`);

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>';
const bytes = (xml: string) => new TextEncoder().encode(xml).length;

/** Deduplicates by loc (first wins) and refuses, rather than truncates, when a limit would be exceeded. */
export function renderUrlset(entries: Entry[], limits = { maxUrls: MAX_URLS, maxBytes: MAX_BYTES }): string {
  const seen = new Set<string>();
  const rows: string[] = [];
  for (const entry of entries) {
    if (seen.has(entry.loc)) continue;
    seen.add(entry.loc);
    rows.push(`<url><loc>${escapeXml(entry.loc)}</loc>${entry.lastmod ? `<lastmod>${escapeXml(entry.lastmod)}</lastmod>` : ''}</url>`);
  }
  if (rows.length > limits.maxUrls) throw new Error(`sitemap exceeds ${limits.maxUrls} URLs`);
  const xml = `${HEAD}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rows.join('')}</urlset>`;
  if (bytes(xml) > limits.maxBytes) throw new Error(`sitemap exceeds ${limits.maxBytes} bytes`);
  return xml;
}

export function renderIndex(locs: string[]): string {
  const unique = [...new Set(locs)];
  if (unique.length > MAX_URLS) throw new Error('sitemap index too large');
  return `${HEAD}<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${unique.map(loc => `<sitemap><loc>${escapeXml(loc)}</loc></sitemap>`).join('')}</sitemapindex>`;
}
