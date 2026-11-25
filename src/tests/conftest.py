from typing import AsyncGenerator
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
import pytest_asyncio

from sqlalchemy import text
from httpx import AsyncClient, ASGITransport

from app.all_models import BaseOrm
from app.main import app
from app.core import db_helper

TEST_URL = "postgresql+asyncpg://user:password@localhost:5433/trading_test"

@pytest_asyncio.fixture(scope="session")
async def db_engine():
    engine = create_async_engine(url=TEST_URL)
    async with engine.begin() as conn:
        await conn.run_sync(BaseOrm.metadata.drop_all)
        await conn.run_sync(BaseOrm.metadata.create_all)

    yield engine

    async with engine.begin() as conn:
        await conn.run_sync(BaseOrm.metadata.drop_all)
    await engine.dispose()


@pytest_asyncio.fixture
async def session_factory(db_engine):
    return async_sessionmaker(bind=db_engine, expire_on_commit=False)


@pytest_asyncio.fixture
async def db_session(session_factory) -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            async with session.begin():
                yield session


@pytest_asyncio.fixture
async def client(db_engine, session_factory):

    async def override_session_getter() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            async with session.begin():
                yield session

    app.dependency_overrides[db_helper.session_getter] = override_session_getter
    async with AsyncClient(transport=ASGITransport(app=app), base_url='http://test') as client:
        yield client

    app.dependency_overrides.clear()

    async with db_engine.begin() as conn:
        tables = ", ".join(table.name for table in BaseOrm.metadata.tables.values())
        if tables:
            await conn.execute(text(f'truncate {tables} restart identity cascade'))
