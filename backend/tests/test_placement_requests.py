from app.auth.auth import get_current_admin_user
from app.main import app
from app.models.placement_request import PlacementRequest


VALID = {
    "request_type": "advertising",
    "contact_name": "Тестовый пользователь",
    "contact_email": "DEMO@example.com",
    "organization": "Тестовая компания",
    "contact_phone": "+7 999 000-00-00, @demo_tg",
    "message": "Это вымышленная заявка для проверки демонстрационного процесса.",
    "consent": True,
    "website": "",
}


def test_public_submission_stores_minimum_and_hides_personal_data(event_api, event_sessions):
    response = event_api.post("/placement-requests/", json=VALID)
    assert response.status_code == 201
    assert set(response.json()) == {"id", "status", "created_at"}
    with event_sessions() as db:
        item = db.get(PlacementRequest, response.json()["id"])
        assert item.contact_email == "demo@example.com"
        assert item.contact_phone == "+7 999 000-00-00, @demo_tg"
        assert len(item.source_key) == 64 and "testclient" not in item.source_key


def test_validation_honeypot_and_consent_fail_before_write(event_api, event_sessions):
    for patch in [
        {"consent": False}, {"website": "spam.example"}, {"contact_email": "bad"},
        {"request_type": "payment"}, {"message": ""}, {"message": "   "}, {"contact_name": "  "},
    ]:
        assert event_api.post("/placement-requests/", json={**VALID, **patch}).status_code == 422
    with event_sessions() as db:
        assert db.query(PlacementRequest).count() == 0


def test_short_message_is_accepted(event_api):
    response = event_api.post("/placement-requests/", json={**VALID, "message": "Привет"})
    assert response.status_code == 201
    assert response.json()["status"] == "new"


def test_shared_database_rate_limit_and_retry_after(event_api, event_sessions):
    for index in range(5):
        response = event_api.post("/placement-requests/", json={**VALID, "contact_email": f"demo{index}@example.com"})
        assert response.status_code == 201
    blocked = event_api.post("/placement-requests/", json=VALID)
    assert blocked.status_code == 429 and blocked.headers["Retry-After"] == "3600"
    with event_sessions() as db:
        assert db.query(PlacementRequest).count() == 5


def test_admin_list_requires_jwt_and_returns_requests(event_api):
    created = event_api.post("/placement-requests/", json=VALID).json()
    response = event_api.get("/admin/placement-requests/")
    assert response.status_code == 200 and response.json()["total_items"] == 1
    assert response.json()["new_count"] == 1
    assert response.json()["items"][0]["id"] == created["id"]
    app.dependency_overrides.pop(get_current_admin_user)
    assert event_api.get("/admin/placement-requests/").status_code in (401, 403)


def test_contact_phone_is_optional_and_trimmed(event_api, event_sessions):
    without = {k: v for k, v in VALID.items() if k != "contact_phone"}
    assert event_api.post("/placement-requests/", json=without).status_code == 201
    blank = event_api.post("/placement-requests/", json={**VALID, "contact_phone": "   "})
    assert blank.status_code == 201
    with event_sessions() as db:
        assert db.get(PlacementRequest, blank.json()["id"]).contact_phone is None
    assert event_api.post("/placement-requests/", json={**VALID, "contact_phone": "x" * 121}).status_code == 422


def test_admin_marks_request_reviewed_and_new_count_updates(event_api):
    first = event_api.post("/placement-requests/", json=VALID).json()
    second = event_api.post("/placement-requests/", json={**VALID, "message": "Вторая заявка"}).json()
    assert event_api.get("/admin/placement-requests/").json()["new_count"] == 2
    updated = event_api.patch(f"/admin/placement-requests/{first['id']}", json={"status": "reviewed"})
    assert updated.status_code == 200, updated.text
    assert updated.json()["status"] == "reviewed"
    listing = event_api.get("/admin/placement-requests/").json()
    assert listing["new_count"] == 1
    assert {item["id"]: item["status"] for item in listing["items"]} == {
        first["id"]: "reviewed", second["id"]: "new",
    }
    assert event_api.patch("/admin/placement-requests/9999", json={"status": "reviewed"}).status_code == 404
    assert event_api.patch(f"/admin/placement-requests/{second['id']}", json={"status": "unknown"}).status_code == 422
    app.dependency_overrides.pop(get_current_admin_user)
    assert event_api.patch(f"/admin/placement-requests/{second['id']}", json={"status": "reviewed"}).status_code in (401, 403)
