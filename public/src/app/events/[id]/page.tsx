import { formatEventPrice } from '../../../domain/price';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { getPublishedEvent } from '../../../api/server';
import { ApiNotFoundError, ApiUnavailableError } from '../../../api/http';
import { eventId } from '../../../domain/catalog';
import { eventJsonLd, eventMetadata, pageMetadata } from '../../../domain/seo';
import { externalUrl } from '../../../domain/safety';
import { landingByCategory } from '../../../domain/landing';
import { EventDate, Status, DateNote, ApiError } from '../../../components/Events';
import { Poster } from '../../../components/Poster';
import { EventViewTracker } from '../../../components/EventViewTracker';
import { Button, CategoryBadge } from '../../../components/ui';
import { ArticleLinks, loadArticles } from '../../../components/ArticleLinks';
import { articlesForLanding } from '../../../domain/interlinking';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ id: string }> };
const load = cache(async (value: string) => {
  const id = eventId(value);
  if (!id) notFound();
  try {
    const event = await getPublishedEvent(id);
    if (event.publication_status !== 'published') notFound();
    return event;
  } catch (error) {
    if (error instanceof ApiNotFoundError) notFound();
    throw error;
  }
});

export async function generateMetadata({ params }: Props) {
  try {
    const event = await load((await params).id);
    return eventMetadata(event);
  } catch (error) {
    if (!(error instanceof ApiUnavailableError)) throw error;
    return pageMetadata('Мероприятие временно недоступно', 'Попробуйте открыть страницу позже.', '/events', false);
  }
}

export default async function EventPage({ params }: Props) {
  // Missing/hidden events are resolved before rendering or streaming any body.
  let event;
  try { event = await load((await params).id); } catch (error) {
    throw error;
  }
  const url = externalUrl(event.event_url);
  const source = externalUrl(event.source);
  const json = eventJsonLd(event);
  const active = event.event_status === 'scheduled';
  // Link to the thematic section only while its category is active, so the link never leads to a 404.
  const section = event.category?.is_active ? landingByCategory(event.category.slug) : undefined;
  const articles = section ? await loadArticles(articlesForLanding(section.path), 2) : [];
  return <main id="main" className="shell main detail">
    <EventViewTracker id={event.id} />
    <a className="back-link" href="/events">← В каталог мероприятий</a>
    <CategoryBadge>{event.category?.name || event.categories?.[0]?.name || 'Деловое мероприятие'}</CategoryBadge><h1 className="detail-title">{event.title}</h1>
    <Status event={event} />
    <div className="detail-grid"><div><Poster url={event.image_url} title={event.title} />
      <section className="description"><h2>О мероприятии</h2><p>{event.description || 'Подробности уточняйте у организатора.'}</p>{event.benefit && <p>{event.benefit}</p>}</section>
      {section && <p><a href={`/events/${section.path}`}>Все мероприятия раздела «{section.short}» →</a></p>}
      {source && <a href={source} target="_blank" rel="noopener noreferrer nofollow">Информация из первоисточника ↗</a>}
    </div><aside className="event-summary" aria-label="Информация о мероприятии">
      <dl>{event.audience && <><dt>Для кого</dt><dd>{event.audience}</dd></>}
        {event.participants_expected !== null && event.participants_expected !== undefined && <><dt>Ожидаемые участники</dt><dd>{event.participants_expected}{event.participants_qualifier ? ` · ${event.participants_qualifier}` : ''}</dd></>}
        {event.experts && <><dt>Эксперты</dt><dd>{event.experts}</dd></>}
        {event.venue_name && <><dt>Площадка</dt><dd>{event.venue_name}</dd></>}
        <dt>Дата и время</dt><dd><EventDate value={event.datetime} endAt={event.end_at} timeSpecified={event.time_specified !== false} /></dd><dt>Место</dt><dd>{event.location}</dd>
        {event.organizer?.name && <><dt>Организатор</dt><dd>{event.organizer.name}</dd></>}
        <dt>Стоимость</dt><dd>{formatEventPrice(event)}{event.price_terms && <span> · {event.price_terms}</span>}</dd>
      </dl><DateNote />
      {active && url ? <Button href={`/api/out/events/${event.id}`} external>Перейти к регистрации ↗</Button> : <p className="notice">{active ? 'Ссылка на регистрацию уточняется.' : 'Регистрация приостановлена. Проверьте актуальную информацию в первоисточнике.'}</p>}
    </aside></div>
    <ArticleLinks articles={articles} heading="Полезно перед встречей" id="event-articles-heading" />
    {json && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />}
  </main>;
}
