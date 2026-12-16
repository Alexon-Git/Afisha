from datetime import datetime, timezone

from sqlalchemy import Boolean, CheckConstraint, Column, DateTime, Index, Integer, String, Text

from ..database import Base


def utc_now():
    return datetime.now(timezone.utc)


class PlacementRequest(Base):
    """A small manual-sales inbox; source_key is an HMAC, never a raw IP."""

    __tablename__ = "placement_requests"

    id = Column(Integer, primary_key=True)
    request_type = Column(String(20), nullable=False)
    contact_name = Column(String(120), nullable=False)
    contact_email = Column(String(254), nullable=False)
    organization = Column(String(160), nullable=True)
    contact_phone = Column(String(120), nullable=True)
    message = Column(Text, nullable=False)
    consent = Column(Boolean, nullable=False)
    status = Column(String(20), nullable=False, default="new", server_default="new")
    source_key = Column(String(64), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    __table_args__ = (
        CheckConstraint("request_type IN ('event','advertising','partnership')", name="ck_placement_requests_type"),
        CheckConstraint("status IN ('new','reviewed','rejected')", name="ck_placement_requests_status"),
        CheckConstraint("consent", name="ck_placement_requests_consent"),
        Index("ix_placement_requests_status_created", "status", "created_at"),
        Index("ix_placement_requests_source_created", "source_key", "created_at"),
    )
