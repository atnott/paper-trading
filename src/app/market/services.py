from decimal import Decimal, InvalidOperation

from pydantic import TypeAdapter
from redis.asyncio import Redis

from app.core import settings
from app.core.exceptions import InvalidTradingPairError
from app.market.client import OkxClient
from app.market.schemas import CandleSchema, TickerSchema, TickersPageSchema

SPOT_ADAPTER = TypeAdapter(list[TickerSchema])
CANDLES_ADAPTER = TypeAdapter(list[CandleSchema])


class MarketService:
    TICKERS_CACHE_KEY = "market:spot_tickers:usdt"

    def __init__(self, client: OkxClient, redis: Redis) -> None:
        self._client = client
        self._redis = redis

    @staticmethod
    def _filter_tickers(tickers: list[TickerSchema]) -> list[TickerSchema]:
        excluded = settings.market.excluded_base_currencies
        return [ticker for ticker in tickers if ticker.base_currency not in excluded]

    async def response_ticker_from_cache(
        self,
        cache_key: str,
        limit: int = 10,
        offset: int = 0,
    ) -> TickersPageSchema | None:
        cached = await self._redis.get(cache_key)
        if cached:
            all_tickers = SPOT_ADAPTER.validate_json(cached)
            return TickersPageSchema(
                items=all_tickers[offset : offset + limit],
                total=len(all_tickers),
            )
        return None

    async def _get_all_tickers(self) -> list[TickerSchema]:
        cached = await self._redis.get(self.TICKERS_CACHE_KEY)
        if cached:
            return SPOT_ADAPTER.validate_json(cached)

        async with self._redis.lock(
            f"lock:{self.TICKERS_CACHE_KEY}", timeout=5, blocking_timeout=3
        ):
            cached = await self._redis.get(self.TICKERS_CACHE_KEY)
            if cached:
                return SPOT_ADAPTER.validate_json(cached)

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

                if last_price <= 0 or open_24h <= 0 or volume_usdt < Decimal(10000):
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
            filtered = self._filter_tickers(parsed)

            await self._redis.set(
                name=self.TICKERS_CACHE_KEY,
                value=SPOT_ADAPTER.dump_json(filtered),
                ex=settings.market.tickers.ttl,
            )
            return filtered

    async def get_top_tickers(self, limit: int = 10, offset: int = 0) -> TickersPageSchema:
        all_tickers = await self._get_all_tickers()
        return TickersPageSchema(
            items=all_tickers[offset : offset + limit],
            total=len(all_tickers),
        )

    async def get_candles(
        self, symbol: str, bar: str = "1H", limit: int = 100
    ) -> list[CandleSchema]:
        normalized_symbol = symbol.upper()
        cache_key = f"market:candles:{normalized_symbol}:{bar}:{limit}"

        cached = await self._redis.get(cache_key)
        if cached:
            return CANDLES_ADAPTER.validate_json(cached)

        async with self._redis.lock(f"lock:{cache_key}", timeout=5, blocking_timeout=3):
            cached = await self._redis.get(cache_key)
            if cached:
                return CANDLES_ADAPTER.validate_json(cached)

            raw_candles = await self._client.get_candles(
                symbol=normalized_symbol, bar=bar, limit=limit
            )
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

            ttl = settings.market.candles.candle_ttl_by_bar.get(bar, settings.market.ttl_for_cache)
            await self._redis.set(
                name=cache_key,
                value=CANDLES_ADAPTER.dump_json(parsed),
                ex=ttl,
            )
            return parsed

    async def get_price(self, symbol: str) -> Decimal:
        normalized = symbol.upper()
        all_tickers = await self._get_all_tickers()
        ticker = next((t for t in all_tickers if t.symbol == normalized), None)
        if ticker is None:
            raise InvalidTradingPairError(f"Торговая пара {normalized} не найдена")
        return ticker.last_price
