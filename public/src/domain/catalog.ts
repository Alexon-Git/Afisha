import { calendarDate } from './dates.ts';

export interface CatalogQuery { date?: string; date_from?: string; date_to?: string; category?: string; categories?: string[]; months?: string[]; cost?: string; search?: string; sort?: string }
export type Search = Record<string, string | string[] | undefined>;
const KNOWN = new Set(['date', 'date_from', 'date_to', 'category', 'categories', 'months', 'cost', 'search', 'sort', 'page']);
const FILTER_ORDER = ['date', 'date_from', 'date_to', 'category', 'categories', 'months', 'cost', 'search', 'sort'] as const;
const slug = (value: string) => /^[a-z0-9_-]{1,150}$/.test(value);
const month = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && Number(value.slice(0, 4)) >= 1900 && Number(value.slice(0, 4)) <= 2099;
const list = (value: string | string[] | undefined) => value === undefined ? [] : Array.isArray(value) ? value : [value];

export function catalogQuery(search: Search) {
  const filters: CatalogQuery = {};
  let error = '';
  if (Object.keys(search).some(key => !KNOWN.has(key))) error = 'В ссылке есть неизвестные параметры.';
  for (const [key, value] of Object.entries(search)) {
    if (list(value).some(item => item.length > 150) || (Array.isArray(value) && !['categories', 'months'].includes(key))) error = 'Проверьте параметры ссылки.';
  }
  for (const key of ['date', 'date_from', 'date_to'] as const) {
    const value = search[key];
    if (typeof value !== 'string' || !value) continue;
    if (key === 'date' && ['today', 'tomorrow', 'weekend'].includes(value)) filters.date = value;
    else if (calendarDate(value)) filters[key] = value;
    else error = 'Укажите существующую дату в формате ГГГГ-ММ-ДД.';
  }
  if (filters.date_from && filters.date_to && filters.date_from > filters.date_to) error = 'Начало периода должно быть раньше окончания.';
  if (typeof search.category === 'string' && search.category) {
    if (slug(search.category)) filters.category = search.category;
    else error = 'Некорректная категория.';
  }
  for (const [key, valid] of [['categories', slug], ['months', month]] as const) {
    const values = list(search[key]).filter(Boolean);
    if (values.length > 20 || values.some(value => !valid(value))) error = 'Некорректные фильтры.';
    else if (values.length) filters[key] = [...new Set(values)].sort();
  }
  if (typeof search.cost === 'string' && search.cost) {
    if (['free', 'paid', 'unknown'].includes(search.cost)) filters.cost = search.cost;
    else error = 'Некорректная стоимость.';
  }
  if (typeof search.search === 'string' && search.search.trim()) filters.search = search.search.trim();
  if (typeof search.sort === 'string' && search.sort) {
    if (['asc', 'desc'].includes(search.sort)) filters.sort = search.sort;
    else error = 'Некорректная сортировка.';
  }
  let page = 1;
  if (search.page) {
    if (typeof search.page === 'string' && /^[1-9]\d{0,5}$/.test(search.page)) page = Number(search.page);
    else error = 'Некорректный номер страницы.';
  }
  return { filters, page, error };
}

function appendFilters(query: URLSearchParams, filters: CatalogQuery) {
  for (const key of FILTER_ORDER) {
    const value = filters[key];
    if (Array.isArray(value)) value.forEach(item => query.append(key, item));
    else if (value) query.set(key, value);
  }
}

export function catalogLink(filters: CatalogQuery, page = 1): string {
  const query = new URLSearchParams();
  appendFilters(query, filters);
  query.set('page', String(page));
  return `/events?${query}`;
}

export function eventId(value: string): number | null {
  return /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 2147483647 ? Number(value) : null;
}

/** Tracking and unknown parameters do not affect a catalog page's canonical URL. */
export function cleanSearch(search: Search): Search {
  return Object.fromEntries(Object.entries(search).filter(([key, value]) => KNOWN.has(key) && value !== '' && value !== undefined));
}

export function catalogSeo(search: Search): { valid: boolean; index: boolean; page: number; path: string } {
  const { filters, page, error } = catalogQuery(cleanSearch(search));
  if (error) return { valid: false, index: false, page, path: '/events' };
  if (filters.sort === 'asc') delete filters.sort;
  const query = new URLSearchParams();
  appendFilters(query, filters);
  const filtered = [...query.keys()].length > 0;
  if (page > 1) query.set('page', String(page));
  const text = query.toString();
  return { valid: true, index: !filtered, page, path: text ? `/events?${text}` : '/events' };
}
