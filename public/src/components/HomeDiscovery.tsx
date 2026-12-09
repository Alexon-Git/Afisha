'use client';

import { useState } from 'react';
import type { Category } from '../api/types';

const names = ['Форумы', 'Конференции', 'Мастер-классы и тренинги', 'Бизнес-завтраки', 'Нетворкинг', 'Выставки и отраслевые события', 'Бизнес-клубы и сообщества', 'Презентации и открытия', 'Деловые встречи'];
const monthNames = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const slugs: Record<string, string[]> = {
  'Форумы': ['forums'], 'Конференции': ['conferences'], 'Бизнес-завтраки': ['business-breakfasts'],
  'Нетворкинг': ['networking'], 'Деловые встречи': ['business-meetings'],
  'Мастер-классы и тренинги': ['master-classes', 'workshops', 'trainings'],
  'Выставки и отраслевые события': ['exhibitions', 'industry-events'],
  'Бизнес-клубы и сообщества': ['business-clubs', 'communities'],
  'Презентации и открытия': ['presentations', 'openings'],
};

export function HomeDiscovery({ categories }: { categories: Category[] }) {
  const [query, setQuery] = useState('');
  const [months, setMonths] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [free, setFree] = useState(false);
  const now = new Date();
  const options = Array.from({ length: 12 }, (_, i) => { const date = new Date(now.getFullYear(), now.getMonth() + i, 1); return { value: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`, label: `${monthNames[date.getMonth()]} ${date.getFullYear()}` }; });
  const active = categories.filter(c => c.is_active);
  const matched = (name: string) => active.find(c => slugs[name]?.includes(c.slug));
  const selectedMonths = months.slice().sort();
  const monthNumbers = selectedMonths.map(value => Number(value.slice(0, 4)) * 12 + Number(value.slice(5)));
  const contiguous = monthNumbers.every((value, i) => i === 0 || value === monthNumbers[i - 1] + 1);
  const supported = !query.trim() && !free && chosen.length <= 1 && (!chosen.length || !!matched(chosen[0])) && contiguous;
  const params = new URLSearchParams();
  if (selectedMonths.length) {
    const first = selectedMonths[0]; const last = selectedMonths.at(-1)!;
    params.set('date_from', `${first}-01`);
    const [year, month] = last.split('-').map(Number);
    params.set('date_to', `${last}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`);
  }
  if (chosen.length === 1 && matched(chosen[0])) params.set('category', matched(chosen[0])!.slug);
  const href = `/events${params.size ? `?${params}` : ''}`;
  const toggle = (value: string, values: string[], set: (next: string[]) => void) => set(values.includes(value) ? values.filter(item => item !== value) : [...values, value]);
  return <section className="discovery" aria-labelledby="discovery-heading">
    <div className="section-heading"><div><p className="eyebrow">Найдите свою встречу</p><h2 id="discovery-heading">Подберите мероприятие</h2></div></div>
    <label className="discovery-search">Поиск по названию или теме <span className="preview-tag">preview</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Например, маркетинг или финансы" /></label>
    <fieldset><legend>Месяцы</legend><div className="discovery-chips">{options.map(month => <button type="button" className={months.includes(month.value) ? 'selected' : ''} aria-pressed={months.includes(month.value)} key={month.value} onClick={() => toggle(month.value, months, setMonths)}>{month.label}</button>)}</div></fieldset>
    <fieldset><legend>Категории</legend><div className="discovery-chips">{names.map(name => <button type="button" className={chosen.includes(name) ? 'selected' : ''} aria-pressed={chosen.includes(name)} key={name} onClick={() => toggle(name, chosen, setChosen)}>{name}</button>)}</div></fieldset>
    <label className="free-choice"><input type="checkbox" checked={free} onChange={event => setFree(event.target.checked)} /> Только бесплатные <span className="preview-tag">preview</span></label>
    {!supported && <p className="discovery-note" role="status">Выбранное сочетание фильтров пока в preview: поиск, несколько категорий, несмежные месяцы и стоимость ещё не подключены к каталогу. Можно открыть каталог и уточнить выбор там.</p>}
    <div className="discovery-actions"><a className="button" href={supported ? href : '/events'}>{supported ? 'Показать мероприятия' : 'Открыть каталог'} <span aria-hidden="true">↗</span></a><button type="button" className="button-secondary" onClick={() => { setQuery(''); setMonths([]); setChosen([]); setFree(false); }}>Сбросить</button></div>
  </section>;
}
