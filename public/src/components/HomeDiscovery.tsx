'use client';

import { useRef, useState } from 'react';
import type { Category } from '../api/types';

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
  const matched = chosen.length === 1 && active.find(category => slugs[chosen[0]]?.includes(category.slug));
  const supported = !free && chosen.length <= 1 && (!chosen.length || !!matched);
  const href = matched ? `/events?category=${encodeURIComponent(matched.slug)}` : '/events';
  const toggle = (name: string) => setChosen(current => current.includes(name) ? current.filter(item => item !== name) : [...current, name]);
  return <section className="category-strip" aria-label="Категории мероприятий">
    <div className="category-strip-heading"><span>Категории</span><button type="button" className="category-scroll" aria-label="Прокрутить категории вправо" onClick={() => rail.current?.scrollBy({ left: 380, behavior: 'smooth' })}>→</button></div>
    <div className="category-rail" ref={rail} tabIndex={0} aria-label="Прокручиваемый список категорий">
      {names.map(name => <button type="button" className={chosen.includes(name) ? 'selected' : ''} aria-pressed={chosen.includes(name)} key={name} onClick={() => toggle(name)}>{name}</button>)}
      <button type="button" className={free ? 'selected' : ''} aria-pressed={free} onClick={() => setFree(value => !value)}>Бесплатные <span className="chip-preview">preview</span></button>
    </div>
    {(chosen.length > 0 || free) && <div className="category-strip-result"><span role="status">{supported ? 'Выбор можно открыть в каталоге.' : 'Мультивыбор и стоимость пока в preview; каталог откроется без этих фильтров.'}</span><a href={supported ? href : '/events'}>{supported ? 'Показать мероприятия' : 'Открыть каталог'} →</a><button type="button" onClick={() => { setChosen([]); setFree(false); }}>Сбросить</button></div>}
  </section>;
}
