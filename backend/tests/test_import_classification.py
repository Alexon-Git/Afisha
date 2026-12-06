import asyncio

from sqlalchemy import select

from app.models.category import Category
from app.models.event import Event
from app.services.event_import_service import EventImportService, canonical_url


def item(url, title, category=None):
    return {'title': title, 'event_url': url, 'source_url': url, 'event_date': '2099-01-10',
            'category': category}


def run_create(db, items):
    return asyncio.run(EventImportService(db).create_events_from_import(items, 1))


def run_report(db, items):
    return asyncio.run(EventImportService(db).create_events_with_report(items, 1))


def test_canonical_url_strips_tracking_only():
    assert canonical_url('https://A.test/ev/?utm_source=x&id=5#top') == 'https://a.test/ev?id=5'
    assert canonical_url('https://a.test/ev/') == canonical_url('https://a.test/ev?fbclid=1')


def test_category_saved_only_when_active_category_exists(event_sessions):
    with event_sessions.begin() as db:
        db.add(Category(name='Конференции', slug='conferences', is_active=True))
        db.add(Category(name='Нетворкинг', slug='networking', is_active=False))
    with event_sessions() as db:
        run_create(db, [
            item('https://s.test/a', 'Конференция по логистике'),
            item('https://s.test/b', 'Нетворкинг-вечер'),
            item('https://s.test/c', 'Бизнес-форум'),
            item('https://s.test/d', 'Встреча для предпринимателей'),
            item('https://s.test/e', 'Что угодно', 'business_meetings'),
        ])
        got = {e.source: e.category_id for e in db.scalars(select(Event).where(Event.source.like('https://s.test/%')))}
        conf = db.scalar(select(Category.id).where(Category.slug == 'conferences'))
    assert got['https://s.test/a'] == conf
    assert got['https://s.test/b'] is None   # inactive
    assert got['https://s.test/c'] is None   # forums missing in DB
    assert got['https://s.test/d'] is None   # ambiguous word only
    assert got['https://s.test/e'] is None   # mapped slug, category absent


def test_reimport_with_tracking_url_is_idempotent(event_sessions):
    with event_sessions() as db:
        assert len(run_create(db, [item('https://s.test/x?utm_source=a', 'Встреча')])) == 1
        assert run_create(db, [item('https://s.test/x?utm_medium=b#y', 'Встреча')]) == []
        assert run_create(db, [item('https://s.test/x/', 'Встреча')]) == []


def _seed_two_categories(event_sessions):
    with event_sessions.begin() as db:
        db.add(Category(name='Конференции', slug='conferences', is_active=True))
        db.add(Category(name='Нетворкинг', slug='networking', is_active=True))


def test_reimport_keeps_manual_category(event_sessions):
    _seed_two_categories(event_sessions)
    url = 'https://s.test/manual'
    with event_sessions() as db:
        run_create(db, [item(url, 'Конференция по логистике')])
        event = db.scalar(select(Event).where(Event.source == url))
        networking = db.scalar(select(Category.id).where(Category.slug == 'networking'))
        event.category_id = networking          # editor's manual choice
        db.commit()
        _, skipped = run_report(db, [item(url, 'Конференция по логистике')])
        db.refresh(event)
        assert [s['code'] for s in skipped] == ['duplicate_source']
        assert event.category_id == networking


def test_reimport_keeps_intentionally_empty_category(event_sessions):
    _seed_two_categories(event_sessions)
    url = 'https://s.test/empty'
    with event_sessions() as db:
        run_create(db, [item(url, 'Конференция по логистике')])
        event = db.scalar(select(Event).where(Event.source == url))
        assert event.category_id is not None
        event.category_id = None                # editor intentionally cleared it
        db.commit()
        _, skipped = run_report(db, [item(url, 'Конференция по логистике')])
        db.refresh(event)
        assert [s['code'] for s in skipped] == ['duplicate_source']
        assert event.category_id is None
