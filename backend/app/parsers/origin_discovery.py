"""Find organizer links on aggregator cards; never import their editorial text."""
from urllib.parse import urlparse

from bs4 import BeautifulSoup


AGGREGATORS = {"expoafisha.ru", "delo.mba"}
EXCLUDED = {"yandex.ru", "vk.com", "t.me", "telegram.me", "youtube.com"}
LABELS = ("сайт мероприятия", "сайт организатора", "зарегистрироваться", "регистрация")


def discover_primary_links(html: str, aggregator: str) -> list[str]:
    """Return only explicitly labelled HTTPS links to third-party origins."""
    if aggregator not in AGGREGATORS:
        raise ValueError("unsupported aggregator")
    found = []
    for link in BeautifulSoup(html, "html.parser").select("a[href]"):
        label = " ".join(link.get_text(" ", strip=True).lower().split())
        if not any(word in label for word in LABELS):
            continue
        url = link["href"]
        parsed = urlparse(url)
        host = (parsed.hostname or "").lower()
        if parsed.scheme != "https" or not host or host == aggregator or host.endswith("." + aggregator):
            continue
        if any(host == excluded or host.endswith("." + excluded) for excluded in EXCLUDED):
            continue
        if url not in found:
            found.append(url)
    return found
