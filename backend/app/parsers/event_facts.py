"""Small factual fields from public event pages."""
import json
import re
from datetime import datetime

from bs4 import BeautifulSoup


def event_json_ld(soup: BeautifulSoup) -> dict:
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            data = json.loads(script.string or '')
        except (ValueError, TypeError):
            continue
        candidates = data if isinstance(data, list) else [data]
        for candidate in candidates:
            if not isinstance(candidate, dict):
                continue
            nodes = candidate.get('@graph', [candidate])
            for node in nodes if isinstance(nodes, list) else []:
                if isinstance(node, dict) and node.get('@type') == 'Event':
                    return node
    return {}


def event_date_label(event: dict) -> str | None:
    raw = event.get('startDate')
    if not isinstance(raw, str):
        return None
    try:
        value = datetime.fromisoformat(raw.replace('Z', '+00:00'))
    except ValueError:
        return None
    return value.strftime('%d.%m.%Y %H:%M') if 'T' in raw else value.strftime('%d.%m.%Y')


def visible_ruble_price(soup: BeautifulSoup) -> int | None:
    """Use a visible ticket amount; structured offers may be in kopeks."""
    prices = []
    for element in soup.select('p'):
        text = element.get_text(' ', strip=True)
        match = re.fullmatch(r'\s*(\d[\d\s\u00a0]*)\s*₽\s*', text)
        if match:
            prices.append(int(re.sub(r'\s', '', match.group(1))))
    return min(prices) if prices else None


def event_location(event: dict) -> str | None:
    """Venue address from JSON-LD. The Place name is used only when it is not the event title."""
    place = event.get('location')
    if isinstance(place, list):
        place = next((item for item in place if isinstance(item, dict)), None)
    if not isinstance(place, dict):
        return place.strip() or None if isinstance(place, str) else None
    address = place.get('address')
    parts = []
    if isinstance(address, dict):
        street = str(address.get('streetAddress') or '').strip()
        city = str(address.get('addressLocality') or '').strip()
        parts = [street] if street else []
        if city and city.lower() not in street.lower():
            parts.append(city)
    elif isinstance(address, str) and address.strip():
        parts = [address.strip()]
    if not parts:
        name = str(place.get('name') or '').strip()
        if name and name != str(event.get('name') or '').strip():
            parts = [name]
    return ', '.join(parts)[:255] or None
