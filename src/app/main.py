import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.auth.routers import router as auth_router
from app.core.config import settings
from app.core.database import db_helper
from app.core.exceptions import DomainError
from app.core.http_client import AsyncHTTPClient
from app.core.logging import setup_logging
from app.core.redis import get_redis

from .market.routers import router as market_router
from .trading.routers import router as trading_router
from .users.router import router as user_router

setup_logging(settings.log_level)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    redis = get_redis()
    app.state.http_client = AsyncHTTPClient(
        max_attempts=settings.http_client.max_attempts,
    )

    yield

    await app.state.http_client.close()
    await db_helper.dispose()
    await redis.aclose()


app = FastAPI(lifespan=lifespan)
app.include_router(user_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1")
app.include_router(market_router, prefix="/api/v1")
app.include_router(trading_router, prefix="/api/v1")


@app.exception_handler(DomainError)
async def domain_error_handler(request: Request, exc: DomainError) -> JSONResponse:
    headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None

    logger.warning(
        "DomainError [%s] on %s %s: %s",
        exc.status_code,
        request.method,
        request.url.path,
        exc.detail,
    )

    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=headers,
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception(
        "Unhandled exception on %s %s",
        request.method,
        request.url.path,
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "Внутренняя ошибка сервера"},
    )


@app.get("/health")
async def health():
    return {"status": "ok"}
