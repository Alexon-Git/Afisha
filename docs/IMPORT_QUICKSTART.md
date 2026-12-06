# Быстрый старт: Система импорта мероприятий

## ✅ Что готово

1. ✅ Парсеры для bizafisha.ru и wize.ru
2. ✅ API для импорта
3. ✅ Визуальный интерфейс в админке
4. ✅ Автоматическая дедупликация
5. ✅ Протестировано: найдено 9+6 мероприятий

## 🚀 Как запустить

### 1. Установите зависимости

```bash
cd backend
python3 -m pip install httpx==0.25.2 beautifulsoup4==4.12.3
```

### 2. Запустите backend

```bash
cd backend
uvicorn app.main:app --reload --port 8000
```

### 3. Запустите frontend (в другом терминале)

```bash
cd frontend
npm start
```

### 4. Откройте админку

Перейдите: `http://localhost:3000/admin/import`

## 📝 Как использовать

1. **Войдите в админку** (если ещё не авторизованы)
2. Нажмите **"Загрузить новые мероприятия"**
3. Подождите ~10-30 секунд
4. **Просмотрите** найденные мероприятия
5. **Выберите** нужные (кнопка "Выбрать")
6. **Удалите** ненужные (кнопка "Удалить")
7. Нажмите **"Добавить выбранные"**
8. Готово! Мероприятия добавлены как **черновики**

## 🔍 Что проверяет дедупликация

- ❌ Дубли по URL источника
- ❌ Дубли по названию + дата (в пределах 24 часов)
- ✅ Только новые мероприятия попадают в список

## 🧪 Тестирование парсеров

```bash
cd backend
python3 test_parsers.py
```

Ожидаемый результат:
```
Testing Bizafisha parser...
Source: Бизнес Афиша - https://bizafisha.ru
Found 9 events from Bizafisha
First event: Системный SMM...

Testing Wize parser...
Source: Wize - https://wize.ru
Found 6 events from Wize
First event: DevRel Conf...
```

## 📦 Что создано

### Backend
- `backend/app/parsers/` - парсеры источников
- `backend/app/services/event_import_service.py` - сервис импорта
- `backend/app/routers/admin_import.py` - API endpoints
- `backend/test_parsers.py` - тест парсеров

### Frontend
- `frontend/src/pages/SimpleImportDashboard.tsx` - интерфейс импорта

### API endpoints
- `GET /api/admin/import/simple/sources` - список источников простого импорта
- `POST /api/admin/import/simple/fetch` - запустить парсинг
- `POST /api/admin/import/simple/create` - создать мероприятия

## ⚠️ Важно

- Импортированные мероприятия создаются как **черновики** (draft)
- Требуется **ручная проверка** перед публикацией
- Некоторые поля могут быть не заполнены (цена, место)
- Дубли **автоматически исключаются** из списка

## 🎯 Следующие шаги

1. Протестируйте импорт в интерфейсе
2. Проверьте созданные черновики в `/admin/`
3. Дополните недостающие поля вручную
4. Опубликуйте проверенные мероприятия

## 📄 Документация

Полная документация: [docs/IMPORT_SYSTEM.md](IMPORT_SYSTEM.md)

## 🤝 Вопросы?

Система готова к использованию! При возникновении вопросов проверьте логи backend или откройте issue.
