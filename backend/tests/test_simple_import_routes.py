import asyncio
from unittest.mock import AsyncMock

from app.main import app
from app.services.event_import_service import EventImportService


def test_import_source_routes_are_distinct():
    paths = [route.path for route in app.routes if 'GET' in getattr(route, 'methods', set())]
    assert paths.count('/admin/import/sources') == 1
    assert paths.count('/admin/import/simple/sources') == 1


def test_simple_import_actions_have_dedicated_paths():
    paths = [route.path for route in app.routes if 'POST' in getattr(route, 'methods', set())]
    assert '/admin/import/simple/fetch' in paths
    assert '/admin/import/simple/create' in paths


def test_fetch_uses_only_selected_sources(event_api, monkeypatch):
    calls = []

    async def sources(self):
        return [{'name': 'One', 'url': 'https://one.test'}, {'name': 'Two', 'url': 'https://two.test'}]

    async def fetch(self, source_urls=None):
        calls.append(source_urls)
        return []

    monkeypatch.setattr(EventImportService, 'get_sources', sources)
    monkeypatch.setattr(EventImportService, 'fetch_new_events', fetch)
    assert event_api.post('/admin/import/simple/fetch', json={'source_urls': ['https://two.test']}).status_code == 200
    assert calls == [['https://two.test']]
    assert event_api.post('/admin/import/simple/fetch', json={'source_urls': []}).status_code == 422
    assert event_api.post('/admin/import/simple/fetch', json={'source_urls': ['https://other.test']}).status_code == 422
    assert calls == [['https://two.test']]


def test_service_skips_unselected_parser():
    service = EventImportService(None)
    one = type('Parser', (), {'source_url': 'https://one.test', 'fetch_events': AsyncMock(return_value=[])})()
    two = type('Parser', (), {'source_url': 'https://two.test', 'fetch_events': AsyncMock(return_value=[])})()
    service.parsers = [one, two]
    assert asyncio.run(service.fetch_new_events(['https://two.test'])) == []
    one.fetch_events.assert_not_awaited()
    two.fetch_events.assert_awaited_once()
