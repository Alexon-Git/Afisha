/** Static link map between articles and thematic landings. Targets are verified at render time: an unpublished article or an inactive category is never linked. */
export interface ArticleLinks { landings: string[]; articles: string[] }

export const ARTICLE_LINKS: Record<string, ArticleLinks> = {
  'gde-najti-biznes-meropriyatiya-novosibirsk': { landings: ['forums', 'conferences', 'business-breakfasts', 'networking', 'business-meetings'], articles: ['besplatnye-meropriyatiya-dlya-predprinimatelej-novosibirsk', 'kalendar-biznes-meropriyatij-novosibirsk-2027', 'biznes-kluby-novosibirsk'] },
  'biznes-zavtraki-novosibirsk': { landings: ['business-breakfasts', 'networking'], articles: ['networking-novosibirsk', 'kak-podgotovitsya-k-biznes-vstreche'] },
  'biznes-forumy-novosibirsk': { landings: ['forums', 'conferences'], articles: ['biznes-konferencii-novosibirsk', 'kak-podgotovitsya-k-biznes-vstreche'] },
  'biznes-konferencii-novosibirsk': { landings: ['conferences', 'forums'], articles: ['biznes-forumy-novosibirsk', 'kak-organizovat-biznes-meropriyatie-novosibirsk'] },
  'networking-novosibirsk': { landings: ['networking', 'business-meetings'], articles: ['biznes-kluby-novosibirsk', 'kak-podgotovitsya-k-biznes-vstreche'] },
  'biznes-kluby-novosibirsk': { landings: ['networking', 'business-meetings'], articles: ['networking-novosibirsk', 'besplatnye-meropriyatiya-dlya-predprinimatelej-novosibirsk'] },
  'besplatnye-meropriyatiya-dlya-predprinimatelej-novosibirsk': { landings: ['business-meetings', 'networking'], articles: ['gde-najti-biznes-meropriyatiya-novosibirsk', 'kalendar-biznes-meropriyatij-novosibirsk-2027'] },
  'kak-podgotovitsya-k-biznes-vstreche': { landings: ['business-meetings', 'networking'], articles: ['networking-novosibirsk', 'biznes-zavtraki-novosibirsk'] },
  'kak-organizovat-biznes-meropriyatie-novosibirsk': { landings: ['conferences', 'business-meetings'], articles: ['biznes-konferencii-novosibirsk', 'gde-najti-biznes-meropriyatiya-novosibirsk'] },
  'kalendar-biznes-meropriyatij-novosibirsk-2027': { landings: ['forums', 'conferences'], articles: ['gde-najti-biznes-meropriyatiya-novosibirsk', 'besplatnye-meropriyatiya-dlya-predprinimatelej-novosibirsk'] },
};

export const CALENDAR_SLUG = 'kalendar-biznes-meropriyatij-novosibirsk-2027';
export const CALENDAR_RANGE = { date_from: '2027-01-01', date_to: '2027-12-31', sort: 'asc' } as const;

export const linksForArticle = (slug: string): ArticleLinks => ARTICLE_LINKS[slug] ?? { landings: [], articles: [] };
/** Articles that point at a landing, in map order; the first articles are the most relevant ones. */
export const articlesForLanding = (path: string): string[] => Object.entries(ARTICLE_LINKS).filter(([, value]) => value.landings[0] === path).map(([slug]) => slug)
  .concat(Object.entries(ARTICLE_LINKS).filter(([, value]) => value.landings.slice(1).includes(path)).map(([slug]) => slug));

/** Unique body text per landing. Facts about concrete events are never written here: the list below the intro is dynamic. */
export interface Section { h: string; p: string[] }
export const LANDING_TEXT: Record<string, Section[]> = {
  forums: [
    { h: 'Что такое бизнес-форум', p: ['Форум объединяет доклады, дискуссии и деловое общение вокруг одной большой темы: отрасли, региона или направления экономики. Он обычно длится от одного дня и включает несколько форматов — пленарные заседания, секции, круглые столы.', 'Название «форум» организаторы используют свободно, поэтому судите о событии по программе: расписание, спикеры, состав участников и условия билета указываются на странице мероприятия.'] },
    { h: 'Как выбрать форум', p: ['Определите цель: знания, контакты или обзор рынка. Затем проверьте программу, организатора и то, что входит в стоимость. Страница мероприятия показывает дату, место и ссылку на регистрацию у организатора.'] },
  ],
  conferences: [
    { h: 'О деловых конференциях', p: ['Конференция строится вокруг профессиональной темы: выступления экспертов, разборы кейсов, вопросы из зала. Она подходит, когда нужен широкий взгляд на тему и несколько точек зрения сразу.', 'Для предпринимателя это способ быстро узнать об изменениях в законодательстве, инструментах продаж, финансах или управлении, не тратя недели на самостоятельный поиск.'] },
    { h: 'На что смотреть перед регистрацией', p: ['Проверьте, для кого рассчитана программа, кто выступает и что входит в билет. Если событие проходит в смешанном формате, уточните, будет ли запись. Условия и сроки регистрации определяет организатор.'] },
  ],
  'business-breakfasts': [
    { h: 'Как проходят бизнес-завтраки', p: ['Бизнес-завтрак — короткая встреча в начале дня: небольшое выступление или обсуждение и общение за столом. Он занимает один-два часа и не требует освобождать целый день.', 'Форматы различаются: от закрытых встреч клубов до открытых событий. Описание на странице мероприятия подскажет, чего ожидать.'] },
    { h: 'Кому подойдёт формат', p: ['Собственникам и руководителям, которым нужны регулярные деловые контакты и обмен опытом. Для глубокого погружения в тему больше подходят конференции и форумы.'] },
  ],
  'business-meetings': [
    { h: 'Деловые встречи в афише', p: ['В этом разделе — встречи предпринимателей и руководителей: клубные встречи, открытые обсуждения, форматы для знакомств. Обычно у встречи одна тема и небольшой круг участников.', 'Подробности — время, место, стоимость и регистрация — указаны в карточке мероприятия.'] },
    { h: 'Как получить пользу', p: ['Придите с конкретным запросом, подготовьте короткое представление о себе и напишите новым знакомым в течение нескольких дней после встречи.'] },
  ],
  networking: [
    { h: 'Что даёт нетворкинг', p: ['Нетворкинг — это осознанное построение профессиональных связей. На таких встречах главная задача — познакомиться, рассказать о себе и узнать, чем заняты другие. Контакты помогают находить клиентов, подрядчиков, партнёров и сотрудников.', 'Ценность появляется, когда у знакомства есть продолжение: переписка, повторная встреча, рекомендации.'] },
    { h: 'Как выбрать встречу', p: ['Определите, кого вы хотите встретить, и прочитайте описание: для кого событие, как организаторы помогают участникам знакомиться. Новичкам проще начинать с небольших встреч.'] },
  ],
};
