import { cache } from 'react';
import { notFound } from 'next/navigation';
import { getCategories, getPublishedArticle, getPublishedEvents } from '../../../api/server';
import { ApiNotFoundError, ApiUnavailableError } from '../../../api/http';
import { articleJsonLd, articleMetadata, blogDate, blogSlug } from '../../../domain/blog';
import { breadcrumbJsonLd, pageMetadata } from '../../../domain/seo';
import { imagePath } from '../../../domain/safety';
import { Markdown } from '../../../components/Markdown';
import { ApiError } from '../../../components/Events';
import { CategoryBadge } from '../../../components/ui';
import { ArticleLinks, loadArticles } from '../../../components/ArticleLinks';
import { LandingLinks } from '../../../components/LandingPage';
import { EventGrid } from '../../../components/Events';
import { availableLandings } from '../../../domain/landing';
import { catalogLink } from '../../../domain/catalog';
import { CALENDAR_RANGE, CALENDAR_SLUG, linksForArticle } from '../../../domain/interlinking';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ slug: string }> };
const load = cache(async (value: string) => {
  const slug = blogSlug(value);
  if (!slug) notFound();
  try { return await getPublishedArticle(slug); }
  catch (error) { if (error instanceof ApiNotFoundError) notFound(); throw error; }
});

export async function generateMetadata({ params }: Props) {
  try { return articleMetadata(await load((await params).slug)); }
  catch (error) {
    if (!(error instanceof ApiUnavailableError)) throw error;
    return pageMetadata('Статья временно недоступна', 'Попробуйте открыть страницу позже.', '/blog', false);
  }
}

export default async function ArticlePage({ params }: Props) {
  let article;
  try { article = await load((await params).slug); } catch (error) {
    throw error;
  }
  const published = blogDate(article.published_at);
  const updated = blogDate(article.updated_at);
  const cover = imagePath(article.cover_image_url);
  const json = articleJsonLd(article);
  const links = linksForArticle(article.slug);
  const landings = links.landings.length ? await getCategories().then(all => availableLandings(all).filter(item => links.landings.includes(item.path)), () => []) : [];
  const related = await loadArticles(links.articles.filter(slug => slug !== article.slug), 3);
  const calendar = article.slug === CALENDAR_SLUG ? await getPublishedEvents(1, 12, CALENDAR_RANGE).catch(() => null) : null;
  const crumbs = breadcrumbJsonLd([{ name: 'Главная', path: '/' }, { name: 'Блог', path: '/blog' }, { name: article.title, path: `/blog/${article.slug}` }]);
  return <main id="main" className="shell main"><article className="article-page">
    <nav className="breadcrumbs" aria-label="Хлебные крошки"><a href="/">Главная</a> / <a href="/blog">Блог</a> / <span aria-current="page">{article.title}</span></nav>
    {article.category && <CategoryBadge>{article.category}</CategoryBadge>}
    <h1>{article.title}</h1>
    <p className="article-meta">{published && <time dateTime={published.iso}>{published.text}</time>}
      {published && updated && updated.text !== published.text && <> · обновлено <time dateTime={updated.iso}>{updated.text}</time></>}
      {article.author_name && <> · {article.author_name}</>}</p>
    {cover && <img className="article-cover" src={cover} alt="" width={960} height={540} />}
    {article.content && <Markdown source={article.content} />}
    {calendar && <section aria-labelledby="calendar-2027"><h2 id="calendar-2027">Опубликованные мероприятия 2027 года</h2>
      {calendar.items.length ? <><EventGrid events={calendar.items} />{calendar.total_items > calendar.items.length && <p><a href={catalogLink(CALENDAR_RANGE)}>Все мероприятия 2027 года ({calendar.total_items}) →</a></p>}</>
        : <p>Мероприятий на 2027 год пока не опубликовано. Загляните позже или посмотрите <a href="/events">каталог</a>.</p>}</section>}
    <aside className="article-links" aria-label="Афиша"><p>Найдите подходящую встречу в афише:</p>
      <p><a href="/events">Все мероприятия</a> · <a href="/events?date=weekend">Выходные</a> · <a href="/blog">Другие статьи</a></p></aside>
    <LandingLinks landings={landings} heading="Подходящие разделы афиши" id="article-landings-heading" />
    <ArticleLinks articles={related} heading="Читайте также" id="article-related-heading" />
    {json && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />}
    {crumbs && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: crumbs }} />}
  </article></main>;
}
