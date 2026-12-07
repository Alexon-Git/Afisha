"""Public event calendar of Infopro54: factual fields only."""
import re
from datetime import datetime
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser
from zoneinfo import ZoneInfo

import httpx
from app.parsers.safe_http import guarded_client
from bs4 import BeautifulSoup

from .base import BaseParser, ParsedEvent


MONTHS = {name: index for index, name in enumerate(
    ("января", "февраля", "марта", "апреля", "мая", "июня", "июля",
     "августа", "сентября", "октября", "ноября", "декабря"), 1
)}
DATE = re.compile(r"(\d{1,2})\s+([а-я]+)\s+(\d{4})", re.I)
TIME = re.compile(r"\b([01]?\d|2[0-3]):([0-5]\d)\b")
CALENDAR = "https://infopro54.ru/meropriyatiya/"


class Infopro54Parser(BaseParser):
    @property
    def source_name(self) -> str:
        return "Infopro54"

    @property
    def source_url(self) -> str:
        return CALENDAR

    @staticmethod
    def parse_calendar(html: str) -> list[ParsedEvent]:
        events = []
        seen = set()
        for row in BeautifulSoup(html, "html.parser").select("tr"):
            cells = row.find_all("td", recursive=False)
            if len(cells) != 2:
                continue
            link = cells[1].find("a", href=True)
            if not link:
                continue
            url = link["href"].split("#", 1)[0].split("?", 1)[0]
            parsed = urlparse(url)
            if parsed.scheme != "https" or parsed.hostname != "infopro54.ru" or not parsed.path.startswith("/events/"):
                continue
            title = " ".join(link.get_text(" ", strip=True).split())
            date_text = cells[0].get_text(" ", strip=True)
            date = DATE.search(date_text.lower())
            if not title or not date or date.group(2) not in MONTHS or url in seen:
                continue
            time = TIME.search(date_text)
            if not time:
                continue  # An exact time is required; no invented midnight.
            try:
                start = datetime(int(date.group(3)), MONTHS[date.group(2)], int(date.group(1)),
                                 int(time.group(1)), int(time.group(2)), tzinfo=ZoneInfo("Asia/Novosibirsk"))
            except ValueError:
                continue
            seen.add(url)
            events.append(ParsedEvent(
                source_name="Infopro54", source_url=url, event_url=url,
                title=title, description=None, start_at=start, end_at=None,
                location=None, organizer_name=None, category=None,
                price=None, image_url=None,
            ))
        return events

    async def fetch_events(self) -> list[ParsedEvent]:
        agent = "AfishaEventDiscovery/1.0"
        async with guarded_client("https://infopro54.ru", timeout=15, follow_redirects=False,
                                     headers={"User-Agent": agent}) as client:
            robots = await client.get("https://infopro54.ru/robots.txt")
            robots.raise_for_status()
            rules = RobotFileParser()
            rules.parse(robots.text.splitlines())
            if not rules.can_fetch(agent, CALENDAR):
                return []
            response = await client.get(CALENDAR)
            response.raise_for_status()
            today = datetime.now(ZoneInfo("Asia/Novosibirsk")).date()
            return [event for event in self.parse_calendar(response.text)
                    if event.start_at.date() >= today][:20]
