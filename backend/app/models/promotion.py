from sqlalchemy import Boolean, CheckConstraint, Column, Date, ForeignKey, Index, Integer, String, Text
from ..database import Base
from ..utils.event_time import UTCDateTime


class SiteConfig(Base):
    __tablename__ = 'site_config'
    id = Column(Integer, primary_key=True)
    telegram_url = Column(String(300), nullable=True)
    utm_source = Column(String(80), nullable=False, server_default='business-afisha')


class Promotion(Base):
    __tablename__ = 'promotions'
    id = Column(Integer, primary_key=True)
    event_id = Column(Integer, ForeignKey('events.id', ondelete='SET NULL'), nullable=True)
    external_url = Column(Text, nullable=True)
    image_url = Column(String(500), nullable=True)
    title = Column(String(200), nullable=False)
    cta = Column(String(80), nullable=False)
    starts_at = Column(UTCDateTime(), nullable=True)
    ends_at = Column(UTCDateTime(), nullable=True)
    sort_order = Column(Integer, nullable=False, server_default='0')
    is_active = Column(Boolean, nullable=False, server_default='0')
    is_ad = Column(Boolean, nullable=False, server_default='0')
    label = Column(String(100), nullable=True)
    erid = Column(String(100), nullable=True)
    __table_args__ = (
        CheckConstraint("(event_id IS NOT NULL AND external_url IS NULL) OR (event_id IS NULL AND external_url IS NOT NULL)", name='ck_promotion_destination'),
        CheckConstraint('starts_at IS NULL OR ends_at IS NULL OR starts_at < ends_at', name='ck_promotion_period'),
        Index('ix_promotions_active_period', 'is_active', 'starts_at', 'ends_at'),
    )


class EngagementCount(Base):
    __tablename__ = 'engagement_counts'
    target_type = Column(String(16), primary_key=True)
    target_id = Column(Integer, primary_key=True)
    day = Column(Date, primary_key=True)
    kind = Column(String(8), primary_key=True)
    count = Column(Integer, nullable=False, server_default='0')
    __table_args__ = (CheckConstraint("target_type IN ('event','promotion') AND kind IN ('view','click') AND count >= 0", name='ck_engagement_counts_shape'),)
