import pytest

from app.parsers.geo import classify_city


@pytest.mark.parametrize('location,title,expected', [
    ('Санкт-Петербург', 'Форум', 'other'),
    ('Большой конференц-зал МТПП, ул. Петровка, 15, Москва', 'Домофония', 'other'),
    ('МВЦ «Крокус Экспо», Москве', 'Неделя', 'other'),
    ('Новосибирск, Красный проспект, 1', 'Форум', 'novosibirsk'),
    ('Экспоцентр', 'Сибирская строительная неделя', 'unknown'),
    (None, 'Сочинение на тему', 'unknown'),
    (None, None, 'unknown'),
])
def test_classify_city(location, title, expected):
    assert classify_city(location, title) == expected


def test_unknown_city_is_not_novosibirsk():
    assert classify_city('Конгресс-холл') != 'novosibirsk'


def test_city_in_title_alone_does_not_exclude():
    # Title is ignored by the service call: only the venue decides.
    assert classify_city('Новосибирск, Красный проспект, 1') == 'novosibirsk'
    assert classify_city(None) == 'unknown'
