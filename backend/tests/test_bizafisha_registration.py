"""Regression: Bizafisha price and registration extraction (live structure of /events/41/)."""
import asyncio
from types import SimpleNamespace

import pytest

from app.parsers.bizafisha import BizafishaParser

URL = 'https://bizafisha.ru/events/41/'
HEAD = ('<html><head><meta property="og:title" content="Интенсив — Бизнес Афиша"></head><body>'
        '<header><a href="/register/" class="auth-link">Регистрация</a></header><main>'
        '<div class="modal fade" id="buyTicketModal"><div class="cart-total-price"></div>'
        '<a href="/documents/personal-data-consent/">обработку персональных данных</a></div>')
BOOKING_MODAL = ('<div class="modal fade" id="eventBookingModal"><form id="event-booking-form" method="post" '
                 'action="/events/41/booking-request/"><input name="phone" type="tel">'
                 '<button type="submit">ОТПРАВИТЬ ЗАЯВКУ</button></form></div>')
TRIGGER = ('<a class="question-organizator" data-bs-toggle="modal" data-bs-target="#eventBookingModal">'
           'Оставить заявку на участие</a>')
TAIL = ('<h2 class="event_detail-h">О МЕРОПРИЯТИИ</h2><div class="event-description"><p>Бесплатно</p></div>'
        '<div class="card"><p>от 100 ₽</p><a href="/events/43/" class="buy-button">ПОДРОБНЕЕ</a></div></main></body></html>')


def parse(info='', controls='', modal=''):
    html = HEAD + modal + info + controls + TAIL

    class Client:
        async def get(self, url):
            return SimpleNamespace(text=html, raise_for_status=lambda: None)
    return asyncio.run(BizafishaParser()._parse_event_page(Client(), URL))


def price_info(text):
    return (f'<span class="info-tag"><span class="tag-label">Стоимость:</span>'
            f'<span class="tag-value">{text}</span></span>')


@pytest.mark.parametrize('text,kind,amount,high,currency,legacy', [
    ('Бесплатно', 'free', None, None, None, 0),
    ('5 000 ₽', 'fixed', '5000', None, 'RUB', 5000),
    ('от 3 000 ₽', 'from', '3000', None, 'RUB', None),
    ('2 000 – 5 000 ₽', 'range', '2000', '5000', 'RUB', None),
    ('по запросу', 'by_request', None, None, None, None),
])
def test_price_kinds(text, kind, amount, high, currency, legacy):
    event = parse(info=price_info(text))
    assert (event.price_kind, event.price_amount, event.price_max, event.currency, event.price) == (
        kind, amount, high, currency, legacy)


def test_missing_price_is_unknown_and_related_cards_are_ignored():
    event = parse()  # the related card says "от 100 ₽", the description says "Бесплатно"
    assert (event.price_kind, event.price, event.price_amount) == ('unknown', None, None)


def test_required_registration_is_not_free():
    event = parse(info='<p>Участие по обязательной регистрации</p>', controls=BOOKING_MODAL + TRIGGER)
    assert event.price_kind == 'unknown' and event.price is None


def test_modal_form_links_to_event_page_anchor_not_post_address():
    event = parse(controls=TRIGGER, modal=BOOKING_MODAL)
    assert event.registration_action == 'apply'
    assert event.registration_url == URL + '#event-booking-form'
    assert 'booking-request' not in event.registration_url


def test_external_registration_link():
    event = parse(controls='<a href="https://tickets.example.com/x?id=1">Зарегистрироваться</a>')
    assert (event.registration_action, event.registration_url) == ('register', 'https://tickets.example.com/x?id=1')


def test_buy_ticket_link():
    event = parse(controls='<a href="https://shop.example.com/buy">Купить билет</a>')
    assert (event.registration_action, event.registration_url) == ('buy_ticket', 'https://shop.example.com/buy')


def test_details_link_is_used_only_without_stronger_action():
    only = parse(controls='<a href="https://example.com/more">Подробнее</a>')
    assert (only.registration_action, only.registration_url) == ('details', 'https://example.com/more')
    both = parse(controls='<a href="https://example.com/more">Подробнее</a>' + TRIGGER, modal=BOOKING_MODAL)
    assert both.registration_action == 'apply'


@pytest.mark.parametrize('controls', [
    '',  # no controls at all (events 39, 40, 42, 43)
    '<a href="/events/43/">Подробнее</a>',  # another event
    '<a href="javascript:void(0)">Зарегистрироваться</a>',
    '<a href="mailto:a@b.ru">Оставить заявку</a>',
    '<a href="https://user:pw@example.com/">Зарегистрироваться</a>',
])
def test_no_registration_when_nothing_usable(controls):
    event = parse(controls=controls)
    assert (event.registration_url, event.registration_action) == (None, None)


def test_header_auth_link_is_not_registration_for_event():
    assert parse().registration_url is None  # HEAD has a /register/ link in <header>
