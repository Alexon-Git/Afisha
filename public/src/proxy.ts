import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { robotsTagHeader } from './domain/safety.ts';

/**
 * Runtime X-Robots-Tag. vercel.json headers are static and cannot depend on environment variables,
 * so the header is decided here from the same policy as meta robots, robots.txt and sitemap.
 * Fails closed: any environment that is not an explicit public production gets noindex,
 * and service paths (/admin, /api, /health) get noindex even in production.
 */
export function proxy(request: NextRequest) {
  const response = NextResponse.next();
  const value = robotsTagHeader(request.nextUrl.pathname);
  if (value) response.headers.set('X-Robots-Tag', value);
  return response;
}

export const config = { matcher: ['/((?!_next/static|_next/image).*)'] };
