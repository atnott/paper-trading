import asyncio
from datetime import timedelta
from decimal import Decimal

from httpx import AsyncClient
from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.redis import RateLimiter
from app.core.security import auth_helper
from app.users.models import UserOrm

REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
ME_URL = "/api/v1/users/me"
BALANCES_URL = "/api/v1/trading/balances"


async def test_register_success(client: AsyncClient):
    payload = {
        "email": "atnott@ya.com",
        "password": "qwertyuio",
    }

    response = await client.post(REGISTER_URL, json=payload)

    assert response.status_code == 201
    data = response.json()
    assert "access_token" in data
    assert data["token_type"].lower() == "bearer"

    balance_response = await client.get(
        BALANCES_URL,
        headers={"Authorization": f"Bearer {data['access_token']}"},
    )
    assert balance_response.status_code == 200
    balances = balance_response.json()
    assert len(balances) == 1
    assert balances[0]["currency"] == "USDT"
    assert Decimal(balances[0]["amount"]) == settings.initial_user_balance.amount


async def test_register_duplicate_email(client: AsyncClient):
    payload = {
        "email": "duplicate@ya.com",
        "password": "qwertyuio",
    }

    first_response = await client.post(REGISTER_URL, json=payload)
    assert first_response.status_code == 201

    second_response = await client.post(REGISTER_URL, json=payload)
    assert second_response.status_code == 409


async def test_login_success(client: AsyncClient):
    payload = {
        "email": "anton@ya.com",
        "password": "qwertyuio",
    }
    await client.post(REGISTER_URL, json=payload)
    response = await client.post(LOGIN_URL, json=payload)

    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data


async def test_login_invalid_credentials_same_detail(client: AsyncClient):
    payload = {"email": "email@l.cm", "password": "password"}
    await client.post(REGISTER_URL, json=payload)

    wrong_password_response = await client.post(
        url=LOGIN_URL, json={"email": "email@l.cm", "password": "fnekrnvlvkrmr"}
    )

    unknown_email_response = await client.post(
        url=LOGIN_URL, json={"email": "unknown@l.cm", "password": "password"}
    )

    assert wrong_password_response.status_code == 401
    assert unknown_email_response.status_code == 401
    assert wrong_password_response.json()["detail"] == unknown_email_response.json()["detail"]


async def test_register_race_condition(client: AsyncClient, db_session: AsyncSession):
    payload = {"email": "race@example.com", "password": "password"}

    responses = await asyncio.gather(
        client.post(REGISTER_URL, json=payload),
        client.post(REGISTER_URL, json=payload),
    )

    statuses = sorted(r.status_code for r in responses)
    assert statuses == [201, 409]
    assert await db_session.scalar(select(func.count()).select_from(UserOrm)) == 1


async def test_expired_token_returns_401(client: AsyncClient):
    expired_token = auth_helper.encode_jwt(
        payload={
            "sub": "00000000-0000-0000-0000-000000000000",
            "email": "expired@example.com",
            "role": "user",
        },
        expire_timedelta=timedelta(seconds=-1),
    )

    response = await client.get(
        ME_URL,
        headers={"Authorization": f"Bearer {expired_token}"},
    )

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"


async def test_login_rate_limit_exceeded(client: AsyncClient):
    max_requests = settings.redis.endpoint.login.max_requests_for_redis

    payload = {
        "email": "bruteforce@example.com",
        "password": "wrongpassword",
    }

    for _ in range(max_requests):
        response = await client.post(LOGIN_URL, json=payload)
        assert response.status_code == 401

    blocked_response = await client.post(LOGIN_URL, json=payload)
    assert blocked_response.status_code == 429


async def test_rate_limiter_isolated_by_ip(test_redis: Redis):
    limiter = RateLimiter(test_redis)

    endpoint = settings.redis.endpoint.login.api

    for _ in range(2):
        assert (
            await limiter.is_limited("10.0.0.1", endpoint, max_requests=2, window_seconds=60)
            is False
        )

    assert await limiter.is_limited("10.0.0.1", endpoint, max_requests=2, window_seconds=60) is True
    assert (
        await limiter.is_limited("10.0.0.2", endpoint, max_requests=2, window_seconds=60) is False
    )


async def test_rate_limiter_resets_after_window(test_redis: Redis):
    limiter = RateLimiter(test_redis)

    endpoint = settings.redis.endpoint.register.api

    assert await limiter.is_limited("10.0.0.5", endpoint, max_requests=1, window_seconds=1) is False
    assert await limiter.is_limited("10.0.0.5", endpoint, max_requests=1, window_seconds=1) is True

    await asyncio.sleep(1.05)

    assert await limiter.is_limited("10.0.0.5", endpoint, max_requests=1, window_seconds=1) is False
