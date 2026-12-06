"""Service for importing events from external sources."""
from typing import List, Dict, Any
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from sqlalchemy import select, func

from ..models import Event, Organizer
from ..parsers.base import ParsedEvent
from ..parsers.bizafisha import BizafishaParser
from ..parsers.wize import WizeParser
from ..parsers.charisma import CharismaParser


class EventImportService:
    """Service for importing events from external sources."""

    def __init__(self, db: Session):
        self.db = db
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
        for parsed_event in all_parsed_events:
            if not await self._is_duplicate(parsed_event):
                new_events.append(parsed_event.to_dict())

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

        for event_data in event_data_list:
            try:
                # Find or create organizer if specified
                organizer_id = None
                if event_data.get('organizer_name'):
                    organizer = self._find_or_create_organizer(
                        event_data['organizer_name']
                    )
                    if organizer:
                        organizer_id = organizer.id

                # Parse datetime from ISO string
                start_at = None
                if event_data.get('start_at'):
                    start_at = datetime.fromisoformat(event_data['start_at'])
                    # Ensure timezone aware
                    if start_at.tzinfo is None:
                        start_at = start_at.replace(tzinfo=timezone.utc)

                end_at = None
                if event_data.get('end_at'):
                    end_at = datetime.fromisoformat(event_data['end_at'])
                    if end_at.tzinfo is None:
                        end_at = end_at.replace(tzinfo=timezone.utc)

                # Create event
                event = Event(
                    title=event_data['title'],
                    short_description=event_data.get('description', '')[:500] if event_data.get('description') else None,
                    description=event_data.get('description'),
                    start_at=start_at,
                    end_at=end_at,
                    location=event_data.get('location'),
                    organizer_id=organizer_id,
                    price=event_data.get('price'),
                    source=event_data.get('source_url') or event_data.get('event_url'),
                    event_url=event_data.get('event_url'),
                    publication_status='draft',  # Always draft for review
                    event_status='scheduled',
                    created_by=user_id,
                )

                self.db.add(event)
                created_events.append(event)

            except Exception as e:
                print(f"Error creating event: {e}")
                continue

        # Commit all at once
        try:
            self.db.commit()
        except Exception as e:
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
