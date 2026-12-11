"""Dates supported by visible source text; never infer a clock from a date."""
import re
from datetime import date, datetime

MONTHS = {
    'январь': 1, 'января': 1, 'февраль': 2, 'февраля': 2,
    'март': 3, 'марта': 3, 'апрель': 4, 'апреля': 4,
    'май': 5, 'мая': 5, 'июнь': 6, 'июня': 6, 'июль': 7,
    'июля': 7, 'август': 8, 'августа': 8, 'сентябрь': 9,
    'сентября': 9, 'октябрь': 10, 'октября': 10,
    'ноябрь': 11, 'ноября': 11, 'декабрь': 12, 'декабря': 12,
}
DATE = re.compile(r'(?<!\d)(\d{1,2})\s+(' + '|'.join(MONTHS) + r')\s+(20\d{2})(?!\d)', re.I)
NUMERIC = re.compile(r'(?<!\d)(\d{1,2})\.(\d{1,2})\.(20\d{2})(?!\d)')
CLOCK = re.compile(r'^\s*(?:г\.?)?\s*(?:,|в)?\s*(\d{1,2}):(\d{2})(?!\d)')


PRICE_LABEL = re.compile(r"цен[аыу]|стоимост|скидк|действует|акци[яи]|билет", re.I)


def visible_date(text: str) -> tuple[str, str | None] | None:
    """Return a calendar date and a clock only when adjacent in one date label."""
    if PRICE_LABEL.search(text):
        return None  # "Цена действует до 25.11" is a price deadline, not the event date
    match = DATE.search(text) or NUMERIC.search(text)
    if not match:
        return None
    try:
        if match.re is DATE:
            day = date(int(match[3]), MONTHS[match[2].lower()], int(match[1]))
        else:
            day = date(int(match[3]), int(match[2]), int(match[1]))
    except ValueError:
        return None
    rest = text[match.end():]
    clock = CLOCK.match(rest)
    if clock:
        try:
            datetime(day.year, day.month, day.day, int(clock[1]), int(clock[2]))
            return day.isoformat(), f'{int(clock[1]):02d}:{clock[2]}'
        except ValueError:
            pass
    return day.isoformat(), None
