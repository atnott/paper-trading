from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Numeric,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import BaseOrm


class OrderSide(StrEnum):
    buy: str = "buy"
    sell: str = "sell"


class OrderType(StrEnum):
    market: str = "market"
    limit: str = "limit"


class OrderStatus(StrEnum):
    filled: str = "filled"
    open: str = "open"
    cancelled: str = "cancelled"


class BalanceOrm(BaseOrm):
    __tablename__ = "balances"
    __table_args__ = (
        UniqueConstraint("user_id", "currency", name="uq_balances_user_currency"),
        CheckConstraint("amount >= 0", name="ck_balances_amount_non_negative"),
    )

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
    )
    currency: Mapped[str] = mapped_column(String(20))
    amount: Mapped[Decimal] = mapped_column(Numeric(20, 8), default=Decimal(0))
    avg_entry_price: Mapped[Decimal] = mapped_column(Numeric(20, 8), default=Decimal(0))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


class OrderOrm(BaseOrm):
    __tablename__ = "orders"

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
    )
    symbol: Mapped[str] = mapped_column(String(20))
    side: Mapped[OrderSide] = mapped_column(
        Enum(OrderSide, native_enum=False, length=10),
    )
    order_type: Mapped[OrderType] = mapped_column(
        Enum(OrderType, native_enum=False, length=10),
        default=OrderType.market,
        server_default=OrderType.market.value,
    )
    status: Mapped[OrderStatus] = mapped_column(
        Enum(OrderStatus, native_enum=False, length=15),
        default=OrderStatus.filled,
        server_default=OrderStatus.filled.value,
    )
    quantity: Mapped[Decimal] = mapped_column(Numeric(20, 8))
    price: Mapped[Decimal] = mapped_column(Numeric(20, 8))
    total_usdt: Mapped[Decimal] = mapped_column(Numeric(20, 8))
    realized_pnl: Mapped[Decimal | None] = mapped_column(Numeric(20, 8), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
