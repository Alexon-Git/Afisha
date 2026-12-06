from app.parsers.event_facts import event_location
from app.parsers.source_dates import visible_date


def test_price_deadline_is_not_an_event_date():
    assert visible_date('Цена действует до 25.11.2026 (включительно)') is None
    assert visible_date('Цена действует с 26.11.2026') is None
    assert visible_date('6 декабря 2026 10:00') == ('2026-12-06', '10:00')


def test_location_uses_address_not_event_title():
    ld = {'name': 'Форум', 'location': {'@type': 'Place', 'name': 'Форум',
          'address': {'streetAddress': 'ул. Сибревкома, 9', 'addressLocality': 'Новосибирск'}}}
    assert event_location(ld) == 'ул. Сибревкома, 9, Новосибирск'
    assert event_location({'name': 'Форум', 'location': {'name': 'Форум'}}) is None
    assert event_location({'name': 'X', 'location': {'name': 'Канатный цех'}}) == 'Канатный цех'
    assert event_location({'location': {'address': {'streetAddress': 'Новосибирск, ул. Ленина, 1', 'addressLocality': 'Новосибирск'}}}) == 'Новосибирск, ул. Ленина, 1'
    assert event_location({}) is None
