

from typing import Annotated
from .repositories import TradingRepository
from .services import TradingService
from fastapi import Depends
from app.core.dependencies import SessionDep

def get_trading_repository(
    session: SessionDep,
) -> TradingRepository:
    return TradingRepository(session=session)

TradingRepositoryDep = Annotated[TradingRepository, Depends(get_trading_repository)]


def get_trading_service(
    repo: TradingRepositoryDep
) -> TradingService:
    return TradingService(repo=repo)

TradingServiceDep = Annotated[TradingService, Depends(get_trading_service)]


