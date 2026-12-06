import pytest

from app.models.category import Category
from app.services.event_classifier import (
    CATEGORY_SLUGS, SOURCE_CATEGORY_MAP, classify, normalize_source_category, resolve_category_id)


@pytest.mark.parametrize('title,slug', [
    ('Новосибирский бизнес-форум 2026', 'forums'),
    ('Конференция по логистике', 'conferences'),
    ('Бизнес-завтрак с предпринимателями', 'business-breakfasts'),
    ('Нетворкинг для предпринимателей', 'networking'),
    ('Практикум по продажам', 'workshops'),
    ('Деловая встреча клуба', 'business-meetings'),
])
def test_all_six_types_from_title(title, slug):
    assert classify(title) == (slug, 'title_rule')


@pytest.mark.parametrize('title', [
    'Встреча для предпринимателей',
    'Предприниматель года: онлайн',
    'Онлайн-мероприятие',
    'Офлайн вечер',
    'Аренда конференц-зала',
    'Бизнес-завтрак и нетворкинг',
    '',
    None,
])
def test_false_positives_and_ambiguity_stay_uncategorised(title):
    assert classify(title).slug is None


def test_legacy_underscore_slug_is_normalised():
    assert normalize_source_category('business_meetings') == 'business-meetings'
    assert classify('Что угодно', 'business_meetings') == ('business-meetings', 'source_category')


def test_unmapped_source_category_falls_back_then_reports():
    assert classify('Круглый стол', 'Прочее') == (None, 'unmapped_source_category')
    assert classify('Конференция', 'Прочее').slug == 'conferences'


def test_map_targets_are_known_slugs():
    assert set(SOURCE_CATEGORY_MAP.values()) <= set(CATEGORY_SLUGS)


def test_resolve_requires_existing_active_category(event_sessions):
    with event_sessions.begin() as db:
        db.add(Category(name='Конференции', slug='conferences', is_active=True))
        db.add(Category(name='Нетворкинг', slug='networking', is_active=False))
    with event_sessions() as db:
        assert resolve_category_id(db, 'conferences') is not None
        assert resolve_category_id(db, 'networking') is None   # inactive
        assert resolve_category_id(db, 'forums') is None       # missing in DB
        assert resolve_category_id(db, 'unknown') is None      # not a known slug
