import asyncio

import httpx
import pytest

from app.parsers import safe_http
from app.parsers.safe_http import UnsafeRequest, guarded_client


def run(handler, url):
    async def go():
        async with guarded_client('https://example.test', follow_redirects=True,
                                  transport=httpx.MockTransport(handler)) as client:
            return await client.get(url)
    return asyncio.run(go())


def ok(request):
    return httpx.Response(200, text='ok')


def test_same_host_and_www_allowed():
    assert run(ok, 'https://example.test/a').status_code == 200
    assert run(ok, 'https://www.example.test/a').status_code == 200


@pytest.mark.parametrize('url', ['https://evil.test/x', 'http://127.0.0.1/x', 'http://169.254.169.254/'])
def test_foreign_and_internal_hosts_refused(url):
    with pytest.raises(UnsafeRequest):
        run(ok, url)


def test_redirect_to_other_host_refused():
    def handler(request):
        if request.url.host == 'example.test':
            return httpx.Response(302, headers={'location': 'http://127.0.0.1/admin'})
        return httpx.Response(200)
    with pytest.raises(UnsafeRequest):
        run(handler, 'https://example.test/a')


def test_oversized_response_refused():
    big = lambda r: httpx.Response(200, headers={'content-length': str(safe_http.MAX_BYTES + 1)}, content=b'x')
    with pytest.raises(UnsafeRequest):
        run(big, 'https://example.test/a')


def chunked(total, step=500_000):
    async def body():
        for _ in range(total // step):
            yield b'x' * step
    return body()


def test_chunked_response_without_content_length_is_cut_off():
    handler = lambda r: httpx.Response(200, content=chunked(safe_http.MAX_BYTES + 1_000_000))
    with pytest.raises(UnsafeRequest):
        run(handler, 'https://example.test/a')


def test_understated_content_length_does_not_bypass_limit():
    handler = lambda r: httpx.Response(200, headers={'content-length': '10'},
                                       content=chunked(safe_http.MAX_BYTES + 1_000_000))
    with pytest.raises(Exception):
        run(handler, 'https://example.test/a')


def test_gzip_bomb_is_limited_by_decoded_size():
    import gzip
    packed = gzip.compress(b'\0' * (safe_http.MAX_BYTES + 1_000_000))
    handler = lambda r: httpx.Response(200, headers={'content-encoding': 'gzip'}, content=packed)
    assert len(packed) < safe_http.MAX_BYTES
    with pytest.raises(UnsafeRequest):
        run(handler, 'https://example.test/a')


def test_chunked_response_within_limit_is_readable():
    handler = lambda r: httpx.Response(200, content=chunked(1_000_000))
    assert len(run(handler, 'https://example.test/a').content) == 1_000_000


def test_redirect_body_is_limited_too():
    def handler(request):
        if request.url.path == '/a':
            return httpx.Response(302, headers={'location': 'https://example.test/b'})
        return httpx.Response(200, content=chunked(safe_http.MAX_BYTES + 1_000_000))
    with pytest.raises(UnsafeRequest):
        run(handler, 'https://example.test/a')
