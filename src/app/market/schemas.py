from decimal import Decimal

from pydantic import BaseModel


class TickerSchema(BaseModel):
    symbol: str
    base_currency: str
    last_price: Decimal
    price_change_24h: Decimal
    volume_24h_usdt: Decimal


class CandleSchema(BaseModel):
    time: int
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal


class TickersPageSchema(BaseModel):
    items: list[TickerSchema]
    total: int
