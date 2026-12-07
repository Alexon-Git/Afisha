"""Regression: bizafisha og:image is the shared SVG logo; the event cover is in the page markup."""
import asyncio
from types import SimpleNamespace

from app.parsers.bizafisha import BizafishaParser

COVER = 'https://storage.yandexcloud.net/activity-bucket/event_images/a.jpg?X-Amz-Date=1&Y=2'
HEAD = ('<html><head><meta property="og:title" content="Форум — Бизнес Афиша">'
        '<meta property="og:image" content="https://bizafisha.ru/media/icon/logo.svg"></head><body>')
FRAME = ("<div class='event-detail-image'><div class=\"image-wrapper photo-frame\" "
         "style=\"--photo-background: url('https://storage.yandexcloud.net/activity-bucket/event_images/a.jpg?X-Amz-Date=1&amp;Y=2')\"></div></div>")


def parse(html):
    class Client:
        async def get(self, url):
            return SimpleNamespace(text=html, raise_for_status=lambda: None)
    return asyncio.run(BizafishaParser()._parse_event_page(Client(), 'https://bizafisha.ru/events/34/'))


def test_cover_photo_is_taken_from_page_not_logo():
    assert parse(HEAD + FRAME + '</body></html>').image_url == COVER


def test_svg_logo_is_never_used_as_event_photo():
    assert parse(HEAD + '</body></html>').image_url is None
