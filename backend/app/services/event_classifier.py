"""Central, conservative event classification shared by all parsers.

Order of trust: explicit source category (via SOURCE_CATEGORY_MAP) > unambiguous
title markers > None (left for editorial review). Attendance mode (online/offline)
is never a category. No network, no external services.
"""
import re
from typing import Iterable, NamedTuple, Optional

CATEGORY_SLUGS = (
    'business-meetings', 'conferences', 'networking',
    'workshops', 'forums', 'business-breakfasts',
)

# Source-side labels (casefolded, '_' and spaces normalised to '-') -> internal slug.
SOURCE_CATEGORY_MAP = {
    'business-meetings': 'business-meetings',
    'business-meeting': 'business-meetings',
    'деловые-встречи': 'business-meetings',
    'деловая-встреча': 'business-meetings',
    'conferences': 'conferences',
    'conference': 'conferences',
    'конференции': 'conferences',
    'конференция': 'conferences',
    'networking': 'networking',
    'нетворкинг': 'networking',
    'workshops': 'workshops',
    'workshop': 'workshops',
    'практикумы': 'workshops',
    'практикум': 'workshops',
    'forums': 'forums',
    'forum': 'forums',
    'форумы': 'forums',
    'бизнес-форумы': 'forums',
    'business-breakfasts': 'business-breakfasts',
    'business-breakfast': 'business-breakfasts',
    'бизнес-завтраки': 'business-breakfasts',
    'бизнес-завтрак': 'business-breakfasts',
}

# Title markers. 'конференци' (not 'конференц') so "конференц-зал" is not a conference.
_TITLE_RULES = (
    ('forums', re.compile(r'(?<![а-яa-z])(?:бизнес-?)?форум|(?<![a-z])forum(?![a-z])')),
    ('conferences', re.compile(r'конференци[яиюей]|(?<![a-z])conference(?![a-z])')),
    ('business-breakfasts', re.compile(r'бизнес[\s-]*завтрак|деловой\s+завтрак')),
    ('networking', re.compile(r'нетворкинг|(?<![a-z])networking(?![a-z])')),
    ('workshops', re.compile(r'практикум|воркшоп|мастер-?класс|(?<![a-z])workshop(?![a-z])')),
    ('business-meetings', re.compile(r'деловая\s+встреча|деловые\s+встречи|бизнес-?встреча')),
)


class Classification(NamedTuple):
    slug: Optional[str]
    reason: str  # source_category | title_rule | unmapped_source_category | ambiguous | no_signal


def normalize_source_category(value: Optional[str]) -> Optional[str]:
    if not value or not isinstance(value, str):
        return None
    key = re.sub(r'[\s_]+', '-', value.casefold().strip())
    return SOURCE_CATEGORY_MAP.get(key)


def classify(title: Optional[str], source_category: Optional[str] = None,
             hints: Iterable[str] = ()) -> Classification:
    """hints: extra source-confirmed text (e.g. event type label), same trust as title."""
    if source_category:
        slug = normalize_source_category(source_category)
        if slug:
            return Classification(slug, 'source_category')
        reason_if_nothing = 'unmapped_source_category'
    else:
        reason_if_nothing = 'no_signal'
    text = ' '.join(filter(None, [title or '', *hints])).casefold()
    found = {slug for slug, rx in _TITLE_RULES if rx.search(text)}
    if len(found) == 1:
        return Classification(found.pop(), 'title_rule')
    if len(found) > 1:
        return Classification(None, 'ambiguous')
    return Classification(None, reason_if_nothing)


def resolve_category_id(db, slug: Optional[str]) -> Optional[int]:
    """Id of an existing ACTIVE category with this slug, else None (never creates)."""
    if slug not in CATEGORY_SLUGS:
        return None
    from sqlalchemy import select
    from ..models.category import Category
    # Stored slugs may use '_' (e.g. business_meetings) or '-'; accept both, exact spelling first.
    variants = [slug, slug.replace('-', '_')]
    found = db.execute(select(Category.slug, Category.id).where(
        Category.slug.in_(variants), Category.is_active.is_(True))).all()
    by_slug = {row[0]: row[1] for row in found}
    return next((by_slug[v] for v in variants if v in by_slug), None)
