# Vercel Demo — Быстрый старт

## 🎯 Что нужно сделать прямо сейчас

Это **пошаговое руководство** для развёртывания на Vercel + Railway + Neon.

**Общее время: 2-3 часа**

---

## Шаг 1: Регистрация аккаунтов (30 мин)

### 1.1 Vercel Pro ($20/месяц)
```
1. Перейди на https://vercel.com
2. Sign up with GitHub
3. Verify email
4. Add payment method (кредитная карта)
5. Upgrade на Pro plan ($20/месяц)
```

**Почему Pro?** Hobby запрещает commercial use. Демо партнёрам — коммерческое использование.

### 1.2 Railway.app ($5/месяц)
```
1. Перейди на https://railway.app
2. Sign in with GitHub
3. Create new project → Empty Project
4. Infrastructure ready
```

### 1.3 Neon PostgreSQL (Free)
```
1. Перейди на https://console.neon.tech
2. Sign up with GitHub
3. Create new project: "afisha-demo"
4. Copy connection string (выглядит как):
   postgresql://user:password@db.neon.tech/afisha_demo?sslmode=require
5. Сохрани в безопасном месте
```

---

## Шаг 2: Deploy Backend на Railway (45 мин)

### 2.1 Создать сервис из GitHub

```bash
# В Railway dashboard:
1. Click "New" → Service from Git Repo
2. Connect GitHub → Select this repository
3. Railway автоматически создаст сервис
```

### 2.2 Настроить переменные окружения

В Railway dashboard → Variables:

```
DATABASE_URL=postgresql://user:password@db.neon.tech/afisha_demo?sslmode=require
SECRET_KEY=generate-random-32-chars-min-aBcDeFgHiJkLmNoPqRsTuVwXyZ123456
ADMIN_PASSWORD=demo_admin_2025_secure_password
IS_DEMO=true
DEMO_PASSWORD=партнёры2025
ADMIN_USERNAME=demo_admin
CORS_ORIGINS=https://demo.afisha-business.ru,https://*.vercel.app,http://localhost:3001
NOINDEX=true
```

**Генерируем SECRET_KEY:**
```bash
# На локальной машине:
python3 -c "import secrets; print(secrets.token_urlsafe(32))"
# Скопировать результат в SECRET_KEY
```

### 2.3 Настроить build

Railway → Variables → Build Configuration:

- **Working Directory:** `backend`
- **Dockerfile:** `Dockerfile.demo`

Или в Advanced:

- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `alembic upgrade head && python seed_demo.py && uvicorn app.main:app --host 0.0.0.0 --port 8039`

### 2.4 Запустить

Railway автоматически запустит после commit. Проверить статус:
- Railway dashboard → Services → logs
- Дождаться сообщения "Uvicorn running on..."

### 2.5 Получить URL

Railway dashboard → Service → Public URL

Выглядит как: `https://afisha-backend-xxx.up.railway.app`

**Сохрани этот URL** — потребуется для Vercel!

---

## Шаг 3: Deploy Frontend на Vercel (30 мин)

### 3.1 Импортировать проект

```bash
# На vercel.com dashboard:
1. Click "Add New..." → Project
2. Select "Import Git Repository"
3. Find this repository → Import
```

### 3.2 Настроить build

Vercel автоматически обнаружит Next.js. Проверить:

- **Framework Preset:** Next.js
- **Build Command:** `cd public && npm ci && npm run build`
- **Output Directory:** `public/.next`
- **Install Command:** (default)

### 3.3 Переменные окружения

Environment Variables:

```
NEXT_PUBLIC_API_BASE=/api
NEXT_PUBLIC_DEMO=true
NEXT_PUBLIC_DEMO_PASSWORD=партнёры2025
```

### 3.4 Настроить rewrites

**Это КРИТИЧНО!** Vercel.json уже настроен. Проверить что он существует:

```json
{
  "rewrites": [
    {
      "source": "/api/:path*",
      "destination": "https://RAILWAY-URL-HERE.up.railway.app/api/:path*"
    }
  ]
}
```

**Заменить `RAILWAY-URL-HERE` на реальный URL из Шага 2.5!**

### 3.5 Deploy

```bash
# Vercel автоматически запустит после:
git push origin deploy/vercel-preview

# Или в Vercel dashboard:
# Redeploy → укажи branch deploy/vercel-preview
```

Дождаться: `Deployment Ready`

Vercel выдаст URL вроде: `https://afisha-vercel-xxx.vercel.app`

---

## Шаг 4: Настроить Domain (15 мин)

### 4.1 В Vercel dashboard

Project Settings → Domains

```
1. Add Domain → "demo.afisha-business.ru"
2. Vercel покажет DNS records
3. Скопировать A/CNAME records
```

### 4.2 В регистраторе домена

(Где куплен домен afisha-business.ru)

```
1. Добавить A/CNAME records от Vercel
2. Сохранить
3. Дождаться распространения (5-15 мин)
```

### 4.3 Проверить

```bash
# В терминале:
dig demo.afisha-business.ru
# Должен показать IP адрес Vercel

# В браузере:
https://demo.afisha-business.ru
# Должна открыться главная страница!
```

---

## Шаг 5: Включить Password Protection (5 мин)

### 5.1 В Vercel dashboard

Project Settings → Deployment Protection

```
1. Выключить "Standard Protection" если включена
2. Включить "Password Protection"
3. Set password: партнёры2025
```

### 5.2 Тест

```bash
# Откройте в браузере:
https://demo.afisha-business.ru
# Должен попросить пароль
# Введите: партнёры2025
# Должна открыться главная страница
```

---

## Шаг 6: Финальная проверка (30 мин)

### 6.1 Проверить backend

```bash
# Выполнить в терминале:
curl https://RAILWAY-URL.up.railway.app/health
# Должен ответить: {"status":"ok","version":"1.0.0"}

curl https://RAILWAY-URL.up.railway.app/api/events/
# Должен вернуть список 30 событий (JSON)
```

### 6.2 Проверить frontend

```
1. Откройте: https://demo.afisha-business.ru
2. Введите пароль: партнёры2025
3. Должна открыться главная страница с календарём
4. Нажмите на дату → должны появиться события
```

### 6.3 Проверить админ

```
1. Откройте: https://demo.afisha-business.ru/admin
2. Введите пароль: партнёры2025
3. Нажмите "Login" (кнопка внизу или ссылка)
4. Username: demo_admin
5. Password: demo_admin_2025_password
6. Должна открыться админ-панель
```

### 6.4 Проверить API сквозь Vercel

```bash
# Убедиться что API proxy работает:
curl https://demo.afisha-business.ru/api/health
# Должен ответить: {"status":"ok","version":"1.0.0"}
```

---

## 🎉 Готово!

Демо работает! Теперь:

### Поделись с партнёрами:

```
Привет!

Смотри нашу новую демонстрацию:
🔗 https://demo.afisha-business.ru
🔑 Пароль: партнёры2025

Функции:
✅ Каталог событий с фильтрами
✅ Детальная информация о каждом событии
✅ Демонстрационная админка (логин/редактирование)
✅ Загрузка изображений
✅ Оформление заявок

Это учебная версия, данные тестовые.
Любые вопросы — пишите!
```

### Мониторинг:

**Еженедельно проверяй:**
- Railway dashboard → Logs (нет ошибок?)
- Vercel dashboard → Deployments (успешно?)
- Neon console → Usage (не превышен лимит 3h/мес?)

### Обновление demo-событий:

```bash
# Если нужны новые события:
1. Отредактируй backend/seed_demo.py
2. Git commit и push
3. Railway автоматически перезагрузится
# Старые данные сохранятся в Neon
```

---

## 💰 Стоимость

| Сервис | Тариф | Цена |
|--------|-------|------|
| Vercel | Pro | $20/мес |
| Railway | Hobby | $5/мес |
| Neon | Free | $0 |
| **Итого** | | **$25/мес** |

---

## 🔧 Troubleshooting

### "Cannot reach backend" (Vercel ошибка)

```
1. Проверить что Railway URL правильный в vercel.json
2. Проверить что Railway backend запущен (Railway logs)
3. Убедиться что CORS настроен (backend/app/main.py)
4. Redeploy на Vercel: git push
```

### "Database connection refused" (Railway ошибка)

```
1. Проверить Neon console → connection string скопирована правильно?
2. Проверить что Neon project создан
3. Перезагрузить Railway service: Railway dashboard → Redeploy
```

### "Events list is empty"

```
1. Проверить что seed_demo.py выполнился (Railway logs)
2. Проверить базу: Neon console → Query Editor
   SELECT COUNT(*) FROM event;
3. Пересеедить: удалить таблицы и пересоздать
```

### "Password protection not working"

```
1. Vercel → Project Settings → Deployment Protection
2. Проверить что Password Protection enabled
3. Redeploy: Vercel dashboard → Redeploy
```

---

## 📞 Нужна помощь?

Проверь логи в:
- **Railway:** Service → Logs
- **Vercel:** Deployment → Logs
- **Neon:** Console → Query Editor

Или попроси логи у разработчика.

---

**Версия:** 1.0  
**Дата:** Январь 2025  
**Статус:** Production Ready
