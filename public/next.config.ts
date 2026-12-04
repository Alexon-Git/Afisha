import type { NextConfig } from 'next';

function backendOrigin(value: string | undefined): string | null {
  try {
    const url = new URL(value || '');
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch { return null; }
}

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // Keep trailing slashes so /api/categories/ reaches FastAPI as-is (no 308 -> backend http redirect).
  skipTrailingSlashRedirect: true,
  // Resolve metadata/notFound before sending headers, preserving real HTTP 404.
  htmlLimitedBots: /.*/,
  async rewrites() {
    const backend = backendOrigin(process.env.INTERNAL_API_URL);
    return {
      beforeFiles: backend ? [
        // Trailing-slash rule first: ':path*' drops the slash, which makes FastAPI answer 307 -> http://.
        { source: '/api/:path*/', destination: `${backend}/:path*/` },
        { source: '/api/:path*', destination: `${backend}/:path*` },
        { source: '/static/uploads/:path*', destination: `${backend}/static/uploads/:path*` },
      ] : [],
      afterFiles: [],
      fallback: [{ source: '/admin/:path*', destination: '/admin/index.html' }],
    };
  },
};

export default config;
