from decimal import Decimal
from typing import Literal
from pydantic import BeforeValidator
from ..utils.pricing import FIELDS, normalize_pricing, amount

from datetime import datetime as dt_datetime, timezone
from typing import Annotated, List, Optional
from urllib.parse import urlsplit

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, HttpUrl, TypeAdapter, field_validator, model_validator

from .category import Category
from ..utils.event_time import EventInstant
from ..models.event_status import EventStatus, PublicationStatus


_HTTP_URL = TypeAdapter(HttpUrl)


def validate_http_url(value: str) -> str:
    if "\\" in value or any(char.isspace() or ord(char) < 32 or ord(char) == 127 for char in value):
        raise ValueError("URL must be an absolute http/https URL without whitespace or backslashes")
    parsed = urlsplit(value)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("URL must be an absolute http/https URL")
    url = _HTTP_URL.validate_python(value)
    if url.username is not None or url.password is not None:
        raise ValueError("Credentials are not allowed in URLs")
    return str(url)


SafeHttpUrl = Annotated[str, AfterValidator(validate_http_url)]


class EventMetadataInput(BaseModel):
    organizer_id: Optional[int] = Field(default=None, ge=1, le=2147483647)
    event_url: Optional[SafeHttpUrl] = None
    source: Optional[SafeHttpUrl] = None

    @model_validator(mode="before")
    @classmethod
    def reject_controlled_metadata(cls, data):
        if isinstance(data, dict) and {"verified_at", "publication_status", "event_status"}.intersection(data):
            raise ValueError("Verification and status changes require a controlled editorial action")
        return data


Money = Annotated[Decimal, BeforeValidator(amount)]
PriceKind = Literal['unknown', 'free', 'fixed', 'from', 'range', 'by_request']


class PricingFields(BaseModel):
    price_kind: PriceKind = 'unknown'
    price_amount: Optional[Money] = None
    price_max: Optional[Money] = None
    currency: Optional[str] = None


RegistrationAction = Literal['apply', 'register', 'buy_ticket', 'details']


class RegistrationFields(BaseModel):
    registration_url: Optional[str] = None
    registration_action: Optional[RegistrationAction] = None

    @field_validator('registration_url')
    @classmethod
    def registration_url_is_http(cls, value):
        if value is None:
            return None
        value = value.strip()
        if not value:
            return None
        parts = urlsplit(value)
        if (parts.scheme not in ('http', 'https') or not parts.netloc or '@' in parts.netloc
                or len(value) > 2048 or any(ord(char) < 33 for char in value)):
            raise ValueError('Registration link must be an http(s) address')
        return value


class EventBase(PricingFields, RegistrationFields):
    title: str
    description: Optional[str] = None
    datetime: EventInstant
    time_specified: bool = True
    end_at: Optional[EventInstant] = None
    location: str
    image_url: Optional[str] = None
    category_id: Optional[int] = None
    category_ids: Optional[List[int]] = None
    audience: Optional[str] = Field(default=None, max_length=2000)
    benefit: Optional[str] = Field(default=None, max_length=4000)
    participants_expected: Optional[int] = Field(default=None, ge=0)
    participants_qualifier: Optional[str] = Field(default=None, max_length=300)
    experts: Optional[str] = Field(default=None, max_length=2000)
    price_terms: Optional[str] = Field(default=None, max_length=2000)
    venue_name: Optional[str] = Field(default=None, max_length=500)
    price: Optional[int] = None
    rating: Optional[float] = None
    discount: Optional[int] = None
    payment_url: Optional[str] = None


class EventCreate(EventBase, EventMetadataInput):
    @model_validator(mode="after")
    def valid_pricing(self):
        values = normalize_pricing(self.model_dump(include=FIELDS, exclude_unset=True))
        for name, value in values.items():
            setattr(self, name, value)
        return self

    @model_validator(mode="after")
    def valid_period(self):
        if self.end_at is not None and self.end_at <= self.datetime:
            raise ValueError("end_at must be strictly after datetime")
        return self

    price: Optional[int] = Field(default=None, ge=0, le=2147483647)
    rating: Optional[float] = Field(default=None, ge=0, le=10)
    discount: Optional[int] = Field(default=None, ge=0, le=100)


class EventUpdate(EventMetadataInput, PricingFields, RegistrationFields):
    title: Optional[str] = None
    description: Optional[str] = None
    datetime: Optional[EventInstant] = None
    time_specified: Optional[bool] = None
    end_at: Optional[EventInstant] = None
    location: Optional[str] = None
    image_url: Optional[str] = None
    category_id: Optional[int] = None
    category_ids: Optional[List[int]] = None
    audience: Optional[str] = Field(default=None, max_length=2000)
    benefit: Optional[str] = Field(default=None, max_length=4000)
    participants_expected: Optional[int] = Field(default=None, ge=0)
    participants_qualifier: Optional[str] = Field(default=None, max_length=300)
    experts: Optional[str] = Field(default=None, max_length=2000)
    price_terms: Optional[str] = Field(default=None, max_length=2000)
    venue_name: Optional[str] = Field(default=None, max_length=500)
    price: Optional[int] = Field(default=None, ge=0, le=2147483647)
    rating: Optional[float] = Field(default=None, ge=0, le=10)
    discount: Optional[int] = Field(default=None, ge=0, le=100)
    payment_url: Optional[str] = None

    @field_validator("title", "datetime", "location", "time_specified")
    @classmethod
    def required_fields_cannot_be_null(cls, value):
        # Validators run for explicitly supplied fields, not omitted defaults.
        if value is None:
            raise ValueError("Field cannot be null")
        return value


class PublicOrganizer(BaseModel):
    name: str

    model_config = ConfigDict(from_attributes=True)


class Event(EventBase):
    id: int
    creator_id: Optional[int] = None
    category: Optional[Category] = None
    categories: List[Category] = Field(default_factory=list)
    organizer_id: Optional[int] = None
    organizer: Optional[PublicOrganizer] = None
    event_url: Optional[str] = None
    source: Optional[str] = None
    verified_at: Optional[dt_datetime] = None
    publication_status: PublicationStatus
    event_status: EventStatus

    model_config = ConfigDict(from_attributes=True)

    @model_validator(mode="after")
    def category_ids_from_categories(self):
        self.category_ids = [category.id for category in self.categories]
        return self

    @field_validator("verified_at")
    @classmethod
    def verification_is_utc(cls, value):
        # This separate field is generated by our UTC clock.
        if value is None:
            return None
        return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


class PublicationChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    publication_status: PublicationStatus


class EventStatusChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event_status: EventStatus


class PaginatedEvents(BaseModel):
    items: List[Event]
    page: int
    limit: int
    total_items: int
    total_pages: int
