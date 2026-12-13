'use client';

import { useState } from 'react';
import type { Category } from '../api/types';
import { catalogLink } from '../domain/catalog';
import { calendarToday } from '../domain/dates';

const MONTHS_AHEAD = 7;

/** Current month plus the following six, built from the calendar date (Asia/Novosibirsk). */
function upcomingMonths() {
  const [year, month] = calendarToday().slice(0, 7).split('-').map(Number);
  return Array.from({ length: MONTHS_AHEAD }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 + index, 1));
    const name = new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'UTC' }).format(date);
    const label = name.charAt(0).toUpperCase() + name.slice(1);
    return { value: date.toISOString().slice(0, 7), label: index === 0 || date.getUTCMonth() === 0 ? `${label} ’${String(date.getUTCFullYear()).slice(-2)}` : label };
  });
}

const toggleItem = (list: string[], item: string) => list.includes(item) ? list.filter(value => value !== item) : [...list, item];

export function HomeDiscovery({ categories }: { categories: Category[] }) {
  const [months, setMonths] = useState<string[]>([]);
  const [slugs, setSlugs] = useState<string[]>([]);
  const [free, setFree] = useState(false);
  const active = categories.filter(category => category.is_active);
  const count = months.length + slugs.length + (free ? 1 : 0);
  const href = catalogLink({ months: months.length ? months : undefined, categories: slugs.length ? slugs : undefined, cost: free ? 'free' : undefined });
  const reset = () => { setMonths([]); setSlugs([]); setFree(false); };
  const chip = (label: string, selected: boolean, onClick: () => void, key?: string) =>
    <button type="button" key={key || label} className={selected ? 'selected' : ''} aria-pressed={selected} onClick={onClick}>{label}</button>;
  return <section className="home-filters" aria-label="Фильтры мероприятий">
    <div className="filter-group"><span className="filter-title">Когда</span>
      <div className="filter-chips" role="group" aria-label="Месяцы, можно выбрать несколько">
        {chip('Все месяцы', months.length === 0, () => setMonths([]))}
        {upcomingMonths().map(month => chip(month.label, months.includes(month.value), () => setMonths(current => toggleItem(current, month.value)), month.value))}
      </div>
    </div>
    <div className="filter-group"><span className="filter-title">Формат мероприятия</span>
      <div className="filter-chips" role="group" aria-label="Формат мероприятия, можно выбрать несколько">
        {chip('Все события', slugs.length === 0 && !free, () => { setSlugs([]); setFree(false); })}
        {active.map(category => chip(category.name, slugs.includes(category.slug), () => setSlugs(current => toggleItem(current, category.slug)), category.slug))}
        {chip('Бесплатные', free, () => setFree(value => !value))}
      </div>
    </div>
    <div className="filter-footer">
      <span className="filter-count" role="status">{count ? `Выбрано фильтров: ${count}` : 'Фильтры не выбраны'}</span>
      {count > 0 && <a className="filter-apply" href={href}>Показать мероприятия →</a>}
      <button type="button" className="filter-reset" onClick={reset} disabled={count === 0}>Сбросить</button>
    </div>
  </section>;
}
