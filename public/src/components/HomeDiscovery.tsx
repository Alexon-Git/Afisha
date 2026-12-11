'use client';

import { useRef, useState } from 'react';
import type { Category } from '../api/types';
import { catalogLink } from '../domain/catalog';

const names = ['Форумы', 'Конференции', 'Мастер-классы и тренинги', 'Бизнес-завтраки', 'Нетворкинг', 'Выставки и отраслевые события', 'Бизнес-клубы и сообщества', 'Презентации и открытия', 'Деловые встречи'];
const slugs: Record<string, string[]> = {
  'Форумы': ['forums'], 'Конференции': ['conferences'], 'Бизнес-завтраки': ['business-breakfasts'],
  'Нетворкинг': ['networking'], 'Деловые встречи': ['business-meetings'],
  'Мастер-классы и тренинги': ['master-classes', 'workshops', 'trainings'],
  'Выставки и отраслевые события': ['exhibitions', 'industry-events'],
  'Бизнес-клубы и сообщества': ['business-clubs', 'communities'],
  'Презентации и открытия': ['presentations', 'openings'],
};

export function HomeDiscovery({ categories }: { categories: Category[] }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [free, setFree] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  const active = categories.filter(category => category.is_active);
  const selected = chosen.flatMap(name => active.filter(category => slugs[name]?.includes(category.slug)).map(category => category.slug));
  const unavailable = chosen.filter(name => !active.some(category => slugs[name]?.includes(category.slug)));
  const href = catalogLink({ categories: selected, cost: free ? 'free' : undefined });
  const toggle = (name: string) => setChosen(current => current.includes(name) ? current.filter(item => item !== name) : [...current, name]);
  return <section className="category-strip" aria-label="Категории мероприятий">
    <div className="category-strip-heading"><span>Категории</span><button type="button" className="category-scroll" aria-label="Прокрутить категории вправо" onClick={() => rail.current?.scrollBy({ left: 380, behavior: 'smooth' })}>→</button></div>
    <div className="category-rail" ref={rail} tabIndex={0} aria-label="Прокручиваемый список категорий">
      {names.map(name => <button type="button" className={chosen.includes(name) ? 'selected' : ''} aria-pressed={chosen.includes(name)} key={name} onClick={() => toggle(name)}>{name}</button>)}
      <button type="button" className={free ? 'selected' : ''} aria-pressed={free} onClick={() => setFree(value => !value)}>Бесплатные</button>
    </div>
    {(chosen.length > 0 || free) && <div className="category-strip-result"><span role="status">{unavailable.length ? `Пока нет рубрик: ${unavailable.join(', ')}.` : 'Выбранные фильтры откроются в каталоге.'}</span><a href={href}>Показать мероприятия →</a><button type="button" onClick={() => { setChosen([]); setFree(false); }}>Сбросить</button></div>}
  </section>;
}
