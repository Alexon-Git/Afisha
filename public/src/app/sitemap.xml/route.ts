import { getPublishedArticles, getPublishedEvents } from '../../api/server';
import { indexingAllowed, siteOrigin } from '../../domain/safety';

export const dynamic = 'force-dynamic';
const headers = { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' };
const escapeXml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export async function GET() {
  const origin = siteOrigin();
  if (!origin || !indexingAllowed()) return new Response('<error>Sitemap disabled</error>', { status: 503, headers });
  try {
    const urls = new Set([`${origin}/`, `${origin}/events`, `${origin}/blog`]);
    let totalPages = 1;
    for (let page = 1; page <= totalPages; page++) {
      const result = await getPublishedEvents(page, 100);
      if (!Number.isInteger(result.total_pages) || result.total_pages < 0 || result.total_pages > 499 ||
          result.page !== page || (page > 1 && result.total_pages !== totalPages)) throw new Error();
      totalPages = result.total_pages;
      for (const event of result.items) {
        if (event.publication_status === 'published' && Number.isSafeInteger(event.id) && event.id > 0) urls.add(`${origin}/events/${event.id}`);
      }
    }
    let articlePages = 1;
    for (let page = 1; page <= articlePages; page++) {
      const result = await getPublishedArticles(page, 50);
      if (!Number.isInteger(result.total_pages) || result.total_pages < 0 || result.total_pages > 499 || result.page !== page) throw new Error();
      articlePages = result.total_pages;
      for (const article of result.items) if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article.slug)) urls.add(`${origin}/blog/${article.slug}`);
    }
    const xml = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      [...urls].map(url => `<url><loc>${escapeXml(url)}</loc></url>`).join('') + '</urlset>';
    return new Response(xml, { headers });
  } catch { return new Response('<error>Temporarily unavailable</error>', { status: 503, headers }); }
}
