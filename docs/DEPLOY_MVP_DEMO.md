# Развёртывание MVP-демо для партнёров

Статус: инструкция. Ни один внешний сервис ещё не создан. Деплой выполняет
владелец вручную (правило `AGENTS.md`). Данные только вымышленные.

## Схема

```
Партнёр → Vercel (Next.js сайт + React Admin на /admin)
              │  rewrites: /api/*, /static/uploads/*
              ▼
        https://<name>.duckdns.org → Caddy (HTTPS) → FastAPI (VPS 1 CPU/1 ГБ)
                                                          │
                                                          ▼
                                                   Neon PostgreSQL 17
```

- Vercel: фронтенд и админка на одном домене (`/admin/login`). Конфиг: `vercel.json`.
- VPS Ubuntu 22.04: только backend и Caddy. Файлы: `deploy/vercel-api-vps/`.
- База: внешняя Neon (бесплатный тариф), та же PostgreSQL, меняется лишь `DATABASE_URL`.
- Загрузки изображений лежат в Docker volume на VPS.

## Ограничения

- Доступ к демо открытый (без пароля для посетителей); `noindex` только просит роботов не индексировать.
- Vercel Hobby для личного некоммерческого использования; показ бизнес-продукта партнёрам может требовать Pro. Подтвердить по условиям Vercel.
- Один сервер: при падении демо недоступно. Neon free может «засыпать», первый запрос после простоя медленный.
- Rate limit логина считается по IP источника. Запросы идут через Vercel и Caddy, а backend запущен с `--no-proxy-headers`, поэтому лимит общий для всех. Для демо допустимо, для production нужен PR-12.
- В `CMD` backend при каждом старте выполняет `alembic upgrade head`, `create_admin.py` и `seed_demo.py`. Seed идемпотентен.

## Шаг 1. Подготовка сервера (Ubuntu 22.04)

Скорее всего у вас уже есть SSH-доступ. Команды выполняются на сервере.

```bash
# Swap 2 ГБ (защита от OOM)
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Firewall: только SSH, HTTP, HTTPS
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp
sudo ufw enable

# Docker и Compose-плагин
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER   # перелогиниться

# Автообновления безопасности
sudo apt-get install -y unattended-upgrades
```

Рекомендуется вход по SSH-ключу и отключённый парольный вход.

## Шаг 2. Бесплатный домен DuckDNS

1. Войти на duckdns.org через GitHub/Google.
2. Создать поддомен, например `afisha-demo`, указать публичный IP сервера.
3. Проверить: `dig +short afisha-demo.duckdns.org` возвращает IP сервера.

## Шаг 3. База Neon

1. Создать проект на neon.tech, Postgres 17, регион ближе к серверу.
2. Взять **прямую** (не pooled) строку подключения с `sslmode=require`: Alembic лучше работает без pooler.
3. Использовать отдельную базу только для демо.

## Шаг 4. Образ backend (собирать НЕ на сервере)

На Mac, из корня репозитория (нужен `docker login ghcr.io` с токеном `write:packages`):

```bash
docker buildx build --platform linux/amd64 \
  -f backend/Dockerfile.demo \
  -t ghcr.io/<github-user>/afisha-backend-demo:vercel-demo \
  --push backend
```

Если образ в GHCR приватный, на сервере выполнить `docker login ghcr.io` с токеном `read:packages`. Если архитектура сервера ARM, замените `linux/amd64`.

## Шаг 5. Запуск на сервере

```bash
mkdir -p ~/afisha-demo && cd ~/afisha-demo
# скопировать сюда docker-compose.yml, Caddyfile, .env.example из deploy/vercel-api-vps/
cp .env.example .env && chmod 600 .env
nano .env        # заполнить значения
docker compose pull
docker compose up -d
docker compose logs -f backend   # дождаться старта uvicorn
curl -fsS https://<name>.duckdns.org/health
```

Секреты вводятся только на сервере и в панелях провайдеров, не в Git и не в чат.

## Шаг 6. Vercel

1. Импортировать репозиторий, ветка `deploy/vercel-preview` (или после merge).
2. Переменные проекта:
   - `INTERNAL_API_URL=https://<name>.duckdns.org`
   - `SITE_URL=https://<project>.vercel.app`
   - `SITE_NOINDEX=1`
   - `SITE_INDEXING` не задавать (индексация открывается только в public production, см. `public/README.md`)
   - `AD_ENABLED=false`
   - `AD_PREVIEW=true`
3. После первого deploy узнать домен и обновить `SITE_URL` на сервере (`CORS_ORIGINS` в `.env`), затем `docker compose up -d`.
4. Если сборка не находит проект, проверить Root Directory и `outputDirectory` в `vercel.json` (структура с `public/` не проверена на Vercel).

## Шаг 7. Проверка

- `/`, `/events`, `/blog`, `/advertising`, `/admin/login`.
- Вход админа, создание и публикация события, загрузка изображения.
- Заявка на размещение сохраняется и видна в админке.
- Нет реальных рекламных вызовов (РСЯ выключена).
- `docker compose restart backend` не создаёт дубликатов seed; uploads и данные на месте.

## Обслуживание

```bash
docker compose logs --tail=100 backend
free -h && docker stats --no-stream
docker compose pull && docker compose up -d   # обновление образа
```

Бэкап uploads: `docker run --rm -v afisha-demo_demo_uploads:/d -v $PWD:/b alpine tar czf /b/uploads.tgz -C /d .` (имя volume проверить через `docker volume ls`). База бэкапится средствами Neon.

## Откат и остановка

`docker compose down` останавливает стек. Не использовать `down -v`: он удалит uploads и сертификаты Caddy.

## Что не проверено

Фактический запуск на Ubuntu, совместимость миграций с Neon, сборка на Vercel и работа rewrites до проксирования на внешний backend.
