"""Single definition of an event being current (not yet over), shared by public and admin lists.

Rules (calendar days belong to Asia/Novosibirsk, never the process timezone):
* the effective end is ``end_at`` for multi-day / ranged events, otherwise ``datetime``;
* an event with an exact time is current until that moment (inclusive);
* an event without an exact time (``time_specified`` false) stays current for the whole
  Novosibirsk calendar day of its effective end.
Actuality is derived at query time, so changing a date re-classifies the event at once.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional
from zoneinfo import ZoneInfo

from sqlalchemy import DateTime, and_, bindparam, func, or_

from ..models.event import Event

NOVOSIBIRSK = ZoneInfo("Asia/Novosibirsk")


def novosibirsk_day_start(now: Optional[datetime] = None) -> datetime:
    now = now or datetime.now(timezone.utc)
    day = now.astimezone(NOVOSIBIRSK).date()
    return datetime(day.year, day.month, day.day, tzinfo=NOVOSIBIRSK).astimezone(timezone.utc)


def current_clause(now: Optional[datetime] = None):
    """SQL condition: the event has not finished yet."""
    now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    moment = bindparam("rel_now", now, type_=DateTime(timezone=True))
    day_start = bindparam("rel_day", novosibirsk_day_start(now), type_=DateTime(timezone=True))
    effective_end = func.coalesce(Event.end_at, Event.datetime)
    return or_(
        and_(Event.time_specified.is_(True), effective_end >= moment),
        and_(Event.time_specified.is_(False), effective_end >= day_start),
    )
