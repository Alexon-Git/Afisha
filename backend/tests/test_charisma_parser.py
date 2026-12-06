import asyncio
from datetime import date
from unittest.mock import AsyncMock

import httpx

from app.parsers.charisma import CharismaParser


def card(day, title, href):
    return f'''<div class="row with-bg event_top_">
      <p class="when"><span>{day}</span></p>
      <div class="what"><p class="red"><a href="{href}">{title}</a></p></div>
      <p class="whom"><span>для предпринимателей</span></p>
    </div>'''


def test_schedule_extracts_only_future_events_and_preserves_unknown_time():
    html = ''.join([
        card('8 декабря 2026', 'Зимняя встреча', 'https://edu.charisma.ru/topclub?utm_source=site'),
        card('16-17 декабря 2026', 'Интенсив', 'https://edu.charisma.ru/intensive'),
        card('1 декабря 2026', 'Прошедшее', 'https://edu.charisma.ru/past'),
        card('31 декабря 2026', 'Подарочный сертификат', 'https://edu.charisma.ru/gift'),
        card('18 декабря 2026', 'Чужой сайт', 'https://example.com/event'),
    ])
    events = CharismaParser().parse_schedule(html, today=date(2026, 12, 6))
    assert [event.title for event in events] == ['Зимняя встреча', 'Интенсив']
    assert events[0].event_url == 'https://edu.charisma.ru/topclub'
    assert events[0].start_at is None
    assert events[1].date_label == '16-17 декабря 2026'
    assert events[0].to_dict()['date_label'] == '8 декабря 2026'


def test_schedule_deduplicates_landing_pages():
    html = card('8 декабря 2026', 'Встреча', 'https://edu.charisma.ru/topclub?utm_source=site')
    html += card('8 декабря 2026', 'Встреча', 'https://edu.charisma.ru/topclub?utm_medium=site')
    assert len(CharismaParser().parse_schedule(html, today=date(2026, 12, 6))) == 1


def test_fetch_respects_robots_query_rule(monkeypatch):
    html = card('8 декабря 2099', 'Встреча', 'https://edu.charisma.ru/topclub')

    def handle(request):
        if request.url.path == '/robots.txt':
            return httpx.Response(200, text='User-agent: *\nDisallow: /?\nDisallow: /admin\nCrawl-delay: 3')
        assert request.url.path == '/raspisanie_treningov/'
        return httpx.Response(200, text=html)

    original_client = httpx.AsyncClient
    monkeypatch.setattr('app.parsers.charisma.httpx.AsyncClient',
                        lambda **kwargs: original_client(transport=httpx.MockTransport(handle), **kwargs))
    sleep = AsyncMock()
    monkeypatch.setattr('app.parsers.charisma.asyncio.sleep', sleep)
    events = asyncio.run(CharismaParser().fetch_events())
    assert len(events) == 1
    sleep.assert_awaited_once_with(3)
