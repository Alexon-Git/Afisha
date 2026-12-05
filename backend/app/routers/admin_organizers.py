"""Protected organizer directory used by the editorial interface."""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..auth.auth import get_current_admin_user
from ..database import get_db
from ..models.organizer import Organizer

router = APIRouter(prefix="/admin/organizers", tags=["admin-organizers"],
                   dependencies=[Depends(get_current_admin_user)])


class OrganizerOption(BaseModel):
    id: int
    name: str
    public_contact: str | None
    model_config = ConfigDict(from_attributes=True)


class OrganizerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    public_contact: str = Field(min_length=1)

    @field_validator("name", "public_contact")
    @classmethod
    def normalize_required(cls, value: str) -> str:
        normalized = " ".join(value.split())
        if not normalized:
            raise ValueError("Заполните поле")
        return normalized


class OrganizerUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    public_contact: str | None = Field(default=None, min_length=1)

    @field_validator("name", "public_contact")
    @classmethod
    def normalize_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = " ".join(value.split())
        if not normalized:
            raise ValueError("Заполните поле")
        return normalized


def duplicate_name() -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail={
        "message": "Организатор с таким названием уже существует.",
        "fields": {"name": "Выберите существующего организатора или измените название."},
    })


def commit_organizer(db: Session, organizer: Organizer) -> Organizer:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise duplicate_name() from exc
    db.refresh(organizer)
    return organizer


@router.get("", response_model=list[OrganizerOption], include_in_schema=False)
@router.get("/", response_model=list[OrganizerOption])
def list_organizers(db: Session = Depends(get_db)):
    return db.scalars(select(Organizer).order_by(Organizer.name, Organizer.id)).all()


@router.post("/", response_model=OrganizerOption, status_code=status.HTTP_201_CREATED)
def create_organizer(payload: OrganizerCreate, db: Session = Depends(get_db)):
    organizer = Organizer(name=payload.name, public_contact=payload.public_contact)
    db.add(organizer)
    return commit_organizer(db, organizer)


@router.patch("/{organizer_id}", response_model=OrganizerOption)
def update_organizer(organizer_id: int, payload: OrganizerUpdate, db: Session = Depends(get_db)):
    organizer = db.get(Organizer, organizer_id)
    if organizer is None:
        raise HTTPException(status_code=404, detail={"message": "Организатор не найден.", "fields": {}})
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(organizer, field, value)
    return commit_organizer(db, organizer)
