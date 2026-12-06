"""httpx client guard for the legacy list parsers (wize, bizafisha).

Every request, including each redirect hop, must stay on the source's own host over
http(s); oversized responses are refused by declared Content-Length and by the bytes actually streamed.
"""
from urllib.parse import urlsplit

import httpx

MAX_BYTES = 2_000_000
MAX_REDIRECTS = 3


class UnsafeRequest(Exception):
    pass


def _host(value: str) -> str:
    host = (urlsplit(value).hostname or '').lower()
    return host[4:] if host.startswith('www.') else host


def guarded_client(source_url: str, **kwargs) -> httpx.AsyncClient:
    allowed = _host(source_url)

    async def check_request(request: httpx.Request) -> None:
        if request.url.scheme not in ('http', 'https') or _host(str(request.url)) != allowed:
            raise UnsafeRequest(f'host not allowed: {request.url.host}')

    async def check_response(response: httpx.Response) -> None:
        length = response.headers.get('content-length', '')
        if length.isdigit() and int(length) > MAX_BYTES:
            raise UnsafeRequest('response too large')
        # Content-Length may be absent (chunked) or lie, and gzip can expand: count the
        # decoded bytes actually received and stop as soon as the limit is crossed.
        chunks, size = [], 0
        async for chunk in response.aiter_bytes():
            size += len(chunk)
            if size > MAX_BYTES:
                raise UnsafeRequest('response too large')
            chunks.append(chunk)
        response._content = b''.join(chunks)  # already consumed; let httpx reuse it

    hooks = {'request': [check_request], 'response': [check_response]}
    return httpx.AsyncClient(event_hooks=hooks, max_redirects=MAX_REDIRECTS, **kwargs)
