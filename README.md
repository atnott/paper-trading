# Paper Trading

Тренажёр биржевой торговли: виртуальный баланс, рыночные ордера, PnL. Без реальных денег.

**Стек:** FastAPI · SQLAlchemy 2 · PostgreSQL · Alembic · PyJWT · bcrypt · pytest · Docker · uv

## Запуск

```bash
make run
```

API: http://localhost:8000/docs

## Тесты

```bash
make test
```

Отдельная БД `trading_test` (порт 5433), таблицы очищаются после каждого теста.

## Структура

```
src/app/
  core/     config, db, security, exceptions
  users/    models, schemas, repository, service, router
  auth/     регистрация, логин, get_current_user
```

Модуль = вертикальный срез: `router → service → repository`. Общая инфраструктура в `core`,
схемы только на границе HTTP, транзакция — одна на запрос.

## API

| Метод | Путь | Описание |
|---|---|---|
| POST | `/api/v1/auth/register` | регистрация, возвращает `access_token` |
| POST | `/api/v1/auth/login` | логин |
| GET | `/api/v1/users/me` | текущий пользователь |