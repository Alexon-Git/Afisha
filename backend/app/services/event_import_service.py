"""Service for importing events from external sources."""
import logging
import asyncio
import time
from typing import List, Dict, Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from datetime import date, datetime, timezone, timedelta
from app.parsers.geo import classify_city
from .duplicate_hints import annotate_possible_duplicates
from .offtopic_hints import offtopic_reason
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session
from sqlalchemy import select, func

from ..models import Event, Organizer
from ..models.category import Category
from ..utils.event_time import as_utc
from ..parsers.base import ParsedEvent
from ..parsers.bizafisha import BizafishaParser
from ..parsers.wize import WizeParser
from ..parsers.charisma import CharismaParser
from ..parsers.infopro54 import Infopro54Parser
from ..parsers.p1_aggregators import ExpoAfishaParser, DeloMbaParser
from .event_classifier import classify, normalize_source_category, resolve_category_id
from .event_service import EventService
from .external_image import ImageFetchError, save_external_image

logger = logging.getLogger(__name__)

_TRACKING = {'fbclid', 'gclid', 'yclid'}


def canonical_url(url: str | None) -> str | None:
    """Drop fragment, tracking params and trailing slash; keep meaningful query."""
    if not url:
        return url
    parts = urlsplit(url.strip())
    query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True)
             if not k.lower().startswith('utm_') and k.lower() not in _TRACKING]
    path = parts.path.rstrip('/') or '/'
    return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), path, urlencode(query), ''))


class EventImportService:
    """Service for importing events from external sources."""

    def __init__(self, db: Session):
        self.db = db
        self.source_reports: List[Dict[str, Any]] = []
        self.warnings: List[Dict[str, Any]] = []
        self.parsers = [
            BizafishaParser(),
            WizeParser(),
            CharismaParser(),
            Infopro54Parser(),
            ExpoAfishaParser(),
            DeloMbaParser(),
        ]

    async def get_sources(self) -> List[Dict[str, str]]:
        """Get list of available import sources."""
        return [
            {
                'name': parser.source_name,
                'url': parser.source_url,
            }
            for parser in self.parsers
        ]

    async def fetch_new_events(self, source_urls: List[str] | None = None) -> List[Dict[str, Any]]:
        """Fetch selected sources (all by default) and filter out duplicates."""
        # One report per source: a failed source stays visible and never hides the rest.
        self.source_reports = []
        new_events = []
        seen_urls: set = set()
        seen_titles: set = set()
        selected = set(source_urls) if source_urls is not None else None
        for parser in self.parsers:
            if selected is not None and parser.source_url not in selected:
                continue
            started = time.monotonic()
            report = {'source': getattr(parser, 'source_name', parser.source_url), 'url': parser.source_url, 'found': 0,
                      'new': 0, 'duplicates': 0, 'without_category': 0, 'error': None}
            try:
                events = await parser.fetch_events()
            except Exception as e:
                report['error'] = f'{type(e).__name__}: {str(e)[:200]}'
                report['seconds'] = round(time.monotonic() - started, 2)
                self.source_reports.append(report)
                continue
            report['found'] = len(events)
            for parsed_event in events:
                # Venue only: a city named in the title ("... в Москве") is not evidence of where it happens.
                city = classify_city(parsed_event.location)
                if city == 'other':  # explicitly outside Novosibirsk; unknown city is kept for review
                    report['excluded_geo'] = report.get('excluded_geo', 0) + 1
                    continue
                url = canonical_url(parsed_event.event_url or parsed_event.source_url)
                key = (self._normalize_title(parsed_event.title),
                       parsed_event.start_at.date() if parsed_event.start_at else None)
                if (url and url in seen_urls) or key in seen_titles or await self._is_duplicate(parsed_event):
                    report['duplicates'] += 1
                    continue
                data = parsed_event.to_dict()
                data['city_status'] = city
                data['category'] = classify(parsed_event.title, parsed_event.category).slug
                data['category_id'] = resolve_category_id(self.db, data['category'])
                data['category_warning'] = None if data['category_id'] else 'Категория не определена или отсутствует в базе'
                report['new'] += 1
                report['without_category'] += data['category'] is None
                new_events.append(data)
                if url:
                    seen_urls.add(url)
                seen_titles.add(key)
            report['seconds'] = round(time.monotonic() - started, 2)
            self.source_reports.append(report)
        annotate_possible_duplicates(new_events)
        for card in new_events:
            card['offtopic_reason'] = offtopic_reason(card.get('title'))
        return new_events

    def _source_exists(self, raw_url: str | None) -> bool:
        """True if a stored source equals this URL in raw or canonical form, in either direction."""
        canon = canonical_url(raw_url)
        if not canon:
            return False
        parts = urlsplit(canon)
        prefix = f'{parts.scheme}://{parts.netloc}{parts.path}'
        stored = self.db.scalars(
            select(Event.source).where(Event.source.istartswith(prefix, autoescape=True)).limit(200)
        ).all()
        return any(src and (src == raw_url or canonical_url(src) == canon) for src in stored)

    async def _is_duplicate(self, parsed_event: ParsedEvent) -> bool:
        """Check if event already exists in database."""

        # Check by source URL
        if parsed_event.event_url:
            if self._source_exists(parsed_event.event_url):
                return True

        # Same normalized title within 24h. Equality, not substring: a short title must not
        # swallow a longer, different event; an aware start is required (no zone guessing).
        start = parsed_event.start_at
        if parsed_event.title and start and start.utcoffset() is not None:
            wanted = self._normalize_title(parsed_event.title)
            nearby = self.db.scalars(select(Event).where(
                Event.datetime >= start - timedelta(hours=24),
                Event.datetime <= start + timedelta(hours=24),
            )).all()
            if any(self._normalize_title(existing.title) == wanted for existing in nearby):
                return True

        return False

    def _normalize_title(self, title: str) -> str:
        """Normalize title for comparison."""
        # Remove common prefixes/suffixes, convert to lowercase
        title = title.lower().strip()
        # Remove special characters
        import re
        title = re.sub(r'[^\w\s]', ' ', title)
        title = re.sub(r'\s+', ' ', title)
        return title.strip()

    async def create_events_from_import(
        self,
        event_data_list: List[Dict[str, Any]],
        user_id: int
    ) -> List[Event]:
        """Create events from imported data (compat wrapper: created events only)."""
        created, _ = await self.create_events_with_report(event_data_list, user_id)
        return created

    @staticmethod
    def _parse_instant(value: Any, field: str):
        """Return (aware datetime, None) or (None, (code, reason)); never assumes a zone."""
        label = 'начала' if field == 'start_at' else 'окончания'
        if not value:
            return None, (f'missing_{field}', 'Не указано точное время начала: подтвердите дату и время у организатора'
                          if field == 'start_at' else None)
        try:
            parsed = datetime.fromisoformat(value) if isinstance(value, str) else None
        except ValueError:
            parsed = None
        if parsed is None:
            return None, (f'invalid_{field}', f'Некорректный формат времени {label}: ожидается ISO 8601 со смещением, например 2026-12-08T10:00:00+07:00')
        if parsed.utcoffset() is None:
            return None, (f'{field}_no_timezone', f'У времени {label} нет часового пояса; пояс не подставляется автоматически, укажите смещение, например +07:00')
        try:
            return as_utc(parsed), None
        except ValueError:
            return None, (f'invalid_{field}', f'Время {label} вне допустимого диапазона')

    async def create_events_with_report(
        self,
        event_data_list: List[Dict[str, Any]],
        user_id: int
    ):
        """Create valid events; report every skipped card with a code and a human reason."""
        # Serialize imports before duplicate lookups. A fixed advisory lock covers
        # multiple PostgreSQL workers; SQLite reserves its single writer slot.
        connection = self.db.connection()
        if connection.dialect.name == 'postgresql':
            connection.exec_driver_sql('SELECT pg_advisory_xact_lock(48217440)')
        elif connection.dialect.name == 'sqlite' and not connection.connection.driver_connection.in_transaction:
            connection.exec_driver_sql('BEGIN IMMEDIATE')
        created_events: List[Event] = []
        saved_image_urls: List[str] = []
        skipped: List[Dict[str, Any]] = []
        self.warnings = []
        submitted_urls = set()
        submitted_titles = set()
        tz = ZoneInfo('Asia/Novosibirsk')

        def skip(index, data, code, reason):
            skipped.append({
                'index': index, 'title': data.get('title'),
                'source_url': data.get('source_url'), 'event_url': data.get('event_url'),
                'code': code, 'reason': reason,
            })

        for index, data in enumerate(event_data_list):
            title = (data.get('title') or '').strip()
            if not title:
                skip(index, data, 'missing_title', 'Не указано название мероприятия')
                continue
            raw_url = data.get('event_url') or data.get('source_url')
            source_url = canonical_url(raw_url)
            if source_url and source_url in submitted_urls:
                skip(index, data, 'duplicate_in_batch', 'Карточка с этим адресом уже есть в отправленном списке')
                continue
            if source_url and self._source_exists(raw_url):
                skip(index, data, 'duplicate_source', 'Мероприятие с этим источником уже добавлено')
                continue
            # Server-side geography check: only a venue confirmed outside Novosibirsk is refused;
            # an unknown city stays for editor review.
            if classify_city(data.get('location')) == 'other':
                skip(index, data, 'outside_novosibirsk', 'Место проведения указано вне Новосибирска')
                continue

            # Exact start needs an explicit offset; a bare visible date is stored as date-only.
            time_specified = True
            if data.get('start_at') or not data.get('event_date'):
                start_at, error = self._parse_instant(data.get('start_at'), 'start_at')
                if error:
                    skip(index, data, *error)
                    continue
            else:
                try:
                    day = date.fromisoformat(data['event_date'])
                    start_at = as_utc(datetime(day.year, day.month, day.day, tzinfo=tz))
                except (ValueError, TypeError):
                    skip(index, data, 'invalid_event_date', 'Некорректная дата мероприятия')
                    continue
                time_specified = False
            end_at = None
            if data.get('end_at'):
                end_at, error = self._parse_instant(data.get('end_at'), 'end_at')
                if error:
                    skip(index, data, *error)
                    continue
                if end_at < start_at:
                    skip(index, data, 'end_before_start', 'Время окончания раньше времени начала')
                    continue

            title_key = (self._normalize_title(title), start_at.date())
            if title_key in submitted_titles:
                skip(index, data, 'duplicate_in_batch', 'Мероприятие с таким названием и датой уже есть в отправленном списке')
                continue
            nearby = self.db.scalars(select(Event).where(
                Event.datetime >= start_at - timedelta(hours=24),
                Event.datetime <= start_at + timedelta(hours=24),
            )).all()
            if any(self._normalize_title(existing.title) == title_key[0] for existing in nearby):
                skip(index, data, 'duplicate_title', 'Похожее мероприятие в эти сутки уже есть')
                continue

            image_url = None
            image_warning = None
            if data.get('image_url'):
                if data.get('image_use_allowed'):
                    try:
                        image_url = await asyncio.to_thread(save_external_image, EventService(self.db), data['image_url'])
                    except ImageFetchError as exc:
                        image_warning = str(exc)
                    except Exception:
                        logger.warning('Import image unavailable for %r', title, exc_info=False)
                        image_warning = 'Не удалось сохранить фото; мероприятие сохранено без изображения'
                else:
                    image_warning = 'Права на использование изображения не подтверждены'
            category_id = data.get('category_id')
            if category_id is not None:
                category = self.db.get(Category, category_id)
                if category is None or not category.is_active:
                    skip(index, data, 'invalid_category', 'Выбранная категория недоступна')
                    if image_url:
                        EventService(self.db)._remove_image(image_url)
                    continue
            elif not data.get('category_selected'):
                category_id = resolve_category_id(self.db, classify(title, data.get('category')).slug)
            try:
                # Savepoint: a failure here also rolls back an organizer created for this card.
                with self.db.begin_nested():
                    organizer_id = None
                    if data.get('organizer_name'):
                        organizer_id = self._find_or_create_organizer(
                            data['organizer_name'], data.get('organizer_public_contact')).id
                    # Category is set only if an existing ACTIVE category matches; never created here.
                    event = Event(
                        category_id=category_id,
                        title=title,
                        description=data.get('description'),
                        image_url=image_url,
                        datetime=start_at,
                        time_specified=time_specified,
                        end_at=end_at,
                        location=data.get('location') or 'Уточняется',
                        organizer_id=organizer_id,
                        price=data.get('price'),
                        source=raw_url,
                        event_url=data.get('event_url'),
                        publication_status='draft',  # Always draft for review
                        event_status='scheduled',
                        creator_id=user_id,
                    )
                    if category_id:
                        event.categories = [self.db.get(Category, category_id)]
                    if category_id:
                        event.categories = [self.db.get(Category, category_id)]
                    self.db.add(event)
                    self.db.flush()
            except Exception as exc:
                if image_url:
                    EventService(self.db)._remove_image(image_url)
                logger.warning('Import card %r was not saved: %s', title, exc)
                skip(index, data, 'save_failed', 'Не удалось сохранить карточку; проверьте данные и повторите')
                continue

            created_events.append(event)
            if image_url:
                saved_image_urls.append(image_url)
            if image_warning:
                self.warnings.append({'index': index, 'title': title, 'code': 'image_warning', 'reason': image_warning})
            submitted_titles.add(title_key)
            if source_url:
                submitted_urls.add(source_url)

        try:
            self.db.commit()
        except Exception:
            self.db.rollback()
            for image_url in saved_image_urls:
                EventService(self.db)._remove_image(image_url)
            raise

        return created_events, skipped

    def _find_or_create_organizer(self, name: str, public_contact: str | None = None) -> Organizer:
        """Find existing organizer or create new one."""
        # Try to find existing
        organizer = self.db.scalar(
            select(Organizer).where(
                (Organizer.name == name) | (func.lower(Organizer.name) == name.lower())
            ).limit(1)
        )

        if not organizer:
            # Create new organizer
            organizer = Organizer(
                name=name,
                public_contact=(public_contact or '').strip() or None,
            )
            self.db.add(organizer)
            self.db.flush()  # Get ID without committing

        elif public_contact and not organizer.public_contact:
            organizer.public_contact = public_contact.strip()

        return organizer
