import { cp, mkdir, rm, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function backendOrigin(value) {
  try {
    const url = new URL(value || '');
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch { return null; }
}

if (!backendOrigin(process.env.INTERNAL_API_URL)) {
  throw new Error('INTERNAL_API_URL must be a credential-free https origin');
}

const source = resolve(repoRoot, 'frontend/build');
const target = resolve(repoRoot, 'public/public/admin');
await stat(resolve(source, 'index.html'));
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
await cp(source, target, { recursive: true });
console.log('Prepared React Admin at /admin');
