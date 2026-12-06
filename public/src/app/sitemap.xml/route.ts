import { buildIndex, cached, sitemapClosed, sitemapReply } from '../../domain/sitemapData';
import { indexingAllowed, siteOrigin } from '../../domain/safety';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** Sitemap index: static pages, then events and articles split into files of at most 10 000 URLs. */
export async function GET() {
  const origin = siteOrigin();
  if (!origin || !indexingAllowed()) return sitemapClosed();
  return sitemapReply(() => cached(`${origin}/sitemap.xml`, () => buildIndex(origin)));
}
