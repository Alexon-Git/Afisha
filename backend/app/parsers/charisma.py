"""Read public event cards from Charisma's schedule without following event links."""
import asyncio
import re
from datetime import datetime
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.robotparser import RobotFileParser
from zoneinfo import ZoneInfo

import httpx
from app.parsers.safe_http import guarded_client
from bs4 import BeautifulSoup

from .base import BaseParser, ParsedEvent
from ..services.event_classifier import classify


MONTHS = {
    'января': 1, 'февраля': 2, 'марта': 3, 'апреля': 4,
    'мая': 5, 'июня': 6, 'июля': 7, 'августа': 8,
    'сентября': 9, 'октября': 10, 'ноября': 11, 'декабря': 12,
}
DATE = re.compile(r'^(\d{1,2})(?:\s*[-–]\s*\d{1,2})?\s+([а-яё]+)\s+(\d{4})$', re.I)
TZ = ZoneInfo('Asia/Novosibirsk')


class CharismaParser(BaseParser):
    @property
    def source_name(self) -> str:
        return 'Харизма'

    @property
    def source_url(self) -> str:
        return 'https://charisma.ru'

    @property
    def schedule_url(self) -> str:
        return f'{self.source_url}/raspisanie_treningov/'

    def parse_schedule(self, html: str, today=None) -> list[ParsedEvent]:
        today = today or datetime.now(TZ).date()
        soup = BeautifulSoup(html, 'html.parser')
        events = []
        seen = set()
        for card in soup.select('div.row.with-bg[class*="event_top_"]'):
            date_node = card.select_one('p.when')
            link = card.select_one('.what p.red a[href]')
            if not date_node or not link:
                continue
            date_label = ' '.join(date_node.get_text(' ', strip=True).split())
            match = DATE.fullmatch(date_label.casefold())
            if not match or match.group(2) not in MONTHS:
                continue
            try:
                day = datetime(int(match.group(3)), MONTHS[match.group(2)], int(match.group(1))).date()
            except ValueError:
                continue
            if day < today:
                continue
            title = link.get_text(' ', strip=True)
            if not title or 'подарочный сертификат' in title.casefold():
                continue
            url = urljoin(self.source_url, link['href'])
            parts = urlsplit(url)
            if parts.scheme != 'https' or parts.hostname not in {'charisma.ru', 'edu.charisma.ru', 'xclub.charisma.ru', 'ticketcode.ru'}:
                continue
            url = urlunsplit((parts.scheme, parts.netloc, parts.path, '', ''))
            if url in seen:
                continue
            seen.add(url)
            audience = card.select_one('p.whom span')
            description = f'Дата в расписании: {date_label}. Точное время уточнить у организатора.'
            if audience:
                description += f' Для кого: {audience.get_text(" ", strip=True)}'
            events.append(ParsedEvent(
                source_name=self.source_name, source_url=url, title=title,
                description=description, start_at=None, end_at=None,
                location=None, organizer_name='Центр «Харизма»', category=classify(title).slug,
                price=None, image_url=None, event_url=url, date_label=date_label,
                event_date=day.isoformat(),
            ))
        return events

    async def fetch_events(self) -> list[ParsedEvent]:
        async with guarded_client(self.source_url, timeout=20.0, follow_redirects=False) as client:
            robots = await client.get(f'{self.source_url}/robots.txt')
            robots.raise_for_status()
            policy = RobotFileParser()
            # urllib.robotparser normalizes "Disallow: /?" to "/" and blocks
            # every path. The source forbids query URLs; this fixed URL has none.
            lines = [line for line in robots.text.splitlines()
                     if line.strip().casefold() != 'disallow: /?']
            policy.parse(lines)
            agent = 'AfishaEventImport'
            if not policy.can_fetch(agent, self.schedule_url):
                return []
            await asyncio.sleep(max(3, policy.crawl_delay(agent) or 0))
            response = await client.get(self.schedule_url, headers={'User-Agent': agent})
            response.raise_for_status()
            return self.parse_schedule(response.text)
