import { getPublishedArticle } from '../api/server';
import { ApiNotFoundError } from '../api/http';
import { blogSlug } from '../domain/blog';
import type { Article } from '../api/types';

/** Published articles by slug, in the given order. Missing, unpublished or unreachable ones are dropped: no link ever points to a 404. */
export async function loadArticles(slugs: string[], limit = 3): Promise<Pick<Article, 'slug' | 'title' | 'excerpt'>[]> {
  const found = await Promise.all([...new Set(slugs)].filter(slug => blogSlug(slug)).map(async slug => {
    try { return await getPublishedArticle(slug); } catch (error) { if (error instanceof ApiNotFoundError) return null; return null; }
  }));
  return found.filter((item): item is Article => item !== null).slice(0, limit);
}

export function ArticleLinks({ articles, heading = 'Полезные статьи', id = 'article-links-heading' }: { articles: Pick<Article, 'slug' | 'title'>[]; heading?: string; id?: string }) {
  if (!articles.length) return null;
  return <section className="category-panel" aria-labelledby={id}>
    <div className="section-heading"><div><p className="eyebrow">Блог</p><h2 id={id}>{heading}</h2></div><a href="/blog">Все статьи →</a></div>
    <div className="category-links">{articles.map(item => <a key={item.slug} href={`/blog/${item.slug}`}>{item.title}<span aria-hidden="true">↗</span></a>)}</div>
  </section>;
}
