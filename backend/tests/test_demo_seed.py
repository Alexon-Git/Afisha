from pathlib import Path

from app.models import Event, PlacementRequest


def test_demo_seed_is_fictional_idempotent_and_creates_images(event_sessions, monkeypatch, tmp_path):
    import seed_demo

    monkeypatch.setattr(seed_demo, "SessionLocal", event_sessions)
    monkeypatch.setattr(seed_demo.EventService, "_UPLOAD_DIR", tmp_path / "demo-uploads")
    seed_demo.seed_database()
    seed_demo.seed_database()

    with event_sessions() as db:
        events = db.query(Event).filter(Event.source.like(f"{seed_demo.SOURCE_PREFIX}%")).all()
        requests = db.query(PlacementRequest).all()
        assert len(events) == 30 and len(requests) == 3
        assert all(item.title.startswith("Демо-событие") for item in events)
        assert all(item.publication_status.value == "published" and item.verified_at for item in events)
        assert {item.request_type for item in requests} == {"event", "advertising", "partnership"}
        for item in events:
            assert item.image_url.startswith("/static/uploads/")
            assert Path(seed_demo.EventService._UPLOAD_DIR, item.image_url.rsplit("/", 1)[1]).is_file()
