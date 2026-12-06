import { buildFile, cached, sitemapClosed, sitemapNotFound, sitemapReply } from '../../../domain/sitemapData';
import { parseSitemapName } from '../../../domain/sitemap';
import { indexingAllowed, siteOrigin } from '../../../domain/safety';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const origin = siteOrigin();
  if (!origin || !indexingAllowed()) return sitemapClosed();
  const file = (await params).file;
  const name = parseSitemapName(file);
  if (!name) return sitemapNotFound();
  return sitemapReply(() => cached(`${origin}/sitemaps/${file}`, () => buildFile(origin, name)));
}
