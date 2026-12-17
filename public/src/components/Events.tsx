import { formatEventPrice } from '../domain/price';
import type { Event } from '../api/types';
import { eventPeriod } from '../domain/dates';
import { attendanceMode } from '../domain/format';
import { Poster } from './Poster';
import { CategoryBadge, EmptyState } from './ui';

export function Status({ event }: { event: Event }) {
  if (event.event_status === 'cancelled') return <p className="notice cancelled" role="status">Мероприятие отменено. Уточните информацию у организатора.</p>;
  if (event.event_status === 'postponed') return <p className="notice" role="status">Мероприятие перенесено. Новую дату уточняйте у организатора.</p>;
  return null;
}

export function EventDate({ value, endAt, timeSpecified = true }: { value: string; endAt?: string | null; timeSpecified?: boolean }) {
  const date = eventPeriod(value, endAt, timeSpecified);
  if (!date) return <span>Дата уточняется</span>;
  if (!timeSpecified) return <span>{date.label} · время уточняется</span>;
  return <time dateTime={value}>{date.label}{date.aware ? ' (Новосибирск)' : ''}</time>;
}

export function EventGrid({ events }: { events: Event[] }) {
  const visible = events.filter(event => event.publication_status === 'published');
  if (!visible.length) return <EmptyState title="Мероприятий пока нет" text="Попробуйте другие даты или категорию. Новые встречи появятся после редакционной проверки." />;
  return <div className="event-grid">{visible.map(event => <article className="event-card" key={event.id}>
    <a className="poster-link" href={`/events/${event.id}`} tabIndex={-1} aria-hidden="true"><Poster url={event.image_url} title={event.title} /></a>
    <div className="card-body"><div className="card-badges">{attendanceMode(event.location) === 'online' && <span className="online-badge">Онлайн</span>}<CategoryBadge>{event.category?.name || event.categories?.[0]?.name || 'Деловое мероприятие'}</CategoryBadge></div>
      <h3><a href={`/events/${event.id}`}>{event.title}</a></h3>
      <p className="event-time"><EventDate value={event.datetime} endAt={event.end_at} timeSpecified={event.time_specified !== false} /></p>
      {attendanceMode(event.location) !== 'online' && <p className="location">{event.venue_name || event.location}</p>}{event.audience && <p>{event.audience}</p>}<Status event={event} />
      <div className="card-bottom"><span>{formatEventPrice(event)}</span><a href={`/events/${event.id}`} aria-label={`Подробнее о мероприятии «${event.title}»`}>Подробнее <span aria-hidden="true">↗</span></a></div>
    </div>
  </article>)}</div>;
}

export function ApiError() {
  return <EmptyState alert title="Не удалось загрузить мероприятия" text="Сервис временно недоступен. Попробуйте обновить страницу позже." label="Вернуться в каталог" />;
}

