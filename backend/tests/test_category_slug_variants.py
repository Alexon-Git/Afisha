from app.models.category import Category
from app.services.event_classifier import resolve_category_id


def test_underscore_slug_in_db_is_found(event_sessions):
    with event_sessions() as db:
        db.add(Category(name='Деловые встречи', slug='business_meetings', is_active=True))
        db.commit()
        assert resolve_category_id(db, 'business-meetings') is not None


def test_exact_slug_preferred_and_inactive_ignored(event_sessions):
    with event_sessions() as db:
        db.add_all([Category(name='A', slug='business_meetings', is_active=True),
                    Category(name='B', slug='business-meetings', is_active=True),
                    Category(name='C', slug='conferences', is_active=False)])
        db.commit()
        exact = db.query(Category).filter_by(slug='business-meetings').one().id
        assert resolve_category_id(db, 'business-meetings') == exact
        assert resolve_category_id(db, 'conferences') is None
