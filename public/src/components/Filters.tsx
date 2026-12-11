'use client';

import { useState } from 'react';
import type { Category } from '../api/types';
import type { CatalogQuery } from '../domain/catalog';
import { calendarToday } from '../domain/dates';

export function Filters({ filters, categories }: { filters: CatalogQuery; categories: Category[] }) {
  const [pending, setPending] = useState(false);
  return <form action="/events" method="get" className="filters" onSubmit={() => setPending(true)}>
    {filters.date && <input type="hidden" name="date" value={filters.date} />}
    <label>С даты<input type="date" name="date_from" defaultValue={filters.date_from || (filters.date?.includes('-') ? filters.date : '')} max="9999-12-30" /></label>
    <label>По дату<input type="date" name="date_to" defaultValue={filters.date_to || ''} max="9999-12-30" /></label>
    <label>Поиск<input type="search" name="search" maxLength={150} defaultValue={filters.search || ''} placeholder="Название или описание" /></label>
    <label>Категории<select name="categories" multiple size={4} defaultValue={filters.categories || (filters.category ? [filters.category] : [])} aria-label="Категории, можно выбрать несколько">
      {categories.filter(category => category.is_active).map(category => <option key={category.id} value={category.slug}>{category.name}</option>)}
    </select></label>
    <label>Месяцы<select name="months" multiple size={4} defaultValue={filters.months || []} aria-label="Месяцы, можно выбрать несколько">
      {Array.from({ length: 12 }, (_, index) => { const [year, start] = calendarToday().slice(0, 7).split('-').map(Number); const date = new Date(Date.UTC(year, start - 1 + index, 1)); const month = date.toISOString().slice(0, 7); return <option key={month} value={month}>{new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date)}</option>; })}
    </select></label>
    <label>Стоимость<select name="cost" defaultValue={filters.cost || ''}><option value="">Любая</option><option value="free">Бесплатно</option><option value="paid">Платно</option><option value="unknown">Не указана</option></select></label>
    <label>Порядок<select name="sort" defaultValue={filters.sort || 'asc'}><option value="asc">Сначала ближайшие даты</option><option value="desc">Сначала поздние даты</option></select></label>
    <button disabled={pending} type="submit">{pending ? 'Загружаем…' : 'Показать'}</button><a className="reset" href="/events">Сбросить</a>
  </form>;
}
