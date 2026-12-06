"""Service for importing events from external sources."""
import time
from typing import List, Dict, Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session
from sqlalchemy import select, func

from ..models import Event, Organizer
from ..parsers.base import ParsedEvent
from ..parsers.bizafisha import BizafishaParser
from ..parsers.wize import WizeParser
from ..parsers.charisma import CharismaParser
from .event_classifier import classify, resolve_category_id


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
        self.parsers = [
            BizafishaParser(),
            WizeParser(),
            CharismaParser(),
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
                if await self._is_duplicate(parsed_event):
                    report['duplicates'] += 1
                    continue
                data = parsed_event.to_dict()
                data['category'] = classify(parsed_event.title, parsed_event.category).slug
                report['new'] += 1
                report['without_category'] += data['category'] is None
                new_events.append(data)
            report['seconds'] = round(time.monotonic() - started, 2)
            self.source_reports.append(report)
        return new_events

    async def _is_duplicate(self, parsed_event: ParsedEvent) -> bool:
        """Check if event already exists in database."""

        # Check by source URL
        if parsed_event.event_url:
            urls = {parsed_event.event_url, canonical_url(parsed_event.event_url)}
            existing = self.db.scalar(
                select(Event).where(Event.source.in_(urls)).limit(1)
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
                if event.start_at:
                    # Convert both to timezone-aware UTC for comparison
                    parsed_start = parsed_event.start_at
                    if parsed_start.tzinfo is None:
                        parsed_start = parsed_start.replace(tzinfo=timezone.utc)

                    event_start = event.start_at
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
        """Create events from imported data."""
        created_events = []
        submitted = set()
        tz = ZoneInfo('Asia/Novosibirsk')
        for data in event_data_list:
            raw_url = data.get('event_url') or data.get('source_url')
            source_url = canonical_url(raw_url)
            if not source_url or source_url in submitted or self.db.scalar(
                select(Event.id).where(Event.source.in_({raw_url, source_url})).limit(1)
            ):
                continue
            try:
                if data.get('start_at'):
                    start = datetime.fromisoformat(data['start_at'])
                    if start.tzinfo is None or start.utcoffset() is None:
                        continue
                    time_specified = True
                elif data.get('event_date'):
                    day = date.fromisoformat(data['event_date'])
                    start = datetime(day.year, day.month, day.day, tzinfo=tz)
                    time_specified = False
                else:
                    continue
            except ValueError:
                continue
            if not data.get('title'):
                continue
            organizer_id = None
            if data.get('organizer_name'):
                organizer_id = self._find_or_create_organizer(data['organizer_name']).id
            # Category is set only if an existing ACTIVE category matches; never created here.
            category_id = resolve_category_id(
                self.db, classify(data['title'], data.get('category')).slug)
            event = Event(
                category_id=category_id,
                title=data['title'], description=data.get('description'),
                datetime=start, time_specified=time_specified,
                location=data.get('location') or 'Уточняется',
                organizer_id=organizer_id, price=data.get('price'),
                source=source_url, event_url=data.get('event_url'),
                publication_status='draft', event_status='scheduled',
                creator_id=user_id,
            )
            self.db.add(event)
            created_events.append(event)
            submitted.add(source_url)
        try:
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise
        return created_events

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
