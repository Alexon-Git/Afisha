export function externalUrl(value: string | null | undefined): string | null {
  if (!value || !/^https?:\/\//.test(value) || /[\s\\\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

export function imagePath(value: string | null): string | null {
  if (!value || /[\u0000-\u0020\u007f\\]/.test(value)) return null;
  // Query/fragment variants refer to the same local file. Never forward their
  // contents or decode the physical path when constructing an image URL.
  const path = value.split(/[?#]/, 1)[0];
  return /^\/static\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(path) ? path : null;
}

export function siteOrigin(value = process.env.SITE_URL): string | null {
  const safe = externalUrl(value);
  if (!safe || !value) return null;
  const url = new URL(safe);
  if (url.pathname !== '/' || url.search || url.hash) return null;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (local) return process.env.ALLOW_LOCAL_SITE_URL === '1' ? url.origin : null;
  if (url.protocol !== 'https:' || !url.hostname.includes('.') || url.hostname.endsWith('.invalid')) return null;
  return url.origin;
}

/**
 * Single source of truth for indexing. Only a deployment that explicitly opts in with
 * SITE_INDEXING=production, has a valid HTTPS SITE_URL, is not marked SITE_NOINDEX=1 and (on Vercel)
 * runs in the production environment may be indexed. Everything else fails closed.
 */
export function indexingAllowed(): boolean {
  if (!siteOrigin()) return false;
  if (process.env.SITE_NOINDEX === '1') return false;
  if (process.env.SITE_INDEXING !== 'production') return false;
  const vercel = process.env.VERCEL_ENV;
  return vercel === undefined || vercel === 'production';
}

/** robots.txt rules: crawl allowed only when indexing is explicitly allowed; otherwise disallow everything. */
export function robotsRules(): { rules: { userAgent: string; allow?: string; disallow?: string }; sitemap?: string } {
  const origin = siteOrigin();
  return origin && indexingAllowed()
    ? { rules: { userAgent: '*', allow: '/' }, sitemap: `${origin}/sitemap.xml` }
    : { rules: { userAgent: '*', disallow: '/' } };
}

export const NOINDEX_HEADER = 'noindex, nofollow, noarchive';

/** Service surfaces (admin SPA, API proxy, health) are never indexable, even in public production. */
export function isServicePath(pathname: string): boolean {
  return /^\/(admin|api|health)(\/|$)/.test(pathname);
}

/**
 * Value for the runtime X-Robots-Tag response header, or null when indexing is allowed for this path.
 * Service paths always get noindex. They are deliberately not Disallowed in robots.txt, so crawlers can read it.
 */
export function robotsTagHeader(pathname = '/'): string | null {
  return indexingAllowed() && !isServicePath(pathname) ? null : NOINDEX_HEADER;
}
