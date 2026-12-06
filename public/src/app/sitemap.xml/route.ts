import { getPublishedArticles, getPublishedEvents } from '../../api/server';
import { blogDate } from '../../domain/blog';
import { indexingAllowed, siteOrigin } from '../../domain/safety';

export const dynamic = 'force-dynamic';
const headers = { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' };
const escapeXml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
/** sitemaps.org limit per file. Static pages come first, so truncation drops the oldest dynamic entries last-listed. */
const MAX_URLS = 50000;

export async function GET() {
  const origin = siteOrigin();
  if (!origin || !indexingAllowed()) return new Response('<error>Sitemap disabled</error>', { status: 503, headers });
  try {
    // url -> lastmod. Events have no reliable modification field, so no lastmod is invented for them.
    const urls = new Map<string, string | undefined>([[`${origin}/`, undefined], [`${origin}/events`, undefined], [`${origin}/blog`, undefined]]);
    let totalPages = 1;
    for (let page = 1; page <= totalPages && urls.size < MAX_URLS; page++) {
      const result = await getPublishedEvents(page, 100);
      if (!Number.isInteger(result.total_pages) || result.total_pages < 0 || result.total_pages > 499 ||
          result.page !== page || (page > 1 && result.total_pages !== totalPages)) throw new Error();
      totalPages = result.total_pages;
      for (const event of result.items) {
        if (event.publication_status === 'published' && Number.isSafeInteger(event.id) && event.id > 0) urls.set(`${origin}/events/${event.id}`, undefined);
      }
    }
    let articlePages = 1;
    for (let page = 1; page <= articlePages && urls.size < MAX_URLS; page++) {
      const result = await getPublishedArticles(page, 50);
      if (!Number.isInteger(result.total_pages) || result.total_pages < 0 || result.total_pages > 499 || result.page !== page) throw new Error();
      articlePages = result.total_pages;
      for (const article of result.items) {
        if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article.slug)) urls.set(`${origin}/blog/${article.slug}`, blogDate(article.updated_at || article.published_at)?.iso);
      }
    }
    const xml = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      [...urls].slice(0, MAX_URLS).map(([url, lastmod]) => `<url><loc>${escapeXml(url)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`).join('') + '</urlset>';
    return new Response(xml, { headers });
  } catch { return new Response('<error>Temporarily unavailable</error>', { status: 503, headers }); }
}
