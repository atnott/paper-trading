from typing import Annotated

from fastapi import Depends

from app.core.dependencies import SessionDep
from app.market.dependencies import MarketServiceDep

from .repositories import TradingRepository
from .services import TradingService


def get_trading_repository(
    session: SessionDep,
) -> TradingRepository:
    return TradingRepository(session=session)


TradingRepositoryDep = Annotated[TradingRepository, Depends(get_trading_repository)]


def get_trading_service(
    repo: TradingRepositoryDep,
    market_service: MarketServiceDep,
) -> TradingService:
    return TradingService(repo=repo, market_service=market_service)


TradingServiceDep = Annotated[TradingService, Depends(get_trading_service)]
