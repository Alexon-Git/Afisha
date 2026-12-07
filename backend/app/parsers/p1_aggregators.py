"""Fact-only discovery from two public Novosibirsk event aggregators."""
import asyncio
import json
from datetime import date, datetime
from zoneinfo import ZoneInfo
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import httpx
from app.parsers.safe_http import guarded_client
from bs4 import BeautifulSoup

from .base import BaseParser, ParsedEvent
from .origin_discovery import discover_primary_links


class AggregatorParser(BaseParser):
    host = ""
    path = ""
    event_prefix = ""
    label = ""
    primary_only = False

    @property
    def source_name(self) -> str:
        return self.label

    @property
    def source_url(self) -> str:
        return f"https://{self.host}{self.path}"

    def list_links(self, html: str) -> list[str]:
        soup = BeautifulSoup(html, "html.parser")
        links = []
        for anchor in soup.select("a[href]"):
            url = urljoin(self.source_url, anchor["href"])
            parsed = urlparse(url)
            if (parsed.scheme == "https" and parsed.hostname == self.host
                    and parsed.path.startswith(self.event_prefix)
                    and parsed.path != self.event_prefix and url not in links):
                links.append(url)
        return links[:20]

    def parse_detail(self, html: str, url: str) -> ParsedEvent | None:
        soup = BeautifulSoup(html, "html.parser")
        details = None
        for script in soup.select('script[type="application/ld+json"]'):
            try:
                data = json.loads(script.string or "{}")
            except json.JSONDecodeError:
                continue
            if isinstance(data, dict) and data.get("@type") in ("Event", "BusinessEvent"):
                details = data
                break
        if not details or not isinstance(details.get("startDate"), str):
            return None
        try:
            start_day = date.fromisoformat(details["startDate"][:10])
        except ValueError:
            return None
        if start_day < datetime.now(ZoneInfo("Asia/Novosibirsk")).date():
            return None
        primary_links = discover_primary_links(html, self.host)
        if self.primary_only and not primary_links:
            return None
        title = " ".join(str(details.get("name") or "").split())
        if not title:
            return None
        place = details.get("location")
        organizer = details.get("organizer")
        return ParsedEvent(
            source_name=self.label, source_url=url,
            event_url=primary_links[0] if primary_links else url,
            title=title, description=None, start_at=None, end_at=None,
            location=place.get("name") if isinstance(place, dict) else None,
            organizer_name=organizer.get("name") if isinstance(organizer, dict) else None,
            category=None, price=None, image_url=None,
            date_label=f"{start_day.isoformat()} — время проверить у организатора",
            event_date=start_day.isoformat(),
        )

    async def fetch_events(self) -> list[ParsedEvent]:
        agent = "AfishaEventDiscovery/1.0"
        async with guarded_client(self.source_url, timeout=15, follow_redirects=False,
                                     headers={"User-Agent": agent}) as client:
            robots = await client.get(f"https://{self.host}/robots.txt")
            robots.raise_for_status()
            rules = RobotFileParser()
            rules.parse(robots.text.splitlines())
            if not rules.can_fetch(agent, self.source_url):
                return []
            page = await client.get(self.source_url)
            page.raise_for_status()
            events = []
            for url in self.list_links(page.text):
                if not rules.can_fetch(agent, url):
                    continue
                await asyncio.sleep(0.3)
                response = await client.get(url)
                if response.status_code != 200:
                    continue
                event = self.parse_detail(response.text, url)
                if event:
                    events.append(event)
            return events


class ExpoAfishaParser(AggregatorParser):
    host = "expoafisha.ru"
    path = "/goroda/novosibirsk/"
    event_prefix = "/events/"
    label = "Экспо Афиша — проверка первоисточника"


class DeloMbaParser(AggregatorParser):
    host = "delo.mba"
    path = "/catalog/novosibirsk/"
    event_prefix = "/event/"
    label = "Дело MBA — первоисточники"
    primary_only = True
