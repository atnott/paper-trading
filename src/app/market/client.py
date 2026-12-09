import logging

import httpx

from app.core.exceptions import ExternalServiceError
from app.core.http_client import AsyncHTTPClient

logger = logging.getLogger(__name__)


class OkxClient:
    def __init__(self, http_client: AsyncHTTPClient, base_url: str) -> None:
        self._http_client = http_client
        self._base_url = base_url.strip("/")

    async def _get(self, path: str, params: dict) -> list:
        url = f"{self._base_url}{path}"
        try:
            response = await self._http_client.get(url=url, params=params)
            response.raise_for_status()
            payload = response.json()

        except (httpx.HTTPError, ValueError) as exc:
            logger.error("Ошибка при запросе к API OKX (%s): %s", url, exc)
            raise ExternalServiceError()

        if payload.get("code") != "0":
            logger.error("OKX вернул бизнес-ошибку (%s): %s", url, payload)
            raise ExternalServiceError()

        return payload.get("data", [])

    async def get_spot_tickers(self) -> list[dict]:
        return await self._get("/api/v5/market/tickers", {"instType": "SPOT"})

    async def get_candles(self, symbol: str, bar: str = "1H", limit: int = 100) -> list[list[str]]:
        return await self._get(
            "/api/v5/market/candles",
            {"instId": symbol, "bar": bar, "limit": limit},
        )
