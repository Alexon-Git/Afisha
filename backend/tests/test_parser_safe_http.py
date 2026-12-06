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
