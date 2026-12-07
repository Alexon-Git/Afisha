import asyncio
from unittest.mock import AsyncMock

from app.parsers.base import ParsedEvent
from app.services.event_import_service import EventImportService


def ev(url, title):
    return ParsedEvent('S', url, title, None, None, None, None, None, None, None, None, url,
                       event_date='2099-01-10')


def parser(url, result):
    p = type('P', (), {'source_name': url, 'source_url': url})()
    p.fetch_events = AsyncMock(side_effect=result) if isinstance(result, Exception) \
        else AsyncMock(return_value=result)
    return p


def test_failed_source_is_reported_and_others_survive(event_sessions):
    with event_sessions() as db:
        service = EventImportService(db)
        service.parsers = [parser('https://bad.test', RuntimeError('boom')),
                           parser('https://ok.test', [ev('https://ok.test/1', 'Конференция'),
                                                      ev('https://ok.test/2', 'Встреча')])]
        events = asyncio.run(service.fetch_new_events())
    assert [e['category'] for e in events] == ['conferences', None]
    bad, ok = service.source_reports
    assert bad['error'].startswith('RuntimeError') and bad['found'] == 0
    assert ok['error'] is None and ok['found'] == 2 and ok['without_category'] == 1


def test_duplicates_counted_in_report(event_sessions):
    with event_sessions() as db:
        service = EventImportService(db)
        service.parsers = [parser('https://ok.test', [ev('https://ok.test/1', 'Встреча'),
                                                      ev('https://ok.test/1?utm_source=x', 'Встреча')])]
        asyncio.run(service.create_events_from_import([ev('https://ok.test/1', 'Встреча').to_dict()], 1))
        events = asyncio.run(service.fetch_new_events())
    assert events == [] and service.source_reports[0]['duplicates'] == 2
