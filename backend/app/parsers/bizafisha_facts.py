"""Price and registration facts of a bizafisha.ru event page.

Read-only: forms are never submitted, and a form's POST address is never
returned as a user link (a modal/inline form is linked via the event page and
the form anchor).
"""
import re
from decimal import Decimal
from urllib.parse import urljoin, urlsplit, urlunsplit

from bs4 import BeautifulSoup

from ..imports.pricing import normalized_price

# Action types stored with the registration link.
APPLY, REGISTER, BUY_TICKET, DETAILS = 'apply', 'register', 'buy_ticket', 'details'

_NUM = r'((?:\d{1,3}(?:\s\d{3})+|\d+)(?:[.,]\d{1,2})?)'
_RUB = r'(?:₽|руб(?:\.|лей|ля|ль)?|р\.)'
_TAIL = r'(?:\s*/\s*(?:чел|человека|участника|билет)\.?)?'
_LABEL = re.compile(r'^(?:стоимость(?: участия)?|цена(?: билета)?|билеты?)\s*[:\-–—]?\s*', re.I)
_FREE = re.compile(r'(?:бесплатно|бесплатное участие|участие бесплатное|вход свободный|вход бесплатный)', re.I)
_REQUEST = re.compile(r'(?:стоимость |цена )?по запросу', re.I)
_RANGE = re.compile(rf'(?:от\s*)?{_NUM}\s*(?:[–—-]|до)\s*{_NUM}\s*{_RUB}{_TAIL}', re.I)
_FROM = re.compile(rf'от\s*{_NUM}\s*{_RUB}{_TAIL}', re.I)
_FIXED = re.compile(rf'{_NUM}\s*{_RUB}{_TAIL}', re.I)

UNKNOWN = ('unknown', None, None, None)


def _dec(value: str) -> Decimal:
    return Decimal(re.sub(r'\s', '', value).replace(',', '.'))


def text_price(text: str):
    """(price tuple | None, had_label). Only a whole short phrase counts; a bare
    word "регистрация" never means free participation."""
    text = re.sub(r'\s+', ' ', text).strip().rstrip('.')
    labelled = bool(_LABEL.match(text))
    body = _LABEL.sub('', text, count=1).strip().rstrip('.')
    if _FREE.fullmatch(body):
        return ('free', Decimal(0), None, None), labelled
    if _REQUEST.fullmatch(body):
        return ('by_request', None, None, None), labelled
    match = _RANGE.fullmatch(body)
    if match:
        low, high = _dec(match.group(1)), _dec(match.group(2))
        return (('range', low, high, 'RUB') if 0 < low <= high else None), labelled
    match = _FROM.fullmatch(body)
    if match:
        low = _dec(match.group(1))
        return (('from', low, None, 'RUB') if low > 0 else None), labelled
    match = _FIXED.fullmatch(body)
    if match:
        value = _dec(match.group(1))
        return (('free', Decimal(0), None, None) if value == 0 else ('fixed', value, None, 'RUB')), labelled
    return None, labelled


def _scope(soup: BeautifulSoup):
    """Event header part of <main>, before the description heading: related-event
    cards below it must not leak their prices or buttons."""
    main = soup.find('main') or soup
    html = str(main)
    cut = html.find('event_detail-h')
    return BeautifulSoup(html[:cut] if cut > 0 else html, 'html.parser'), cut <= 0


def _fmt(value):
    return None if value is None else format(value.normalize(), 'f')


def parse_price(soup: BeautifulSoup, facts: dict) -> dict:
    head, strict = _scope(soup)
    found = None
    for node in head.select('.info-tag, p, span, strong, b, div[class*="price"], div[class*="cost"]'):
        if node.find_parent(class_='modal') or node.find_parent(class_='event-description'):
            continue
        text = node.get_text(' ', strip=True)
        if not text or len(text) > 80:
            continue
        result, labelled = text_price(text)
        # Without a clear header boundary only an explicitly labelled price is trusted.
        if result and (labelled or not strict):
            found = result
            break
    if found is None:
        # Structured data is used only for an explicit free flag; amounts there may be in other units.
        try:
            structured = normalized_price(facts, [])
        except Exception:
            structured = UNKNOWN
        found = structured if structured[0] == 'free' else UNKNOWN
    kind, low, high, currency = found
    legacy = None
    if kind == 'free':
        legacy = 0
    elif kind == 'fixed' and currency == 'RUB' and low == low.to_integral_value() and low <= 2147483647:
        legacy = int(low)
    return {'price_kind': kind, 'price_amount': _fmt(low) if kind != 'free' else None,
            'price_max': _fmt(high), 'currency': currency, 'price': legacy}


def classify_action(text: str):
    t = text.lower()
    if 'заявк' in t or 'брониров' in t:
        return APPLY
    if 'зарегистр' in t or 'регистрац' in t:
        return REGISTER
    if any(word in t for word in ('купить', 'билет', 'оплат')):
        return BUY_TICKET
    if any(word in t for word in ('подробнее', 'перейти', 'на сайт', 'узнать больше')):
        return DETAILS
    return None


def _outside_page_body(el) -> bool:
    return bool(el.find_parent(class_='modal') or el.find_parent(['header', 'nav', 'footer']))


def parse_registration(soup: BeautifulSoup, page_url: str):
    """(url, action) of this event's registration control, or (None, None)."""
    base = urlunsplit(urlsplit(page_url)._replace(fragment=''))
    page = urlsplit(base)
    main = soup.find('main') or soup
    candidates = []
    for el in main.find_all(['a', 'button']):
        if _outside_page_body(el):
            continue
        text = ' '.join(el.get_text(' ', strip=True).split())
        action = classify_action(text) if text and len(text) <= 60 else None
        if not action:
            continue
        target = el.get('data-bs-target') or el.get('data-target')
        if target and target.startswith('#') and len(target) > 1:
            modal = soup.find(id=target[1:])
            if modal is None:
                continue
            form = modal.find('form')
            anchor = form.get('id') if form is not None and form.get('id') else target[1:]
            candidates.append((f'{base}#{anchor}', action))
            continue
        href = (el.get('href') or '').strip()
        if el.name != 'a' or not href or href.startswith(('#', 'javascript:', 'mailto:', 'tel:')):
            continue
        url = urljoin(base, href)
        parts = urlsplit(url)
        if (parts.scheme not in ('http', 'https') or not parts.netloc or '@' in parts.netloc
                or len(url) > 2048 or any(ord(char) < 33 for char in url)):
            continue
        if parts.netloc.lower() == page.netloc.lower():
            # Same site: only this event's own page/subpages; other events, auth and documents are not registration.
            if parts.path.rstrip('/') != page.path.rstrip('/') and not parts.path.startswith(page.path):
                continue
        candidates.append((url, action))
    for url, action in candidates:
        if action != DETAILS:
            return url, action
    # A visible (non-modal) lead form on the page itself.
    for form in main.find_all('form'):
        if _outside_page_body(form) or (form.get('method') or '').lower() != 'post':
            continue
        fields = ' '.join(f"{i.get('name') or ''} {i.get('type') or ''}" for i in form.find_all('input'))
        if not re.search(r'phone|tel|email', fields, re.I):
            continue
        submit = form.find(['button', 'input'], attrs={'type': 'submit'})
        label = (submit.get_text(' ', strip=True) or submit.get('value') or '') if submit is not None else ''
        action = classify_action(label)
        anchor = form.get('id')
        return base + (f'#{anchor}' if anchor else ''), (action if action not in (None, DETAILS) else APPLY)
    if candidates:
        return candidates[0]
    return None, None
