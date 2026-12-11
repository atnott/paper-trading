from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.trading.models import OrderSide, OrderStatus, OrderType


class OrderCreateSchema(BaseModel):
    symbol: str = Field(min_length=3, max_length=20, examples=["BTC-USDT"])
    side: OrderSide
    amount_usdt: Decimal = Field(gt=0, max_digits=20, decimal_places=8)


class OrderReadSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    symbol: str
    side: OrderSide
    order_type: OrderType
    status: OrderStatus
    quantity: Decimal
    price: Decimal
    total_usdt: Decimal
    realized_pnl: Decimal | None
    created_at: datetime


class BalanceReadSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    currency: str
    amount: Decimal
    avg_entry_price: Decimal
    updated_at: datetime


class OrdersPageSchema(BaseModel):
    items: list[OrderReadSchema]
    total: int
