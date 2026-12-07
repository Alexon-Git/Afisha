"""Safe import of editorial article sources (Markdown + front matter) as DRAFTS.

Rules: only drafts are created, never published; an existing slug is skipped, never overwritten; every file is
validated with the same schema as the admin API before anything is written.
"""
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models.article import Article
from ..schemas.article import ArticleCreate
from .article_service import ArticleService, MIN_CONTENT

CONTENT_DIR = Path(__file__).resolve().parents[2] / "content" / "seo_articles"
FRONT = re.compile(r"\A---\n(.*?)\n---\n(.*)\Z", re.S)
KEYS = {"title", "slug", "excerpt", "seo_title", "seo_description", "category", "author_name"}
LINK = re.compile(r"\]\(([^)\s]+)\)")


class ArticleSourceError(ValueError):
    pass


@dataclass
class ArticleSource:
    path: Path
    data: ArticleCreate
    words: int


@dataclass
class ImportReport:
    created: List[str] = field(default_factory=list)
    skipped: List[str] = field(default_factory=list)
    errors: Dict[str, str] = field(default_factory=dict)


def parse_source(path: Path) -> ArticleSource:
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    match = FRONT.match(text)
    if not match:
        raise ArticleSourceError(f"{path.name}: нет front matter")
    meta: Dict[str, str] = {}
    for line in match.group(1).split("\n"):
        key, sep, value = line.partition(":")
        key = key.strip()
        if not sep or key not in KEYS:
            raise ArticleSourceError(f"{path.name}: неизвестная строка front matter: {line!r}")
        meta[key] = value.strip()
    body = match.group(2).strip()
    try:
        data = ArticleCreate(**meta, content=body)
    except ValidationError as exc:
        raise ArticleSourceError(f"{path.name}: {exc.errors()[0]['msg']}") from exc
    if not data.slug or path.stem != data.slug:
        raise ArticleSourceError(f"{path.name}: имя файла должно совпадать со slug")
    if not data.excerpt or not data.seo_description or len(body) < MIN_CONTENT:
        raise ArticleSourceError(f"{path.name}: статью нельзя будет опубликовать (excerpt/seo_description/content)")
    return ArticleSource(path=path, data=data, words=len(body.split()))


def load_sources(directory: Path = CONTENT_DIR) -> List[ArticleSource]:
    sources = [parse_source(path) for path in sorted(directory.glob("*.md"))]
    for attr in ("slug", "title", "seo_title", "seo_description"):
        values = [getattr(item.data, attr) for item in sources]
        if len(values) != len(set(values)):
            raise ArticleSourceError(f"повторяющееся значение поля {attr}")
    return sources


def internal_links(source: ArticleSource) -> List[str]:
    return LINK.findall(source.data.content or "")


def import_drafts(session: Session, sources: List[ArticleSource], *, apply: bool) -> ImportReport:
    report = ImportReport()
    existing = set(session.scalars(select(Article.slug)).all())
    service = ArticleService(session)
    for source in sources:
        slug: Optional[str] = source.data.slug
        if slug in existing:
            report.skipped.append(slug)
            continue
        if apply:
            service.create(source.data)
        report.created.append(slug)
    return report
