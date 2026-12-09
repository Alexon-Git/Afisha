'use client';

import { useState } from 'react';

export type CarouselEvent = { title: string; image: string | null; href: string };
const preview = { title: 'Место для деловых событий', image: null, href: '/advertising' };

export function HomeAdCarousel({ events }: { events: CarouselEvent[] }) {
  const slides = events.length ? events : [preview];
  const [index, setIndex] = useState(0);
  const slide = slides[index % slides.length];
  return <section className="home-carousel" aria-label="Карусель мероприятий и рекламных мест">
    {slide.image && <img className="home-carousel-image" src={slide.image} alt="" width={1200} height={600} />}
    <div className="home-carousel-art" aria-hidden="true" />
    <div className="home-carousel-shade" />
    <div className="home-carousel-content" aria-live="polite">
      <span className="home-carousel-label">{events.length ? 'Мероприятие из афиши' : 'preview · рекламное место'}</span>
      <h2>{slide.title}</h2>
      <p>{events.length ? 'Узнайте дату, место и условия участия на странице мероприятия.' : 'Здесь появятся продвигаемые мероприятия и баннеры после подключения размещений. Действующих объявлений сейчас нет.'}</p>
      <a className="button" href={slide.href}>{events.length ? 'Подробнее о событии' : 'О размещении'} <span aria-hidden="true">↗</span></a>
    </div>
    <div className="home-carousel-controls"><button type="button" aria-label="Предыдущий слайд" onClick={() => setIndex((index + slides.length - 1) % slides.length)} disabled={slides.length === 1}>←</button><span>{String(index % slides.length + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}</span><button type="button" aria-label="Следующий слайд" onClick={() => setIndex((index + 1) % slides.length)} disabled={slides.length === 1}>→</button></div>
    {slides.length > 1 && <div className="home-carousel-dots" aria-label="Выбрать слайд">{slides.map((item, dot) => <button type="button" key={item.href} className={dot === index % slides.length ? 'active' : ''} aria-label={`Слайд ${dot + 1}`} aria-current={dot === index % slides.length ? 'true' : undefined} onClick={() => setIndex(dot)} />)}</div>}
  </section>;
}
