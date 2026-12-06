from datetime import timedelta
import asyncio

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.database import Base
from app.models import Event
from app.parsers.bizafisha import BizafishaParser
from app.parsers.wize import WizeParser
from app.services.event_import_service import EventImportService

NOVOSIBIRSK = timedelta(hours=7)


@pytest.mark.parametrize("parser_cls, raw", [
    (WizeParser, "08.12.2026 10:00"),
    (WizeParser, "2026-12-08T10:00:00"),
    (BizafishaParser, "08.12.2026 10:00"),
    (BizafishaParser, "08 декабря 2026, 10:00"),
])
def test_parsers_return_novosibirsk_aware_time(parser_cls, raw):
    # Source pages show local Novosibirsk wall time; a naive result later becomes UTC.
    parsed = parser_cls()._parse_datetime(raw)
    assert parsed is not None
    assert parsed.utcoffset() == NOVOSIBIRSK
    assert parsed.hour == 10


def test_import_does_not_treat_naive_time_as_utc():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    item = {"title": "Бизнес-завтрак", "start_at": "2026-12-08T10:00:00",
            "source_url": "https://wize.example/e/1", "event_url": "https://wize.example/e/1"}
    with Session(engine) as db:
        created = asyncio.run(EventImportService(db).create_events_from_import([item], user_id=1))
        stored = db.scalar(select(Event))
        # Either rejected, or stored as 03:00 UTC; never 10:00 UTC (= 17:00 Novosibirsk).
        assert created == [] or (stored.datetime.hour == 3)
