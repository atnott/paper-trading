from decimal import Decimal, InvalidOperation

from pydantic import TypeAdapter
from redis.asyncio import Redis

from app.core import settings
from app.market.client import OkxClient
from app.market.schemas import CandleSchema, TickerSchema

SPOT_ADAPTER = TypeAdapter(list[TickerSchema])
CANDLES_ADAPTER = TypeAdapter(list[CandleSchema])


class MarketService:
    def __init__(self, client: OkxClient, redis: Redis):
        self._client = client
        self._redis = redis

    async def get_top_tickers(self, limit: int = 10) -> list[TickerSchema]:
        cache_key = f"market:top_tickers:{limit}"
        cached = await self._redis.get(cache_key)
        if cached:
            result = SPOT_ADAPTER.validate_json(cached)
            return result

        raw_tickers = await self._client.get_spot_tickers()
        parsed: list[TickerSchema] = []

        for item in raw_tickers:
            symbol: str = item.get("instId", "")
            if not symbol.endswith("-USDT"):
                continue

            try:
                last_price = Decimal(item["last"])
                open_24h = Decimal(item["open24h"])
                volume_usdt = Decimal(item["volCcy24h"])
            except (KeyError, InvalidOperation, TypeError):
                continue

            if last_price <= 0 or open_24h <= 0:
                continue

            change_pct = ((last_price - open_24h) / open_24h) * Decimal(100)

            parsed.append(
                TickerSchema(
                    symbol=symbol,
                    base_currency=symbol.split("-")[0],
                    last_price=last_price,
                    price_change_24h=round(change_pct, 2),
                    volume_24h_usdt=round(volume_usdt, 2),
                )
            )

        parsed.sort(key=lambda t: t.volume_24h_usdt, reverse=True)
        await self._redis.set(
            name=cache_key,
            value=SPOT_ADAPTER.dump_json(parsed[:limit]),
            ex=settings.market.ttl_for_cache,
        )
        return parsed[:limit]

    async def get_candles(
        self, symbol: str, bar: str = "1H", limit: int = 100
    ) -> list[CandleSchema]:
        normalized_symbol = symbol.upper()
        cache_key = f"market:candles:{normalized_symbol}:{bar}:{limit}"

        cached = await self._redis.get(cache_key)
        if cached:
            return CANDLES_ADAPTER.validate_json(cached)

        raw_candles = await self._client.get_candles(symbol=normalized_symbol, bar=bar, limit=limit)
        parsed: list[CandleSchema] = []

        for item in reversed(raw_candles):
            try:
                parsed.append(
                    CandleSchema(
                        time=int(item[0]) // 1000,
                        open=Decimal(item[1]),
                        high=Decimal(item[2]),
                        low=Decimal(item[3]),
                        close=Decimal(item[4]),
                    )
                )
            except (IndexError, ValueError, InvalidOperation):
                continue

        await self._redis.set(
            name=cache_key,
            value=CANDLES_ADAPTER.dump_json(parsed),
            ex=settings.market.ttl_for_cache,
        )
        return parsed
