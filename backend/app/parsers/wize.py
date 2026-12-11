"""Parser for wize.ru events."""
import json
import re
from datetime import datetime
from zoneinfo import ZoneInfo
from typing import List, Optional
from bs4 import BeautifulSoup
import httpx
from app.parsers.safe_http import guarded_client
from app.parsers.event_facts import event_location
from .base import BaseParser, ParsedEvent
from .source_dates import visible_date
from ..services.event_classifier import classify
from zoneinfo import ZoneInfo
from .event_facts import event_json_ld, event_date_label, visible_ruble_price


class WizeParser(BaseParser):
    """Parser for wize.ru business events."""

    @property
    def source_name(self) -> str:
        return "Wize"

    @property
    def source_url(self) -> str:
        return "https://wize.ru"

    def _parse_datetime(self, date_str: str) -> Optional[datetime]:
        """Parse date string to datetime."""
        if not date_str:
            return None

        date_str = re.sub(r'\s+', ' ', date_str.strip())

        formats = [
            "%d.%m.%Y %H:%M",
            "%Y-%m-%dT%H:%M:%S",
            "%Y-%m-%d %H:%M",
        ]

        months_ru = {
            'января': '01', 'февраля': '02', 'марта': '03', 'апреля': '04',
            'мая': '05', 'июня': '06', 'июля': '07', 'августа': '08',
            'сентября': '09', 'октября': '10', 'ноября': '11', 'декабря': '12',
        }

        for ru_month, num in months_ru.items():
            if ru_month in date_str.lower():
                date_str = re.sub(ru_month, num, date_str, flags=re.IGNORECASE)
                break

        for fmt in formats:
            try:
                # Source pages show Novosibirsk wall time; keep the zone explicit.
                return datetime.strptime(date_str, fmt).replace(tzinfo=ZoneInfo('Asia/Novosibirsk'))
            except ValueError:
                continue

        return None

    async def fetch_events(self) -> List[ParsedEvent]:
        """Fetch events from wize.ru."""
        events = []

        async with guarded_client(
            self.source_url,
            timeout=30.0,
            follow_redirects=True,
            headers={
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
            }
        ) as client:
            try:
                # Fetch main page - wize.ru is Next.js/React based
                response = await client.get(f"{self.source_url}/")
                response.raise_for_status()

                soup = BeautifulSoup(response.text, 'html.parser')

                # Look for event links - they use /event/{slug} pattern
                event_links = []

                for link in soup.find_all('a', href=True):
                    href = link['href']
                    # Match /event/{slug} pattern
                    if href.startswith('/event/') and href != '/event/':
                        full_url = f"{self.source_url}{href}"
                        if full_url not in event_links:
                            event_links.append(full_url)

                # Limit requests
                event_links = event_links[:20]

                for event_url in event_links:
                    try:
                        event = await self._parse_event_page(client, event_url)
                        if event:
                            events.append(event)
                    except Exception as e:
                        print(f"Error parsing wize event {event_url}: {e}")
                        continue

            except Exception as e:
                # An unavailable source must not look like an empty successful run.
                print(f"Error fetching from wize.ru: {e}")
                raise

        return events

    async def _parse_event_page(self, client: httpx.AsyncClient, url: str) -> Optional[ParsedEvent]:
        """Parse individual event page."""
        try:
            response = await client.get(url)
            response.raise_for_status()

            soup = BeautifulSoup(response.text, 'html.parser')
            facts = event_json_ld(soup)

            # Extract meta information
            title = None
            description = None
            image_url = None

            og_title = soup.find('meta', property='og:title')
            if og_title:
                title = og_title.get('content', '').strip()

            if not title:
                title_tag = soup.find('title')
                if title_tag:
                    title = title_tag.text.split('|')[0].strip()

            og_desc = soup.find('meta', property='og:description')
            if og_desc:
                description = og_desc.get('content', '').strip()

            og_image = soup.find('meta', property='og:image')
            if og_image:
                image_url = og_image.get('content', '')
                if image_url and not image_url.startswith('http'):
                    image_url = f"{self.source_url}{image_url}"

            if not title:
                return None

            # Keep the calendar date separately; JSON-LD clocks can be defaults.
            start_at = None
            event_date = None

            start_date = facts.get('startDate')
            if isinstance(start_date, str):
                try:
                    event_date = datetime.fromisoformat(start_date.replace('Z', '+00:00')).date().isoformat()
                except ValueError:
                    pass

            from .geo import classify_city
            for node in soup.select('main time, main p, main span, article time, article p, article span'):
                label = node.get_text(' ', strip=True)
                observed = visible_date(label) if len(label) <= 80 else None
                if observed:
                    event_date = observed[0]
                    # The page shows venue-local time: it is Novosibirsk time only for a confirmed Novosibirsk venue.
                    if observed[1] and classify_city(event_location(facts), None) == 'novosibirsk':
                        start_at = datetime.fromisoformat(f'{event_date}T{observed[1]}:00').replace(
                            tzinfo=ZoneInfo('Asia/Novosibirsk'))
                    break

            # Venue-local clock sits in a <div>, not next to the date node; use it only for the same day
            # and only when the venue is confirmed to be in Novosibirsk.
            if start_at is None and event_date and classify_city(event_location(facts), None) == 'novosibirsk':
                for node in soup.select('main div'):
                    label = node.get_text(' ', strip=True)
                    found = visible_date(label) if len(label) <= 80 else None
                    if found and found[1] and found[0] == event_date:
                        start_at = datetime.fromisoformat(f'{event_date}T{found[1]}:00').replace(
                            tzinfo=ZoneInfo('Asia/Novosibirsk'))
                        break

            return ParsedEvent(
                source_name=self.source_name,
                source_url=url,
                title=title,
                description=description,
                start_at=start_at,
                end_at=None,
                location=event_location(facts),
                organizer_name=None,
                category=classify(title).slug,
                price=visible_ruble_price(soup),
                image_url=image_url,
                event_url=url,
                date_label=event_date_label(facts),
                event_date=event_date,
            )

        except Exception as e:
            print(f"Error parsing wize event page {url}: {e}")
            return None
