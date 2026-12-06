import asyncio

import httpx
import pytest

from app.parsers.wize import WizeParser

INDEX = '<a href="/event/one">x</a><a href="/event/two">y</a>'
PAGE = ('<html><head><meta property="og:title" content="Бизнес-форум">'
        '<script type="application/ld+json">{broken</script></head><body></body></html>')


def patch_client(monkeypatch, handler):
    original = httpx.AsyncClient
    monkeypatch.setattr('app.parsers.wize.httpx.AsyncClient',
                        lambda **kw: original(transport=httpx.MockTransport(handler), **kw))


def test_unavailable_source_raises_instead_of_empty_success(monkeypatch):
    patch_client(monkeypatch, lambda request: httpx.Response(503))
    with pytest.raises(httpx.HTTPStatusError):
        asyncio.run(WizeParser().fetch_events())


def test_bad_json_ld_and_one_failed_page_do_not_lose_other_events(monkeypatch):
    def handle(request):
        if request.url.path == '/':
            return httpx.Response(200, text=INDEX)
        if request.url.path == '/event/one':
            return httpx.Response(500)
        return httpx.Response(200, text=PAGE)

    patch_client(monkeypatch, handle)
    events = asyncio.run(WizeParser().fetch_events())
    assert [e.title for e in events] == ['Бизнес-форум']
    assert events[0].category == 'forums'
    assert events[0].start_at is None
