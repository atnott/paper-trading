# Paper Trading

![CI](https://github.com/atnott/paper-trading/actions/workflows/ci.yml/badge.svg)

Тренажёр биржевой торговли на виртуальном балансе — без реальных денег.

**Текущая стадия:** готова инфраструктура и вертикальный срез авторизации
(регистрация, JWT, роли, rate limiting, тесты, деплой). Домен в разработке

**Демо:** https://atnott.ru · [API docs](https://atnott.ru/docs)

## Стек

FastAPI · SQLAlchemy 2 (async) · PostgreSQL · Alembic · Redis · PyJWT (RS256) · bcrypt
pytest · Docker Compose · nginx · GitHub Actions · uv · ruff · certbot 

## Что реализовано

- Регистрация и логин, JWT на RS256
- Роли `user` / `admin`, защита ручек через зависимости
- Rate limiting на Redis: sliding window, 5 запросов/мин на IP для `/auth/*`, отдельные лимиты для market-ручек
- Защита от перебора: неотличимые ответы + прогон bcrypt против фиктивного хеша
- Интеграция с OKX: общий httpx-клиент с раздельными таймаутами и ретраями tenacity
- Кеш-aside на Redis с блокировкой на промах — параллельные запросы не идут в источник толпой
- 17 интеграционных тестов на реальных PostgreSQL и Redis, включая гонку параллельных регистраций и проверку изоляции rate limit по IP
- CI/CD на VPS по пушу в `main`, TLS от Let's Encrypt
- Фронт: свечи Lightweight Charts, выбор таймфрейма, топ-тикеры, автообновление

## Быстрый старт

```bash
cp .env.example .env
make certs          # ключи для подписи JWT
make up             # nginx + api + pg + redis + миграции
```

- Фронт: http://localhost/
- Swagger: http://localhost/docs
- Health: http://localhost/health

Логи: `make logs`. Остановить: `make down`.

### Тесты

```bash
cd src && uv sync && cd ..
make test
```

Поднимается отдельная БД `trading_test` (порт 5433) и Redis DB 1.
Таблицы очищаются после каждого теста, прод-данные не затрагиваются.

### Полезные команды

| Команда | Что делает |
|---|---|
| `make run` | ключи → сборка → запуск → линт → тесты |
| `make lint` / `make format` | ruff check / check --fix + format |
| `make logs` | логи api |
| `make down` | остановить контейнеры |
| `make destroy` | остановить и удалить тома вместе с БД |

## Переменные окружения

| Переменная | Назначение |
|---|---|
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | параметры контейнера PostgreSQL |
| `DB__URL` | DSN приложения (внутри compose хост `pg`) |
| `REDIS__URL` | DSN Redis |
| `TEST_DB__URL` / `TEST_REDIS__URL` | отдельные БД для тестов |
| `AUTH_JWT__PRIVATE_KEY_PATH` / `..._PUBLIC_KEY_PATH` | пути к ключам, в compose монтируются в `/run/secrets` |
| `LOG_LEVEL` | уровень логирования, по умолчанию `INFO` |

## Архитектура

Модуль = вертикальный срез, а не слой:

```
src/app/
  core/      config, database, security, redis, http_client, exceptions, logging, models
  users/     models, schemas, repositories, services, router, dependencies
  auth/      routers, services, schemas, dependencies
  market/    client, schemas, services, routers, dependencies
  main.py    сборка роутеров, обработчики ошибок, lifespan
```

- router → service → repository, роутер не видит сессию
- одна транзакция на запрос: session.begin() в зависимости, repo/service только flush
- схемы — на границе HTTP, внутри и между модулями ходят ORM
- соседний модуль — только через его service

## API

| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| POST | `/api/v1/auth/register` | все, rate limit | регистрация, возвращает `access_token` |
| POST | `/api/v1/auth/login` | все, rate limit | логин |
| GET | `/api/v1/users/me` | авторизован | текущий пользователь |
| GET | `/api/v1/users` | admin | список пользователей |
| GET | `/api/v1/market/tickers` | все, rate limit| топ USDT-пар по объёму |
| GET | `/api/v1/market/candles` | все, rate limit| свечи: symbol, bar, limit|
| GET | `/health` | все | liveness |

Ошибки — единый контракт `{"detail": "..."}` с доменными статусами:
401 (токен), 403 (роль / блокировка), 409 (email занят), 429 (лимит), 422 (валидация).

## Инженерные решения

Что и почему сделано именно так:

- **bcrypt в `asyncio.to_thread`.** Хеширование при cost 12 занимает ~250 мс; синхронный вызов внутри `async def` блокировал бы event loop для всех запросов.
- **Rate limit — sliding window на Redis sorted set.** `ZREMRANGEBYSCORE` + `ZCARD` + `ZADD` + `EXPIRE` в одном pipeline, поэтому проверка и учёт атомарны.
- **Одинаковый ответ на неверный email и неверный пароль** + прогон bcrypt против фиктивного хеша, когда пользователя нет, иначе время ответа выдаёт существование аккаунта.
- **`sub` в JWT, а не email.** Email изменяемый: при переиспользовании адреса старый токен авторизовал бы нового владельца.
- **`IntegrityError` → 409.** Уникальный индекс защищает целостность, но check-then-insert не атомарен; гонка двух регистраций ловится на flush внутри запроса, где её ещё можно превратить в 409.
- **`--proxy-headers` в uvicorn.** За nginx `request.client.host` — это адрес прокси; без этого все клиенты схлопнулись бы в один ключ rate limit.


## CI/CD

`.github/workflows/ci.yml`:

- **test** — сервисы PostgreSQL и Redis, генерация JWT-ключей, `alembic upgrade head`, `alembic check` (расхождение моделей и миграций), `ruff check`, `pytest`
- **deploy** — только на push в `main` и только после зелёного test: SSH на сервер, `git pull`, пересборка compose, проверка `/health`


## Ограничения

Чего пока нет:

- Access-токен живёт 15 минут и хранится в `localStorage`; refresh-токенов и отзыва нет
- Тесты строят схему из моделей (`create_all`); расхождение с миграциями ловит `alembic check` в CI, а не сами тесты
