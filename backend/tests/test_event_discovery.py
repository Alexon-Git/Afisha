"""Category links and catalog filters on disposable event storage."""
from datetime import datetime, timezone
from app.models.category import Category
from app.models.event import Event
from app.models.event_status import PublicationStatus
from app.services.event_service import EventService


def test_multiple_categories_and_legacy_api(event_api, event_sessions):
    with event_sessions.begin() as db:
        db.add_all([Category(id=2, name='Forum', slug='forums'), Category(id=3, name='Meeting', slug='meetings')])
    response = event_api.put('/events/1', json={'category_ids': [1, 2]})
    assert response.status_code == 200, response.text
    assert response.json()['category_id'] == 1
    assert {item['id'] for item in response.json()['categories']} == {1, 2}
    response = event_api.put('/events/1', json={'category_id': 3})
    assert response.status_code == 200, response.text
    assert [item['id'] for item in response.json()['categories']] == [3]
    with event_sessions() as db:
        assert db.get(Event, 1).category_id == 3


def test_or_categories_months_and_cost_without_duplicate_rows(event_api, event_sessions):
    with event_sessions.begin() as db:
        db.add_all([Category(id=2, name='Forum', slug='forums'), Category(id=3, name='Meeting', slug='meetings')])
        for id, month, kind, title in [(2, 1, 'free', 'Alpha forum'), (3, 2, 'fixed', 'Beta meeting'), (4, 3, 'unknown', 'Gamma')]:
            item = Event(id=id, title=title, datetime=datetime(2027, month, 5, tzinfo=timezone.utc),
                         location='NSK', publication_status=PublicationStatus.PUBLISHED,
                         price_kind=kind, price_amount='100' if kind == 'fixed' else None,
                         currency='RUB' if kind == 'fixed' else None,
                         price=0 if kind == 'free' else (100 if kind == 'fixed' else None))
            item.categories = [db.get(Category, 1), db.get(Category, 2)] if id == 2 else [db.get(Category, 3)]
            db.add(item)
    response = event_api.get('/events/', params=[('categories', 'business'), ('categories', 'forums'), ('months', '2027-01'), ('months', '2027-02'), ('cost', 'free'), ('search', 'Alpha')])
    assert response.status_code == 200, response.text
    assert response.json()['total_items'] == 1
    assert [item['id'] for item in response.json()['items']] == [2]
