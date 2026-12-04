from typing import Literal

from fastapi import APIRouter, Query

from app.market.dependencies import MarketServiceDep
from app.market.schemas import CandleSchema

router = APIRouter(prefix="/market")


@router.get("/tickers")
async def get_top_tickers(
    market_service: MarketServiceDep, limit: int = Query(default=10, ge=1, le=50)
):
    return await market_service.get_top_tickers(limit=limit)


@router.get("/candles")
async def get_candles(
    market_service: MarketServiceDep,
    symbol: str = Query(default="BTC-USDT", min_length=3, max_length=20),
    bar: Literal["1m", "5m", "15m", "1H", "4H", "1D"] = Query(default="1H"),
    limit: int = Query(default=100, ge=10, le=300),
) -> list[CandleSchema]:
    return await market_service.get_candles(symbol=symbol, bar=bar, limit=limit)
