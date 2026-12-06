from datetime import timedelta

from app.parsers.infopro54 import Infopro54Parser
from app.parsers.origin_discovery import discover_primary_links


def test_infopro_calendar_uses_facts_and_local_time():
    html = '''<table><tr><td>16 декабря 2026 - 17 декабря 2026<br>10:00 - 18:00</td>
    <td><a href="https://infopro54.ru/events/ai-course/">Курс руководителя</a></td></tr>
    <tr><td>2 января 2027<br>00:00</td><td><a href="https://infopro54.ru/events/expo/">Выставка</a></td></tr>
    <tr><td>2 января 2027</td><td><a href="https://infopro54.ru/events/no-time/">Нет времени</a></td></tr>
    <tr><td>2 января 2027<br>10:00</td><td><a href="https://evil.example/events/x/">Чужой URL</a></td></tr></table>'''
    events = Infopro54Parser.parse_calendar(html)
    assert len(events) == 2
    assert events[0].start_at.utcoffset() == timedelta(hours=7)
    assert events[0].start_at.hour == 10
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
