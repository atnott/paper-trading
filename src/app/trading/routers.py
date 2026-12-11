from fastapi import APIRouter, Query, status

from app.auth.dependencies import CurrentUserDep
from app.trading.dependencies import TradingServiceDep
from app.trading.schemas import (
    BalanceReadSchema,
    OrderCreateSchema,
    OrderReadSchema,
    OrdersPageSchema,
)

router = APIRouter(prefix="/trading", tags=["Trading"])


@router.post("/orders", status_code=status.HTTP_201_CREATED)
async def create_orders(
    order: OrderCreateSchema,
    current_user: CurrentUserDep,
    trading_service: TradingServiceDep,
) -> OrderReadSchema:
    return await trading_service.execute_market_order(
        user_id=current_user.id,
        order_data=order,
    )


@router.get("/orders")
async def get_orders(
    current_user: CurrentUserDep,
    trading_service: TradingServiceDep,
    limit: int = Query(default=10, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
) -> OrdersPageSchema:
    return await trading_service.get_orders(
        user_id=current_user.id,
        limit=limit,
        offset=offset,
    )


@router.get("/balances")
async def get_user_balances(
    current_user: CurrentUserDep,
    trading_service: TradingServiceDep,
) -> list[BalanceReadSchema]:
    return await trading_service.get_balances(user_id=current_user.id)
