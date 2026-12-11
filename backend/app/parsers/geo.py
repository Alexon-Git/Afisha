"""Geographic check for imported events. Unknown city is never treated as Novosibirsk."""
import re

NOVOSIBIRSK = 'новосибирск'

_OTHER_CITIES = [
    r'москв[аыеуой]', r'московск[а-яё]+', r'подмосков[а-яё]*', r'санкт-петербург[а-яё]*', r'петербург[а-яё]*',
    r'спб', r'ленинградск[а-яё]+', r'екатеринбург[а-яё]*', r'казан[ьи]', r'нижн[а-яё]+ новгород[а-яё]*',
    r'краснодар[а-яё]*', r'сочи', r'самар[аыеу]', r'уфа', r'уфе', r'челябинск[а-яё]*', r'омск[а-яё]*',
    r'томск[а-яё]*', r'красноярск[а-яё]*', r'кемерово', r'барнаул[а-яё]*', r'новокузнецк[а-яё]*',
    r'иркутск[а-яё]*', r'тюмен[ьи]', r'пермь', r'перми', r'ростов[а-яё]*', r'воронеж[а-яё]*',
    r'владивосток[а-яё]*', r'хабаровск[а-яё]*', r'минск[а-яё]*', r'алматы', r'астан[аыеу]',
]
_OTHER = re.compile(r'(?<![а-яё])(?:' + '|'.join(_OTHER_CITIES) + r')(?![а-яё])')


def classify_city(*texts: str | None) -> str:
    """'novosibirsk' if the text names Novosibirsk, 'other' if it names another known city, else 'unknown'."""
    text = ' '.join(t for t in texts if t).casefold().replace('ё', 'е')
    if NOVOSIBIRSK in text:
        return 'novosibirsk'
    if _OTHER.search(text):
        return 'other'
    return 'unknown'
