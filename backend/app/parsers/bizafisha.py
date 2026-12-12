"""Parser for bizafisha.ru events."""
import re
from urllib.parse import urlsplit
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
from .event_facts import event_json_ld, event_date_label
from .bizafisha_facts import parse_price, parse_registration


class BizafishaParser(BaseParser):
    """Parser for bizafisha.ru business events."""

    @property
    def source_name(self) -> str:
        return "Бизнес Афиша"

    @property
    def source_url(self) -> str:
        return "https://bizafisha.ru"

    def _parse_datetime(self, date_str: str) -> Optional[datetime]:
        """Parse date string to datetime."""
        if not date_str:
            return None

        # Remove extra spaces and normalize
        date_str = re.sub(r'\s+', ' ', date_str.strip())

        # Try different formats
        formats = [
            "%d.%m.%Y %H:%M",
            "%d %m %Y, %H:%M",  # month already replaced by its number
            "%d %B %Y, %H:%M",
            "%d %b %Y, %H:%M",
        ]

        # Russian month names mapping
        months_ru = {
            'января': '01', 'февраля': '02', 'марта': '03', 'апреля': '04',
            'мая': '05', 'июня': '06', 'июля': '07', 'августа': '08',
            'сентября': '09', 'октября': '10', 'ноября': '11', 'декабря': '12',
            'янв': '01', 'фев': '02', 'мар': '03', 'апр': '04',
            'май': '05', 'июн': '06', 'июл': '07', 'авг': '08',
            'сен': '09', 'окт': '10', 'ноя': '11', 'дек': '12',
        }

        # Replace Russian month names with numbers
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

    def _parse_price(self, price_str: str) -> Optional[int]:
        """Parse price string to integer."""
        if not price_str:
            return None

        price_str = price_str.lower().strip()

        if 'бесплатн' in price_str:
            return 0

        # Extract number from string
        numbers = re.findall(r'\d+', price_str)
        if numbers:
            return int(numbers[0])

        return None

    async def fetch_events(self) -> List[ParsedEvent]:
        """Fetch events from bizafisha.ru."""
        events = []

        async with guarded_client(self.source_url, timeout=30.0, follow_redirects=True) as client:
            try:
                # Fetch events list page
                response = await client.get(f"{self.source_url}/events/")
                response.raise_for_status()

                soup = BeautifulSoup(response.text, 'html.parser')

                # Find event cards/links
                event_links = []

                # Try to find event links (adjust selectors based on actual HTML)
                for link in soup.find_all('a', href=True):
                    href = link['href']
                    if '/events/' in href and href != '/events/':
                        full_url = href if href.startswith('http') else f"{self.source_url}{href}"
                        if full_url not in event_links:
                            event_links.append(full_url)

                # Limit to prevent too many requests
                event_links = event_links[:20]

                # Fetch each event page
                for event_url in event_links:
                    try:
                        event = await self._parse_event_page(client, event_url)
                        if event:
                            events.append(event)
                    except Exception as e:
                        print(f"Error parsing event {event_url}: {e}")
                        continue

            except Exception as e:
                print(f"Error fetching from bizafisha.ru: {e}")
                raise

        return events

    async def _parse_event_page(self, client: httpx.AsyncClient, url: str) -> Optional[ParsedEvent]:
        """Parse individual event page."""
        response = await client.get(url)
        response.raise_for_status()

        soup = BeautifulSoup(response.text, 'html.parser')
        facts = event_json_ld(soup)

        # Extract meta tags
        title = None
        description = None
        image_url = None

        # Try og:title
        og_title = soup.find('meta', property='og:title')
        if og_title:
            title = og_title.get('content', '').split('—')[0].strip()

        # Fallback to <title>
        if not title:
            title_tag = soup.find('title')
            if title_tag:
                title = title_tag.text.split('|')[0].strip()

        # Try og:description
        og_desc = soup.find('meta', property='og:description')
        if og_desc:
            description = og_desc.get('content', '').strip()

        # Try og:image
        # The page's own cover photo wins: og:image on this site is the shared SVG logo, not the event photo.
        frame = soup.select_one('.event-detail-image [style*="--photo-background"]')
        cover = re.search(r"url\(['\"]?([^'\")]+)", frame.get('style', '')) if frame else None
        if cover:
            image_url = cover.group(1)
        else:
            og_image = soup.find('meta', property='og:image')
            if og_image:
                image_url = og_image.get('content', '')
                if image_url and not image_url.startswith('http'):
                    image_url = f"{self.source_url}{image_url}"
                if urlsplit(image_url).path.lower().endswith('.svg'):
                    image_url = None  # site logo, not an event photo

        # Try to find structured data in page
        date_str = None
        location = event_location(facts)
        organizer = None
        price_str = None
        category = None

        # A visible calendar label wins over machine metadata: the latter can
        # contain a synthetic clock even when the page presents only a date.
        observed = None
        for node in soup.select('main time, main p, main span, article time, article p, article span'):
            label = node.get_text(' ', strip=True)
            if len(label) <= 80:
                observed = visible_date(label)
                if observed:
                    break
        # The page states the clock only in its description ("07 Декабрь 2026, 10:00."); the JSON-LD
        # "+00:00" suffix is wrong, so the clock is trusted only if both agree and the city is not foreign.
        if not (observed and observed[1]):
            from .geo import classify_city
            ld_start = facts.get('startDate') if isinstance(facts.get('startDate'), str) else ''
            ld_clock = ld_start[11:16] if 'T' in ld_start else None
            if classify_city(location, None) != 'other':
                meta = soup.find('meta', attrs={'name': 'description'})
                for sentence in re.split(r'\.\s', (meta.get('content') if meta else '') or ''):
                    found = visible_date(sentence)
                    if (found and found[1] and found[1] == ld_clock
                            and (not observed or found[0] == observed[0])):
                        observed = found
                        break
        event_date = observed[0] if observed else None
        start_at = (datetime.fromisoformat(f'{event_date}T{observed[1]}:00').replace(
            tzinfo=ZoneInfo('Asia/Novosibirsk')) if observed and observed[1] else None)

        # Category comes only from the shared classifier (title markers);
        # the word "предприниматель" alone is not a signal.
        category = classify(title).slug

        pricing = parse_price(soup, facts)
        registration_url, registration_action = parse_registration(soup, url)

        if not title:
            return None

        return ParsedEvent(
            source_name=self.source_name,
            source_url=url,
            title=title,
            description=description,
            start_at=start_at,
            end_at=None,
            location=location,
            organizer_name=organizer,
            category=category,
            price=pricing['price'],
            image_url=image_url,
            event_url=url,
            date_label=event_date_label(facts),
            event_date=event_date,
            price_kind=pricing['price_kind'],
            price_amount=pricing['price_amount'],
            price_max=pricing['price_max'],
            currency=pricing['currency'],
            registration_url=registration_url,
            registration_action=registration_action,
        )
