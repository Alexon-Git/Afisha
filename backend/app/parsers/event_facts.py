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
