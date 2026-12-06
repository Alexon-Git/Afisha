import asyncio
from datetime import datetime, timezone

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.database import Base
from app.models import Event, Organizer
from app.services.event_import_service import EventImportService


def card(n, **extra):
    url = f'https://source.test/e/{n}'
    data = {'source_name': 'Test', 'source_url': url, 'event_url': url,
            'title': f'Событие {n}', 'start_at': '2026-12-08T10:00:00+07:00'}
    data.update(extra)
    return data


@pytest.fixture
def db():
    engine = create_engine('sqlite:///:memory:')
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


def run(db, cards):
    return asyncio.run(EventImportService(db).create_events_with_report(cards, user_id=1))


@pytest.mark.parametrize('raw, hour', [
    ('2026-12-08T10:00:00+07:00', 3),   # Novosibirsk local time
    ('2026-12-08T03:00:00+00:00', 3),   # UTC
    ('2026-12-08T03:00:00Z', 3),
    ('2026-12-08T10:00:00+03:00', 7),   # explicit foreign offset
])
def test_explicit_offsets_become_exact_utc_instants(db, raw, hour):
    created, skipped = run(db, [card(1, start_at=raw)])
    assert skipped == [] and len(created) == 1
    stored = db.scalar(select(Event))
    assert stored.datetime == datetime.fromisoformat(raw.replace('Z', '+00:00'))
    assert stored.datetime.hour == hour


def test_no_double_conversion_on_resubmit_of_stored_value(db):
    created, _ = run(db, [card(1)])
    stored = db.scalar(select(Event)).datetime
    # Feeding the stored UTC instant back must keep the same instant.
    again, skipped = run(db, [card(2, title='Другое', start_at=stored.isoformat())])
    assert skipped == [] and again[0].datetime == stored


@pytest.mark.parametrize('field, value, code', [
    ('start_at', 'вчера вечером', 'invalid_start_at'),
    ('start_at', '2026-12-08T10:00:00', 'start_at_no_timezone'),
    ('start_at', None, 'missing_start_at'),
    ('end_at', 'не дата', 'invalid_end_at'),
    ('end_at', '2026-12-08T12:00:00', 'end_at_no_timezone'),
    ('end_at', '2026-12-08T09:00:00+07:00', 'end_before_start'),
])
def test_bad_card_is_reported_with_reason_and_creates_nothing(db, field, value, code):
    created, skipped = run(db, [card(1, organizer_name='Новый организатор', **{field: value})])
    assert created == []
    assert [item['code'] for item in skipped] == [code]
    assert skipped[0]['reason'] and skipped[0]['index'] == 0
    assert skipped[0]['event_url'] == 'https://source.test/e/1'
    assert db.scalar(select(Event)) is None
    assert db.scalar(select(Organizer)) is None  # no organizer left behind


def test_mixed_batch_keeps_good_cards(db):
    cards = [card(1), card(2, start_at='2026-12-08T10:00:00'), card(3, organizer_name='Орг'),
             card(4, end_at='мусор'), card(5, title=''), card(1)]
    created, skipped = run(db, cards)
    assert [e.title for e in created] == ['Событие 1', 'Событие 3']
    assert {(s['index'], s['code']) for s in skipped} == {
        (1, 'start_at_no_timezone'), (3, 'invalid_end_at'), (4, 'missing_title'), (5, 'duplicate_in_batch')}
    assert len(db.scalars(select(Event)).all()) == 2


def test_route_returns_old_fields_and_reasons(event_api):
    body = {'events': [card(1), card(2, start_at='2026-12-08T10:00:00')]}
    response = event_api.post('/admin/import/simple/create', json=body)
    assert response.status_code == 200
    data = response.json()
    # Backward compatible fields are unchanged.
    assert data['success'] is True and data['created_count'] == 1
    assert data['created_source_urls'] == ['https://source.test/e/1']
    assert data['skipped_count'] == 1 and len(data['event_ids']) == 1
    # New explanatory field.
    assert data['skipped'][0]['code'] == 'start_at_no_timezone'
    assert 'часового пояса' in data['skipped'][0]['reason']
    # Resubmitting the same batch reports the stored duplicate instead of dropping it silently.
    again = event_api.post('/admin/import/simple/create', json=body).json()
    assert again['created_count'] == 0
    assert {s['code'] for s in again['skipped']} == {'duplicate_source', 'start_at_no_timezone'}


def test_manual_creation_still_rejects_naive_time_and_keeps_offset(event_api):
    payload = dict(title='Ручное событие', location='Новосибирск', datetime='2026-12-08T10:00:00+07:00')
    ok = event_api.post('/events/', json=payload)
    assert ok.status_code == 200, ok.text
    assert datetime.fromisoformat(ok.json()['datetime']) == datetime(2026, 12, 8, 3, tzinfo=timezone.utc)
    for bad in ['2026-12-08T10:00:00', '2026-12-08']:
        assert event_api.post('/events/', json={**payload, 'title': 'Другое', 'datetime': bad}).status_code == 422
