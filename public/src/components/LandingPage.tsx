import { cache } from 'react';
import { notFound } from 'next/navigation';
import { getCategories, getPublishedEvents } from '../api/server';
import { catalogLink, type Search } from '../domain/catalog';
import { calendarToday } from '../domain/dates';
import { availableLandings, landingForPath, landingIndexable, landingMetadata, landingPageQuery, landingPath, type Landing } from '../domain/landing';
import { breadcrumbJsonLd } from '../domain/seo';
import { EventGrid, DateNote } from './Events';
import { EmptyState } from './ui';
import { ArticleLinks, loadArticles } from './ArticleLinks';
import { LANDING_TEXT, articlesForLanding } from '../domain/interlinking';

/**
 * One loader per request (shared by generateMetadata and the page). API failures are NOT caught: they surface as a real
 * 5xx instead of an empty 200. Unknown, absent or inactive categories are a real 404.
 */
const load = cache(async (path: string, page: number) => {
  const landing = landingForPath(path);
  if (!landing) notFound();
  const categories = await getCategories();
  const available = availableLandings(categories);
  if (!available.some(item => item.path === landing.path)) notFound();
  const [result, all] = await Promise.all([
    getPublishedEvents(page, 12, { category: landing.categorySlug, date_from: calendarToday(), date_to: '9999-12-30', sort: 'asc' }),
    getPublishedEvents(1, 1, { category: landing.categorySlug }),
  ]);
  if (page > Math.max(1, result.total_pages)) notFound();
  return { landing, available, result, indexable: landingIndexable(all.total_items) };
});

export async function landingMeta(path: string, searchParams: Promise<Search>) {
  const { page, error } = landingPageQuery(await searchParams);
  if (error) notFound();
  const data = await load(path, page);
  return landingMetadata(data.landing, page, data.indexable);
}

/** Link cards to landings; renders nothing when none is available, so no link ever points to a 404. */
export function LandingLinks({ landings, heading = 'Мероприятия по форматам', id = 'landing-links-heading', eyebrow = 'Разделы афиши' }: { landings: Landing[]; heading?: string; id?: string; eyebrow?: string | false }) {
  if (!landings.length) return null;
  return <section className="category-panel" aria-labelledby={id}>
    <div className="section-heading"><div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h2 id={id}>{heading}</h2></div></div>
    <div className="category-links">{landings.map(item => <a key={item.path} href={`/events/${item.path}`}>{item.short}<span aria-hidden="true">↗</span></a>)}</div>
  </section>;
}

export async function LandingView({ path, searchParams }: { path: string; searchParams: Promise<Search> }) {
  const { page, error } = landingPageQuery(await searchParams);
  if (error) notFound();
  const { landing, available, result } = await load(path, page);
  const category = landing.categorySlug;
  const related = available.filter(item => landing.related.includes(item.path));
  const articles = await loadArticles(articlesForLanding(landing.path));
  const text = LANDING_TEXT[landing.path] ?? [];
  const crumbs = breadcrumbJsonLd([{ name: 'Главная', path: '/' }, { name: 'Мероприятия', path: '/events' }, { name: landing.short, path: `/events/${landing.path}` }]);
  return <main id="main" className="shell main">
    <nav className="breadcrumbs" aria-label="Хлебные крошки"><a href="/">Главная</a> / <a href="/events">Мероприятия</a> / <span aria-current="page">{landing.short}</span></nav>
    <div className="page-heading"><p className="eyebrow">Новосибирск · деловые события</p><h1>{landing.h1}</h1><p className="intro">{landing.intro}</p></div>
    <nav className="quick-filters" aria-label="Быстрый выбор даты">{[['today', 'Сегодня'], ['tomorrow', 'Завтра'], ['weekend', 'Выходные']].map(([value, label]) => <a key={value} href={catalogLink({ category, date: value })}>{label}</a>)}</nav>
    <div className="section-heading"><h2>Ближайшие мероприятия</h2><p>Найдено {result.total_items}</p></div>
    <DateNote />
    {result.total_items === 0
      ? <EmptyState title="Ближайших мероприятий пока нет" text="Новые события появятся после редакционной проверки. Загляните в общий каталог." />
      : <EventGrid events={result.items} />}
    {result.total_pages > 1 && <nav className="pagination" aria-label="Страницы раздела">
      {page > 1 && <a href={landingPath(landing, page - 1)} rel="prev">← Назад</a>}
      <span>Страница {page} из {result.total_pages}</span>
      {page < result.total_pages && <a href={landingPath(landing, page + 1)} rel="next">Далее →</a>}
    </nav>}
    {text.length > 0 && <section className="description" aria-label="О разделе">{text.map(section => <div key={section.h}><h2>{section.h}</h2>{section.p.map(paragraph => <p key={paragraph}>{paragraph}</p>)}</div>)}</section>}
    <ArticleLinks articles={articles} />
    <LandingLinks landings={related} heading="Связанные разделы" id="related-heading" />
    {crumbs && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: crumbs }} />}
  </main>;
}
