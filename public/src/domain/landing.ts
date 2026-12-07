import type { Metadata } from 'next';
import type { Category } from '../api/types.ts';
import { pageMetadata } from './seo.ts';

/**
 * Central, typed list of the ONLY indexable thematic landing pages. Nothing here is generated from user filters.
 * A landing is matched to the backend by category SLUG (never by numeric id). It exists (HTTP 200) only while that
 * category is present and active in GET /categories/; otherwise the route is a real 404, it is absent from the
 * sitemap and nobody links to it. Creating the category in the admin is therefore the whole activation step.
 */
export interface Landing {
  /** Route segment under /events. Static segments win over /events/[id]; ids are numeric, so there is no clash. */
  path: string;
  categorySlug: string;
  title: string;
  description: string;
  h1: string;
  /** Short name for breadcrumbs and link cards. */
  short: string;
  intro: string;
  /** Paths of related landings; shown only when those are available too. */
  related: string[];
}

/**
 * Indexing readiness: a landing is indexable (and listed in the sitemap) when its category holds at least this many
 * published events in total, upcoming or past. Past events do not disappear, so a quiet season does not flip the page
 * between index and noindex. Below the threshold the page stays reachable (200) but noindex and out of the sitemap.
 */
export const MIN_INDEXABLE_EVENTS = 3;
export const landingIndexable = (totalPublished: number) => Number.isInteger(totalPublished) && totalPublished >= MIN_INDEXABLE_EVENTS;

export const LANDINGS: readonly Landing[] = [
  { path: 'forums', categorySlug: 'forums', short: 'Бизнес-форумы',
    title: 'Бизнес-форумы Новосибирска — даты и регистрация',
    description: 'Предстоящие бизнес-форумы в Новосибирске. Программы, организаторы, стоимость участия и ссылки на регистрацию.',
    h1: 'Бизнес-форумы в Новосибирске',
    intro: 'Ближайшие бизнес-форумы Новосибирска из афиши: дата, место, организатор и стоимость участия. Регистрация проходит на сайте организатора.',
    related: ['conferences', 'business-breakfasts'] },
  { path: 'conferences', categorySlug: 'conferences', short: 'Конференции',
    title: 'Бизнес-конференции Новосибирска — актуальная афиша',
    description: 'Деловые конференции Новосибирска для предпринимателей и руководителей. Актуальные даты, тематики и условия участия.',
    h1: 'Бизнес-конференции Новосибирска',
    intro: 'Деловые конференции Новосибирска для предпринимателей и руководителей. У каждого мероприятия указаны дата, место, стоимость и ссылка на регистрацию у организатора.',
    related: ['forums', 'business-meetings'] },
  { path: 'business-breakfasts', categorySlug: 'business-breakfasts', short: 'Бизнес-завтраки',
    title: 'Бизнес-завтраки в Новосибирске — расписание встреч',
    description: 'Ближайшие бизнес-завтраки Новосибирска. Встречи предпринимателей, обмен опытом, деловые знакомства и регистрация.',
    h1: 'Бизнес-завтраки в Новосибирске',
    intro: 'Ближайшие бизнес-завтраки Новосибирска: утренние встречи предпринимателей для обмена опытом и знакомств. Стоимость и регистрацию смотрите на странице мероприятия.',
    related: ['networking', 'business-meetings'] },
  { path: 'business-meetings', categorySlug: 'business-meetings', short: 'Бизнес-встречи',
    title: 'Бизнес-встречи в Новосибирске — расписание деловых встреч',
    description: 'Предстоящие бизнес-встречи Новосибирска для предпринимателей и руководителей. Деловые знакомства, обмен опытом и актуальные условия участия.',
    h1: 'Бизнес-встречи в Новосибирске',
    intro: 'Предстоящие бизнес-встречи Новосибирска для предпринимателей и руководителей: деловые знакомства, обмен опытом и актуальные условия участия.',
    related: ['networking', 'business-breakfasts'] },
  { path: 'networking', categorySlug: 'networking', short: 'Нетворкинг',
    title: 'Нетворкинг в Новосибирске — знакомства и деловые связи',
    description: 'Мероприятия для нетворкинга в Новосибирске: знакомства с предпринимателями, расширение профессиональных связей и поиск партнёров по бизнесу.',
    h1: 'Нетворкинг в Новосибирске',
    intro: 'Мероприятия, где можно познакомиться с предпринимателями, расширить профессиональные связи и найти партнёров по бизнесу. Выберите событие и зарегистрируйтесь у организатора.',
    related: ['business-meetings', 'business-breakfasts'] },
];

export const landingForPath = (path: string) => LANDINGS.find(landing => landing.path === path);
export const landingByCategory = (slug: string) => LANDINGS.find(landing => landing.categorySlug === slug);

/** Landings whose backend category exists AND is active. Everything else must 404, stay out of the sitemap and out of links. */
export function availableLandings(categories: Pick<Category, 'slug' | 'is_active'>[]): Landing[] {
  const active = new Set(categories.filter(category => category.is_active).map(category => category.slug));
  return LANDINGS.filter(landing => active.has(landing.categorySlug));
}

export const landingPath = (landing: Landing, page = 1) => `/events/${landing.path}${page > 1 ? `?page=${page}` : ''}`;

/** Only `page` has meaning on a landing; unknown and analytics parameters are ignored, an invalid page is a 404. */
export function landingPageQuery(search: Record<string, string | string[] | undefined>): { page: number; error: boolean } {
  const value = search.page;
  if (value === undefined || value === '') return { page: 1, error: false };
  if (typeof value === 'string' && /^[1-9]\d{0,5}$/.test(value)) return { page: Number(value), error: false };
  return { page: 1, error: true };
}

export function landingMetadata(landing: Landing, page: number, indexable: boolean): Metadata {
  const title = page > 1 ? `${landing.title}, страница ${page}` : landing.title;
  return pageMetadata(title, landing.description, landingPath(landing, page), indexable, true);
}
