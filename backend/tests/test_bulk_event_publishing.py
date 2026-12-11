"""Synthetic bulk import/editorial regression tests; never touch a working DB."""

import asyncio
from datetime import datetime, timezone
from io import BytesIO

from PIL import Image
from sqlalchemy import select

from app.models import Event, Organizer
from app.models.category import Category
from app.services.event_import_service import EventImportService
from app.services.event_service import EventService
from app.services.external_image import ImageFetchError, _public_address, _read


def card(number, **changes):
    value = {
        'source_name': 'Test', 'source_url': f'https://source.test/{number}',
        'event_url': f'https://source.test/{number}', 'title': f'Форум {number}',
        'event_date': '2027-01-20', 'location': 'Новосибирск',
        'organizer_name': 'Организатор', 'organizer_public_contact': 'https://organizer.test',
        'category': 'forums',
    }
    value.update(changes)
    return value


def test_import_image_category_and_repeat(event_sessions, monkeypatch):
    with event_sessions.begin() as db:
        db.add(Category(name='Форумы', slug='forums', is_active=True))
    saved = []

    def fake_download(service, url):
        image = Image.new('RGB', (2, 2), 'red')
        output = BytesIO()
        image.save(output, 'PNG')
        from fastapi import UploadFile
        path = service.save_image(UploadFile(file=BytesIO(output.getvalue()), filename='test.png'))
        saved.append(path)
        return path

    monkeypatch.setattr('app.services.event_import_service.save_external_image', fake_download)
    with event_sessions() as db:
        service = EventImportService(db)
        created, skipped = asyncio.run(service.create_events_with_report([
            card(1, image_url='https://source.test/photo.png', image_use_allowed=True),
            card(2, image_url='https://source.test/photo.png', image_use_allowed=False),
        ], 1))
        assert not skipped and len(created) == 2
        assert created[0].image_url == saved[0]
        assert created[1].image_url is None
        assert service.warnings[0]['code'] == 'image_warning'
        assert created[0].category_id is not None
        assert EventService(db).get_event(created[0].id, include_unpublished=True).image_url == saved[0]
        again, skipped = asyncio.run(EventImportService(db).create_events_with_report([card(1)], 1))
        assert not again and skipped[0]['code'] == 'duplicate_source'
        assert len(db.scalars(select(Event)).all()) == 3  # includes the fixture event


def test_photo_failure_does_not_lose_card(event_sessions, monkeypatch):
    def fail(_service, _url):
        raise ImageFetchError('Изображение недоступно')
    monkeypatch.setattr('app.services.event_import_service.save_external_image', fail)
    with event_sessions() as db:
        service = EventImportService(db)
        created, skipped = asyncio.run(service.create_events_with_report([
            card(3, image_url='https://source.test/photo.png', image_use_allowed=True)], 1))
        assert len(created) == 1 and not skipped
        assert created[0].image_url is None
        assert service.warnings[0]['reason'] == 'Изображение недоступно'


def test_internal_image_host_refused(monkeypatch):
    import socket
    monkeypatch.setattr(socket, 'getaddrinfo', lambda *_args, **_kwargs: [(socket.AF_INET, socket.SOCK_STREAM, 0, '', ('127.0.0.1', 443))])
    try:
        _public_address('metadata.test')
        assert False, 'private address accepted'
    except ImageFetchError:
        pass


def test_import_publish_partial_and_repeat(event_api, event_sessions):
    with event_sessions() as db:
        assert db.scalar(select(Organizer)) is None
    response = event_api.post('/admin/import/simple/create', json={
        'publish': True, 'confirm_publish': True,
        'events': [card(4), card(5, organizer_name='Другой организатор', organizer_public_contact=None), card(4)],
    })
    assert response.status_code == 200, response.text
    result = response.json()
    assert result['created_count'] == 2
    assert result['published_count'] == 2  # a missing organizer contact no longer blocks publication
    assert len(result['publication_errors']) == 0
    assert result['skipped_count'] == 1
    assert result['skipped'][0]['code'] == 'duplicate_in_batch'
    with event_sessions() as db:
        events = db.scalars(select(Event).where(Event.source.like('https://source.test/%'))).all()
        assert len(events) == 2
        assert {e.publication_status.value for e in events} == {'published'}
    again = event_api.post('/admin/import/simple/create', json={'events': [card(4), card(5)]}).json()
    assert again['created_count'] == 0 and again['skipped_count'] == 2


def test_bulk_editorial_partial_results_and_filter(event_api, event_sessions):
    with event_sessions.begin() as db:
        db.add(Event(title='Недостаточно данных', datetime=datetime(2027, 1, 20, 3, tzinfo=timezone.utc),
                     location='Новосибирск', publication_status='draft'))
    with event_sessions() as db:
        bad_id = db.scalars(select(Event.id).where(Event.title == 'Недостаточно данных')).one()
    assert event_api.post('/admin/events/bulk', json={'ids': [bad_id], 'action': 'publish'}).status_code == 422
    result = event_api.post('/admin/events/bulk', json={'ids': [bad_id, 999999], 'action': 'publish', 'confirmed': True}).json()
    assert result['error_count'] == 1 and result['skipped_count'] == 1
    assert result['results'][0]['reason']
    filtered = event_api.get('/admin/events/', params={'publication_status': 'draft'}).json()
    assert all(item['publication_status'] == 'draft' for item in filtered['items'])
    assert event_api.post('/admin/events/bulk', json={'ids': [bad_id], 'action': 'delete'}).status_code == 422


def test_external_image_port_and_deadline_refused():
    import time
    for url in ('http://example.com:22/x.png', 'https://example.com:8443/x.png'):
        try:
            _read(url, time.monotonic() + 5)
            assert False, 'non-standard port accepted'
        except ImageFetchError:
            pass
    try:
        _read('https://example.com/x.png', time.monotonic() - 1)
        assert False, 'expired deadline accepted'
    except ImageFetchError:
        pass


def test_restore_images_for_existing_drafts(event_api, event_sessions, monkeypatch):
    with event_sessions.begin() as db:
        db.add(Event(title='Черновик без фото', datetime=datetime(2027, 1, 21, 3, tzinfo=timezone.utc),
                     location='Новосибирск', publication_status='draft'))
    with event_sessions() as db:
        event_id = db.scalars(select(Event.id).where(Event.title == 'Черновик без фото')).one()
    monkeypatch.setattr('app.routers.admin_events.save_external_image', lambda _service, _url: '/static/uploads/restored.png')
    body = {'items': [{'id': event_id, 'image_url': 'https://source.test/p.png'}, {'id': 999999, 'image_url': 'https://source.test/p.png'}]}
    assert event_api.post('/admin/events/restore-images', json=body).status_code == 422
    result = event_api.post('/admin/events/restore-images', json={**body, 'image_use_allowed': True}).json()
    assert result['processed_count'] == 1 and result['skipped_count'] == 1
    again = event_api.post('/admin/events/restore-images', json={**body, 'image_use_allowed': True}).json()
    assert again['processed_count'] == 0 and again['results'][0]['reason'] == 'Фото уже есть'
    with event_sessions() as db:
        assert len(db.scalars(select(Event).where(Event.title == 'Черновик без фото')).all()) == 1
        assert db.get(Event, event_id).image_url == '/static/uploads/restored.png'


def test_parser_to_public_api_without_time_or_photo(event_api, event_sessions):
    """Date-only cards without photo reach the public API; repeated bulk publish is a no-op."""
    created = event_api.post('/admin/import/simple/create', json={'events': [card(6), card(7)]}).json()
    assert created['created_count'] == 2 and created['published_count'] == 0
    ids = created['event_ids']
    public = event_api.get('/events/').json()
    assert not {item['id'] for item in public['items']} & set(ids)  # drafts stay hidden
    body = {'ids': ids, 'action': 'publish', 'confirmed': True}
    result = event_api.post('/admin/events/bulk', json=body).json()
    assert result['processed_count'] == 2 and result['error_count'] == 0, result
    public = event_api.get('/events/', params={'limit': 100}).json()
    shown = {item['id']: item for item in public['items']}
    assert set(ids) <= set(shown)
    assert all(shown[i]['image_url'] is None and shown[i]['time_specified'] is False for i in ids)
    again = event_api.post('/admin/events/bulk', json=body).json()
    assert again['processed_count'] == 0 and again['skipped_count'] == 2
    assert event_api.post('/admin/events/bulk', json={'ids': ids, 'action': 'unpublish'}).json()['processed_count'] == 2
    assert not {i['id'] for i in event_api.get('/events/', params={'limit': 100}).json()['items']} & set(ids)
