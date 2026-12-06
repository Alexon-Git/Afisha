import { notFound, unstable_rethrow } from 'next/navigation';
import { getCategories, getPublishedEvents } from '../../api/server';
import { catalogLink, catalogQuery, type Search } from '../../domain/catalog';
import { pageMetadata } from '../../domain/seo';
import { EventGrid, ApiError, DateNote } from '../../components/Events';
import { Filters } from '../../components/Filters';
import { DateScroller } from '../../components/DateScroller';

export const dynamic = 'force-dynamic';
export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const { page, error } = catalogQuery(search);
  // Plain pagination (?page=N) is indexable with a self canonical; any filter or invalid parameter is noindex,follow with canonical to the catalog.
  const plain = !error && Object.keys(search).every(key => key === 'page' || !search[key]);
  const path = plain && page > 1 ? `/events?page=${page}` : '/events';
  return pageMetadata(page > 1 && plain ? `Каталог деловых мероприятий, страница ${page} — Бизнес Афиша` : 'Каталог деловых мероприятий — Бизнес Афиша',
    'Встречи, конференции и деловые события Новосибирска. Выберите даты и категорию.', path, plain, true);
}

export default async function Catalog({ searchParams }: { searchParams: Promise<Search> }) {
  const { filters, page, error } = catalogQuery(await searchParams);
  if (error) return <main id="main" className="shell main"><h1>Проверьте ссылку</h1><p role="alert">{error}</p><a href="/events">Открыть каталог</a></main>;
  try {
    const [result, categories] = await Promise.all([getPublishedEvents(page, 12, filters), getCategories()]);
    // A page beyond the last one does not exist: real 404 instead of an indexable empty 200.
    if (page > Math.max(1, result.total_pages)) notFound();
    return <main id="main" className="shell main">
      <div className="page-heading"><p className="eyebrow">Новосибирск · деловые события</p><h1>Каталог мероприятий</h1></div>
      <nav className="quick-filters" aria-label="Быстрый выбор даты">{[['today', 'Сегодня'], ['tomorrow', 'Завтра'], ['weekend', 'Выходные']].map(([value, label]) => <a key={value} className={filters.date === value ? 'selected' : ''} href={catalogLink({ category: filters.category, date: value })}>{label}</a>)}</nav>
      <section className="calendar-panel" aria-label="Календарь"><DateScroller filters={filters} /></section>
      <Filters filters={filters} categories={categories} />
      <div className="section-heading"><h2>Мероприятия</h2><p>Найдено {result.total_items}</p></div>
      <DateNote />
      <EventGrid events={result.items} />
      {result.total_pages > 1 && <nav className="pagination" aria-label="Страницы каталога">
        {page > 1 && <a href={catalogLink(filters, page - 1)} rel="prev">← Назад</a>}
        <span>Страница {page} из {result.total_pages}</span>
        {page < result.total_pages && <a href={catalogLink(filters, page + 1)} rel="next">Далее →</a>}
      </nav>}
    </main>;
  } catch (error) {
    unstable_rethrow(error);
    return <main id="main" className="shell main"><h1>Каталог мероприятий</h1><ApiError /></main>;
  }
}
