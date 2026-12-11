import { notFound, unstable_rethrow } from 'next/navigation';
import { getCategories, getPublishedEvents } from '../../api/server';
import { catalogLink, catalogQuery, catalogSeo, cleanSearch, type Search } from '../../domain/catalog';
import { pageMetadata } from '../../domain/seo';
import { EventGrid, ApiError, DateNote } from '../../components/Events';
import { Filters } from '../../components/Filters';
import { DateScroller } from '../../components/DateScroller';
import { availableLandings } from '../../domain/landing';
import { LandingLinks } from '../../components/LandingPage';

export const dynamic = 'force-dynamic';
export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }) {
  const seo = catalogSeo(await searchParams);
  // Invalid parameters render a real 404, so no metadata (and no canonical) is produced for them.
  if (!seo.valid) notFound();
  return pageMetadata(seo.index && seo.page > 1 ? `Деловые мероприятия Новосибирска — страница ${seo.page}` : 'Деловые мероприятия Новосибирска — расписание и афиша',
    'Ближайшие деловые мероприятия для предпринимателей Новосибирска. Выбирайте события по дате, формату, тематике и стоимости участия.', seo.path, seo.index, true);
}

export default async function Catalog({ searchParams }: { searchParams: Promise<Search> }) {
  const { filters, page, error } = catalogQuery(cleanSearch(await searchParams));
  if (error) notFound();
  try {
    const [result, categories] = await Promise.all([getPublishedEvents(page, 12, filters), getCategories()]);
    // A page beyond the last one does not exist: real 404 instead of an indexable empty 200.
    if (page > Math.max(1, result.total_pages)) notFound();
    return <main id="main" className="shell main">
      <div className="page-heading"><p className="eyebrow">Новосибирск · деловые события</p><h1>Календарь деловых мероприятий Новосибирска</h1></div>
      <nav className="quick-filters" aria-label="Быстрый выбор даты">{[['today', 'Сегодня'], ['tomorrow', 'Завтра'], ['weekend', 'Выходные']].map(([value, label]) => <a key={value} className={filters.date === value ? 'selected' : ''} href={catalogLink({ ...filters, date: value, date_from: undefined, date_to: undefined })}>{label}</a>)}</nav>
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
      <LandingLinks landings={availableLandings(categories)} />
    </main>;
  } catch (error) {
    // Main content unavailable: a real 5xx (temporary for crawlers) instead of an indexable 200 with an error block.
    unstable_rethrow(error);
    throw error;
  }
}
