import type { MetadataRoute } from 'next';
import { siteOrigin } from '../domain/safety';

export const dynamic = 'force-dynamic';
export default function robots(): MetadataRoute.Robots {
  const origin = siteOrigin();
  const noindex = process.env.SITE_NOINDEX === '1';
  return origin && !noindex ? { rules: { userAgent: '*', allow: '/' }, sitemap: `${origin}/sitemap.xml` }
    : { rules: { userAgent: '*', disallow: '/' } };
}
