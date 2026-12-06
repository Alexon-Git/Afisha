from datetime import timedelta
import asyncio

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.database import Base
from app.models import Event, Organizer
from app.services.event_import_service import EventImportService

from app.parsers.infopro54 import Infopro54Parser
from app.parsers.origin_discovery import discover_primary_links


def test_infopro_calendar_uses_facts_and_local_time():
    html = '''<table><tr><td>16 декабря 2026 - 17 декабря 2026<br>10:00 - 18:00</td>
    <td><a href="https://infopro54.ru/events/ai-course/">«Курс руководителя»</a></td></tr>
    <tr><td>2 января 2027<br>00:00</td><td><a href="https://infopro54.ru/events/expo/">Выставка</a></td></tr>
    <tr><td>2 января 2027</td><td><a href="https://infopro54.ru/events/no-time/">Нет времени</a></td></tr>
    <tr><td>2 января 2027<br>10:00</td><td><a href="https://evil.example/events/x/">Чужой URL</a></td></tr></table>'''
    events = Infopro54Parser.parse_calendar(html)
    assert len(events) == 2
    assert events[0].start_at.utcoffset() == timedelta(hours=7)
    assert events[0].start_at.hour == 10
    assert events[0].title == '«Курс руководителя»'
    assert events[0].description is None
    assert events[0].price is None
    assert events[0].event_url == events[0].source_url


def test_discovery_only_explicit_primary_links():
    html = '''<a href="https://mbnso.ru/forum/">Зарегистрироваться</a>
    <a href="https://yandex.ru/maps/">Зарегистрироваться</a>
    <a href="https://delo.mba/event/one/">Зарегистрироваться</a>
    <a href="http://example.org/">Сайт мероприятия</a>
    <a href="https://mbnso.ru/forum/">Зарегистрироваться</a>'''
    assert discover_primary_links(html, "delo.mba") == ["https://mbnso.ru/forum/"]


def test_infopro_event_creates_one_moderated_draft():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    item = Infopro54Parser.parse_calendar('''<tr><td>16 декабря 2026<br>10:00</td>
        <td><a href="https://infopro54.ru/events/course/">Курс</a></td></tr>''')[0].to_dict()
    with Session(engine) as db:
        service = EventImportService(db)
        created = asyncio.run(service.create_events_from_import([item, item], user_id=1))
        assert len(created) == 1
        event = db.scalar(select(Event))
        assert event.datetime.hour == 3  # 10:00 Novosibirsk is 03:00 UTC.
        assert event.publication_status.value == "draft"
        assert event.description is None
        assert event.location == "Уточняется"
        assert asyncio.run(service.create_events_from_import([item], user_id=1)) == []


def test_date_only_card_does_not_create_event_or_organizer():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        service = EventImportService(db)
        item = {"title": "Тренинг", "start_at": None, "organizer_name": "Центр «Харизма»",
                "source_url": "https://charisma.ru/event", "event_url": "https://charisma.ru/event"}
        assert asyncio.run(service.create_events_from_import([item], user_id=1)) == []
        assert db.scalar(select(Event)) is None
        assert db.scalar(select(Organizer)) is None
