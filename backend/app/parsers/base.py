"""Base parser class for event sources."""
from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from typing import Optional, List


@dataclass
class ParsedEvent:
    """Parsed event data from external source."""
    source_name: str
    source_url: str
    title: str
    description: Optional[str]
    start_at: Optional[datetime]
    end_at: Optional[datetime]
    location: Optional[str]
    organizer_name: Optional[str]
    category: Optional[str]
    price: Optional[int]  # 0 for free, None for unknown
    image_url: Optional[str]
    event_url: Optional[str]
    date_label: Optional[str] = None
    event_date: Optional[str] = None  # ISO local date, time confirmed by editor
    price_kind: str = 'unknown'  # unknown|free|fixed|from|range|by_request
    price_amount: Optional[str] = None
    price_max: Optional[str] = None
    currency: Optional[str] = None
    registration_url: Optional[str] = None  # event page (+form anchor) or external link; never a POST address
    registration_action: Optional[str] = None  # apply|register|buy_ticket|details

    def to_dict(self):
        """Convert to dictionary for API response."""
        return {
            'source_name': self.source_name,
            'source_url': self.source_url,
            'title': self.title,
            'description': self.description,
            'start_at': self.start_at.isoformat() if self.start_at else None,
            'end_at': self.end_at.isoformat() if self.end_at else None,
            'location': self.location,
            'organizer_name': self.organizer_name,
            'category': self.category,
            'price': self.price,
            'image_url': self.image_url,
            'event_url': self.event_url,
            'date_label': self.date_label,
            'event_date': self.event_date,
            'price_kind': self.price_kind,
            'price_amount': self.price_amount,
            'price_max': self.price_max,
            'currency': self.currency,
            'registration_url': self.registration_url,
            'registration_action': self.registration_action,
        }


class BaseParser(ABC):
    """Base class for event parsers."""

    @property
    @abstractmethod
    def source_name(self) -> str:
        """Name of the source."""
        pass

    @property
    @abstractmethod
    def source_url(self) -> str:
        """Base URL of the source."""
        pass

    @abstractmethod
    async def fetch_events(self) -> List[ParsedEvent]:
        """Fetch and parse events from the source."""
        pass
