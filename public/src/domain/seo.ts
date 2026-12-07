import type { Metadata } from 'next';
import type { Event } from '../api/types.ts';
import { eventDate, novosibirskIso } from './dates.ts';
import { attendanceMode } from './format.ts';
import { eventOffer } from './price.ts';
import { externalUrl, imagePath, indexingAllowed, siteOrigin } from './safety.ts';

/** `path` may carry a query (e.g. /events?page=2). `follow` defaults to `index`; noindex pages may still pass links on. */
export function pageMetadata(title: string, description: string, path: string, index = true, follow = index): Metadata {
  const origin = siteOrigin();
  const allowed = indexingAllowed();
  const url = origin ? `${origin}${path}` : undefined;
  return {
    title, description, robots: { index: allowed && index, follow: allowed && follow },
    alternates: url ? { canonical: url } : undefined,
    openGraph: { title, description, type: 'website', locale: 'ru_RU', ...(url ? { url } : {}) },
    twitter: { card: 'summary', title, description },
  };
}

/** 404 page: own title/description, always noindex, never a canonical (the site-wide layout sets none). */
export function notFoundMetadata(): Metadata {
  const title = 'Страница не найдена — Бизнес Афиша';
  const description = 'Такой страницы нет. Перейдите на главную или в каталог мероприятий.';
  return { title, description, robots: { index: false, follow: false }, alternates: undefined,
    openGraph: { title, description, type: 'website', locale: 'ru_RU' }, twitter: { card: 'summary', title, description } };
}

/** JSON-LD is serialized from external data: "<" is escaped so no value can close the script tag. */
export function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c')
    .replace(/[\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16));
}

export function eventMetadata(event: Event): Metadata {
  const meta = pageMetadata(`${event.title} — Бизнес Афиша`, (event.description || `Деловое мероприятие. ${event.location}`).slice(0, 180), `/events/${event.id}`);
  const origin = siteOrigin();
  const image = imagePath(event.image_url);
  if (image && origin) {
    meta.openGraph = { ...meta.openGraph, images: [`${origin}${image}`] } as Metadata['openGraph'];
    meta.twitter = { ...meta.twitter, card: 'summary_large_image', images: [`${origin}${image}`] } as Metadata['twitter'];
  }
  return meta;
}

export function eventJsonLd(event: Event): string | null {
  const date = eventDate(event.datetime);
  const end = event.end_at ? eventDate(event.end_at) : null;
  const origin = siteOrigin();
  if (!origin || !date?.aware || !date.iso || event.publication_status !== 'published') return null;
  const statuses = { scheduled: 'EventScheduled', cancelled: 'EventCancelled', postponed: 'EventPostponed' };
  const image = imagePath(event.image_url);
  const offer = eventOffer(event, externalUrl(event.event_url));
  const mode = attendanceMode(event.location);
  const page = `${origin}/events/${event.id}`;
  const online = { '@type': 'VirtualLocation', url: externalUrl(event.event_url) || page };
  const place = { '@type': 'Place', name: event.location };
  const dateOnly = event.time_specified === false;
  const startFull = novosibirskIso(new Date(date.iso));
  const start = dateOnly && startFull ? startFull.slice(0, 10) : startFull;
  const endIso = dateOnly ? null : end?.aware && end.iso && Date.parse(end.iso) > Date.parse(date.iso) ? novosibirskIso(new Date(end.iso)) : null;
  if (!start) return null;
  const modes = { offline: 'OfflineEventAttendanceMode', online: 'OnlineEventAttendanceMode', mixed: 'MixedEventAttendanceMode' };
  return safeJson({
    '@context': 'https://schema.org', '@type': 'Event', name: event.title,
    description: event.description || undefined, startDate: start, endDate: endIso || undefined,
    eventStatus: `https://schema.org/${statuses[event.event_status]}`,
    eventAttendanceMode: mode ? `https://schema.org/${modes[mode]}` : undefined,
    url: page,
    image: image ? [`${origin}${image}`] : undefined,
    location: mode === 'online' ? online : mode === 'mixed' ? [place, online] : place,
    organizer: event.organizer?.name ? { '@type': 'Organization', name: event.organizer.name } : undefined,
    offers: offer || undefined,
  });
}

/** Organization + WebSite for the home page. No SearchAction: the site has no search endpoint. */
export function siteJsonLd(): string | null {
  const origin = siteOrigin();
  if (!origin) return null;
  return safeJson({ '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', '@id': `${origin}/#organization`, name: 'Бизнес Афиша', url: `${origin}/` },
    { '@type': 'WebSite', '@id': `${origin}/#website`, name: 'Бизнес Афиша', url: `${origin}/`, inLanguage: 'ru-RU', publisher: { '@id': `${origin}/#organization` } },
  ] });
}

/** BreadcrumbList; only for pages that show the same breadcrumbs. */
export function breadcrumbJsonLd(items: { name: string; path: string }[]): string | null {
  const origin = siteOrigin();
  if (!origin || !items.length) return null;
  return safeJson({ '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: `${origin}${item.path}` })) });
}
