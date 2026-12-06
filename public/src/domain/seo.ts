import type { Metadata } from 'next';
import type { Event } from '../api/types.ts';
import { eventDate } from './dates.ts';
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
  // The location field is a physical venue; it is online only when it says so explicitly.
  const online = /онлайн|online|zoom|вебинар/i.test(event.location);
  return safeJson({
    '@context': 'https://schema.org', '@type': 'Event', name: event.title,
    description: event.description || undefined, startDate: date.iso,
    endDate: end?.aware && end.iso && Date.parse(end.iso) > Date.parse(date.iso) ? end.iso : undefined,
    eventStatus: `https://schema.org/${statuses[event.event_status]}`,
    eventAttendanceMode: `https://schema.org/${online ? 'OnlineEventAttendanceMode' : 'OfflineEventAttendanceMode'}`,
    url: `${origin}/events/${event.id}`,
    image: image ? [`${origin}${image}`] : undefined,
    location: online ? { '@type': 'VirtualLocation', url: externalUrl(event.event_url) || `${origin}/events/${event.id}` } : { '@type': 'Place', name: event.location },
    organizer: event.organizer?.name ? { '@type': 'Organization', name: event.organizer.name } : undefined,
    offers: offer || undefined,
    sameAs: externalUrl(event.event_url) || undefined,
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
