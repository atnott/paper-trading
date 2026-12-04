from typing import Literal

from fastapi import APIRouter, Depends, Query

from app.core import settings
from app.core.dependencies import rate_limiter_factory
from app.market.dependencies import MarketServiceDep
from app.market.schemas import CandleSchema, TickerSchema

router = APIRouter(prefix="/market")


@router.get(
    "/tickers",
    dependencies=[
        Depends(
            rate_limiter_factory(
                endpoint=settings.market.tickers.api,
                max_requests=settings.market.tickers.max_requests_for_redis,
                window_seconds=settings.market.tickers.window_seconds_for_redis,
            )
        )
    ],
)
async def get_top_tickers(
    market_service: MarketServiceDep, limit: int = Query(default=10, ge=1, le=50)
) -> list[TickerSchema]:
    return await market_service.get_top_tickers(limit=limit)


@router.get(
    "/candles",
    dependencies=[
        Depends(
            rate_limiter_factory(
                endpoint=settings.market.candles.api,
                max_requests=settings.market.candles.max_requests_for_redis,
                window_seconds=settings.market.candles.window_seconds_for_redis,
            )
        )
    ],
)
async def get_candles(
    market_service: MarketServiceDep,
    symbol: str = Query(default="BTC-USDT", min_length=3, max_length=20),
    bar: Literal["1m", "5m", "15m", "1H", "4H", "1D"] = Query(default="1H"),
    limit: int = Query(default=100, ge=10, le=300),
) -> list[CandleSchema]:
    return await market_service.get_candles(symbol=symbol, bar=bar, limit=limit)
