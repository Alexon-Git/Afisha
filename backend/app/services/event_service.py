"""Service responsible for working with events."""

from __future__ import annotations

import logging
import math
import fcntl
import os
import re
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from typing import Dict, Optional, Tuple
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi import UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import DateTime, and_, asc, bindparam, case, desc, func, not_, or_, select, true
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from ..utils.pricing import FIELDS as PRICE_FIELDS, normalize_pricing
from .event_relevance import current_clause
from ..models.category import Category
from ..models.event import Event
from ..models.event_status import EventStatus, PublicationStatus
from ..models.organizer import Organizer
from ..schemas.event import EventCreate, EventUpdate, validate_http_url
from .exceptions import CategoryNotFoundError, EventNotFoundError, InvalidDateFilterError, InvalidImageError, OrganizerNotFoundError, PublicationValidationError

logger = logging.getLogger(__name__)


class EventService:
    """High level API for querying and mutating events."""

    _MAX_UPLOAD_SIZE = 5 * 1024 * 1024  # 5 MB
    _MAX_IMAGE_PIXELS = 20_000_000
    _IMAGE_EXTENSIONS = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp"}
    _BASE_DIR = Path(__file__).resolve().parents[1]
    _UPLOAD_DIR = _BASE_DIR / "static" / "uploads"
    _CRITICAL_FIELDS = {"title", "datetime", "time_specified", "end_at", "location", "organizer_id", "event_url", "source", "category_id", "audience", "benefit", "participants_expected", "participants_qualifier", "experts", "price_terms", "venue_name"}

    def __init__(self, session: Session) -> None:
        self._session = session
        self._UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

    def list_events(
        self,
        *,
        page: int = 1,
        limit: int = 10,
        date: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        category: Optional[str] = None,
        categories: Optional[list[str]] = None,
        months: Optional[list[str]] = None,
        cost: Optional[str] = None,
        search: Optional[str] = None,
        sort: Optional[str] = "asc",
        include_unpublished: bool = False,
        publication_status: Optional[str] = None,
        scope: Optional[str] = None,
        now: Optional[datetime] = None,
    ) -> Dict[str, object]:
        """Return paginated events according to provided filters."""

        page = max(page, 1)
        limit = max(1, min(limit, 100))

        # Validate before category lookup: an unknown category must not hide bad dates.
        start, end = self._resolve_date_filters(date=date, date_from=date_from, date_to=date_to)
        filters = [] if include_unpublished else [Event.publication_status == PublicationStatus.PUBLISHED]
        if include_unpublished and publication_status:
            try:
                filters.append(Event.publication_status == PublicationStatus(publication_status))
            except ValueError as exc:
                raise InvalidDateFilterError('Invalid publication status') from exc
        if scope:
            filters.append(self._scope_clause(scope, now))
        if category:
            category_obj = self._session.scalar(
                select(Category).where(Category.slug == category, Category.is_active.is_(True))
            )
            if not category_obj:
                return {
                    "items": [],
                    "page": page,
                    "limit": limit,
                    "total_items": 0,
                    "total_pages": 0,
                }
            filters.append(or_(Event.category_id == category_obj.id, Event.categories.any(Category.id == category_obj.id)))
        if categories:
            slugs = sorted(set(categories))
            filters.append(or_(Event.categories.any(Category.slug.in_(slugs) & Category.is_active.is_(True)), Event.category.has(Category.slug.in_(slugs) & Category.is_active.is_(True))))
        if months:
            windows = []
            for month in sorted(set(months)):
                if not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", month):
                    raise InvalidDateFilterError("Month must use YYYY-MM format")
                year, number = map(int, month.split("-"))
                if not 1900 <= year <= 2099:
                    raise InvalidDateFilterError("Month is outside the supported range")
                lower = datetime(year, number, 1, tzinfo=ZoneInfo("Asia/Novosibirsk")).astimezone(timezone.utc)
                upper = (datetime(year + (number == 12), number % 12 + 1, 1, tzinfo=ZoneInfo("Asia/Novosibirsk"))).astimezone(timezone.utc)
                windows.append(and_(Event.datetime < upper, or_(Event.end_at > lower, and_(Event.end_at.is_(None), Event.datetime >= lower))))
            filters.append(or_(*windows))
        if cost:
            if cost not in ("free", "paid", "unknown"):
                raise InvalidDateFilterError("Invalid cost")
            kinds = {"free": ("free",), "paid": ("fixed", "from", "range", "by_request"), "unknown": ("unknown",)}
            filters.append(Event.price_kind.in_(kinds[cost]))
        if search:
            term = search.strip()
            if len(term) > 150:
                raise InvalidDateFilterError("Search is too long")
            escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            filters.append(or_(Event.title.ilike(f"%{escaped}%", escape="\\"), Event.description.ilike(f"%{escaped}%", escape="\\")))

        # Search bounds are already UTC and may fall outside the writable event
        # range (e.g. the exclusive midnight after its last supported day).
        if start:
            lower = bindparam("start", start, type_=DateTime(timezone=True))
            # [start, end) overlaps the requested calendar window. NULL end
            # retains the legacy point-in-time semantics (including lower).
            filters.append(or_(Event.end_at > lower,
                               (Event.end_at.is_(None) & (Event.datetime >= lower))))
        if end:
            filters.append(Event.datetime < bindparam("end", end, type_=DateTime(timezone=True)))

        order_expression = self._get_sorting_expression(sort)

        items_stmt = (
            select(Event)
            .options(joinedload(Event.category), joinedload(Event.organizer), joinedload(Event.categories))
            .where(*filters)
            .order_by(order_expression, Event.id)
            .offset((page - 1) * limit)
            .limit(limit)
        )
        items = list(self._session.scalars(items_stmt).unique())

        count_stmt = select(func.count()).select_from(Event)
        if filters:
            count_stmt = count_stmt.where(*filters)
        total_items = self._session.scalar(count_stmt) or 0
        total_pages = math.ceil(total_items / limit) if total_items else 0

        return {
            "items": items,
            "page": page,
            "limit": limit,
            "total_items": total_items,
            "total_pages": total_pages,
        }

    @staticmethod
    def _scope_clause(scope: str, now: Optional[datetime] = None):
        """Admin tabs: current / past are published only; drafts ignore dates; all is unfiltered."""
        published = Event.publication_status == PublicationStatus.PUBLISHED
        if scope == "current":
            return and_(published, current_clause(now))
        if scope == "past":
            return and_(published, not_(current_clause(now)))
        if scope == "drafts":
            return Event.publication_status == PublicationStatus.DRAFT
        if scope == "all":
            return true()
        raise InvalidDateFilterError("Invalid scope")

    def count_scopes(self, *, category: Optional[str] = None, now: Optional[datetime] = None) -> Dict[str, int]:
        """Counters for all admin tabs over the whole data set (not the current page)."""
        names = ("current", "past", "drafts", "all")
        conditions = []
        if category:
            category_obj = self._session.scalar(
                select(Category).where(Category.slug == category, Category.is_active.is_(True)))
            if not category_obj:
                return {name: 0 for name in names}
            conditions.append(Event.category_id == category_obj.id)
        columns = [func.coalesce(func.sum(case((self._scope_clause(name, now), 1), else_=0)), 0)
                   for name in names]
        row = self._session.execute(select(*columns).where(*conditions)).one()
        return {name: int(value) for name, value in zip(names, row)}

    def get_event(self, event_id: int, *, include_unpublished: bool = False) -> Event:
        stmt = select(Event).options(joinedload(Event.category), joinedload(Event.organizer), joinedload(Event.categories)).where(Event.id == event_id)
        if not include_unpublished:
            stmt = stmt.where(Event.publication_status == PublicationStatus.PUBLISHED)
        event = self._session.execute(stmt).unique().scalar_one_or_none()
        if event is None:
            raise EventNotFoundError(f"Event with id={event_id} does not exist")
        return event

    def create_event(self, event_in: EventCreate, *, creator_id: Optional[int]) -> Event:
        self._validate_category(event_in.category_id)
        self._validate_organizer(event_in.organizer_id)
        payload = event_in.model_dump(exclude={'category_ids'})
        db_event = Event(**payload, creator_id=creator_id)
        ids = event_in.category_ids
        if ids is not None:
            db_event.categories = self._validated_categories(ids)
            db_event.category_id = ids[0] if ids else None
        elif db_event.category_id is not None:
            db_event.categories = self._validated_categories([db_event.category_id])
        with self._image_reference(event_in.image_url):
            self._session.add(db_event)
            self._session.commit()
        self._session.refresh(db_event)
        if db_event.category_id:
            _ = db_event.category
        return db_event

    def update_event(self, event_id: int, event_update: EventUpdate) -> Event:
        db_event = self._locked_event(event_id)
        update_data = event_update.model_dump(exclude_unset=True)
        ids = update_data.pop('category_ids', None) if 'category_ids' in update_data else None
        if ids is not None:
            selected = self._validated_categories(ids)
            if 'category_id' in update_data and update_data['category_id'] not in (None, ids[0] if ids else None):
                raise PublicationValidationError({'category_id': 'Primary category conflicts with category_ids'})
            update_data['category_id'] = ids[0] if ids else None
        elif "category_id" in update_data:
            self._validate_category(update_data["category_id"])
        if "organizer_id" in update_data:
            self._validate_organizer(update_data["organizer_id"])
        if PRICE_FIELDS.intersection(update_data):
            try:
                update_data.update(normalize_pricing(update_data, {name: getattr(db_event, name) for name in PRICE_FIELDS}))
            except ValueError as exc:
                raise PublicationValidationError({'price': str(exc)}) from exc
        self._validate_period(db_event, update_data)
        critical_changes = sorted(field for field in self._CRITICAL_FIELDS.intersection(update_data)
                                  if update_data[field] != getattr(db_event, field))
        if ids is not None and set(ids) != {item.id for item in db_event.categories}:
            critical_changes.append("category_ids")
        if db_event.publication_status == PublicationStatus.PUBLISHED:
            if critical_changes:
                raise PublicationValidationError({field: "Move to draft, edit, verify and republish" for field in critical_changes})
            self._validate_publication(db_event, update_data)
        if critical_changes:
            update_data["verified_at"] = None
        old_image_url = db_event.image_url
        new_image_url = update_data.get("image_url", old_image_url)
        with self._image_reference(new_image_url if new_image_url != old_image_url else None):
            for field, value in update_data.items():
                setattr(db_event, field, value)
            if ids is not None:
                db_event.categories = selected
            elif 'category_id' in update_data:
                db_event.categories = self._validated_categories([db_event.category_id] if db_event.category_id else [])
            self._session.commit()
        self._session.refresh(db_event)
        if db_event.category_id:
            _ = db_event.category
        if old_image_url and old_image_url != db_event.image_url:
            self._remove_image(old_image_url)
        return db_event

    def _validated_categories(self, ids: list[int]) -> list[Category]:
        if len(ids) > 20 or len(ids) != len(set(ids)) or any(not isinstance(i, int) or i <= 0 for i in ids):
            raise CategoryNotFoundError("Invalid category_ids")
        found = {c.id: c for c in self._session.scalars(select(Category).where(Category.id.in_(ids)))}
        if len(found) != len(ids):
            raise CategoryNotFoundError("Category not found")
        return [found[i] for i in ids]

    def _validate_category(self, category_id: Optional[int]) -> None:
        if category_id is not None and self._session.get(Category, category_id) is None:
            raise CategoryNotFoundError("Category not found")

    def _validate_organizer(self, organizer_id: Optional[int]) -> None:
        if organizer_id is not None:
            # Keep an assigned organizer from being deleted before commit on PG.
            identifier = self._session.scalar(
                select(Organizer.id).where(Organizer.id == organizer_id)
                .with_for_update(read=True, key_share=True)
            )
            if identifier is None:
                raise OrganizerNotFoundError("Organizer not found")

    def delete_event(self, event_id: int) -> None:
        db_event = self._locked_event(event_id)

        image_url = db_event.image_url
        self._session.delete(db_event)
        self._session.commit()
        if image_url:
            self._remove_image(image_url)

    def _locked_event(self, event_id: int) -> Event:
        # Serialize edits, verification and transitions; refresh stale ORM state
        # after waiting for a concurrent PostgreSQL transaction.
        connection = self._session.connection()
        if connection.dialect.name == "sqlite" and not connection.connection.driver_connection.in_transaction:
            # SQLite has no FOR UPDATE. Reserve its write transaction before
            # reading state, rather than publishing from a stale read snapshot.
            connection.exec_driver_sql("BEGIN IMMEDIATE")
        item = self._session.scalar(select(Event).where(Event.id == event_id)
                                    .with_for_update().execution_options(populate_existing=True))
        if item is None:
            raise EventNotFoundError("Event not found")
        return item

    @staticmethod
    def _utc_now() -> datetime:
        return datetime.now(timezone.utc)

    @staticmethod
    def _validate_period(item: Event, changes=None) -> None:
        changes = changes or {}
        start = changes.get("datetime", item.datetime)
        end = changes.get("end_at", item.end_at)
        if end is not None and end <= start:
            raise PublicationValidationError({"end_at": "End must be strictly after the start"})

    def _validate_publication(self, item: Event, changes=None) -> None:
        self._validate_period(item, changes)
        changes = changes or {}
        def value(name):
            return changes.get(name, getattr(item, name))
        errors = {}
        for field in ("title", "location"):
            if not isinstance(value(field), str) or not value(field).strip():
                errors[field] = "A nonempty value is required"
        if not isinstance(value("datetime"), datetime):
            errors["datetime"] = "A valid event datetime is required"
        for field in ("event_url", "source"):
            try:
                if not value(field):
                    raise ValueError("missing")
                validate_http_url(value(field))
            except ValueError:
                errors[field] = "A valid absolute http/https URL is required"
        organizer_id = value("organizer_id")
        organizer = self._session.scalar(select(Organizer).where(Organizer.id == organizer_id)
                                         .with_for_update(read=True).execution_options(populate_existing=True)) if organizer_id else None
        # A verified primary source and a public event/registration link (validated above) are enough:
        # a missing organizer or public contact is never invented. A referenced organizer must still be valid.
        if organizer_id and (organizer is None or not organizer.name.strip()):
            errors["organizer_id"] = "The referenced organizer must exist and have a name"
        if value("verified_at") is None:
            errors["verified_at"] = "Explicit editorial verification is required"
        if errors:
            raise PublicationValidationError(errors)

    def verify_event(self, event_id: int) -> Event:
        item = self._locked_event(event_id)
        verified_at = self._utc_now()
        if item.publication_status == PublicationStatus.PUBLISHED:
            self._validate_publication(item, {"verified_at": verified_at})
        item.verified_at = verified_at
        self._session.commit()
        return self.get_event(event_id, include_unpublished=True)

    def change_publication(self, event_id: int, status: PublicationStatus) -> Event:
        item = self._locked_event(event_id)
        if status == PublicationStatus.PUBLISHED:
            self._validate_publication(item)
        item.publication_status = status
        self._session.commit()
        return self.get_event(event_id, include_unpublished=True)

    def verify_and_publish(self, event_id: int) -> Event:
        """One explicit editorial action; reuse the ordinary publication validation."""
        item = self._locked_event(event_id)
        verified_at = self._utc_now()
        self._validate_publication(item, {"verified_at": verified_at})
        item.verified_at = verified_at
        item.publication_status = PublicationStatus.PUBLISHED
        self._session.commit()
        return self.get_event(event_id, include_unpublished=True)

    def change_event_status(self, event_id: int, status: EventStatus) -> Event:
        item = self._locked_event(event_id)
        if item.event_status != status:
            if item.publication_status == PublicationStatus.PUBLISHED:
                raise PublicationValidationError({"event_status": "Move to draft, change status, verify and republish"})
            item.event_status = status
            item.verified_at = None
        elif item.publication_status == PublicationStatus.PUBLISHED:
            self._validate_publication(item)
        self._session.commit()
        return self.get_event(event_id, include_unpublished=True)

    def save_image(self, file: UploadFile) -> str:
        if not file.filename:
            raise InvalidImageError("File must have a name")
        file.file.seek(0)
        content = file.file.read(self._MAX_UPLOAD_SIZE + 1)
        if len(content) > self._MAX_UPLOAD_SIZE:
            raise InvalidImageError("File size must be less than 5MB")

        try:
            with Image.open(BytesIO(content), formats=list(self._IMAGE_EXTENSIONS)) as image:
                image_format = image.format
                if image.width * image.height > self._MAX_IMAGE_PIXELS:
                    raise InvalidImageError("Image must not exceed 20 million pixels")
                if getattr(image, "n_frames", 1) != 1:
                    raise InvalidImageError("Animated images are not supported")
                image.verify()

            # verify() checks structure; load() also checks the compressed pixels.
            # Re-encode instead of publishing the untrusted original bytes.
            with Image.open(BytesIO(content), formats=list(self._IMAGE_EXTENSIONS)) as image:
                image.load()
                ImageOps.exif_transpose(image, in_place=True)
                with image.convert("RGB" if image_format == "JPEG" else "RGBA") as clean_image:
                    clean_image.info.clear()
                    output = BytesIO()
                    clean_image.save(output, format=image_format)
                    content = output.getvalue()
        except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombError) as exc:
            raise InvalidImageError("File must be a valid JPG, PNG or WebP image") from exc

        if len(content) > self._MAX_UPLOAD_SIZE:
            raise InvalidImageError("Encoded image must be less than 5MB")

        filename = f"{uuid4().hex}{self._IMAGE_EXTENSIONS[image_format]}"
        file_path = self._UPLOAD_DIR / filename

        with file_path.open("xb") as buffer:
            try:
                buffer.write(content)
            except OSError:
                file_path.unlink(missing_ok=True)
                raise

        return f"/static/uploads/{filename}"

    def _resolve_date_filters(
        self,
        *,
        date: Optional[str],
        date_from: Optional[str],
        date_to: Optional[str],
    ) -> Tuple[Optional[datetime], Optional[datetime]]:
        if date_from is not None or date_to is not None:
            start = self._parse_iso_date(date_from) if date_from is not None else None
            last = self._parse_iso_date(date_to) if date_to is not None else None
            # A single supplied boundary still selects one calendar day.
            start = start if start is not None else last
            last = last if last is not None else start
            if start > last:
                raise InvalidDateFilterError("date_from must be before date_to")
        elif date is None:
            return None, None
        else:
            if date in ("today", "tomorrow", "weekend"):
                # Calendar days belong to Novosibirsk, never the process timezone.
                today = datetime.now(ZoneInfo("Asia/Novosibirsk")).date()
                start = datetime(today.year, today.month, today.day, tzinfo=ZoneInfo("Asia/Novosibirsk"))
                if date == "tomorrow":
                    start += timedelta(days=1)
                elif date == "weekend":
                    # Sunday belongs to the current weekend, not the next one.
                    days_until_sat = -1 if today.weekday() == 6 else (5 - today.weekday()) % 7
                    start += timedelta(days=days_until_sat)
                last = start + timedelta(days=1) if date == "weekend" else start
            else:
                start = last = self._parse_iso_date(date)
        try:
            return start.astimezone(timezone.utc), (last + timedelta(days=1)).astimezone(timezone.utc)
        except OverflowError as exc:
            raise InvalidDateFilterError("Calendar range is outside the supported UTC datetime range") from exc

    def _parse_iso_date(self, value: Optional[str]) -> datetime:
        if not value or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
            raise InvalidDateFilterError("Date must use YYYY-MM-DD format")
        try:
            y, m, d = map(int, value.split("-"))
            return datetime(y, m, d, 0, 0, 0, tzinfo=ZoneInfo("Asia/Novosibirsk"))
        except (TypeError, ValueError) as exc:
            raise InvalidDateFilterError("Invalid calendar date") from exc

    def _get_sorting_expression(self, sort: Optional[str]):
        if sort == "desc":
            return desc(Event.datetime)
        return asc(Event.datetime)

    @staticmethod
    def _normalize_local_image_url(image_url: Optional[str]) -> Optional[str]:
        # Validate the raw string: URL parsers may strip controls or decode paths.
        # Query/fragment are RFC 3986 ASCII components and never affect ownership.
        # Percent escapes are allowed only there, never in the physical path.
        component = r"(?:[A-Za-z0-9._~!$&'()*+,;=:@/?-]|%[0-9A-Fa-f]{2})*"
        match = re.fullmatch(
            r"(/static/uploads/[0-9a-f]{32}\.(?:jpg|png|webp))"
            + r"(?:\?" + component + r")?(?:#" + component + r")?",
            image_url or "",
        )
        return match.group(1) if match else None

    def _owned_image_path(self, image_url: Optional[str]) -> Optional[Path]:
        local_url = self._normalize_local_image_url(image_url)
        return self._UPLOAD_DIR / local_url.rsplit("/", 1)[1] if local_url else None

    @contextmanager
    def _image_reference(self, image_url: Optional[str]):
        path = self._owned_image_path(image_url)
        if path is None:
            yield
            return
        try:
            image = os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW), "rb")
        except OSError as exc:
            raise InvalidImageError("Uploaded image is unavailable; upload it again") from exc
        with image:
            # Shared inode lock is held until commit. Cleanup uses an exclusive
            # lock, coordinating all backend processes sharing this uploads FS.
            try:
                fcntl.flock(image, fcntl.LOCK_SH)
                if os.fstat(image.fileno()).st_nlink == 0:
                    raise InvalidImageError("Uploaded image is unavailable; upload it again")
            except OSError as exc:
                raise InvalidImageError("Uploaded image is unavailable; upload it again") from exc
            yield

    def _remove_image(self, image_url: str) -> None:
        image_path = self._owned_image_path(image_url)
        if image_path is None:
            return
        try:
            with os.fdopen(os.open(image_path, os.O_RDONLY | os.O_NOFOLLOW), "rb") as image:
                # If a new reference is committing, retain the file for later GC.
                fcntl.flock(image, fcntl.LOCK_EX | fcntl.LOCK_NB)
                # A separate post-commit read keeps a cleanup failure out of the
                # editing transaction and sees other committed references.
                with Session(bind=self._session.get_bind()) as db:
                    local_url = self._normalize_local_image_url(image_url)
                    # Inspect normalized references, including query/fragment
                    # aliases. Unknown nonempty URLs may resolve to this file
                    # through a host alias or decoding; retain rather than guess.
                    references = db.scalars(select(Event.image_url).where(Event.image_url.is_not(None)))
                    for reference in references:
                        if not reference:
                            continue
                        normalized = self._normalize_local_image_url(reference)
                        if normalized is None or normalized == local_url:
                            return
                image_path.unlink(missing_ok=True)
        except (OSError, SQLAlchemyError):
            # The event was already committed. Leave an orphan for later GC,
            # without reporting a failed edit/delete to the client.
            logger.warning("Image cleanup deferred after event commit", exc_info=False)
