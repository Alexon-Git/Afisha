'use client';

import { useEffect, useRef, useState } from 'react';
import type { Promotion } from '../api/types';
import { imagePath } from '../domain/safety';

const preview = { id: 0, title: 'Место для деловых событий', image_url: null, href: '/advertising', cta: 'О размещении', label: null, erid: null, is_ad: false };

export function HomeAdCarousel({ promotions }: { promotions: Promotion[] }) {
  const slides = promotions.length ? promotions : [preview];
  const [index, setIndex] = useState(0);
  const root = useRef<HTMLElement>(null);
  const seen = useRef(new Set<number>());
  const slide = slides[index % slides.length];
  useEffect(() => {
    if (!slide.id || seen.current.has(slide.id) || !root.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= 0.5) && document.visibilityState === 'visible') {
        seen.current.add(slide.id);
        void fetch(`/api/promotions/${slide.id}/view`, { method: 'POST', credentials: 'same-origin' });
        observer.disconnect();
      }
    }, { threshold: 0.5 });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [slide.id]);
  return <section ref={root} className="home-carousel" aria-label="Карусель мероприятий и рекламных мест">
    {imagePath(slide.image_url) && <img className="home-carousel-image" src={imagePath(slide.image_url)!} alt="" width={1200} height={600} />}
    <div className="home-carousel-art" aria-hidden="true" />
    <div className="home-carousel-shade" />
    <div className="home-carousel-content" aria-live="polite">
      <span className="home-carousel-label">{slide.id ? (slide.is_ad ? slide.label || 'Реклама' : 'Мероприятие из афиши') : 'Рекламное место'}</span>
      <h2>{slide.title}</h2>
      <p>{slide.id ? (slide.is_ad && slide.erid ? `ERID: ${slide.erid}` : 'Узнайте подробности по ссылке.') : 'Здесь появятся мероприятия и баннеры после подключения размещений. Действующих объявлений сейчас нет.'}</p>
      <a className="button" href={slide.href}>{slide.cta} <span aria-hidden="true">↗</span></a>
    </div>
    <div className="home-carousel-controls"><button type="button" aria-label="Предыдущий слайд" onClick={() => setIndex((index + slides.length - 1) % slides.length)} disabled={slides.length === 1}>←</button><span>{String(index % slides.length + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}</span><button type="button" aria-label="Следующий слайд" onClick={() => setIndex((index + 1) % slides.length)} disabled={slides.length === 1}>→</button></div>
    {slides.length > 1 && <div className="home-carousel-dots" aria-label="Выбрать слайд">{slides.map((item, dot) => <button type="button" key={item.id} className={dot === index % slides.length ? 'active' : ''} aria-label={`Слайд ${dot + 1}`} aria-current={dot === index % slides.length ? 'true' : undefined} onClick={() => setIndex(dot)} />)}</div>}
  </section>;
}
