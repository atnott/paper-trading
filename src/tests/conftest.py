from collections.abc import AsyncGenerator

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.all_models import BalanceOrm
from app.core import db_helper, settings
from app.core.exceptions import ExternalServiceError
from app.core.models import BaseOrm
from app.core.redis import RateLimiter, get_rate_limiter, get_redis
from app.core.security import auth_helper
from app.main import app
from app.market.dependencies import get_okx_client
from app.users.models import UserOrm
from app.users.schemas import UserRole

TEST_DB_URL = settings.test_db.url
TEST_REDIS_URL = settings.test_redis.url


class FakeOkxClient:
    def __init__(self) -> None:
        self.data: list[dict] = [
            {"instId": "ETH-USDT", "last": "3000", "open24h": "2500", "volCcy24h": "500000"},
            {"instId": "BTC-USDT", "last": "100000", "open24h": "90000", "volCcy24h": "1000000"},
            {"instId": "SOL-USDT", "last": "200", "open24h": "180", "volCcy24h": "300000"},
            {"instId": "USDC-USDT", "last": "1.0001", "open24h": "1.0", "volCcy24h": "9000000"},
            {"instId": "BTC-EUR", "last": "95000", "open24h": "90000", "volCcy24h": "9999999"},
        ]
        self.fail: bool = False
        self.calls: int = 0

    async def get_spot_tickers(self) -> list[dict]:
        self.calls += 1
        if self.fail:
            raise ExternalServiceError()
        return self.data

    async def get_candles(self, symbol: str, bar: str = "1H", limit: int = 100) -> list[list[str]]:
        self.calls += 1
        if self.fail:
            raise ExternalServiceError()
        return [
            ["1796047200000", "59173", "59587.4", "58689.7", "59102.8"],
            ["1796043600000", "59607.7", "59736.5", "59118.1", "59173"],
        ]


@pytest_asyncio.fixture(autouse=True)
async def okx_client() -> FakeOkxClient:
    fake = FakeOkxClient()
    app.dependency_overrides[get_okx_client] = lambda: fake
    return fake


@pytest_asyncio.fixture(scope="session")
async def db_engine():
    engine = create_async_engine(url=str(TEST_DB_URL))
    async with engine.begin() as conn:
        await conn.run_sync(BaseOrm.metadata.drop_all)
        await conn.run_sync(BaseOrm.metadata.create_all)

    yield engine

    async with engine.begin() as conn:
        await conn.run_sync(BaseOrm.metadata.drop_all)
    await engine.dispose()


@pytest_asyncio.fixture
async def session_factory(db_engine):
    return async_sessionmaker(bind=db_engine, expire_on_commit=False, autoflush=False)


@pytest_asyncio.fixture
async def db_session(session_factory) -> AsyncGenerator[AsyncSession, None]:
    async with session_factory() as session:
        yield session


@pytest_asyncio.fixture
async def test_redis() -> AsyncGenerator[Redis, None]:
    client = Redis.from_url(url=str(TEST_REDIS_URL), decode_responses=True)
    await client.flushdb()
    yield client
    await client.flushdb()
    await client.aclose()


@pytest_asyncio.fixture
async def client(db_engine, session_factory, test_redis: Redis):

    async def override_session_getter() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session, session.begin():
            yield session

    def override_get_rate_limiter() -> RateLimiter:
        return RateLimiter(test_redis)

    app.dependency_overrides[db_helper.session_getter] = override_session_getter
    app.dependency_overrides[get_rate_limiter] = override_get_rate_limiter
    app.dependency_overrides[get_redis] = lambda: test_redis

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        yield client

    app.dependency_overrides.clear()

    async with db_engine.begin() as conn:
        tables = ", ".join(table.name for table in BaseOrm.metadata.tables.values())
        if tables:
            await conn.execute(text(f"truncate {tables} restart identity cascade"))


@pytest_asyncio.fixture
async def create_user(db_session: AsyncSession):
    async def _create_user(
        email: str = "user@example.com",
        password: str = "password123",
        role: UserRole = UserRole.user,
        is_active: bool = True,
        with_wallet: bool = True,
    ):
        hashed_pwd = await auth_helper.hash_password(password)
        user = UserOrm(
            email=email,
            hashed_password=hashed_pwd,
            role=role,
            is_active=is_active,
        )

        db_session.add(user)
        await db_session.flush()

        if with_wallet:
            balance = BalanceOrm(
                user_id=user.id,
                currency=settings.initial_user_balance.currency,
                amount=settings.initial_user_balance.amount,
            )
            db_session.add(balance)

        await db_session.commit()

        token = auth_helper.encode_jwt({"sub": str(user.id), "type": "access"})
        return {
            "user": user,
            "email": email,
            "password": password,
            "token": token,
            "headers": {"Authorization": f"Bearer {token}"},
        }

    return _create_user


@pytest_asyncio.fixture
async def user_auth(create_user) -> dict:
    return await create_user(email="user@example.com", role=UserRole.user)


@pytest_asyncio.fixture
async def admin_auth(create_user) -> dict:
    return await create_user(email="admin@example.com", role=UserRole.admin)
