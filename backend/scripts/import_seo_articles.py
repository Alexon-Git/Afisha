"""Import SEO article sources as drafts. Dry run by default; --apply is required to write.

Usage (from backend/):
    python scripts/import_seo_articles.py            # validate and show the plan, writes nothing
    python scripts/import_seo_articles.py --apply    # create missing drafts; existing slugs are skipped

Never publishes and never updates an existing article. The target database comes from DATABASE_URL / settings,
so run --apply against a copy or a staging database first.
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.database import engine  # noqa: E402
from app.services.article_import import ArticleSourceError, import_drafts, load_sources  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--apply", action="store_true", help="actually create drafts (default: dry run)")
    args = parser.parse_args()
    try:
        sources = load_sources()
    except ArticleSourceError as exc:
        print(f"Ошибка источника: {exc}")
        return 1
    for item in sources:
        print(f"  {item.words:>5} слов  {item.data.slug}")
    with sessionmaker(bind=engine)() as session:
        report = import_drafts(session, sources, apply=args.apply)
    mode = "СОЗДАНО черновиков" if args.apply else "БУДЕТ создано (dry run)"
    print(f"{mode}: {len(report.created)}; пропущено существующих: {len(report.skipped)}")
    for slug in report.skipped:
        print(f"  пропущено: {slug}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
