import asyncio
from datetime import timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select

from app.models.event import Event
from app.services.event_import_service import EventImportService

NSK = ZoneInfo('Asia/Novosibirsk')
SKIP_KEYS = {'index', 'title', 'source_url', 'event_url', 'code', 'reason'}


def card(url, title='Деловой форум', **extra):
    data = {'title': title, 'event_url': url, 'source_url': url}
    data.update(extra)
    return data


def report(db, cards):
    return asyncio.run(EventImportService(db).create_events_with_report(cards, 1))


def local(event):
    value = event.datetime
    return (value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value).astimezone(NSK)


def test_date_only_keeps_novosibirsk_calendar_day_without_invented_time(event_sessions):
    with event_sessions() as db:
        created, skipped = report(db, [card('https://s.test/d1', event_date='2099-01-10')])
        assert len(created) == 1 and skipped == []
        event = db.scalar(select(Event).where(Event.source == 'https://s.test/d1'))
        assert event.time_specified is False
        assert local(event).date().isoformat() == '2099-01-10'
        assert (local(event).hour, local(event).minute) == (0, 0)


def test_explicit_start_marks_time_specified(event_sessions):
    with event_sessions() as db:
        created, _ = report(db, [card('https://s.test/d2', start_at='2099-01-10T10:30:00+07:00')])
        assert created[0].time_specified is True


def test_end_at_is_stored_and_validated(event_sessions):
    with event_sessions() as db:
        created, skipped = report(db, [
            card('https://s.test/e1', 'Ок', start_at='2099-02-10T10:00:00+07:00', end_at='2099-02-10T12:00:00+07:00'),
            card('https://s.test/e2', 'Раньше', start_at='2099-03-10T10:00:00+07:00', end_at='2099-03-10T09:00:00+07:00'),
            card('https://s.test/e3', 'Без пояса', start_at='2099-04-10T10:00:00+07:00', end_at='2099-04-10T12:00:00'),
        ])
        assert len(created) == 1 and created[0].end_at is not None
        assert [s['code'] for s in skipped] == ['end_before_start', 'end_at_no_timezone']


def test_skipped_contract_for_bad_data(event_sessions):
    with event_sessions() as db:
        created, skipped = report(db, [
            card('https://s.test/b1', 'Плохая дата', event_date='не дата'),
            card('https://s.test/b2', 'Без даты'),
            card('https://s.test/b3', ''),
            card('https://s.test/b4', 'Без пояса', start_at='2099-05-10T10:00:00'),
        ])
        assert created == []
        assert [s['code'] for s in skipped] == [
            'invalid_event_date', 'missing_start_at', 'missing_title', 'start_at_no_timezone']
        assert [s['index'] for s in skipped] == [0, 1, 2, 3]
        assert all(set(s) == SKIP_KEYS and s['reason'] for s in skipped)


def test_url_dedup_both_directions(event_sessions):
    with event_sessions() as db:
        created, _ = report(db, [
            card('https://s.test/ev1/?utm_source=x#top', 'Первое', event_date='2099-06-01'),
            card('https://s.test/ev2', 'Второе', event_date='2099-07-01'),
        ])
        assert [e.source for e in created] == ['https://s.test/ev1/?utm_source=x#top', 'https://s.test/ev2']
        created, skipped = report(db, [
            card('https://s.test/ev1', 'Другое имя', event_date='2099-08-01'),
            card('https://s.test/ev2?utm_medium=y', 'Ещё имя', event_date='2099-09-01'),
        ])
        assert created == []
        assert [s['code'] for s in skipped] == ['duplicate_source', 'duplicate_source']
        assert all(s['index'] in (0, 1) for s in skipped)
