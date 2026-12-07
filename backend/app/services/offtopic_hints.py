"""Conservative marker for events that are probably not business events. Never removes anything."""
import re

# Narrow, explicit topics only. A match is a hint for the editor, not a verdict.
_MARKERS = [
    (re.compile(r'краеведени', re.I), 'Похоже на школьное или краеведческое мероприятие'),
    (re.compile(r'медитаци|пространство тишины|звукотерапи', re.I), 'Похоже на музыкальную или оздоровительную практику'),
    (re.compile(r'церемони[яи] награждения.*(конкурс|школьник|учащ)', re.I), 'Похоже на церемонию награждения конкурса, а не деловое мероприятие'),
    (re.compile(r'концерт|спектакл|стендап|детск(ий|ая|ое) (праздник|утренник)', re.I), 'Похоже на развлекательное мероприятие'),
]


def offtopic_reason(title: str | None) -> str | None:
    for pattern, reason in _MARKERS:
        if title and pattern.search(title):
            return reason
    return None
