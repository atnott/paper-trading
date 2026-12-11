from decimal import ROUND_DOWN, Decimal
from uuid import UUID

from app.core.config import settings
from app.core.exceptions import (
    InsufficientFundsError,
    InvalidOrderAmountError,
    InvalidTradingPairError,
)
from app.market.services import MarketService
from app.trading.models import BalanceOrm, OrderOrm, OrderSide, OrderStatus, OrderType
from app.trading.repositories import TradingRepository
from app.trading.schemas import OrderCreateSchema, OrdersPageSchema

QUANTIZE_8 = Decimal("0.00000001")
MIN_ORDER_USDT = Decimal(1)


class TradingService:
    def __init__(self, repo: TradingRepository, market_service: MarketService) -> None:
        self.repo = repo
        self.market_service = market_service

    async def init_wallet(self, user_id: UUID) -> BalanceOrm:
        return await self.repo.create_balance(
            user_id=user_id,
            currency=settings.initial_user_balance.currency,
            amount=settings.initial_user_balance.amount,
        )

    async def execute_market_order(
        self,
        user_id: UUID,
        order_data: OrderCreateSchema,
    ) -> OrderOrm:
        symbol = order_data.symbol.upper()
        if "-" not in symbol:
            raise InvalidTradingPairError(f"Некорректный формат пары: {symbol}")

        base_currency, quote_currency = symbol.split("-", maxsplit=1)
        if quote_currency != "USDT":
            raise InvalidTradingPairError("Поддерживаются только пары к USDT")

        price = await self.market_service.get_price(symbol)

        requested_usdt = order_data.amount_usdt.quantize(QUANTIZE_8, rounding=ROUND_DOWN)
        quantity = (requested_usdt / price).quantize(QUANTIZE_8, rounding=ROUND_DOWN)
        total_usdt = (quantity * price).quantize(QUANTIZE_8, rounding=ROUND_DOWN)

        if quantity <= 0 or total_usdt < MIN_ORDER_USDT:
            raise InvalidOrderAmountError("Минимальная сумма ордера — 1 USDT")

        currencies = sorted([base_currency, quote_currency])
        locked_balances = {
            curr: await self.repo.get_or_create_balance_for_update(user_id=user_id, currency=curr)
            for curr in currencies
        }

        base_balance: BalanceOrm = locked_balances[base_currency]
        quote_balance: BalanceOrm = locked_balances[quote_currency]

        realized_pnl: Decimal | None = None

        if order_data.side == OrderSide.buy:
            if quote_balance.amount < total_usdt:
                raise InsufficientFundsError("Недостаточно USDT для покупки")

            old_total_cost = base_balance.amount * base_balance.avg_entry_price
            new_amount = base_balance.amount + quantity
            new_avg_price = ((old_total_cost + total_usdt) / new_amount).quantize(
                QUANTIZE_8, rounding=ROUND_DOWN
            )

            quote_balance.amount -= total_usdt
            base_balance.amount = new_amount
            base_balance.avg_entry_price = new_avg_price

        else:
            if base_balance.amount < quantity:
                raise InsufficientFundsError(f"Недостаточно {base_currency} для продажи")

            realized_pnl = ((price - base_balance.avg_entry_price) * quantity).quantize(
                QUANTIZE_8, rounding=ROUND_DOWN
            )

            base_balance.amount -= quantity
            if base_balance.amount == 0:
                base_balance.avg_entry_price = Decimal(0)

            quote_balance.amount += total_usdt

        return await self.repo.create_order(
            user_id=user_id,
            symbol=symbol,
            side=order_data.side,
            order_type=OrderType.market,
            status=OrderStatus.filled,
            quantity=quantity,
            price=price,
            total_usdt=total_usdt,
            realized_pnl=realized_pnl,
        )

    async def get_balances(self, user_id: UUID) -> list[BalanceOrm]:
        return await self.repo.get_user_balances(user_id=user_id)

    async def get_orders(self, user_id: UUID, limit: int, offset: int) -> OrdersPageSchema:
        result = await self.repo.get_user_orders(
            user_id=user_id,
            limit=limit,
            offset=offset,
        )
        orders, total = result
        return OrdersPageSchema(
            items=orders,
            total=total,
        )
