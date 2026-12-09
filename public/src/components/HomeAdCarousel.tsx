'use client';

import { useState } from 'react';

const slides = [
  { eyebrow: 'Возможности размещения', title: 'Здесь может появиться ваш проект', description: 'Макет рекламного места. Действующих объявлений в этом блоке нет.' },
  { eyebrow: 'Для организаторов', title: 'Расскажите о своём событии', description: 'Демонстрация второго слайда. Размещение и условия обсуждаются отдельно.' },
  { eyebrow: 'Для партнёров', title: 'Встречайтесь с деловой аудиторией', description: 'Демонстрация третьего слайда. Здесь пока нет рекламодателя.' },
];

export function HomeAdCarousel() {
  const [index, setIndex] = useState(0);
  const slide = slides[index];
  return <section className="ad-carousel" aria-label="Рекламная карусель — preview">
    <div className="ad-carousel-content" aria-live="polite"><span className="preview-tag">preview · рекламное место</span><p className="eyebrow">{slide.eyebrow}</p><h2>{slide.title}</h2><p>{slide.description}</p><a href="/advertising">Узнать о размещении →</a></div>
    <div className="ad-carousel-controls"><button type="button" className="button-secondary" aria-label="Предыдущий слайд" onClick={() => setIndex((index + slides.length - 1) % slides.length)}>←</button><span>{String(index + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}</span><button type="button" className="button-secondary" aria-label="Следующий слайд" onClick={() => setIndex((index + 1) % slides.length)}>→</button></div>
  </section>;
}
