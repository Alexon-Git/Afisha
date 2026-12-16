import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


RequestType = Literal["event", "advertising", "partnership"]
RequestStatus = Literal["new", "reviewed", "rejected"]
EMAIL = re.compile(r"^[^\s@]{1,64}@[^\s@]{1,189}\.[^\s@]{2,63}$")


class PlacementRequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    request_type: RequestType
    contact_name: str = Field(min_length=2, max_length=120)
    contact_email: str = Field(min_length=6, max_length=254)
    organization: str | None = Field(default=None, max_length=160)
    contact_phone: str | None = Field(default=None, max_length=120)
    message: str = Field(min_length=1, max_length=2000)
    consent: Literal[True]
    website: str = Field(default="", max_length=0)  # honeypot

    @field_validator("contact_name", "message")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Поле не может быть пустым")
        return value

    @field_validator("organization", "contact_phone")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip() or None

    @field_validator("contact_email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not EMAIL.fullmatch(value):
            raise ValueError("Введите корректный email")
        return value


class PlacementRequestPublic(BaseModel):
    id: int
    status: RequestStatus
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class PlacementRequestAdmin(PlacementRequestPublic):
    request_type: RequestType
    contact_name: str
    contact_email: str
    organization: str | None
    contact_phone: str | None
    message: str


class PlacementRequestStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: RequestStatus


class PlacementRequestList(BaseModel):
    items: list[PlacementRequestAdmin]
    total_items: int
    new_count: int
