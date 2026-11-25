# Paper Trading

Тренажёр биржевой торговли: виртуальный баланс, рыночные ордера, PnL. Без реальных денег.

**Стек:** FastAPI · SQLAlchemy 2 · PostgreSQL · Alembic · PyJWT · bcrypt · pytest · Docker · uv

## Запуск

```bash
cp .env.example .env

# ключи для подписи JWT (в git не хранятся)
mkdir -p src/app/certs
openssl genrsa -out src/app/certs/jwt-private.pem 2048
openssl rsa -in src/app/certs/jwt-private.pem -pubout -out src/app/certs/jwt-public.pem

docker compose up -d --build
docker compose exec api uv run alembic upgrade head
```

API: http://localhost:8000/docs

## Тесты

```bash
docker compose up -d test-db
cd src && uv sync && uv run pytest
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