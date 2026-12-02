# Vercel Demo — инструкция владельцу

Статус: конфигурация подготовлена в ветке `deploy/vercel-preview`, но ни один
внешний сервис этим PR не создан и публикация не выполнялась.

## Архитектура

- Vercel: Next.js public site и статическая сборка React Admin под `/admin`.
- Отдельный HTTPS backend: FastAPI с постоянным volume для `/app/app/static/uploads`.
- Отдельная PostgreSQL 17: только тестовые данные.
- Vercel проксирует `/api/*` и `/static/uploads/*` на backend. JWT-вход React
  Admin остаётся единственной авторизацией административных маршрутов.

Демонстрация публична: Vercel Authentication, Password Protection, Basic Auth
и отдельная авторизация посетителей не используются. `SITE_NOINDEX=1` добавляет
`noindex`, запрещающий индексирование добросовестным роботам, но не ограничивает
доступ и не является средством защиты данных.

## Ограничения тарифов

Vercel Hobby предназначен только для личного некоммерческого использования.
Демонстрация бизнес-продукта партнёрам может потребовать Vercel Pro; владелец
должен подтвердить допустимость использования по актуальным условиям Vercel.
Не обходите тарифные ограничения. Минимальная опубликованная цена Pro —
$20/месяц плюс стоимость backend. Бесплатная законная альтернатива Vercel —
запустить весь demo-стек на уже оплаченном владельцем сервере отдельным заданием.

## Переменные

Vercel:

- `INTERNAL_API_URL=https://<backend-host>` — HTTPS origin без пути и credentials;
- `SITE_URL=https://<vercel-host>`;
- `SITE_NOINDEX=1`;
- `AD_ENABLED=false`;
- `AD_PREVIEW=true` — только явно обозначенные заглушки, без РСЯ.

Backend/database:

- `DATABASE_URL` — отдельная demo PostgreSQL 17;
- `SECRET_KEY`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` — новые случайные значения;
- `CORS_ORIGINS=https://<vercel-host>`;
- постоянный volume на `/app/app/static/uploads`.

Секреты вводятся только в панели провайдера или локальном неотслеживаемом env.
Не помещайте их в Git, build arguments или публичные Vercel variables.

## Проверяемая последовательность публикации

1. Создать отдельные demo DB и backend; подключить постоянный uploads volume.
2. Собрать backend из `backend/Dockerfile.demo`. Startup применит Alembic,
   создаст администратора и идемпотентно добавит вымышленные demo-данные.
3. Проверить backend `/health`, загрузку/чтение изображения и JWT-вход.
4. Создать Vercel project из этой ветки и задать переменные выше.
5. Проверить preview: `/`, `/events`, `/blog`, `/advertising`, `/admin/login`,
   CRUD/публикацию, заявки, изображения и отсутствие реальных рекламных вызовов.
6. Повторить deploy и убедиться, что DB и uploads сохранились, а seed не создал
   дубликаты.

До отдельного разрешения владельца эти шаги являются инструкцией, а не
авторизацией на фактический deploy.
