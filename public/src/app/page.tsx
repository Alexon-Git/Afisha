import { getCategories, getPublishedEvents, getPublishedArticles, getPromotions, getSiteConfig } from '../api/server';
import { calendarToday } from '../domain/dates';
import { EventGrid, ApiError, DateNote } from '../components/Events';
import { HomeDiscovery } from '../components/HomeDiscovery';
import { HomeAdCarousel } from '../components/HomeAdCarousel';
import { DateScroller } from '../components/DateScroller';
import { ArticleCard } from '../components/ui';
import { blogDate } from '../domain/blog';
import { imagePath } from '../domain/safety';
import { pageMetadata, siteJsonLd } from '../domain/seo';
import { availableLandings, type Landing } from '../domain/landing';
import { LandingLinks } from '../components/LandingPage';

export const dynamic = 'force-dynamic';
export function generateMetadata() {
  return pageMetadata('Бизнес-мероприятия Новосибирска — Бизнес Афиша', 'Актуальные бизнес-мероприятия Новосибирска: форумы, конференции, бизнес-завтраки и нетворкинг. Расписание, стоимость и регистрация.', '/');
}

export default async function HomePage() {
  const site = siteJsonLd();
  let content;
  let promotions: Awaited<ReturnType<typeof getPromotions>> = [];
  let telegramUrl: string | null = null;
  let allCategories: Awaited<ReturnType<typeof getCategories>> = [];
  let articles: Awaited<ReturnType<typeof getPublishedArticles>>['items'] = [];
  let landings: Landing[] = [];
  try {
    const result = await getPublishedEvents(1, 6, { date_from: calendarToday(), date_to: '9999-12-30', sort: 'asc' });
    content = <EventGrid events={result.items} />;

  } catch { content = <ApiError />; }
  try { promotions = await getPromotions(); } catch { /* no placements until configured */ }
  try { telegramUrl = (await getSiteConfig()).telegram_url; } catch { /* no channel until configured */ }
  try { allCategories = await getCategories(); landings = availableLandings(allCategories); } catch { /* optional categories */ }
  try { articles = (await getPublishedArticles(1, 3)).items; } catch { /* optional articles */ }
  return <main id="main" className="shell main home-v2">
    <h1 className="home-seo-title">Бизнес-мероприятия Новосибирска</h1>
    <HomeAdCarousel promotions={promotions} />
    <section className="calendar-panel" aria-labelledby="calendar-heading"><div className="section-heading"><div><p className="eyebrow">Планируйте встречи</p><h2 id="calendar-heading">Календарь мероприятий</h2></div></div><DateScroller /><HomeDiscovery categories={allCategories} /></section>
    <section className="home-events" aria-labelledby="events-heading"><div className="section-heading"><div><p className="eyebrow">Ближайшие мероприятия</p><h2 id="events-heading">Афиша города</h2></div><a href="/events">Весь каталог →</a></div>
      <DateNote />{content}<LandingLinks landings={landings} />
    </section>
    <section id="telegram" className="telegram-panel"><div>{telegramUrl && <span className="preview-tag">Telegram</span>}<h2>Весь бизнес-движ города здесь</h2><p>{telegramUrl ? 'Анонсы и новости деловых событий.' : 'Канал пока не подключён. Актуальные мероприятия уже доступны в каталоге.'}</p></div><a className="button button-secondary" href={telegramUrl || '/events'} target={telegramUrl ? '_blank' : undefined} rel={telegramUrl ? 'noopener noreferrer' : undefined}>{telegramUrl ? 'Открыть Telegram ↗' : 'Смотреть каталог →'}</a></section>
    <section className="home-articles" aria-labelledby="articles-heading"><div className="section-heading"><div><p className="eyebrow">Полезное чтение</p><h2 id="articles-heading">Статьи для предпринимателей</h2></div><a href="/blog">Все статьи →</a></div>{articles.length > 0 ? <div className="article-grid">{articles.map(a => <ArticleCard key={a.slug} href={`/blog/${a.slug}`} title={a.title} excerpt={a.excerpt || ''} tag={a.category || undefined} image={imagePath(a.cover_image_url)} date={blogDate(a.published_at)} />)}</div> : <p className="date-note">Опубликованные статьи появятся здесь после редакционной проверки.</p>}</section>
    <section className="partner-panel"><p className="eyebrow">Для организаторов</p><h2>Расскажите о деловом событии</h2><p>В афише публикуются мероприятия после редакционной проверки. В демо можно отправить тестовую заявку без оплаты.</p><a className="button" href="/advertising">Оставить тестовую заявку</a></section>
    {site && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: site }} />}
  </main>;
}
