"""SEO article sources: validity of the shipped files and safety of the draft importer. Disposable DB only."""
import re

import pytest
from sqlalchemy import select

from app.models.article import Article
from app.models.event_status import PublicationStatus
from app.services.article_import import (ArticleSourceError, CONTENT_DIR, import_drafts, internal_links, load_sources,
                                         parse_source)

EXPECTED = {
    "gde-najti-biznes-meropriyatiya-novosibirsk", "biznes-zavtraki-novosibirsk", "biznes-forumy-novosibirsk",
    "biznes-konferencii-novosibirsk", "networking-novosibirsk", "biznes-kluby-novosibirsk",
    "besplatnye-meropriyatiya-dlya-predprinimatelej-novosibirsk", "kak-podgotovitsya-k-biznes-vstreche",
    "kak-organizovat-biznes-meropriyatie-novosibirsk", "kalendar-biznes-meropriyatij-novosibirsk-2027",
}


def test_ten_valid_unique_sources():
    sources = load_sources()
    assert {s.data.slug for s in sources} == EXPECTED
    for s in sources:
        assert s.data.seo_title and len(s.data.seo_title) <= 70
        assert s.data.seo_description and len(s.data.seo_description) <= 200
        assert 600 <= s.words <= 1200, (s.data.slug, s.words)
        assert not re.search(r"^#\s", s.data.content, re.M), "H1 belongs to the page"
        assert "](/events)" in s.data.content, "каждая статья ведёт в каталог"
        for href in internal_links(s):
            assert href.startswith("/") and not href.startswith("//"), href


def test_importer_rejects_bad_sources(tmp_path):
    bad = tmp_path / "x.md"
    bad.write_text("без front matter", encoding="utf-8")
    with pytest.raises(ArticleSourceError):
        parse_source(bad)
    wrong = tmp_path / "other.md"
    wrong.write_text((CONTENT_DIR / "networking-novosibirsk.md").read_text(encoding="utf-8"), encoding="utf-8")
    with pytest.raises(ArticleSourceError):
        parse_source(wrong)


def test_dry_run_writes_nothing(event_sessions):
    with event_sessions() as db:
        report = import_drafts(db, load_sources(), apply=False)
        assert len(report.created) == 10
        assert db.scalars(select(Article)).all() == []


def test_apply_creates_drafts_only_and_is_idempotent(event_sessions):
    with event_sessions() as db:
        first = import_drafts(db, load_sources(), apply=True)
        assert len(first.created) == 10 and not first.skipped
        rows = db.scalars(select(Article)).all()
        assert len(rows) == 10
        assert {r.publication_status for r in rows} == {PublicationStatus.DRAFT}
        assert all(r.published_at is None for r in rows)
    with event_sessions() as db:
        second = import_drafts(db, load_sources(), apply=True)
        assert not second.created and len(second.skipped) == 10
        assert len(db.scalars(select(Article)).all()) == 10


def test_existing_article_is_never_overwritten(event_sessions):
    with event_sessions() as db:
        db.add(Article(title="Редакторская версия", slug="networking-novosibirsk", content="правка",
                       publication_status=PublicationStatus.PUBLISHED))
        db.commit()
        report = import_drafts(db, load_sources(), apply=True)
        assert "networking-novosibirsk" in report.skipped
        item = db.scalar(select(Article).where(Article.slug == "networking-novosibirsk"))
        assert item.title == "Редакторская версия" and item.publication_status == PublicationStatus.PUBLISHED
