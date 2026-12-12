"""Admin event tabs share one actuality rule; disposable SQLite data only."""

from datetime import datetime, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models.category import Category
from app.models.event import Event
from app.services.event_service import EventService
from app.services.exceptions import InvalidDateFilterError

# 19:00 on 11 Dec 2026 in Novosibirsk (UTC+7).
NOW = datetime(2026, 12, 11, 12, 0, tzinfo=timezone.utc)


def utc(day, hour, minute=0):
    return datetime(2026, 12, day, hour, minute, tzinfo=timezone.utc)


@pytest.fixture
def service(tmp_path, monkeypatch):
    monkeypatch.setattr(EventService, "_UPLOAD_DIR", tmp_path / "uploads")
    engine = create_engine(f"sqlite:///{tmp_path / 'events.db'}")
    Base.metadata.create_all(engine)
    with sessionmaker(bind=engine)() as session:
        business = Category(name="Business", slug="business")
        other = Category(name="Other", slug="other")
        session.add_all([business, other])
        session.flush()

        def add(title, start, *, end=None, timed=True, status="published", category=business):
            session.add(Event(title=title, datetime=start, end_at=end, time_specified=timed,
                              location="NSK", publication_status=status, category_id=category.id))

        add("timed-past", utc(11, 10))
        add("timed-future", utc(11, 13))
        add("date-only-today", utc(10, 17), timed=False)            # 11 Dec 00:00 NSK
        add("date-only-yesterday", utc(9, 17), timed=False)         # 10 Dec 00:00 NSK
        add("multi-ongoing", utc(9, 5), end=utc(12, 5))
        add("multi-ended", utc(8, 5), end=utc(10, 5))
        add("date-only-range-ends-today", utc(8, 17), end=utc(10, 17), timed=False)
        add("draft-past", utc(1, 5), status="draft")
        add("draft-future", utc(20, 5), status="draft", category=other)
        add("archived-future", utc(20, 5), status="archived")
        session.commit()
        yield EventService(session)
    engine.dispose()


def titles(result):
    return {item.title for item in result["items"]}


def listing(service, scope, **kwargs):
    return service.list_events(include_unpublished=True, scope=scope, now=NOW, limit=100, **kwargs)


def test_current_tab_uses_end_time_and_novosibirsk_day(service):
    assert titles(listing(service, "current")) == {
        "timed-future", "date-only-today", "multi-ongoing", "date-only-range-ends-today"}


def test_past_tab_is_published_only_and_complements_current(service):
    assert titles(listing(service, "past")) == {"timed-past", "date-only-yesterday", "multi-ended"}


def test_drafts_ignore_dates_and_all_has_everything(service):
    assert titles(listing(service, "drafts")) == {"draft-past", "draft-future"}
    assert len(listing(service, "all")["items"]) == 10


def test_date_only_event_stays_current_late_evening_in_novosibirsk(service):
    late = datetime(2026, 12, 11, 16, 59, tzinfo=timezone.utc)  # 23:59 NSK, still 11 Dec
    result = service.list_events(include_unpublished=True, scope="current", now=late, limit=100)
    assert "date-only-today" in titles(result) and "timed-future" not in titles(result)
    after = datetime(2026, 12, 11, 17, 0, tzinfo=timezone.utc)  # 00:00 NSK, 12 Dec
    result = service.list_events(include_unpublished=True, scope="current", now=after, limit=100)
    assert "date-only-today" not in titles(result)


def test_counts_cover_whole_data_set_and_match_lists(service):
    counts = service.count_scopes(now=NOW)
    assert counts == {"current": 4, "past": 3, "drafts": 2, "all": 10}
    for name, total in counts.items():
        assert listing(service, name, page=1)["total_items"] == total
    assert service.count_scopes(category="other", now=NOW) == {"current": 0, "past": 0, "drafts": 1, "all": 1}
    assert service.count_scopes(category="missing", now=NOW) == {"current": 0, "past": 0, "drafts": 0, "all": 0}


def test_pagination_and_category_filter_happen_in_backend(service):
    first = service.list_events(include_unpublished=True, scope="current", now=NOW, page=1, limit=3)
    second = service.list_events(include_unpublished=True, scope="current", now=NOW, page=2, limit=3)
    assert (first["total_items"], first["total_pages"], len(first["items"]), len(second["items"])) == (4, 2, 3, 1)
    assert not titles(first) & titles(second)
    assert titles(listing(service, "current", category="other")) == set()


def test_changing_a_date_reclassifies_event_without_deleting_it(service):
    item = next(e for e in listing(service, "current")["items"] if e.title == "timed-future")
    item.datetime = utc(1, 5)
    service._session.commit()
    assert "timed-future" in titles(listing(service, "past"))
    assert "timed-future" not in titles(listing(service, "current"))
    assert service.count_scopes(now=NOW)["all"] == 10
    item.datetime = utc(25, 5)
    service._session.commit()
    assert "timed-future" in titles(listing(service, "current"))


def test_unknown_scope_is_rejected(service):
    with pytest.raises(InvalidDateFilterError):
        listing(service, "nonsense")
