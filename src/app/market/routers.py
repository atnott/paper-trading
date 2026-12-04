from fastapi import APIRouter, Query

from app.market.dependencies import MarketServiceDep

router = APIRouter(prefix="/market")


@router.get("/tickers")
async def get_top_tickers(
    market_service: MarketServiceDep, limit: int = Query(default=10, ge=1, le=50)
):
    return await market_service.get_top_tickers(limit=limit)
