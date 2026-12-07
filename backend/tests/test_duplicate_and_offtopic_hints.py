from app.services.duplicate_hints import annotate_possible_duplicates, is_possible_duplicate
from app.services.offtopic_hints import offtopic_reason


def card(title, day, source='A', organizer=None, location=None):
    return {'title': title, 'event_date': day, 'source_name': source, 'organizer_name': organizer,
            'location': location, 'start_at': None, 'event_url': f'https://x/{source}'}


def test_same_event_with_different_title_forms_is_flagged():
    a = card('АЛЬФА КОНФА ритейл', '2026-12-09', 'A')
    b = card('Альфа-Конфа Ритейл. Новосибирск', '2026-12-09', 'B')
    assert is_possible_duplicate(a, b)


def test_quoted_name_contained_in_short_title_is_flagged():
    a = card('Международная выставка-продажа ювелирных изделий «Ювелирная Сибирь»', '2027-02-25', 'A')
    b = card('Ювелирная Сибирь 2027', '2027-02-25', 'B')
    assert is_possible_duplicate(a, b)


def test_same_title_on_different_days_is_not_flagged():
    a = card('Альфа-Конфа Ритейл', '2026-12-09', 'A')
    b = card('Альфа-Конфа Ритейл', '2026-12-10', 'B')
    assert not is_possible_duplicate(a, b)


def test_different_events_on_same_day_are_not_flagged():
    a = card('Деловой этикет и цифровая коммуникация', '2026-12-16', 'A')
    b = card('Цифровой налоговый контроль', '2026-12-16', 'B')
    assert not is_possible_duplicate(a, b)


def test_annotate_adds_links_and_changes_nothing_else():
    cards = [card('СтройКоллаб — форум строительного бизнеса 2026', '2026-12-08', 'A'),
             card('СтройКоллаб - форум строителей 8 декабря', '2026-12-08', 'B'),
             card('Совсем другое событие по продажам', '2026-12-08', 'C')]
    annotate_possible_duplicates(cards)
    assert len(cards) == 3
    assert [d['source_name'] for d in cards[0]['possible_duplicates']] == ['B']
    assert cards[2]['possible_duplicates'] == []


def test_offtopic_markers():
    assert offtopic_reason('Единый урок краеведения: «Путеводитель по Вселенной»')
    assert offtopic_reason('Музыка и медитация: пространство тишины и звука')
    assert offtopic_reason('Концерт группы')
    assert offtopic_reason('Форум строительного бизнеса') is None
    assert offtopic_reason(None) is None
