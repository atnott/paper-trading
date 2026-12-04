from httpx import AsyncClient

from tests.conftest import FakeOkxClient

TICKERS_URL = "/api/v1/market/tickers"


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
