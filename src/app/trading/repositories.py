from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.trading.models import BalanceOrm, OrderOrm, OrderSide, OrderStatus, OrderType


class TradingRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_or_create_balance_for_update(
        self,
        user_id: UUID,
        currency: str,
        initial_amount: Decimal = Decimal(0),
        initial_avg_price: Decimal = Decimal(0),
    ) -> BalanceOrm:
        insert_stmt = (
            pg_insert(BalanceOrm)
            .values(
                user_id=user_id,
                currency=currency,
                amount=initial_amount,
                avg_entry_price=initial_avg_price,
            )
            .on_conflict_do_nothing(index_elements=["user_id", "currency"])
        )
        await self.session.execute(insert_stmt)

        stmt = (
            select(BalanceOrm)
            .where(BalanceOrm.user_id == user_id, BalanceOrm.currency == currency)
            .with_for_update()
        )
        return await self.session.scalar(stmt)

    async def create_balance(
        self, user_id: UUID, currency: str, amount: Decimal, avg_entry_price: Decimal = Decimal(0)
    ) -> BalanceOrm:
        balance = BalanceOrm(
            user_id=user_id,
            currency=currency,
            amount=amount,
            avg_entry_price=avg_entry_price,
        )
        self.session.add(balance)
        await self.session.flush()
        return balance

    async def get_user_balances(self, user_id: UUID) -> list[BalanceOrm]:
        stmt = (
            select(BalanceOrm)
            .where(
                BalanceOrm.user_id == user_id,
                or_(BalanceOrm.currency == "USDT",
                BalanceOrm.amount > 0),
            )
            .order_by(BalanceOrm.currency)
        )
        result = await self.session.scalars(stmt)
        return list(result.all())

    async def create_order(
        self,
        user_id: UUID,
        symbol: str,
        side: OrderSide,
        order_type: OrderType,
        status: OrderStatus,
        quantity: Decimal,
        price: Decimal,
        total_usdt: Decimal,
        realized_pnl: Decimal | None,
    ) -> OrderOrm:
        order = OrderOrm(
            user_id=user_id,
            symbol=symbol,
            side=side,
            order_type=order_type,
            status=status,
            quantity=quantity,
            price=price,
            total_usdt=total_usdt,
            realized_pnl=realized_pnl,
        )
        self.session.add(order)
        await self.session.flush()
        return order

    async def get_user_orders(
        self,
        user_id: UUID,
        limit: int,
        offset: int,
    ) -> tuple[list[OrderOrm], int]:
        total_stmt = select(func.count()).select_from(OrderOrm).where(OrderOrm.user_id == user_id)
        total = await self.session.scalar(total_stmt) or 0
        stmt = (
            select(OrderOrm)
            .where(OrderOrm.user_id == user_id)
            .order_by(OrderOrm.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        result = await self.session.scalars(stmt)
        return (list(result.all()), total)
