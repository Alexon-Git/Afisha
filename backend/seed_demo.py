#!/usr/bin/env python3
"""Idempotent, clearly fictional content for the isolated demo database."""
from datetime import datetime, time, timedelta, timezone
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5
from zoneinfo import ZoneInfo

from PIL import Image
from sqlalchemy import select

from app.database import SessionLocal
from app.models import Category, Event, Organizer, PlacementRequest
from app.models.event_status import EventStatus, PublicationStatus
from app.schemas.event import EventCreate
from app.services.event_service import EventService
from app.services.placement_request_service import PlacementRequestService

NOVOSIBIRSK = ZoneInfo("Asia/Novosibirsk")
SOURCE_PREFIX = "https://example.com/afisha-demo/"

CATEGORIES = [
    ("Деловые встречи", "business-meetings"),
    ("Конференции", "conferences"),
    ("Практикумы", "workshops"),
    ("Нетворкинг", "networking"),
]
ORGANIZERS = [
    ("Тестовый организатор «Сибирь»", "demo-siberia@example.com"),
    ("Тестовый организатор «Вектор»", "demo-vector@example.com"),
]
COLORS = [(31, 79, 122), (180, 83, 9), (39, 112, 78), (113, 71, 140)]


def demo_image(index: int, created: list[Path]) -> str:
    name = f"{uuid5(NAMESPACE_URL, f'afisha-demo-image-{index}').hex}.png"
    path = EventService._UPLOAD_DIR / name
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        Image.new("RGB", (1200, 675), COLORS[index % len(COLORS)]).save(path, format="PNG")
        created.append(path)
    return f"/static/uploads/{name}"


def get_or_create(db, model, defaults: dict, **lookup):
    item = db.scalar(select(model).filter_by(**lookup))
    if item is None:
        item = model(**lookup, **defaults)
        db.add(item)
        db.flush()
    return item


def seed_database():
    db = SessionLocal()
    created_files: list[Path] = []
    try:
        categories = [get_or_create(db, Category, {}, name=name, slug=slug) for name, slug in CATEGORIES]
        organizers = [get_or_create(
            db, Organizer,
            {"description": "Вымышленная организация для проверки интерфейса", "website_url": f"{SOURCE_PREFIX}organizers/{i}"},
            name=name, public_contact=contact,
        ) for i, (name, contact) in enumerate(ORGANIZERS, 1)]

        if db.scalar(select(Event.id).where(Event.source.like(f"{SOURCE_PREFIX}%")).limit(1)) is None:
            local_today = datetime.now(NOVOSIBIRSK).date()
            for index in range(30):
                start_local = datetime.combine(local_today + timedelta(days=index + 1), time(10 + index % 8, 0), NOVOSIBIRSK)
                price_kind = ("free", "fixed", "unknown", "by_request")[index % 4]
                payload = EventCreate(
                    title=f"Демо-событие №{index + 1}: деловая программа",
                    description="Вымышленное мероприятие для проверки каталога, фильтров, карточки и редакционного процесса.",
                    datetime=start_local,
                    end_at=start_local + (timedelta(days=1, hours=2) if index % 7 == 0 else timedelta(hours=2)),
                    location=f"Новосибирск, тестовая площадка №{index % 5 + 1}",
                    image_url=demo_image(index, created_files),
                    category_id=categories[index % len(categories)].id,
                    organizer_id=organizers[index % len(organizers)].id,
                    price_kind=price_kind,
                    price_amount="1500" if price_kind == "fixed" else None,
                    currency="RUB" if price_kind == "fixed" else None,
                    event_url=f"{SOURCE_PREFIX}registration/{index + 1}",
                    source=f"{SOURCE_PREFIX}events/{index + 1}",
                )
                db.add(Event(
                    **payload.model_dump(exclude={"category_ids"}), categories=[categories[index % len(categories)]],
                    publication_status=PublicationStatus.PUBLISHED,
                    event_status=EventStatus.SCHEDULED, verified_at=datetime.now(timezone.utc),
                ))

        if db.scalar(select(PlacementRequest.id).limit(1)) is None:
            for index, request_type in enumerate(("event", "advertising", "partnership"), 1):
                db.add(PlacementRequest(
                    request_type=request_type,
                    contact_name=f"Тестовый контакт {index}",
                    contact_email=f"demo-request-{index}@example.com",
                    organization=f"Тестовая организация {index}",
                    message="Вымышленная заявка для проверки редакционного интерфейса демонстрационной версии.",
                    consent=True,
                    source_key=PlacementRequestService.source_key(f"seed-{index}"),
                ))
        db.commit()
        print("Demo content is ready: 30 fictional events and 3 fictional placement requests.")
    except Exception:
        db.rollback()
        for path in created_files:
            path.unlink(missing_ok=True)
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
