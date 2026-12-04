from httpx import AsyncClient

from tests.conftest import FakeOkxClient

TICKERS_URL = "/api/v1/market/tickers"
CANDLES_URL = "/api/v1/market/candles"


async def test_get_top_tickers_and_cache(client: AsyncClient, okx_client: FakeOkxClient):
    resp1 = await client.get(TICKERS_URL, params={"limit": 2})
    assert resp1.status_code == 200
    items = resp1.json()
    assert len(items) == 2
    assert items[0]["symbol"] == "BTC-USDT"
    assert items[1]["symbol"] == "ETH-USDT"
    assert okx_client.calls == 1

    resp2 = await client.get(TICKERS_URL, params={"limit": 2})
    assert resp2.status_code == 200
    assert okx_client.calls == 1


async def test_get_top_tickers_external_error_returns_503(
    client: AsyncClient, okx_client: FakeOkxClient
):
    okx_client.fail = True

    resp = await client.get(TICKERS_URL)
    assert resp.status_code == 503


async def test_get_candles_and_cache(client: AsyncClient, okx_client: FakeOkxClient):
    resp1 = await client.get(CANDLES_URL, params={"symbol": "btc-usdt", "bar": "1H", "limit": 10})
    assert resp1.status_code == 200
    candles = resp1.json()
    assert len(candles) == 2
    assert candles[0]["time"] == 1796043600
    assert candles[1]["time"] == 1796047200
    assert candles[0]["open"] == "59607.7"
    assert okx_client.calls == 1

    resp2 = await client.get(CANDLES_URL, params={"symbol": "BTC-USDT", "bar": "1H", "limit": 10})
    assert resp2.status_code == 200
    assert okx_client.calls == 1
