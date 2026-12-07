"""Hints about the same event published by several sources. Never merges or deletes anything."""
import re
from typing import Any, Dict, List

_YEAR = re.compile(r'\b20\d{2}\b')
_WORD = re.compile(r'[a-zа-яё0-9]+')
# Words that appear in many unrelated titles; they never prove two cards are the same event.
_GENERIC = {
    'форум', 'выставка', 'конференция', 'международная', 'международный', 'всероссийский', 'интенсив',
    'семинар', 'мастер', 'класс', 'курс', 'тренинг', 'для', 'при', 'как', 'что', 'это', 'или', 'про',
    'новосибирск', 'новосибирске', 'сибирь', 'сибирская', 'бизнес', 'встреча', 'день', 'дня', 'года',
    'декабря', 'января', 'февраля', 'марта', 'ноября',
}


def title_stems(title: str | None) -> frozenset:
    text = _YEAR.sub(' ', (title or '').casefold().replace('ё', 'е'))
    return frozenset(w[:5] for w in _WORD.findall(text) if len(w) >= 3 and w not in _GENERIC)


_QUOTED = re.compile(r'[«"“]([^»"”]{4,80})[»"”]')


def _quoted_names(title: str | None) -> List[frozenset]:
    return [s for s in (title_stems(q) for q in _QUOTED.findall(title or '')) if s]


def _quoted_name_matches(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    """The event's own name in «quotes» in one title is fully contained in the other title."""
    for x, y in ((a, b), (b, a)):
        stems_y = title_stems(y.get('title'))
        if any(name <= stems_y for name in _quoted_names(x.get('title'))):
            return True
    return False


def card_day(card: Dict[str, Any]) -> str | None:
    return card.get('event_date') or (card.get('start_at') or '')[:10] or None


def _same(a: str | None, b: str | None) -> bool:
    return bool(a and b and a.casefold().replace('ё', 'е').strip() == b.casefold().replace('ё', 'е').strip())


def is_possible_duplicate(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    """Same calendar day AND (near-identical title OR similar title confirmed by organizer or venue)."""
    day_a, day_b = card_day(a), card_day(b)
    if not day_a or day_a != day_b:
        return False  # recurring events on different dates are never flagged
    sa, sb = title_stems(a.get('title')), title_stems(b.get('title'))
    if not sa or not sb:
        return False
    shared = len(sa & sb)
    containment = shared / min(len(sa), len(sb))
    jaccard = shared / len(sa | sb)
    confirmed = (_same(a.get('organizer_name'), b.get('organizer_name'))
                 or _same(a.get('location'), b.get('location')))
    if jaccard >= 0.8 or _quoted_name_matches(a, b):
        return True
    return shared >= 2 and containment >= 0.8 and (confirmed or jaccard >= 0.5)


def annotate_possible_duplicates(cards: List[Dict[str, Any]]) -> None:
    """Add `possible_duplicates` (links to the other cards) to every card that has any."""
    for i, card in enumerate(cards):
        card['possible_duplicates'] = [
            {'title': other.get('title'), 'source_name': other.get('source_name'),
             'event_url': other.get('event_url') or other.get('source_url')}
            for j, other in enumerate(cards) if i != j and is_possible_duplicate(card, other)
        ]
