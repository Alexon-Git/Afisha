import asyncio
from datetime import datetime, timedelta, timezone

from app.parsers.base import ParsedEvent
from app.services.event_import_service import EventImportService

START = datetime(2099, 3, 10, 10, 0, tzinfo=timezone(timedelta(hours=7)))


def parsed(title, start=START, url='https://t.test/x'):
    return ParsedEvent('S', url, title, None, start, None, None, None, None, None, None, url)


def setup(db, title):
    service = EventImportService(db)
    created, skipped = asyncio.run(service.create_events_with_report(
        [{'title': title, 'start_at': START.isoformat(), 'event_url': 'https://t.test/seed', 'source_url': 'https://t.test/seed'}], 1))
    assert len(created) == 1 and skipped == []
    return service


def dup(service, event):
    return asyncio.run(service._is_duplicate(event))


def test_punctuation_difference_is_still_duplicate(event_sessions):
    with event_sessions() as db:
        service = setup(db, 'Форум: итоги года')
        assert dup(service, parsed('форум итоги года', url='https://t.test/a'))


def test_short_title_does_not_swallow_longer_event(event_sessions):
    with event_sessions() as db:
        service = setup(db, 'Форум предпринимателей')
        assert not dup(service, parsed('Форум', url='https://t.test/b'))


def test_same_title_far_apart_in_time_is_not_duplicate(event_sessions):
    with event_sessions() as db:
        service = setup(db, 'Еженедельная встреча')
        assert not dup(service, parsed('Еженедельная встреча', START + timedelta(days=7), 'https://t.test/c'))


def test_naive_start_is_never_guessed(event_sessions):
    with event_sessions() as db:
        service = setup(db, 'Лекция')
        assert not dup(service, parsed('Лекция', START.replace(tzinfo=None), 'https://t.test/d'))
