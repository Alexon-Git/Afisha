# Передача контекста следующему агенту — Afisha

## SEO P1.1 и тематические страницы (2026-12-06, ветка `afisha-seo-indexing`, локальные коммиты, без push)

Готовы A1–A4 и этапы B–H. Создать в админке активные категории `forums` и `business-breakfasts`, назначить мероприятия; страница откроется без правок кода и попадёт в sitemap при 3+ опубликованных. Открыто: Open Graph (нужен логотип/картинка), PostalAddress (нужна структура адреса), классификация в парсерах (`bizafisha` отдаёт `business_meetings` с подчёркиванием). См. `docs/SEO_LANDINGS.md`. Перед merge: проверка в браузере на Preview.


## Повторная проверка P1-парсеров (2026-12-06)

Backend 685 passed/172 skipped; frontend 119 Jest-тестов и CRA build прошли.
Живой запуск: Infopro54 6, Экспо Афиша 17, Дело MBA 13 карточек. Тест экрана
подтверждает ввод времени Новосибирска и сохранение неготовых карточек после
отправки готовых. PR #42 уже слит на `92deeb2`; новые коммиты в feature-ветке
потребуют нового PR. Авторизованный браузер ещё не проверен.

## Дата и цена в карточках простого импорта (2026-12-06)

Bizafisha/Wize теперь читают `Event.startDate` из JSON-LD в `date_label`;
Wize читает видимую цену билета в рублях. Live: Bizafisha 7/9 дат и 0/9 цен,
Wize 6/6 дат и 4/6 цен. Пустые поля означают отсутствие пригодных данных на
странице. Точное время и часовой пояс ещё требуют редакторского подтверждения;
`start_at` не выводится из неоднозначных данных. Проверить Preview после CI.
Backend pytest: 685 passed, 172 skipped.

## P1-источники импорта (2026-12-06, `feature/p1-event-parsers`)

Infopro54 подключён как четвёртый источник простого импорта; live-проверка
вернула 6 будущих событий. Expo Афиша и Дело MBA имеют только вспомогательное
извлечение ссылок, в списке источников не появятся. Backend pytest: 682 passed,
172 skipped; frontend build успешен. Интерфейс сообщает о карточках, не
созданных из-за отсутствия времени или дублей, и оставляет их в списке.
Для «Харизмы» это открытое ограничение: дата есть, точного времени нет,
а `Event.datetime` обязателен. Перед merge проверить UI на Preview и решить,
как редактор вводит время для этих карточек.

## MVP Demo — «Харизма» (2026-12-06, ветка `MVP`)

В `EventImportService` подключён `CharismaParser`: один GET расписания после robots.txt и Crawl-delay, 14 будущих карточек при live-проверке 2026-12-06. `date_label` показан в простой админке; `start_at` не заполняется без точного времени. Перед публикацией редактор должен проверить время, место и цену. Проверить Preview: третий источник и загрузку; без авторизованного браузера публикация и создание черновиков на стенде не проверены.

## MVP Demo — отбор мероприятий в простом импорте (2026-12-06, ветка `MVP`)

На `/admin/import` все загруженные мероприятия считаются готовыми к добавлению; у карточки только «Удалить». Нижняя кнопка отправляет оставшиеся карточки в `/admin/import/simple/create`. Проверить Preview с несколькими удалениями и создание черновиков; реальный импорт зависит от текущего ответа внешних сайтов.

## MVP Demo — источники простого импорта (2026-12-06, ветка `MVP`)

Конфликт GET `/admin/import/sources` устранён: простой импорт использует `/admin/import/simple/sources`, `/fetch`, `/create`; расширенный импорт сохраняет прежний `/admin/import/sources`. Парсеры Bizafisha/Wize не изменялись. После push проверить развёртывание backend и SPA, затем с авторизованной учётной записью открыть `/admin/import` и убедиться, что видны два источника. Live-парсинг отдельно не проверен.

## MVP Demo — исправление 307 http:// редиректов (2026-12-05, ветка `MVP`, коммит `1b8ab90`)

- **Проблема:** админка на `https://afisha-m4xr.vercel.app/admin/events` получала Mixed Content: запросы `/api/admin/events/?page=1&limit=50`, `/api/categories/?include_inactive=true`, `/api/admin/organizers/` возвращали `HTTP 307 location: http://afisha-demo.duckdns.org/...`. Browser блокировал редирект с HTTPS на HTTP.
- **Первопричина:** FastAPI автоматически редиректит `/path` → `/path/` когда определён только слешевый маршрут. Uvicorn запущен с `--no-proxy-headers` (намеренно, для rate-limit client IP), поэтому `Location` строится как `http://` вместо `https://`. Vercel проксирует этот редирект браузеру → Mixed Content.
- **Решение:** добавлен дублирующий `@router.get("", include_in_schema=False)` перед каждым `@router.get("/")` на семи списковых эндпоинтах (`/categories`, `/events`, `/articles`, `/admin/events`, `/admin/organizers`, `/admin/articles`, `/admin/placement-requests`). Теперь оба варианта пути возвращают данные без редиректа.
- **Файлы:** `backend/app/routers/{categories,events,articles,admin_events,admin_organizers,admin_articles,admin_placement_requests}.py` (+1 строка каждый), новый `backend/tests/test_trailing_slash_307.py` (10 регрессий).
- **Проверено:** backend pytest **672 passed, 171 skipped**; новые регрессии 10/10 passed; `git diff --check` OK. Curl-диагностика до исправления подтвердила `307 location: http://` при запросе без слеша; после — ожидается 200/401 без `location`.
- **Выкат и проверка (2026-12-05):** `758d8c4` запушен в `MVP`, CI `Build and deploy demo backend` (run 47492242668) собрал образ, обновил backend на VPS и прошёл health check. После этого curl без `location`: `/categories?include_inactive=true` на backend и через Vercel `/api/categories/…` и `/api/events/?page=1` → 200; `/admin/events?page=1&limit=50` и `/admin/organizers` без токена → 403. Владелец подтвердил, что админка работает в браузере.
- **Не проверено:** запросы админа с токеном выполнялись только владельцем в браузере, не агентом.
- **Альтернативы не реализованы:** (1) включение `--proxy-headers --forwarded-allow-ips=<caddy_ip>` требует изменения `Dockerfile.demo` CMD и конфигурации сети, что менее безопасно без точного доверенного IP; (2) правка Caddy на VPS (добавление `rewrite @noslash {path}/` для списковых путей в `Caddyfile`) обходит проблему без пересборки backend, но не устраняет первопричину.
- **Инструкции для обновления backend на VPS:**
  1. Коммит уже в ветке `MVP` (`1b8ab90`). Push запустит CI сборку образа и автоматический деплой на VPS через GitHub Actions.
  2. После успешного деплоя проверить: `curl -sI "https://afisha-m4xr.vercel.app/api/categories/?include_inactive=true" | grep -iE '^(HTTP|location)'` — ожидается `HTTP/2 200` или `401` без строки `location`.
  3. Открыть `https://afisha-m4xr.vercel.app/admin/events` с Cmd+Shift+R (обход кеша браузера), проверить отсутствие Mixed Content в консоли и загрузку списка событий.
- **Статус:** задача закрыта, Caddy-правило не потребовалось.
- **Ограничения:** `public/next.config.ts` имеет два rewrite-правила (`/api/:path*/` и `/api/:path*`), но они не устранили проблему на Vercel (причина неизвестна, локальный Next.js dev правильно проксировал слеш). Правила оставлены как есть, вреда не приносят. Черновая правка `deploy/vercel-api-vps/Caddyfile.snippet` (`@noslash`/`rewrite`) откачена, на VPS не применялась и не нужна.

## PR-17 — SEO-блог (2026-11-25, ветка `feature/pr17-seo-blog`, PR на review)

- Backend: модель `Article` (`articles`, миграция `0009_articles` от `0008_event_pricing`), сервис `ArticleService`, публичные `GET /articles/`, `/articles/categories`, `/articles/{slug}` (только published, иначе 404), админские `/admin/articles/` (GET/POST/PUT, `publish`, `unpublish`, `archive`, `upload-cover`) под JWT.
- Статус, `published_at`, id и даты клиентом не задаются (`extra=forbid`). `published_at` ставится при первой публикации и не меняется. Slug: автогенерация из русского заголовка (транслит), уникален (409), у опубликованной статьи неизменяем (409). Публикация требует текст >= 200 символов, excerpt и seo_description (422 с полями).
- Обложка: тот же загрузчик картинок, что у событий (`EventService.save_image`), второго загрузчика нет. Город не добавлен; будущий `city_id` добавляется nullable-колонкой.
- Админка: маршрут `/admin/articles`, ссылка «Статьи» на дашборде, список/редактор/публикация/архив, предпросмотр упрощённый (текст по абзацам). Редизайна нет.
- Правила после ревью PR #37: slug статьи неизменяем с первой публикации (`published_at IS NOT NULL`), в том числе после unpublish/archive (409); обложка принимает только `/static/uploads/<32hex>.(jpg|png|webp)`, внешние https-обложки не поддерживаются; в админке «Опубликовать» недоступна при несохранённых изменениях формы.
- Public: `/blog` (SSR, `?page=`, `?category=`, индексируется только первая страница без фильтра), `/blog/[slug]` (настоящий 404), безопасный Markdown (`domain/markdown.ts`, свой парсер без зависимостей: H2–H4, абзацы, жирный/курсив, списки, цитаты, ссылки только http(s) и `/…`; HTML выводится как текст, H1 в тексте понижается до H2), Article JSON-LD без выдуманных author/image/publisher, sitemap с `/blog` и опубликованными статьями (при сбое API 503). Слот `blog_feed` после первых трёх карточек; в production скрыт без `AD_ENABLED` и валидного ID.
- Даты в блоге показываются в Asia/Novosibirsk.
- Проверено: backend `pytest` 640 passed, 171 skipped (PostgreSQL), 1 failed (`test_multipart_parsing`, падает и на PR-16B, не связан); `test_articles.py` 11/11; admin unit 107/107 и production build; public typecheck, unit 41/41, build, standalone SSR smoke PASS.
- PostgreSQL 17 (одноразовый контейнер `afisha_pr17_pg`, loopback, остановлен): весь backend `pytest` 796 passed, 26 skipped, 1 failed (`test_multipart_parsing`, тот же сбой на PR-16B). Миграция 0009 проверена вручную на PG17: upgrade с заполненной 0008 (событие сохранилось), индексы, UNIQUE slug, CHECK статуса, downgrade и повторный upgrade.
- Gateway smoke PASS с `GATEWAY_TEST_NET_PREFIX=172.30.201` (по умолчанию 172.30.123.0/29 занята); чужие контейнеры `afisha-content_*` и `afisha_preview_*` до и после не изменились.
- НЕ проверено: browser QA и скриншоты, GitHub Actions (см. PR).
- Ограничения: нет редиректов при смене slug (поэтому slug заблокирован); Markdown без таблиц, картинок и вложенных списков; нет выбора категории из списка (свободный slug-текст); нет пагинации списка в админке (первые 20).
- Downgrade `0009` удаляет все статьи; сначала бэкап.

## PR-Design — публичный редизайн (2026-11-25, PR на review, визуально принят владельцем как MVP)

- Ветка `feature/public-design-refresh` от master `577d8dd` (PR-16B уже внутри). Меняется только `public/`; backend, админка, БД, импорт не тронуты.
- Дизайн-система: `components/ui.tsx` (Container, SectionHeading, Button, CategoryBadge, EmptyState, ArticleCard), `SiteHeader`, `SiteFooter`. Токены и стили в `globals.css`: синий акцент, белые карточки, светлый фон, Inter.
- Шапка статическая (без запросов к API): ссылки на каталог и today/tomorrow/weekend. Запрос категорий в шапке ломал smoke (лишние обращения к API).
- `DateScroller` — серверный компонент, 30 дней по Asia/Novosibirsk. Клик выбирает день, клик по более позднему дню расширяет до диапазона. Состояние хранится в URL (`date_from`/`date_to`), фильтрует существующий API. На главной и в `/events`.
- `AdSlot` + `domain/adSlots.ts`: слоты home_top/middle/bottom, отключены без `AD_ENABLED=true` и валидного ID `R-X-N-N`; preview только при `NEXT_PUBLIC_AD_PREVIEW=true` вне production. `blog_feed` — для PR-17.
- `domain/calendar.ts` — чистая логика календаря (дни по Asia/Novosibirsk, выбор дня/диапазона, ссылки). Тесты `tests/calendar.test.ts`: день, диапазон, сброс, URL round-trip, границы месяца/года/29 февраля, часовой пояс.
- `/events` и `/events/[id]`: бейдж категории, кнопка регистрации через `Button`, стили пагинации/фильтров/пустых состояний, мобильные правки. Разметка цены не менялась (smoke зависит от `<dt>Стоимость</dt><dd>`).
- Gateway smoke: `deploy/tests/gateway_smoke.py` принимает `GATEWAY_TEST_NET_PREFIX` (по умолчанию 172.30.123). Чужие стеки не затрагивались; запуск с `172.30.201` — PASS, cleanup только своего проекта.
- Проверено (master `577d8dd`, PR-16B внутри): typecheck, unit 37/37, build, standalone SSR smoke PASS, gateway smoke PASS (только с `GATEWAY_TEST_NET_PREFIX=172.30.201`), `git diff --check`. Локальный preview (next dev + мок-API, 3 слота рекламы) отдал 200 на `/`, `/events`, `/events/3`.
- Ограничения: автоматической browser QA и скриншотов нет (браузера на хосте нет); дизайн принят владельцем по ручному просмотру. Тест `test_gateway_isolation` (`test_real_gateway_config_only_ignores_conflicting_environment`) и gateway smoke по умолчанию падают, пока подсеть 172.30.123.0/29 занята стеком `afisha_preview_*`; с `GATEWAY_TEST_NET_PREFIX=172.30.201` проходят. Набор не полностью зелёный в конфигурации по умолчанию.
- Не сделано: мобильное меню-«бургер» (сейчас горизонтальная полоса ссылок).

## PR-16B — точная стоимость (2026-11-25, до review/merge)

- Ветка `feature/pr16b-event-pricing` от origin/master `2b7da05` (PR #34 merged).
- Шесть состояний unknown/free/fixed/from/range/by_request. Новые суммы — Decimal,
  PostgreSQL Numeric(18,4), API-строки, ISO 4217 из проверенного списка SIX.
  Неизвестно/бесплатно/по запросу имеют NULL суммы и валюту; остальные требуют
  положительной суммы <10^14, до четырёх знаков, валюта обязательна.
- 0008 после 0007 аддитивно расширяет Event без пересоздания таблицы. Backfill
  только из старого price: NULL→unknown, 0→free, positive int32→fixed RUB.
  Старые данные не меняются, Candidate не используется для восстановления потерь.
  Shape/compat constraints блокируют противоречия; на SQLite второй — abort triggers.
- Общий pricing helper синхронизирует API/ORM: price=0 для free, int для целого fixed
  RUB в int32, иначе NULL. Partial PUT сохраняет пропущенные поля; неизменённый
  legacy price=NULL не стирает сложную цену; конфликт/замена сложной цены старым
  полем → 422 до записи. Новый kind сбрасывает зависимые поля. Даты, end_at,
  организаторы, публикация и прежняя некритичная семантика правок цены сохранены.
- SQLite Event использует ExactMoney text для всех цифр; старая candidate-схема
  Numeric не меняется, добавлен отказ при потенциальном округлении SQLite. Такие
  импорты требуют PG17. Нет молчаливого округления; PG Numeric сохраняет все суммы.
- JSON-LD jsonld-2 разбирает дроби как Decimal, учитывает Offer/AggregateOffer,
  min/max и массивы одной валюты. Не выбирает первый offer; неоднозначность →
  unknown+warning для редактора. Promote сохраняет тип/суммы/валюту, free/unknown
  очищают несущественные поля. Повторная обработка не перезаписывает Event.
- Admin: динамические поля, точные строки, валидация и полный согласованный набор
  pricing fields только при изменении стоимости. Public: общий ru-RU форматтер
  без Number для Decimal, все шесть типов на home/catalog/detail. SEO Offers не
  добавлялись, метаданные/endDate и дизайн сохранены; новые зависимости отсутствуют.
- Полный backend с отдельным PG17/tmpfs + SQLite: 807 passed, 6 skipped.
  Финальные pricing/migration targets: 41 passed; четыре process/session TZ,
  сохранность строк/OID/rootpage/metadata, bad legacy отказ до DDL, API/ORM/импорт.
  Admin 104 passed в каждой из UTC/Novosibirsk/Moscow/Los_Angeles, build успешен.
  Public 32 passed, typecheck/build/standalone SSR (все типы на трёх маршрутах) OK.
  Compileall/diff-check OK. Точный SHA/CI фиксируются в итоговом PR/отчёте.
- Browser host недоступен: мобильная визуальная QA не заявляется; SSR длинных цен
  проверен. Временный mock preview остановлен. QA-stack/afisha_content_pg17/24 события,
  production/VPS/старые worktree/stash не используются и не изменяются.
- Ограничения: D-023 и backend/MIGRATIONS.md. Перед будущим upgrade остановить старые
  binaries/writers: старые HTTP-клиенты совместимы с новым backend, старые binaries
  после 0008 не должны писать. Downgrade теряет расширенные цены, нужен backup.
  Следующее действие — независимое review PR-16B; PR-17 не начинать, merge/deploy нет.


## PR-16A — окончание и многодневные события (2026-11-25, до review/merge)

- Ветка `feature/pr16a-event-end-date`, база origin/master `af18eb3`, PR #33 merged.
- Nullable Event.end_at через UTCDateTime/EventInstant PR-8; аддитивная 0007 после
  0006, старые значения NULL, начало/старые строки не меняются. Диапазон UTC
  1900–2100 и обязательный offset сохранены. Период строго end > start; 422 до
  записи, итоговая пара при partial PUT проверяется под существующей блокировкой.
- end_at — критичная правка: published требует draft → edit → verify → publish;
  отсутствие поля сохраняет окончание, явный null очищает. Promote переносит
  окончание из Candidate; повторный promote/новое наблюдение не трогают ручной Event.
- Фильтры считают пересечение [start,end) с днями Новосибирска; NULL end остаётся
  точечным. COUNT/пагинация/сортировка/видимость сохранены; главная через тот же API
  показывает продолжающиеся события. Новый индекс без измерений не добавлялся.
- Admin использует прежние Novosibirsk-конвертеры и partial PUT, не преобразует
  неизменённые instants, сохраняет микросекунды, позволяет очистить окончание.
  Next показывает общий период на главной/каталоге/detail; JSON-LD endDate только
  при известном окончании. Цена PR-15/CSS/зависимости/инфраструктура не меняются.
- Полный backend на отдельном venv из текущих requirements: 742 passed, 6 skipped;
  SQLite + отдельный PG17 с tmpfs, synthetic populated 0006 → head, чистая цепочка,
  metadata, HTTP/workflow и четыре process/session TZ. Старый общий venv не менялся.
  Первый прогон выявил старый head в тесте и устаревший общий venv; исправлено.
- Admin: полный suite 90 passed в каждой из четырёх TZ; после уточнения обработки
  неизменённых instants целевые 49 passed во всех TZ, повторный build успешен.
  Public: typecheck/build/standalone SSR smoke успешны, 22 unit/API/domain tests
  passed в UTC, Asia/Novosibirsk, Europe/Moscow, America/Los_Angeles.
  Compileall/diff-check успешны; CI на опубликованном SHA — в итоговом PR/отчёте.
- Мобильная визуальная/browser QA не выполнялась; сетка/CSS сохранены, длинные
  периоды проверены SSR, визуальную проверку выполнить отдельно. Рабочий локальный
  QA-stack не мигрировался и не пересобирался; afisha_content_pg17/24 QA-события,
  production/VPS/stash/чужие worktree не затрагивались. Ранее потерянные окончания
  автоматически не восстанавливаются. Ограничения миграции: backend/MIGRATIONS.md.
- Следующее действие: независимое review PR-16A. Merge/deploy не выполнять.


## PR-15 — отображение стоимости (2026-11-24, до review/merge)

- Ветка `fix/pr15-free-event-price`, база origin/master `3c5a1ad` (PR #32).
- Общий `public/src/domain/price.ts`: 0 → «Бесплатно», null → «Стоимость
  уточняется», положительная цена → ru-RU + ₽. Отрицательные/нечисловые
  значения не превращаются в вымышленную цену. Главная и каталог используют
  EventGrid; подробная страница использует тот же форматтер. SEO цену не содержит.
- Добавлены 7 unit-регрессий и 9 SSR-проверок стоимости на трёх маршрутах.
  Node 24.22.3: public tests 20 passed; typecheck, production build и standalone
  smoke успешны. CI проверяется на опубликованном SHA в итоговом отчёте.
- Backend/API/БД/импорт/UI-дизайн не меняются. `afisha-content` и volume
  `afisha_content_pg17` не затронуты; работающий локальный Docker-образ не
  пересобирался. SSR использует изолированный mock API без PostgreSQL/QA-набора.
- Следующее действие: review этого PR. Расширенная модель стоимости — отдельный
  PR-16, в этой задаче не реализуется. Merge/deploy не выполнялись.


## PR #32 — P2 сетевого deadline (2026-11-23)

- Только fetcher и регрессии: единый 20с бюджет DNS -> TCP -> TLS -> headers/body,
  watchdog shutdown сокета против slow headers, timeout каждой фазы не больше
  оставшегося бюджета. Не меняются worker, dedup, UI или миграции.
- Lease остаётся 45с: старый token после HTTP не может записать кандидата или
  завершить новый lease; stop event не допускает следующего запроса. Текущий HTTP
  при shutdown ограничен сетевым deadline; DNS-потоки остаются bounded/daemon.
- Целевые SQLite/изолированная PG17: 140 passed, 2 skipped; compileall/diff-check
  успешны. Новый CI проверяется на опубликованном fix SHA в итоговом PR/отчёте.
  Production/merge/deploy не выполняются; тестовые volumes сохраняются.


## PR-14 — завершение полуавтоматического импорта (2026-11-23, до review/merge)

- Ветка `feature/pr14-complete-import`, база origin/master `1bf9e56` (PR #30/#31).
- Добавлены atomic promote/link, revisioned правка/recheck, очередь запусков,
  PostgreSQL worker с leases/fencing/retry/восстановлением, JSON-LD adapter,
  pinned-IP fetcher, дедупликация и минимальный экран React `/admin/import`.
- 0006 добавляет attempt_count и DB-триггеры provenance/неизменности run.source_id;
  0005 и Event-модель/публичные правила не меняются. Все новые Event только draft,
  verified_at=NULL. Источники не включаются seed/API; live ждёт разрешения.
- Контракт, лимиты, запуск и ограничения: [IMPORT_WORKER.md](IMPORT_WORKER.md).
- Целевые SQLite+PG17: 297 passed, 6 skipped; frontend import: 5 passed;
  существующая форма: 39 passed; полный frontend: 80 passed; React build успешен.
  Полный backend с PG17: 703 passed, 18 skipped; compileall/diff-check OK.
  Финальный CI проверяется на опубликованном HEAD в итоговом PR/отчёте.
- Production/VPS/старые volumes/stash не затрагиваются, merge/deploy запрещены.
  Следующее действие — независимое review одного итогового PR, не новая задача.


## PR-14A.2a — административная модерация импорта (2026-11-23)

- PR #30 merged: master `9e6135d934fb0b930633e6f9913f23fcb3fe81f8`,
  [merge CI 45123943836](https://github.com/Alexon-Git/Afisha/actions/runs/45123943836) success.
- Ветка feature/pr14-import-review-api. Только GET list/detail и POST approve/reject
  по `/admin/import/candidates`; реальный admin из БД, закрытые audit-поля,
  revision/status conflicts, row locks + conditional update, атомарный commit/rollback.
- Проверка source_id обоих first/last runs при каждом решении; без новой миграции.
  Это не DB-гарантия для будущего worker, его писателей нужно защитить отдельно.
- Approved требует разрешённого времени и явных решений по организатору/matches.
  Все повторы 409. Match acknowledgements сохраняются в reviewed_payload;
  CandidateMatch и Event не изменяются. Контракт: [IMPORT_REVIEW_API.md](IMPORT_REVIEW_API.md).
- Целевые SQLite/PG17: 104 passed, 4 SQLite-only concurrency skips.
  Полный backend (один прогон): 488 passed, 103 skipped, 398 warnings.
  Compileall и diff-check успешны; CI будет проверен на опубликованном HEAD.
- Схема, модели, UI, сеть/worker, link/promote, verified_at/публикация не меняются.
  Production/VPS/volumes не используются; merge/deploy запрещены в этой задаче.

## PR #30 — исправление P2 SQLite FK (2026-11-23, до повторного review)

- По независимому review исправлен только app.database: каждое SQLite-подключение
  стандартного engine включает foreign_keys=ON через connect listener.
  PostgreSQL, модели, миграция 0005, worker/API/UI не меняются.
- Регрессионный тест запускает стандартные engine/SessionLocal в отдельном процессе
  на мигрированной временной SQLite, без тестового PRAGMA listener. Проверяет два
  одновременных подключения и новое после dispose, ORM/SQL DELETE Event, SET NULL,
  lost_event_link и сохранение CandidateMatch/historical_event_id/reason_codes/score.
  До исправления тест падает; после — проходит.
- Целевой suite: 34 passed SQLite (с новой регрессией), 33 passed PostgreSQL17.
  Полный backend: 438 passed, 45 PG opt-in skipped, 344 warnings; побочных эффектов
  в прежних тестах нет. Compileall и diff-check успешны. CI проверяется на новом HEAD.
  Тестовый PostgreSQL остановлен; volumes/production/VPS не затрагивались.
- Соответствие source_id кандидата и его runs остаётся отдельной задачей до worker;
  в этом исправлении схема не расширяется. Merge/deploy не выполняются.


## PR-14A.1 — ядро хранения импорта (2026-11-23, до review/merge)

- По прямому поручению владельца реализован только слой схемы из локального
  `docs/plans/PR14_IMPORT_ARCHITECTURE.md` основной рабочей папки. Остальные части
  плана не разрешены этой задачей. База: origin/master
  `6b47007fe7a4b1bc442e6628ac3f01feac0bf12c`, PR #29 merged; merge CI
  [45117558497](https://github.com/Alexon-Git/Afisha/actions/runs/45117558497) success.
- Четыре модели в `backend/app/models/imports.py`, зарегистрированы в metadata;
  одна аддитивная миграция `0005_import_schema` от `0004_event_datetime_utc`.
  Старые модели/таблицы/данные Event и Organizer не меняются; seed нет.
- UUID запуска, строковые CHECK-статусы, FK/unique/индексы, частичный unique
  running/source, неотрицательные счётчики, положительные revisions,
  Numeric(18,4) цен, timestamptz/aware UTC, JSONB (SQLite JSON) до 16384 символов.
  `base_origin`/`base_path` хранят нормализованную идентичность источника;
  нормализация и проверка URL будут реализованы отдельно.
- Удаление Event: nullable FK SET NULL сохраняют кандидатов/matches и
  `historical_event_id` (писатель обязан передать snapshot event_id). Триггеры
  только на новых таблицах ставят отдельный флаг-предупреждение `lost_event_link`,
  не переписывая JSON и не рискуя превысить его размер при DELETE Event.
  Триггеры устанавливаются миграцией, не `metadata.create_all`.
- Только хранилище: здесь нет policy/SSRF/HTTP/парсеров, worker, API, UI,
  переходов review/revision, конвертации, автопубликации или реальных источников.
  Прямой SQL/ORM не считается авторизованным workflow; будущий сервис обязан
  проверять policy, revision, решения редактора и форму JSON. Поля VARCHAR
  ограничены PostgreSQL; SQLite не является доказательством проверок длины строк.
- Проверки: целевые import-schema **33 passed на PostgreSQL 17 + 33 passed
  на SQLite** (включая upgrade/repeat, сохранность всех прежних таблиц,
  metadata, FK/unique/CHECK, DELETE Event и отсутствие автопубликации).
  Единственный полный локальный backend-прогон: 433 passed, 45 skipped,
  4 проверки остановлены окружением (локальный порт/старая python-multipart).
  После временного подключения закреплённой python-multipart 0.0.33 и разрешения
  локального порта перепроверены только эти четыре — **4 passed**.
  Полного повторного локального прогона нет; полный suite и PG17 проверяет CI HEAD.
  Compileall и git diff --check успешны. Frontend локально не прогонялся: изменений нет.
- Downgrade удаляет импортную историю; на реальных данных требует отдельного
  backup/export и согласованного плана. Production/VPS/volumes не затронуты.


**Состояние на:** 2026-11-12  
**Репозиторий:** https://github.com/Alexon-Git/Afisha  
**Default branch:** `master`  
**Историческая база:** `main` (не удалять).

## PR-9 — админка: время и редакционный workflow (2026-11-23, до review/merge)

- База: актуальный origin/master `eba175325defe1e4a97466637c318664fb098180`;
  PR #28 merged, merge CI 45113752739 — success, все четыре jobs проверены.
  Отдельная ветка `fix/admin-event-timezone`, worktree `.worktrees/afisha-pr9`;
  прочие worktrees, локальные изменения и stash ff658e9 сохранены.
- `eventTime.ts` с date-fns-tz 3.2.0: datetime-local трактуется только в
  Asia/Novosibirsk. Пример 2026-11-23 18:00 → 11:00Z во всех TZ. Обратное
  отображение, исторический offset, границы UTC 1900–2100, неверные даты и
  неоднозначные/несуществующие местные часы покрыты тестами.
- Снимок формы и частичный PUT сохранены: без правок PUT нет; description-only
  не отправляет datetime; возвращённая к исходной дата не отправляется.
  Native input показывает до миллисекунд; неизменённые микросекунды API не
  переписываются, остаток сохраняется при смене даты без смены миллисекунд.
- В текущую форму добавлены organizer_id/event_url/source, статусы и явный verify;
  publication/status вызываются отдельно. Клиент не задаёт verified_at/статусы
  в обычном POST/PUT и не обходит 422 published edits. Несохранённые правки
  блокируют editorial actions; ошибки backend остаются видимыми в форме.
- Выявлен конкретный пробел: backend не имел списка организаторов. Добавлен
  только GET /admin/organizers/, реальный DB-admin, поля id/name без контактов;
  справочник доступен для выбора, управление/создание организаторов не добавлено.
  Публикация по-прежнему требует существующего организатора с публичным контактом.
- Полный frontend Jest: **75 passed в каждом из четырёх TZ** (UTC, Новосибирск,
  Москва, Лос-Анджелес), без моков преобразования времени. Production CRA build
  с PUBLIC_URL=/admin успешен. CI admin job теперь повторяет suite в четырёх TZ.
- Backend targeted publication/metadata: **160 passed**; полный pytest:
  **404 passed, 12 PG opt-in skipped, 344 warnings**. PG17-матрицу и gateway smoke
  проверяет unified CI нового PR; локальная PG/preview не запускались и не менялись.
  Compileall и diff --check успешны. Warnings — прежние deprecations зависимостей;
  frontend также предупреждает об устаревших Browserslist данных/React Router v7.
- Миграция 0004, публичный Next.js, production/VPS и Docker-ресурсы не менялись.
  Browser QA не выполнялась; Jest проверяет реальный datetime-local DOM, включая
  миллисекундное ограничение. Следующий шаг: independent review опубликованного
  PR и CI на точном head; merge/deploy автоматически не выполнять.

## PR-8 — исправление P2 диапазона datetime (2026-11-23)

- Причина: psycopg2 декодирует timestamptz в TZ сессии до UTCDateTime result hook;
  крайние годы Python могли переполниться уже после успешного commit.
- Общий as_utc (Pydantic EventInstant и ORM UTCDateTime) теперь проверяет UTC-момент
  в диапазоне 1900-01-01T00:00:00Z…2100-12-31T23:59:59.999999Z включительно до записи.
  Проверка offset сохранена; TimeZone PostgreSQL автоматически не меняется.
- Сначала обе границы проверены реальным PG17/psycopg2 в четырёх TZ — 8 passed.
  API/ORM регрессии: годы 1/9999, соседние микросекунды за границами, сами границы,
  обычная дата и эквивалентные offsets. После 422 POST нет строки; PUT не меняет
  ни дату, ни остальные поля; admin GET/list и последующие записи продолжают работать.
- Поисковые UTC-границы имеют отдельный DateTime bind: исключительная полночь
  после последнего допустимого дня не является записываемой датой мероприятия.
- Полный backend pytest с изолированной PG17 и SQLite/четырьмя TZ: **408 passed,
  344 warnings**. Целевые локальные проверки: 73 passed, 12 PG opt-in skipped.
  Compileall и diff --check успешны. Миграция 0004/UI/зависимости не менялись.
- Исправление публикуется отдельным коммитом в существующую ветку PR #28;
  GitHub Actions проверяются на новом head. Тестовая PG остановлена, данные и
  volumes сохранены; preview/production/VPS не затрагивались. Merge/deploy нет.

## PR-8 — готово к независимому review, до merge (2026-11-23)

- Владелец подтвердил новую пустую PostgreSQL17 и отсутствие старой БД Afisha
  с мероприятиями для сохранения: D-021, R10 снят для чистой БД.
- `fix/event-timezone-contract`, `.worktrees/afisha-pr8-current`, актуальная после
  fetch база origin/master `332f4eaa8e4f4c1d8070da76ee9d41e34938651b` (PR #27 merged,
  merge CI 45021827606 success). Старые worktrees/ветки и stash ff658e9 сохранены.
- Черновик активирован как 0004_event_datetime_utc от 0003: PG ACCESS EXCLUSIVE
  lock/5s timeout, отказ при любой строке, затем timestamptz. SQLite BEGIN IMMEDIATE,
  тот же empty guard и UTC ORM-кодирование. Downgrade/offline upgrade запрещены.
- API datetime только ISO с явным offset, нормализация UTC/Z; naive/date-only/
  numeric epoch → 422. UTCDateTime не допускает naive ORM writes, восстанавливает
  UTC из SQLite и нормализует PostgreSQL независимо от session TZ.
- Фильтры date/today/tomorrow/weekend/date_from/date_to: местные дни Новосибирска,
  UTC-полуоткрытые границы. Непредставимые UTC-границы → 400. Publication/visibility,
  critical edits и verify остаются прежними; одинаковые моменты с разными offset равны.
- Изолированная PostgreSQL17 + полный backend pytest в Linux image: **400 passed,
  336 warnings**, включая 16 time-contract/migration случаев SQLite/PG × четыре TZ.
  UTC, Asia/Novosibirsk, Europe/Moscow, America/Los_Angeles проверены для процесса,
  PG-сессии, CRUD/публикации/статусов/фильтров/сортировки и guard непустой таблицы.
  Первое локальное выполнение выявило старое сравнение строк вместо instant;
  оно исправлено. Compileall/new-file whitespace/git diff --check успешны.
- CI backend job дополнен отдельной PG17 service и PostgreSQL-матрицей на каждом PR.
  Gateway smoke fixture теперь передаёт +07:00. UI/зависимости не менялись;
  Next/CRA/gateway проверки выполняет unified CI на публикуемом head.
- PR-9 остаётся отдельным: datetime-local формы ещё зависит от TZ браузера.
  Это не исправляется неявным приписыванием зоны API. PR-14 не реализовывался.
- Test PG остановлена, БД/схемы/container/network/volume сохранены. Preview
  http://127.0.0.1:58080 не менялся. Production/сервер Харизмы не подключались,
  merge/deploy не выполнялись. Текущий GitHub CI проверять на head PR, не на базе.

## PR-8 — аудит данных, контракт ещё не внедрён (2026-11-22)

- PR #27 merged: база `332f4eaa8e4f4c1d8070da76ee9d41e34938651b`,
  [merge CI 45021827606](https://github.com/Alexon-Git/Afisha/actions/runs/45021827606)
  success, все четыре jobs. Работа в `fix/event-timezone-contract`,
  `.worktrees/afisha-pr8-current`; старый отсутствующий на диске worktree PR-8,
  его metadata/ветка и stash ff658e9 не изменены.
- Read-only аудит доступной локальной preview-БД: events=0,
  datetime=`timestamp without time zone`, head=`0003_event_metadata`,
  session TZ=Etc/UTC. Файловых БД/дампов в доступном дереве не найдено.
  Production не проверялась. Это не подтверждение отсутствия иной старой БД.
- **P0 / BLOCKED:** нужен ответ владельца: запуск только с пустой БД или
  сохранение исторических данных вне preview? Для исторических строк нет
  разрешённой копии и подтверждённой исходной зоны; автоматическая конвертация
  не выполнялась. Не утверждается, что такие строки обнаружены.
- Отдельный неактивный `backend/migration_drafts/0004_event_datetime_utc.py`
  отказывает при непустой events; не входит в Alembic versions. Проверен на
  изолированной PG17: 8 passed (empty/nonempty × UTC/Новосибирск/Москва/LA),
  сохранение пользователей/категорий/индекса и aware-момента, отказ downgrade.
- Полный backend pytest: 381 passed; 3 loopback-сценария получили sandbox
  PermissionError. Только эти 3 повторены с разрешённым bind: 3 passed.
  Это тесты существующего контракта, не нового API. Новые фильтры/aware API
  ещё не реализованы; frontend/gateway повторно не собирались.
- Compileall и git diff --check успешны. Подробности и план продолжения:
  [PR8_TIME_DATA_AUDIT.md](audits/PR8_TIME_DATA_AUDIT.md).
- Новая тестовая PG остановлена; БД/volume/container/network сохранены,
  manifest `/private/tmp/afisha-pr8-audit-g16_gp96/resources.json`.
  Прежний preview http://127.0.0.1:58080 сохранён. Модели, API, frontend,
  активные миграции не менялись; commit/push/готовый PR/deploy не выполнялись.

## PR-13 — исправление независимого review (2026-11-22)

- Все 8 вызовов GitHub Actions в `.github/workflows/backend-ci.yml` закреплены
  полными commit SHA вместо изменяемых major-тегов. Выбраны те же версии
  checkout/setup-node/setup-python, которые исполнялись в успешном CI
  45019004362 для head `2031c9320fe4e5e057118cfd937ebc942118c5c4`;
  принадлежность SHA официальным репозиториям Actions проверена через GitHub.
- Локально: YAML разобран, все uses проверены на полный SHA, сохранение
  семантики workflow после нормализации refs и `git diff --check` проверены.
  Preflight по-прежнему не распознаёт `.git`-файл worktree; ветка и статус
  проверены средствами Git. Новый CI нужно проверить после push в PR #27.
- Merge/deploy не выполнялись; VPS и Docker-ресурсы не затрагивались.

## PR-13 — общий CI и диагностика staging (2026-11-22, до review)

- Изолированная ветка `feature/unified-ci-smoke`, `.worktrees/afisha-pr13`,
  база master `38ae10e`; PR #26 merged, master backend CI 45017002695 success.
- Общий workflow в прежнем backend-ci.yml без path filters: backend-tests,
  admin-tests (PUBLIC_URL=/admin), public-tests (typecheck/unit/build/HTTP smoke),
  затем gateway-smoke (сборка FastAPI/Next/Nginx+CRA и новая PG17).
  Python 3.11, Node 24.22.3, Ubuntu 24.04; read-only GitHub permissions,
  timeouts/concurrency; secrets, push images и deploy отсутствуют.
- Smoke runners поддерживают проверенный local context default на Linux,
  desktop-linux на macOS. Чужие DOCKER_HOST/CONTEXT и данные не наследуются.
  Регрессии проверяют оба Unix sockets и отказ remote context.
- Локально: backend pytest 384 passed (328 warnings); CRA 36 passed и CI build;
  public 13 passed, typecheck/build/standalone HTTP smoke success; 10 PR-10
  isolation tests passed. Gateway suite: 5 passed, 1 безопасно BLOCKED —
  подсеть 172.30.123.0/29 занята существующим локальным preview project.
  Полный gateway smoke не запускался после отказа config-only; preview сохранён.
  Linux CI 45018323444 для code head `8ff7a0e` success: все 4 jobs;
  10+6 isolation tests, полный gateway smoke и scoped cleanup passed.
  Draft PR #27: https://github.com/Alexon-Git/Afisha/pull/27;
  независимое review ещё не выполнено.
- Известный preflight не распознаёт .git-file worktree; Git проверен отдельно.
  Python syntax (deploy/public test runners) и git diff --check успешны.
- VPS проверен по SSH только read-only: 9 running, 2 stopped другого проекта,
  свободно 2 GiB; RAM 957 MiB/available ~384 MiB, swap 845 MiB/1 GiB.
  Images/volumes все referenced, build cache shared/private 316.8 MB/0 B.
  Journal 216 MB, APT cache ~176 MiB; backups обеих баз есть за 21.11
  (содержимое и restore сейчас не проверялись). Затем владелец явно разрешил
  APT clean и vacuum архивных journal старше 7 суток: выполнены только эти
  операции. Journal 216→56 MiB, APT cache ~176 MiB→20 KiB, по df свободно
  2,057,203,712→2,409,365,504 bytes (+335.85 MiB), занято 80→76%.
  Все 9 рабочих containers сохранены, DB/Redis healthy; images 7, volumes 8,
  размеры backup-каталогов не изменились. Перезапусков/deploy не было.
- `deploy/STAGING_PLAN.md`: границы согласуемой очистки, нехватка ресурсов,
  сборка вне VPS, отдельные DB/uploads/networks, Caddy ingress и rollback.
  Caddy находится в двух сетях ботов; новый proxy-hop требует отдельной
  exact-IP/scheme/rate-limit проверки. Production config не менялся.
- Локальный preview, существовавший до задачи, сохранён: http://127.0.0.1:58080.
  GET /api/health, /, /events, /admin/login — 200. Визуальная/browser QA
  не выполнялась; это не новый deploy ветки PR-13.
- PR-8 BLOCKED, PR-9 не готов. Следующий шаг — независимое review PR #27;
  без merge/deploy. Дальнейшая очистка VPS требует нового согласования.


## Прочитать перед действиями

`AGENTS.md` → `docs/PROJECT_PASSPORT.md` →
`docs/PRODUCT_REQUIREMENTS.md` → `docs/ROADMAP.md` →
`docs/DEVELOPMENT_CONTEXT.md` → `docs/DECISIONS.md` →
`backend/MIGRATIONS.md`.

## PR-12 — единый локальный Nginx gateway (2026-11-22, до merge)

- Работа продолжена в существующем `.worktrees/afisha-pr12`, ветка
  `feature/unified-nginx-routing`, база `7aa62117043b680f7160e4313381bf9621ffff21`.
  PR #25 merged; merge CI 44993369781 success. Старые worktrees/stash сохранены.
- Nginx `/`/events/robots/sitemap → Next, `/admin` → CRA (basename и PUBLIC_URL),
  `/api` → FastAPI со снятием префикса, uploads → общий read-only mount.
  CRA использует same-origin /api, старый публичный route и demo credentials
  убраны из UI. JWT storage и backend business code/модели/миграции не менялись.
- Новый Nginx image: pinned Node/Nginx, non-root/read-only/cap_drop ALL,
  все temp dirs в /tmp. API/admin HTML no-store, assets immutable, body 6 МиБ.
  Docker context не включает env, node_modules, build и локальные настройки.
- Base Compose и afisha_db_data не менялись. Gateway и trusted-proxy — opt-in
  overlays. Nginx имеет один точный доверенный IPv4 в отдельной internal сети;
  launcher отвергает wildcard/subnet. Nginx заменяет XFF на remote_addr,
  очищает Forwarded/X-Real-IP и альтернативные forwarded host/port.
  Без trusted overlay base остаётся --no-proxy-headers с общим source bucket.
- До прерывания: CRA npm ci, 36 Jest tests и PUBLIC_URL=/admin build; public
  npm ci, typecheck, 13 tests, build и standalone smoke успешны. Повторно эти
  длительные проверки не запускались: соответствующие исходники не менялись.
- Финальный gateway smoke: PostgreSQL 17 с чистыми миграциями 0001–0003,
  nginx -t, health, SSR/catalog/detail/hidden 404, Next/CRA JS/CSS, refresh login,
  login/me/CRUD/categories/upload/verify/status/publication через /api, query и
  slash redirects, реальные PNG и body 413, no-store и отсутствие старого API
  домена в CRA bundle. Пустой SITE_URL: noindex и sitemap 503 ожидаемы.
- Spoofed XFF/Forwarded/X-Real-IP не меняют bucket: клиент .5 получает 429 с
  Retry-After после 3 отказов, .6 сохраняет 401. Peer public .4 при прямом
  обращении к backend .3 с поддельными заголовками также получает 429.
  Это проверяет точный IP, включая отказ доверять другому пиру того же subnet.
- Runner расширяет исходный PR-10 без его изменения: clean env, pin local Unix
  socket, frozen validated JSON, новые credentials/project/volume/uploads,
  проверка коллизий/subnet до build/up. Isolation tests: 5 новых + 10 прежних
  passed. Фактические port bindings всех сервисов только 127.0.0.1; GET gateway
  с хоста проходит, TCP к backend/DB через физический LAN IP отвергается.
  Для host publishing Nginx имеет отдельную ingress-сеть; связь с backend
  остаётся через internal gateway и точный IP. Удалённый скан production
  не выполнялся. Тестовые containers/networks/volume
  удалены, images оставлены. Production/существующая БД не использовались.
- Browser host недоступен: браузерная/mobile QA не подтверждена; login/logout
  проверены Jest, маршруты и assets — HTTP. Backend pytest локально не повторялся:
  backend код не менялся, реальные API проверены smoke; CI проверяется на head PR.
- **Production BLOCKED:** владелец должен утвердить домен/SITE_URL, HTTPS certificate
  и допзащиту admin/login по D-011. TLS template и policy examples не активны,
  production include отсутствует до явной подготовки. Права реального uploads,
  firewall и фактические proxy IP на сервере требуют отдельной проверки.
  PR-8 остаётся BLOCKED, PR-9 UI/TZ и PR-13 CI не выполнялись. Инструкции и
  команды: `deploy/README.md`. Следующий шаг — независимое review, без merge/deploy.

## PR #25 — повторное review category slug (2026-11-22)

- Ветка `feature/public-event-catalog-seo`: исправлена несовместимость category
  с backend slug (`_`, допустимые сочетания разделителей, длина до 150).
- Добавлены регрессии query/API и standalone-формы для `business_meetings`,
  негативные случаи URL/traversal/control chars/длины. Node 24.22.3: целевые
  2 passed, полный public suite 13 passed, typecheck/build/HTTP smoke успешны.
- Изменены только frontend parser, три тестовых файла и два документа контекста.
  Следующий шаг — повторное review PR #25. Merge/deploy не выполнялись.

## Передача PR-11 (2026-11-17)

- База `90b19db`, PR #24 merged, CI merge success. Ветка
  `feature/public-event-catalog-seo`, `.worktrees/afisha-pr11`.
- Public SSR `/`, `/events`, `/events/[id]` с реальными API, GET-фильтрами
  и серверной пагинацией. ID разрешён владельцем для MVP, будущий slug R11 открыт.
- Organizer summary только name, контакты исключены. Backend добавил стабильный
  порядок id при равных датах. Миграций и изменений timezone нет.
- Naive datetime показывается исходными компонентами с оговоркой. Aware явно
  форматируется в Asia/Novosibirsk. Главная выбирает календарные даты от сегодня,
  точность абсолютного будущего момента ждёт PR-8. Цена 0/NULL требует уточнения R7.
- Canonical/OG/Twitter/robots/sitemap, JSON-LD только для aware. Отсутствующий
  SITE_URL включает noindex и sitemap 503. Динамические страницы/no-store,
  sitemap целиком перечитывает API, 404 скрытым событиям, cancelled/postponed
  сохраняются без активного CTA регистрации. Детали и команды public/README.md.
- Проверено public ci/typecheck/11 tests ×3 TZ/build/standalone smoke,
  backend 384 passed/compileall, CRA 33 tests/build. Docker socket недоступен,
  защищённый runner отказал на config-only до создания контейнеров. Browser
  access host недоступен, mobile QA не подтверждена. Preflight имеет известную
  ошибку .git worktree, Git проверен отдельно.
- PR-8 BLOCKED и его worktree сохранён. Production SITE_URL/маршрутизация uploads
  и Nginx ждут владельца/PR-12. Merge/deploy не выполнялись.

## Передача PR-10 (2026-11-15, до merge)

- База master `88349e6`, PR #23 merged, CI merge success. Ветка
  `feature/public-nextjs-foundation`, worktree `.worktrees/afisha-pr10`.
- Добавлено отдельное `public/` (Next 16.4.6/React 19.3.1/TS 5.9.3), Node
  24.22.3 Docker standalone multi-stage/non-root. Инструкции и повторяемые
  smoke-команды: `public/README.md`. CRA остаётся админкой, FastAPI общим backend.
- Главная — нейтральный SSR-каркас со статусом FastAPI. Нет дат/событий/каталога.
  Server-only API: runtime INTERNAL_API_URL, Docker http://backend:8039.
  Browser API: build-time /api; без PR-12 reverse proxy этот путь ещё не работает.
  Ключи backend, JWT и доступ к БД публичному приложению не нужны.
- Compose opt-in: `backend/docker-compose.public.yml`, базовый Compose не менялся;
  существующий volume и uploads сохранены. Все ports localhost, security flags
  backend и --no-proxy-headers сохранены. Не выполнять down -v.
- Проверки: public npm ci/typecheck/6 API tests/build/standalone smoke;
  реальный Docker public→backend + PG17, outage, health, non-root/ports;
  canary отсутствует во всех image layers, internal URL отсутствует в browser JS.
  Production npm audit: 0. CRA 33 Jest tests/build, backend 86 publication tests.
  Тестовый stack/volume удалён; production данные не использовались.
- PR-8 BLOCKED, его локальная документация не переносилась. Не начинать PR-11:
  каталог/страницы/SEO/инвалидация позже. Production Nginx — PR-12, CI всех
  приложений — PR-13. Ни merge, ни deploy не выполнялись; browser QA нет.

## Передача PR-7 (2026-11-15, до merge)

- PR #21/#22 merged; база PR-7 `2ef5326`, CI master после merge success.
  Ветка `feature/event-publication-workflow`, `.worktrees/afisha-pr7`.
- Public events только published, draft/archive дают 404 и не входят в COUNT;
  cancelled/postponed опубликованные доступны. Admin GET `/admin/events/` и
  `/{id}` защищены реальным JWT/is_admin в БД, видят все состояния.
- Явный POST `/{id}/verify` под admin prefix ставит UTC. PATCH `/{id}/publication`
  и `/{id}/status` меняют независимые статусы. Неполная публикация → 422 с fields,
  без частичной записи. Общий POST/PUT не позволяет статусы/verified_at.
- Критичные title/datetime/location/organizer_id/event_url/source и event_status
  меняются через draft → правка → verify → published. Правка сбрасывает verify;
  опубликованные некритичные правки проверяют итоговые требования до mutation.
  Organizer требует name и designated public_contact; контакт не раскрывается.
- Event row locks PG / BEGIN IMMEDIATE SQLite + свежий identity-map state
  защищают от гонки «проверено → критичная правка → публикация со старым verify».
  Изображения сохраняют post-commit/flock гарантии. AdminDashboard читает новый
  endpoint; его пагинация, публичный HomePage и C2–C5 покрыты регрессиями.
- Итог: backend **383 passed**, React **13 passed**, production build,
  compileall/diff-check OK; PostgreSQL 17 concurrency test passed. Моделей,
  миграций и зависимостей не добавляли. Документация PR-6 ниже — старый снимок.
- Ограничения: verified_by/аудита нет в модели; static uploads остаются публичны
  даже у скрытой карточки. PR-8 — время; PR-9 — полный редакторский UI;
  PR-11 — уведомления об отмене, Next/SEO/sitemap. Прямые SQL-изменения вне API
  обходят workflow. Production/legacy-копия не проверена, браузер QA не запускался.
- Следующее действие: независимое review PR-7 и решение владельца. Merge/deploy
  и переход к PR-8 не выполнялись; stash, старые worktrees и локальные настройки
  сохранены. gstack/review не запускался.

## Передача PR-6 (2026-11-15, до merge/PR-7)

- PR #21 merged (`d4c5b23`), CI master после merge success (43658041385).
  PR-6 в `feature/event-organizers-and-statuses`, `.worktrees/afisha-pr6`.
- Добавлены Organizer, Event.organizer_id/event_url/source/verified_at и два
  независимых статуса (D-020/R6). Миграция 0003 от 0002; старые события draft,
  новые nullable сведения NULL. datetime и payment_url не конвертируются.
- Организатор не удаляет события: FK SET NULL + ORM-снятие связи.
  Контакт не включается в публичные ответы; Organizer CRUD/UI не добавлены.
- Общий POST/PUT принимает новые URL и organizer_id с валидацией, но отвергает
  verified_at/publication_status/event_status (422); автопроверки/публикации нет.
- **296 backend tests passed**, compileall/diff-check OK. SQLite и реальные
  HTTP API проверены; PostgreSQL 17.11 — изолированные миграционные проверки,
  сохранность старых данных, defaults/FK/CHECK, schema equivalence, ORM/сервис.
  Реальная legacy/production-копия не проверена. Frontend/dependencies не менялись.
- **Не выпускать PR-6 отдельно:** публичные draft пока видны. В PR-7 остаются
  переходы и права, видимость draft/archive, явный verified_at, проверка
  публикации/правок опубликованного, поведение отмен/переносов и публичный контакт.
  Downgrade удаляет новые данные; только после backup/отдельного плана.
- Следующее действие: независимое review PR-6 и решение владельца о merge.
  Merge/deploy и переход к PR-7 не выполнялись. Старые worktrees, stash ff658e9,
  AGENTS и локальные настройки не затронуты.

## Передача исправления C5 в PR #21 (2026-11-14, до merge)

- Ветка `fix/event-editor-reliability`, база исправления `b6bcabf`.
  Нормализатор локальных uploads URL теперь общий для путей, flock и проверки
  ссылок; допустимые query/fragment указывают на тот же физический файл.
- Очистка сравнивает нормализованные ссылки и сохраняет файл при любой
  непустой нераспознанной ссылке. Консервативные orphan-файлы остаются задачей GC.
  Порядок после commit, защита symlinks и обработка cleanup failures сохранены.
- Проверено: lifecycle **61 passed**, один полный backend pytest **228 passed**,
  compileall и diff-check успешны. C2–C4/frontend/модели/миграции/API не менялись.
- Следующее действие: повторное независимое review PR #21 после fix-коммита
  и нового CI. Merge/deploy и переход к PR-6 не выполняются.

## Передача PR-5 (2026-11-13, до исправления MAJOR)

- PR #20 merged (`99d0800`); PR-5 реализован в отдельном worktree
  `.worktrees/afisha-pr5`, ветка `fix/event-editor-reliability` от актуальной
  `origin/master`. C2/C3/C4/C5 разделены логическими коммитами.
- C2: PUT null для обязательных полей → 422, partial update сохраняет остальные
  поля; category_id проверяется перед записью, null снимает категорию;
  диапазоны price/rating/discount согласованы с формой. Реальный HTTP
  PUT/POST проверен на loopback, без production-БД.
- C3: server pagination по 50, total/current/previous/next; loading/empty/error
  и retry; refresh после записи; возврат на доступную страницу после удаления.
- C4: устаревшие запросы не публикуют результаты/loading; ошибка актуального
  запроса очищает обе группы; unmount блокирует дальнейшие обновления.
- C5: очистка после commit и проверки ссылок, только собственные UUID-файлы;
  FS/lookup failure не ломает успешную мутацию. Shared/exclusive inode flock
  координирует привязку и cleanup между backend-процессами одного POSIX FS.
  Недоступная собственная загрузка → 422; symlink/external/legacy не удаляются.
  Удаление изображения в форме теперь явно отправляет image_url=null.
- Итог: backend **191 passed**, React **12 passed**, production build и
  compileall успешны; diff-check чистый. Backend предупреждения — устаревшие
  интерфейсы зависимостей; build предупреждения — устаревшая browser data.
  Новых зависимостей, миграций, изменений моделей и TZ-контракта нет.
- Orphan-файлы сохраняются после незавершённой формы/отложенного cleanup.
  Будущий GC: отдельная команда с dry-run, grace period, inode lock и повторной
  проверкой ссылок; детали в DEVELOPMENT_CONTEXT. Windows/новый тип storage
  потребует пересмотра flock-политики. Реальные uploads не использовались.
- Следующее действие: review опубликованного PR-5, дождаться решения владельца.
  Merge/deploy не выполнялись; stash `ff658e9`, старые worktrees, AGENTS,
  Graphify и локальные настройки сохранены. К следующему PR не переходить.

## Передача PR-4 (исторический снимок до merge)

- PR #19 уже merged; проверенная база PR-4 — `origin/master` `2156f1b`.
  Ветка `fix/event-date-filters`, отдельный worktree `.worktrees/afisha-pr4`.
- Реализованы строгие календарные даты и полуоткрытые naive SQL-границы,
  относительные дни Asia/Novosibirsk и HTTP 400 вместо отключения фильтра.
  Один `date_from` или `date_to` выбирает один день; диапазон важнее `date`.
  В воскресенье weekend включает текущую субботу и воскресенье.
- Пустой переданный параметр ошибочен; неизвестная категория не скрывает
  ошибку даты. Диапазон включаемых дней: `0001-01-01`…`9999-12-30`;
  `9999-12-31` отклоняется с 400 из-за невозможности вычислить следующий день.
- Полный backend pytest: **142 passed**, 108 предупреждений зависимостей.
  Compileall и diff-check успешны. Добавлен 61 тест, в том числе настоящий
  loopback HTTP через Uvicorn; данные только во временной SQLite. Первый
  локальный запуск 60/61 прошёл, HTTP bind был заблокирован sandbox;
  полный запуск с разрешённым loopback прошёл целиком.
- Изменены только сервис/роутер events, новый тест и три документа.
  Модели, миграции, зависимости, frontend, старые worktrees, Graphify,
  локальная память и stash `ff658e9` не изменялись.
- Следующий шаг: независимое review PR-4 и решение владельца о merge.
  Merge/deploy не выполнялись. PR-8 остаётся зависимым от выяснения семантики
  старых naive datetime; к PR-5 без команды не переходить.

## Текущая задача (историческая запись)

Завершить **этап стабилизации (P0)** до расширения модели
бизнес-мероприятий. Параллельно владелец проекта ищет сервер;
продакшен-деплой сейчас НЕ является задачей агента.

## Фактически подтверждено

- Репозиторий с кодом React + TS / FastAPI + SQLAlchemy + Alembic.
- В `master` добавлены обязательные секреты, запрет публичного
  `/auth/register`, отказ от auto-schema при запуске, безопасная
  initial Alembic migration, Docker Compose и начальные тесты.
- В `master` есть `.github/workflows/backend-ci.yml`.
- Последний **кодовый** проверенный CI-коммит: `5fe7cf6`.
  Прогон: https://github.com/Alexon-Git/Afisha/actions/runs/43194330396
  со статусом `success`.
- После этого добавлены **только документы**, они не доказывают
  новых технических результатов.

## НЕ подтверждено

- Запуск Docker Compose на PostgreSQL.
- Совместимость со старой настоящей БД.
- Frontend build, браузерное QA, E2E, мобильные сценарии.
- Реальная работа рекламного кабинета или публичных SEO-страниц.
- Подключение источников «Харизма»/«Мой бизнес».
- Установка или выполнение gstack на локальной машине.
- Выбор production-сервера и домена.

## Первый технический спринт (исходный план; актуальный статус ниже)

1. Создать `fix/security-baseline` от `master`. Не затрагивать `main`.
2. Ужесточить `EventService.save_image`: проверка реального типа
   файла, допустимые JPG/PNG/WebP, безопасный рандомный filename,
   тесты ошибочных и валидных входов, лимит размера.
3. Добавить разумную защиту `/auth/login` от перебора,
   тесты на лимит и его сброс; предусмотреть доверенный proxy/IP.
4. Пересмотреть `ProxyHeadersMiddleware(trusted_hosts="*")`.
5. Прогнать миграции на SQLite/PG в изолированных тестовых БД.
6. Проверить frontend build и публичную цепочку выбор даты → фильтр.
7. Сформировать отчёт P0/P1/P2, PR в `master`, обновить docs.

## Что агенту запрещено делать автоматически

- Запускать миграции, `alembic stamp`, `downgrade` на реальной
  БД без бэкапа и подтверждённого плана.
- Менять `main` или принудительно обновлять `master`.
- Публиковать сайт, раскрывать пароли, токены, .env или персональные данные.
- Выдавать планируемые требования за действующий функционал.
- Устанавливать/запускать сторонние инструменты без оценки их
  полномочий и разрешения пользователя.

## Формат завершения задачи

Добавить запись в конец этого файла:

```markdown
### YYYY-MM-DD — краткая задача
- Ветка / PR / коммит:
- Изменённые файлы:
- Реально выполненные тесты и результаты:
- Открытые дефекты и ограничения:
- Следующая проверяемая задача:
```

Также обновить `DEVELOPMENT_CONTEXT.md` и, если было принято
архитектурное решение, `DECISIONS.md`.

## Синхронизация с локальной папкой пользователя

После сохранения коммитов в GitHub пользователь выполняет
`git pull origin master` **из своей уже клонированной папки**.
Если папка пустая, сначала следует клонировать репозиторий:
`git clone --branch master https://github.com/Alexon-Git/Afisha.git .`
(выполнять только в действительно пустой директории).

GitHub-коммиты и файлы на личном Mac не синхронизируются автоматически.

## Подготовка среды Codex (добавлено 2026-11-12)

- Документ по локальному запуску: `docs/CODEX_SETUP.md`.
- Префлайт: `bash scripts/codex-preflight.sh` (без изменений файлов).
- Опциональная установка зависимостей: `bash scripts/codex-bootstrap.sh --deps`.
- Собственные проектные скиллы: `.agents/skills/afisha-onboard` и `.agents/skills/afisha-p0-review`.
- Это изменение относится к подготовке агента; **не означает** установки gstack или запуска тестов на Mac.

### 2026-11-12 — P0: безопасная загрузка изображений
- Ветка / PR / коммит: `fix/image-upload-validation` от `master` (`affbd2e`).
  Пользователь разрешил коммит, push ветки и PR в `master`; изменение
  подготовлено к публикации. Merge и деплой запрещены. `main` не затронута.
- Изменённые файлы: `backend/app/services/event_service.py`,
  `backend/requirements.txt`, `backend/tests/test_image_upload.py`,
  `docs/DEVELOPMENT_CONTEXT.md`, `docs/AGENT_HANDOFF.md`.
- Реализовано: проверка JPG/PNG/WebP через Pillow (verify + load),
  перекодирование без исходных метаданных/посторонних данных с применением
  EXIF-ориентации, UUID4 + проверенное расширение, создание без перезаписи.
  Вход и выход ограничены 5 МиБ, изображение — 20 млн пикселей;
  анимированные изображения отклоняются. MIME запроса не определяет формат.
- Среда: preflight выполнен; создан `backend/.venv` на Python 3.11.17,
  установлены backend requirements-dev и новая зависимость Pillow 13.0.0.
  Frontend-зависимости и `.env` не создавались.
- Реально выполненные тесты и результаты: полный backend
  `.venv/bin/python -m pytest -q` — **48 passed**, 9 deprecation warnings
  passlib/httpx. Из них 42 теста загрузки: реальные форматы, ложный MIME,
  опасные имена, подделки, повреждения, лимиты, анимация, метаданные,
  EXIF-ориентация, API-контракт/запрет анонимной загрузки, HTTP 400 для
  исключений Pillow и отказ до вызова декодера при превышении 5 МиБ.
  `uv --no-cache pip check --python backend/.venv/bin/python` и
  `git diff --check` успешны. pip в uv-окружении отсутствует, поэтому
  первоначальная попытка `python -m pip check` заменена проверкой через uv.
- Открытые дефекты и ограничения: HTTP body до multipart-разбора этим
  изменением не ограничен; старые uploads не проверены. Перекодирование
  JPEG/WebP меняет качество. Docker/PostgreSQL, frontend и браузер не проверялись.
  Auth rate limiting и proxy trust остаются P0. Production-БД не затрагивалась.
- Личный gstack установлен ранее, preflight находит runtime; в этой задаче
  gstack и дополнительные AI-агенты не использовались. Старое «не подтверждено»
  выше относится к исходному снимку, а не к текущей локальной среде.
- Следующая проверяемая задача: после согласования текущего изменения —
  ограничение попыток `/auth/login` с тестами лимита и сброса. Не начинать
  следующую задачу, не выполнять merge или деплой автоматически.

### 2026-11-12 — финальная проверка перед PR
- Diff относительно `master` проверен: только сервис загрузки, Pillow, тесты
  и два файла контекста. Свежий `origin/master` совпадает с локальным `master`.
- Полный backend pytest: 48 passed; проверка зависимостей uv и diff --check успешны.
- Полный gstack-аудит и дополнительные агенты не запускались; прочитаны
  инструкции ship для публикации в ограниченном пользователем объёме.
- Текущая ветка: `fix/image-upload-validation`; PR должен направляться только
  в `master`. CI GitHub на момент локальной проверки ещё не подтверждён.

### 2026-11-12 — предпроектный аудит и согласование плана (только документация)
- Ветка: `audit/predevelopment-review` от `master` (`2985b5e`). Код, миграции, зависимости не менялись; push, merge и deploy не выполнялись.
- Файлы: `docs/audits/ENGINEERING_REVIEW.md`, `docs/audits/PRODUCT_REVIEW.md`, `docs/DECISIONS.md` (D-012…D-019, уточнение D-019), `docs/ROADMAP.md`, `docs/RELEASE_CHECKLIST.md`, `docs/PR1_AUTH_RATE_LIMITING_PLAN.md`, `TECHNICAL_PLAN.md` (корень).
- Утверждено владельцем: аудитория, scope MVP, публичный запуск с SEO, редактор 5–10 ч/нед, агрегация из открытых источников, 8 недель оценки, ручная B2B-монетизация, проверенный минимум полей; архитектура R1–R5 (Next.js для публичной части, админка на React SPA, один origin, UTC в БД, модель Organizer, ревью auth из stash).
- PR-1 выполнен: PR #16 влит в `master` (merge-коммит `666696e`; коммиты `b9cba12`, `138ca5e`); CI Pull Request и CI `master` после merge — success, job backend-tests пройден. Stash `ff658e9` и ветка `backup/5d9f280-original` сохранены; удалять только по явной команде владельца.
- Проверено для PR-1: SQLite (68 тестов), PostgreSQL 17, Docker Compose, реальный Nginx. Не проверено: семантика старых naive datetime (данных нет), миграция копии старой БД.
- Следующая задача: PR-2 (`python-multipart`, совместимость с FastAPI 0.104) — только после отдельной команды владельца.

### 2026-11-13 — PR-3: Docker security (локально, без публикации)
- Ветка / база: `fix/docker-security` от `origin/master` `b4622f7` (PR #18
  merged, CI success по данным владельца). Push, merge и deploy не выполнялись.
- Изменённые файлы: `backend/.dockerignore`, `backend/Dockerfile`,
  `backend/README.md`, `backend/docker-compose.yml`, `backend/env.compose.example`,
  `backend/app/static/uploads/.gitkeep`, `docs/DEVELOPMENT_CONTEXT.md` и этот файл.
- Реализовано: закрытый build context; pinned Python 3.11 base; non-root backend;
  healthcheck; единый Dockerfile CMD с миграциями/bootstrap и
  `--no-proxy-headers`; localhost-only порты; read-only rootfs, dropped caps,
  `no-new-privileges`; project-scoped контейнеры/сеть; параметризованный DB-volume
  с сохранением прежнего имени `afisha_db_data` по умолчанию.
- Проверки: Docker/Compose 29.6.2/5.3.1; build OK; canary-секрет отсутствует в
  образе; PostgreSQL 17 и миграции 0001 -> 0002 OK; `/health`, admin login,
  upload/persistence и DB persistence после пересоздания OK; 31 поддельный XFF
  остаётся одним bucket (429 + Retry-After); graceful Uvicorn stop exit 0;
  backend pytest **81 passed**, 45 warnings; compileall и diff-check OK.
- Изоляция/очистка: использованы только проект `afisha_pr3_b4622f7`, volume
  `afisha_pr3_test_db_b4622f7`, тестовые credentials и каталог в `/private/tmp`;
  production и существующие volumes не использовались. После проверки все эти
  тестовые контейнеры, сеть, volume, образы и временный каталог удалены.
- Ограничения: копия старой БД не проверена; PR-12 должен настроить конкретный
  trusted proxy/Nginx; runtime environment виден Docker-администратору;
  production secret manager, backups/restore, сервер и домен остаются release
  blockers. `codex-preflight.sh` не распознаёт Git worktree с `.git`-файлом.
- Финальное review: root-owned uploads требует перед первым non-root запуском
  одноразового `chown`/`chmod u+rwX` на точном каталоге после backup; инструкция
  добавлена в `backend/README.md` и проверена на отдельном volume без изменения
  checksum существующего файла. Это обязательный шаг обновления, не автоматизирован.
- Следующее действие: после локального коммита — review/push PR-3 только по
  отдельной команде владельца. К PR-4 автоматически не переходить.

## Staging-окружение (infra/staging-environment)

Изолированный Compose-проект подготовлен в `deploy/staging/` (README внутри): закрытый доступ Basic Auth, noindex, РСЯ выключена, сети/тома/БД собственные, Alembic до head образа (сейчас 0009). Проверен локально на временном стеке; на сервер не разворачивался, Caddy/DNS не менялись. Блокеры: сервер с достаточными ресурсами, домен/HTTPS, способ закрытого доступа, доверие proxy Caddy→Nginx, merge PR-18 (0010).

2026-11-29, follow-up от `ff9d89a` после merge PR #38: staging Basic теперь обязателен и
для `/api/*`, CRA JWT передаётся через отдельный заголовок. Ручной workflow
деплоя и CI smoke подготовлены; до merge/deploy требуется новый CI и проверка
временного staging stack. Нужны дополнительные SSH/gate secrets и GitHub
Environment reviewers; см. `deploy/staging/README.md` и `CADDY_INGRESS_PLAN.md`.

2026-11-30, PR #40: подготовлен безопасный первый bootstrap на ветке
`infra/staging-bootstrap` от `f36efaa`. 34 локальных сценария прошли; в CI
добавлен настоящий изолированный Compose bootstrap, полный staging smoke,
backup и restore-check. До нового CI это не подтверждённый результат на Linux.
Нет SSH, deploy, merge и изменений VPS. Первый запуск остаётся отдельным
ручным действием владельца после проверки условий в staging README.

## 2026-11-30 — `deploy/vercel-preview`

Работа продолжена поверх `0e7e5dd`, `47a3c66`, `d3085b1`: исправлена Vercel-
топология, добавлены noindex, React Admin `/admin`, вымышленные seed-данные и
сохраняемые тестовые заявки. Пароль посетителей удалён; JWT администратора не
менялся. Deploy, merge, production и VPS не выполнялись. Следующий шаг после
PR/CI — ручное создание отдельных demo-сервисов с согласованным тарифом.

## 2026-12-05 — P1: 401 на новой странице импорта

Исправлен ключ JWT в `SimpleImportDashboard`: вместо `token` используется
`access_token` для `/sources`, `/fetch`, `/create`. После создания черновиков
страница ведёт на `/admin/events`. Локальная production-сборка CRA успешна.
Следующее действие: проверить на preview авторизованный `/sources`, затем
`/fetch` и `/create` с тестовыми данными. Известный риск: сервис импорта
обращается к `Event.start_at`, отсутствующему в модели.
## 2026-12-06 — SEO при редизайне

Перед работой с публичным интерфейсом прочитать `docs/SEO_DESIGN_GUARDRAILS.md`.
Он описывает действующие маршруты и проверки, отделяет предложенные тематические
страницы от реализации. Изменения этого шага только в документации; следующий
агент сверяет SEO-поведение по коду и в целевом окружении.

## 2026-12-06 — выбор источников простого импорта

Frontend передаёт `source_urls` в `/admin/import/simple/fetch`, backend фильтрует
парсеры по их `source_url`. Старый запрос без тела по-прежнему означает все
источники. Проверить работу на авторизованном preview перед публикацией.

## 2026-12-06 — feature/parser-quality-and-classification

Локальные коммиты, без push. Коммит `78219e0` включает неоформленную работу прошлой задачи (миграция 0012, source_dates, UI простого импорта). Подробности и открытые пункты — в DEVELOPMENT_CONTEXT.md. Следующий шаг: показать `sources` из `/admin/import/simple/fetch` в SimpleImportDashboard, затем безопасная сетевая часть (лимит размера ответа, ограничение редиректов, SSRF для image_url).

# Передача P1-парсеров (2026-12-06, `feature/p1-event-parsers`)

Проверить изменения и тесты ветки, затем вручную оценить 6 найденных будущих
событий Infopro54 через админку. В загрузке теперь также видны фактологические
карточки Expo Афиши и Дело MBA со ссылками первоисточников. Для них время
нужно проверить у организатора и ввести на карточке импорта; затем можно
создать черновик. Push, PR, merge и deploy не выполнялись. Подробности и ссылки:
[P1_EVENT_SOURCES.md](P1_EVENT_SOURCES.md).

Проверки после переноса поверх MVP `7184d1c`: backend `pytest -q` —
685 passed, 172 skipped; frontend `npm ci` и `npm run build` — успешно.
Просмотр в браузере с учётной записью редактора не проводился.
Исправлен старый разрыв простой формы с моделью Event: используются `datetime`
и `creator_id`. Карточки без точного времени (например, «Харизма») простой
сервис создания пропускает; для них нужен отдельный ввод времени редактором.

## 2026-12-06 — управляемая индексация публичного сайта (ветка feature/public-seo-indexing, не влита)

Статический X-Robots-Tag удалён из public/vercel.json; заголовок выставляет runtime src/proxy.ts по indexingAllowed() (src/domain/safety.ts), общему для meta robots, robots.txt и sitemap. Индексация открыта только при валидном HTTPS SITE_URL, SITE_INDEXING=production, SITE_NOINDEX!=1 и VERCEL_ENV отсутствует или production; иначе noindex, nofollow, noarchive, robots Disallow, sitemap 503. Тест rewrites в vercel-demo.test.ts обновлён под правило /api/:path*/. Проверено локально: npm test 47/47, typecheck, build, smoke (заголовки в режимах без SITE_URL, production, SITE_NOINDEX=1, VERCEL_ENV=preview). Не проверено: Vercel (применение proxy и отсутствие старого заголовка после deploy), admin-SPA /admin под proxy, browser QA, индексация поисковиками. Deploy не выполнялся. На production нужно задать SITE_URL и SITE_INDEXING=production и проверить заголовки командами из public/README.md.

## 2026-12-07 — таблица мероприятий админки

Исправлена ширина столбцов и обрезка длинных названий с подсказкой в frontend/src/pages/AdminDashboard.tsx. Frontend npm run build прошёл в рабочей ветке с тем же изменением; браузерная проверка не проводилась. Незавершённые правки парсеров остались в отдельном рабочем дереве.

## 2026-12-07 — массовая публикация (feature/bulk-event-publishing)

Ветка от MVP (PR #47). Парсер: выбор карточек, сохранение черновиками или публикация после явного подтверждения, фото только при подтверждённых правах, категория подставляется автоматически. Раздел мероприятий: массовые действия и фильтр статуса. Подробности и ограничения — в DEVELOPMENT_CONTEXT.md. Миграций нет; merge и deploy не выполнялись; браузерная проверка не проводилась.

## 2026-12-09 — главная v2

В `feature/homepage-v2` готов локальный preview главной. Существующий календарь сохранён. Перед PR/публикацией проверить desktop/mobile в браузере с тестовыми данными, выполнить smoke в доступном окружении и согласовать контракт API для поиска, мультикатегорий и фильтра бесплатных событий. Текущие элементы preview не обещают работающий Telegram-канал или оплаченные рекламные места. Merge/deploy не выполнялись.

Уточнение 2026-12-09: Hero и отдельная панель подбора удалены; структура перестроена по последнему запросу. Desktop/mobile проверены локально без API; smoke с фикстурами прошёл. Месячный выбор и поиск на главной убраны вместе с панелью. Перед PR проверить карусель с реальными опубликованными изображениями в локальном окружении с API. Push/merge/deploy не выполнялись.

По следующему скриншоту владельца строка категорий перемещена внутрь календарной карточки под датами; локальный preview обновлён. Проверки остаются зелёными; API локально не запущен.

## 2026-12-13 — feature/homepage-filter-design

Фильтры главной (`public/src/components/HomeDiscovery.tsx`, `page.tsx`, `globals.css`): убраны блок «Календарь мероприятий» с лентой дат и отдельный фильтр стоимости; добавлены «Когда» (Все месяцы + 7 месяцев, множественный выбор) и «Формат мероприятия» (Все события, активные категории из API, «Бесплатные» как cost=free). Переход в каталог через существующий catalogLink. Backend, API, SEO, `/events` и DateScroller не менялись. Локально: typecheck, 87 тестов, build успешны; страница на :3011 проверена по HTML. Не проверено: браузерная вёрстка и мобильный вид. Push/merge/deploy не выполнялись.

## 2026-12-16 — некритичные поля опубликованного события

Убраны из `_CRITICAL_FIELDS` описательные поля события (audience, benefit, participants_expected, participants_qualifier, experts, price_terms, venue_name) — их изменение у опубликованного мероприятия больше не требует черновика. Полный backend pytest: 819 passed, 172 skipped. Изменён только `backend/app/services/event_service.py`; deploy/иные ветки не затрагивались. Проверить в браузере редактирование «Для кого» у опубликованного события после деплоя.

## 2026-12-16 — прямые правки опубликованных событий

Опубликованное событие можно редактировать напрямую (включая title/datetime/location/organizer/event_url/source/category и смену event_status): backend проверяет обязательные поля на итоговом состоянии, при критичной правке обновляет `verified_at`, непвалидная правка атомарно отклоняется 422. Черновики работают как раньше (правка критичного поля сбрасывает проверку). Backend 820 passed/172 skipped; frontend 126 passed; CRA build успешен. Проверить в браузере после деплоя; документация и тесты обновлены.

### 2026-12-16 — Выпадающий список организатора в админке
- Исправлено: после выбора организатора из поискового списка в форме мероприятия список теперь закрывается (`organizerOpen` в `AdminDashboard.tsx`).
- Тест `choosing an organizer from the list closes the dropdown` добавлен и проходит; 71/71 в `AdminDashboard.test.js`.

### 2026-12-16 — Счётчик новых заявок и исправления формы /advertising
- Backend: `new_count` в списке заявок; `PATCH /admin/placement-requests/{id}` для смены статуса; минимум сообщения снижен до 1 символа.
- Админка: красный бейдж новых заявок у вкладки «Заявки» в `AdminLayout.tsx`; новые заявки подсвечиваются при открытии и через 2 с переводятся в `reviewed` (`PlacementRequestsAdmin.tsx`).
- Public: исправлен `reset()` после асинхронного ответа в `PlacementForm.tsx`, добавлен попап успеха, убран `minLength={20}`, чекбокс ведёт на `/privacy`; страница `/privacy` — пустая заглушка.
- Тесты: `test_placement_requests.py` дополнен, `App.test.js` +2 теста, `standalone-smoke.mjs` проверяет `/advertising` и `/privacy`. Прогон: backend 822 passed, frontend 129 passed, public unit 87 passed, smoke и сборки пройдены.

### 2026-12-16 — contact_phone и удаление демо-текстов
- `placement_requests.contact_phone` (nullable, String(120)), миграция `0016_placement_req_contact` (head).
- Поле формы «Телефон, Telegram или MAX» (`contact_phone»), опциональное; отображается в админке.
- Демо/тестовые формулировки убраны с главной, `/advertising` и из админского списка заявок.
- Проверки: pytest 823 passed/172 skipped; jest 130 passed; public 87 passed, typecheck, build, standalone-smoke PASS.
## 2026-12-17 — карточки главной

В `MVP` подготовлены стили карточек событий и статей и выбор «Очно / Онлайн» в форме события. Онлайн-формат записывается как `location = "Онлайн"`; отдельного поля БД нет. Публичная карточка показывает плашку и скрывает адрес. Локальные демо-данные находятся в `/tmp/afisha-design-preview.4PEV8r/preview.sqlite`, демо-обложки в `public/public/static/uploads/` не добавлять в коммит. Проверены public 87 тестов, typecheck, build и frontend build. Следующий шаг: проверить UI после push/deploy и при дальнейшем развитии формата решить, требуется ли отдельное поле модели данных.
