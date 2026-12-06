"""Service for importing events from external sources."""
import logging
from typing import List, Dict, Any
from datetime import datetime, timezone, timedelta
from sqlalchemy.orm import Session
from sqlalchemy import select, func

from ..models import Event, Organizer
from ..utils.event_time import as_utc
from ..parsers.base import ParsedEvent
from ..parsers.bizafisha import BizafishaParser
from ..parsers.wize import WizeParser
from ..parsers.charisma import CharismaParser
from ..parsers.infopro54 import Infopro54Parser
from ..parsers.p1_aggregators import ExpoAfishaParser, DeloMbaParser

logger = logging.getLogger(__name__)


class EventImportService:
    """Service for importing events from external sources."""

    def __init__(self, db: Session):
        self.db = db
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

    async def fetch_new_events(self) -> List[Dict[str, Any]]:
        """Fetch events from all sources and filter out duplicates."""
        all_parsed_events = []

        # Fetch from all sources
        for parser in self.parsers:
            try:
                events = await parser.fetch_events()
                all_parsed_events.extend(events)
            except Exception as e:
                print(f"Error fetching from {parser.source_name}: {e}")
                continue

        # Filter out duplicates with existing events
        new_events = []
        seen_urls = set()
        seen_titles = set()
        for parsed_event in all_parsed_events:
            url = parsed_event.event_url or parsed_event.source_url
            key = (self._normalize_title(parsed_event.title),
                   parsed_event.start_at.date() if parsed_event.start_at else None)
            if url in seen_urls or key in seen_titles:
                continue
            if not await self._is_duplicate(parsed_event):
                new_events.append(parsed_event.to_dict())
                seen_urls.add(url)
                seen_titles.add(key)

        return new_events

    async def _is_duplicate(self, parsed_event: ParsedEvent) -> bool:
        """Check if event already exists in database."""

        # Check by source URL
        if parsed_event.event_url:
            existing = self.db.scalar(
                select(Event).where(Event.source == parsed_event.event_url).limit(1)
            )
            if existing:
                return True

        # Check by title and date similarity
        if parsed_event.title and parsed_event.start_at:
            # Normalize title for comparison
            normalized_title = self._normalize_title(parsed_event.title)

            # Find events with similar title
            similar_events = self.db.scalars(
                select(Event).where(
                    func.lower(Event.title).contains(normalized_title[:50].lower())
                )
            ).all()

            # Check if any have similar date (within 24 hours)
            for event in similar_events:
                if event.datetime:
                    # Convert both to timezone-aware UTC for comparison
                    parsed_start = parsed_event.start_at
                    if parsed_start.utcoffset() is None:
                        continue  # never guess a zone for the time comparison

                    event_start = event.datetime
                    if event_start.tzinfo is None:
                        event_start = event_start.replace(tzinfo=timezone.utc)

                    time_diff = abs((parsed_start - event_start).total_seconds())

                    # If within 24 hours and similar title, consider duplicate
                    if time_diff < 86400:  # 24 hours in seconds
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
        created_events: List[Event] = []
        skipped: List[Dict[str, Any]] = []
        submitted_urls = set()
        submitted_titles = set()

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
            source_url = data.get('event_url') or data.get('source_url')
            if source_url and source_url in submitted_urls:
                skip(index, data, 'duplicate_in_batch', 'Карточка с этим адресом уже есть в отправленном списке')
                continue
            if source_url and self.db.scalar(select(Event.id).where(Event.source == source_url).limit(1)):
                skip(index, data, 'duplicate_source', 'Мероприятие с этим источником уже добавлено')
                continue

            start_at, error = self._parse_instant(data.get('start_at'), 'start_at')
            if error:
                skip(index, data, *error)
                continue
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

            try:
                # Savepoint: a failure here also rolls back an organizer created for this card.
                with self.db.begin_nested():
                    organizer_id = None
                    if data.get('organizer_name'):
                        organizer_id = self._find_or_create_organizer(data['organizer_name']).id
                    event = Event(
                        title=title,
                        description=data.get('description'),
                        datetime=start_at,
                        end_at=end_at,
                        location=data.get('location') or 'Уточняется',
                        organizer_id=organizer_id,
                        price=data.get('price'),
                        source=source_url,
                        event_url=data.get('event_url'),
                        publication_status='draft',  # Always draft for review
                        event_status='scheduled',
                        creator_id=user_id,
                    )
                    self.db.add(event)
                    self.db.flush()
            except Exception as exc:
                logger.warning('Import card %r was not saved: %s', title, exc)
                skip(index, data, 'save_failed', 'Не удалось сохранить карточку; проверьте данные и повторите')
                continue

            created_events.append(event)
            submitted_titles.add(title_key)
            if source_url:
                submitted_urls.add(source_url)

        try:
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise

        return created_events, skipped

    def _find_or_create_organizer(self, name: str) -> Organizer:
        """Find existing organizer or create new one."""
        # Try to find existing
        organizer = self.db.scalar(
            select(Organizer).where(
                func.lower(Organizer.name) == name.lower()
            ).limit(1)
        )

        if not organizer:
            # Create new organizer
            organizer = Organizer(
                name=name,
                public_contact=None,  # Will be filled manually
            )
            self.db.add(organizer)
            self.db.flush()  # Get ID without committing

        return organizer
