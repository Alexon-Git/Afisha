from sqlalchemy import Boolean, CheckConstraint, Column, DateTime, Enum, Float, ForeignKey, Integer, String, Text, Table, Index
from sqlalchemy.orm import relationship
from sqlalchemy import event, inspect
from ..utils.pricing import SHAPE_SQL, COMPAT_SQL, FIELDS, normalize_pricing, ExactMoney, sqlite_shape, sqlite_compat

from ..database import Base
from ..utils.event_time import UTCDateTime
from .event_status import EventStatus, PublicationStatus


event_categories = Table('event_categories', Base.metadata,
    Column('event_id', Integer, ForeignKey('events.id', ondelete='CASCADE'), primary_key=True),
    Column('category_id', Integer, ForeignKey('categories.id', ondelete='CASCADE'), primary_key=True),
    Index('ix_event_categories_category_id', 'category_id'))


class Event(Base):
    __tablename__ = "events"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False, index=True)
    description = Column(Text, nullable=True)
    datetime = Column(UTCDateTime(), nullable=False, index=True)
    time_specified = Column(Boolean, nullable=False, default=True, server_default='1')
    end_at = Column(UTCDateTime(), nullable=True)
    location = Column(String, nullable=False)
    image_url = Column(String, nullable=True)
    category_id = Column(Integer, ForeignKey("categories.id", ondelete="SET NULL"), nullable=True, index=True)
    creator_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    price = Column(Integer, nullable=True)
    price_kind = Column(String(16), nullable=False, default='unknown', server_default='unknown')
    price_amount = Column(ExactMoney(), nullable=True)
    price_max = Column(ExactMoney(), nullable=True)
    currency = Column(String(3), nullable=True)
    registration_url = Column(String(2048), nullable=True)
    registration_action = Column(String(16), nullable=True)
    import_snapshot = Column(Text, nullable=True)  # JSON of facts last written by the importer (manual-edit detection)
    __table_args__ = (
        CheckConstraint(SHAPE_SQL, name='ck_events_pricing_shape').ddl_if(dialect='postgresql'),
        CheckConstraint(sqlite_shape(SHAPE_SQL), name='ck_events_pricing_shape').ddl_if(dialect='sqlite'),
        CheckConstraint(COMPAT_SQL, name='ck_events_pricing_compat').ddl_if(dialect='postgresql'),
        CheckConstraint(sqlite_compat(COMPAT_SQL), name='ck_events_pricing_compat').ddl_if(dialect='sqlite'),
    )
    audience = Column(Text, nullable=True)
    benefit = Column(Text, nullable=True)
    participants_expected = Column(Integer, nullable=True)
    participants_qualifier = Column(Text, nullable=True)
    experts = Column(Text, nullable=True)
    price_terms = Column(Text, nullable=True)
    venue_name = Column(Text, nullable=True)
    rating = Column(Float, nullable=True)
    discount = Column(Integer, nullable=True)
    payment_url = Column(String, nullable=True)
    organizer_id = Column(Integer, ForeignKey("organizers.id", name="fk_events_organizer_id_organizers", ondelete="SET NULL"), nullable=True, index=True)
    event_url = Column(String, nullable=True)
    source = Column(String, nullable=True)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    publication_status = Column(
        Enum(PublicationStatus, values_callable=lambda cls: [item.value for item in cls],
             native_enum=False, create_constraint=True, validate_strings=True,
             name="ck_events_publication_status"),
        nullable=False, default=PublicationStatus.DRAFT, server_default="draft",
    )
    event_status = Column(
        Enum(EventStatus, values_callable=lambda cls: [item.value for item in cls],
             native_enum=False, create_constraint=True, validate_strings=True,
             name="ck_events_event_status"),
        nullable=False, default=EventStatus.SCHEDULED, server_default="scheduled",
    )

    # Связи
    creator = relationship("User", back_populates="events")
    category = relationship("Category", back_populates="events")
    categories = relationship("Category", secondary=event_categories, back_populates="categorized_events")
    organizer = relationship("Organizer", back_populates="events")



@event.listens_for(Event, 'before_insert')
@event.listens_for(Event, 'before_update')
def synchronize_pricing(mapper, connection, target):
    state = inspect(target)
    patch = {name: getattr(target, name) for name in FIELDS if state.attrs[name].history.has_changes()}
    if not patch and not state.pending:
        return
    current = None if state.pending else {
        name: state.attrs[name].history.deleted[0] if state.attrs[name].history.deleted else getattr(target, name)
        for name in FIELDS
    }
    values = normalize_pricing(patch, current)
    for name, value in values.items():
        setattr(target, name, value)
