from datetime import datetime, timedelta, timezone
from app.models.event import Event
from app.models.event_status import PublicationStatus
from app.routers.promotions import tracked_url


def test_telegram_and_promotion_lifecycle(event_api):
    assert event_api.put('/admin/site-config', json={'telegram_url': 'https://evil.t.me.attacker.invalid/a', 'utm_source': 'brand'}).status_code == 422
    assert event_api.put('/admin/site-config', json={'telegram_url': 'https://t.me/real_channel', 'utm_source': 'brand'}).status_code == 200
    assert event_api.get('/site-config').json()['telegram_url'] == 'https://t.me/real_channel'
    data = {'external_url': 'https://example.invalid/ad?a=1', 'title': 'Approved banner', 'cta': 'Open', 'is_ad': True, 'label': 'Реклама', 'erid': 'test-only-erid', 'is_active': True}
    assert event_api.post('/admin/promotions', json={**data, 'external_url': 'javascript:alert(1)'}).status_code == 422
    response = event_api.post('/admin/promotions', json=data)
    assert response.status_code == 200, response.text
    identifier = response.json()['id']
    assert len(event_api.get('/promotions').json()) == 1
    assert event_api.post(f'/promotions/{identifier}/view').status_code == 403
    assert event_api.post(f'/promotions/{identifier}/view', headers={'Sec-Fetch-Site': 'same-origin'}).status_code == 204
    redirect = event_api.get(f'/promotions/{identifier}/go', follow_redirects=False, headers={'Sec-Fetch-User': '?1', 'Sec-Fetch-Site': 'same-origin'})
    assert redirect.status_code == 302 and redirect.headers['location'] == data['external_url']
    assert {row['kind']: row['count'] for row in event_api.get('/admin/engagement').json()} == {'view': 1, 'click': 1}
    past = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    assert event_api.put(f'/admin/promotions/{identifier}', json={**data, 'ends_at': past}).status_code == 200
    assert event_api.get('/promotions').json() == []


def test_registration_url_preserves_signed_links_and_fragment(event_api, event_sessions):
    with event_sessions.begin() as db:
        event = db.get(Event, 1)
        event.publication_status = PublicationStatus.PUBLISHED
        event.event_url = 'https://example.invalid/register?ticket=1#form'
    response = event_api.get('/out/events/1', follow_redirects=False, headers={'Sec-Fetch-User': '?1', 'Sec-Fetch-Site': 'same-origin'})
    assert response.status_code == 302
    assert response.headers['location'].endswith('ticket=1&utm_source=business-afisha&utm_medium=referral&utm_campaign=event-1#form')
    assert tracked_url('https://example.invalid/r?signature=x%2By#step', 'brand', 'event-1') == 'https://example.invalid/r?signature=x%2By#step'
