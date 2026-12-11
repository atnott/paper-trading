import asyncio
from decimal import Decimal

from httpx import AsyncClient
from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.market.services import MarketService
from app.trading.models import OrderOrm
from tests.conftest import FakeOkxClient

ORDERS_URL = "/api/v1/trading/orders"
BALANCES_URL = "/api/v1/trading/balances"


async def test_get_balances_unauthorized(client: AsyncClient):
    response = await client.get(BALANCES_URL)
    assert response.status_code == 401


async def test_buy_and_average_entry_price(
    client: AsyncClient,
    user_auth: dict,
    okx_client: FakeOkxClient,
    test_redis: Redis,
):
    headers = user_auth["headers"]

    buy1 = await client.post(
        ORDERS_URL,
        json={"symbol": "ETH-USDT", "side": "buy", "amount_usdt": "3000"},
        headers=headers,
    )
    assert buy1.status_code == 201
    data1 = buy1.json()
    assert Decimal(data1["quantity"]) == Decimal(1)
    assert Decimal(data1["price"]) == Decimal(3000)
    assert Decimal(data1["total_usdt"]) == Decimal(3000)
    assert data1["realized_pnl"] is None

    okx_client.data[0]["last"] = "5000"
    await test_redis.delete(MarketService.TICKERS_CACHE_KEY)

    buy2 = await client.post(
        ORDERS_URL,
        json={"symbol": "ETH-USDT", "side": "buy", "amount_usdt": "5000"},
        headers=headers,
    )
    assert buy2.status_code == 201

    bal_resp = await client.get(BALANCES_URL, headers=headers)
    assert bal_resp.status_code == 200
    balances = {item["currency"]: item for item in bal_resp.json()}

    assert Decimal(balances["ETH"]["amount"]) == Decimal(2)
    assert Decimal(balances["ETH"]["avg_entry_price"]) == Decimal(4000)
    assert Decimal(balances["USDT"]["amount"]) == Decimal(2000)


async def test_sell_partial_and_full_with_pnl(
    client: AsyncClient,
    user_auth: dict,
    okx_client: FakeOkxClient,
    test_redis: Redis,
):
    headers = user_auth["headers"]

    buy_resp = await client.post(
        ORDERS_URL,
        json={"symbol": "ETH-USDT", "side": "buy", "amount_usdt": "6000"},
        headers=headers,
    )
    assert buy_resp.status_code == 201

    okx_client.data[0]["last"] = "4000"
    await test_redis.delete(MarketService.TICKERS_CACHE_KEY)

    sell1 = await client.post(
        ORDERS_URL,
        json={"symbol": "ETH-USDT", "side": "sell", "amount_usdt": "4000"},
        headers=headers,
    )
    assert sell1.status_code == 201
    assert Decimal(sell1.json()["realized_pnl"]) == Decimal(1000)

    bal_after_partial = {
        item["currency"]: item for item in (await client.get(BALANCES_URL, headers=headers)).json()
    }
    assert Decimal(bal_after_partial["ETH"]["amount"]) == Decimal(1)
    assert Decimal(bal_after_partial["ETH"]["avg_entry_price"]) == Decimal(3000)
    assert Decimal(bal_after_partial["USDT"]["amount"]) == Decimal(8000)

    sell2 = await client.post(
        ORDERS_URL,
        json={"symbol": "ETH-USDT", "side": "sell", "amount_usdt": "4000"},
        headers=headers,
    )
    assert sell2.status_code == 201
    assert Decimal(sell2.json()["realized_pnl"]) == Decimal(1000)

    bal_after_full = (await client.get(BALANCES_URL, headers=headers)).json()
    assert len(bal_after_full) == 1
    assert bal_after_full[0]["currency"] == "USDT"
    assert Decimal(bal_after_full[0]["amount"]) == Decimal(12000)


async def test_insufficient_funds(
    client: AsyncClient,
    user_auth: dict,
    okx_client: FakeOkxClient,
):
    headers = user_auth["headers"]

    buy_resp = await client.post(
        ORDERS_URL,
        json={"symbol": "BTC-USDT", "side": "buy", "amount_usdt": "15000"},
        headers=headers,
    )
    assert buy_resp.status_code == 400

    sell_resp = await client.post(
        ORDERS_URL,
        json={"symbol": "SOL-USDT", "side": "sell", "amount_usdt": "500"},
        headers=headers,
    )
    assert sell_resp.status_code == 400


async def test_invalid_pair_and_min_amount(
    client: AsyncClient,
    user_auth: dict,
    okx_client: FakeOkxClient,
):
    headers = user_auth["headers"]

    non_usdt = await client.post(
        ORDERS_URL,
        json={"symbol": "BTC-EUR", "side": "buy", "amount_usdt": "100"},
        headers=headers,
    )
    assert non_usdt.status_code == 400

    unknown_pair = await client.post(
        ORDERS_URL,
        json={"symbol": "UNKNOWN-USDT", "side": "buy", "amount_usdt": "100"},
        headers=headers,
    )
    assert unknown_pair.status_code == 400

    too_small = await client.post(
        ORDERS_URL,
        json={"symbol": "BTC-USDT", "side": "buy", "amount_usdt": "0.5"},
        headers=headers,
    )
    assert too_small.status_code == 400


async def test_orders_history_pagination(
    client: AsyncClient,
    user_auth: dict,
    okx_client: FakeOkxClient,
):
    headers = user_auth["headers"]

    for symbol in ("BTC-USDT", "ETH-USDT", "SOL-USDT"):
        resp = await client.post(
            ORDERS_URL,
            json={"symbol": symbol, "side": "buy", "amount_usdt": "100"},
            headers=headers,
        )
        assert resp.status_code == 201

    page_resp = await client.get(ORDERS_URL, params={"limit": 2, "offset": 0}, headers=headers)
    assert page_resp.status_code == 200
    page = page_resp.json()
    assert page["total"] == 3
    assert len(page["items"]) == 2
    assert page["items"][0]["symbol"] == "SOL-USDT"
    assert page["items"][1]["symbol"] == "ETH-USDT"


async def test_concurrent_buy_race_condition(
    client: AsyncClient,
    user_auth: dict,
    okx_client: FakeOkxClient,
    db_session: AsyncSession,
):
    headers = user_auth["headers"]
    payload = {"symbol": "BTC-USDT", "side": "buy", "amount_usdt": "6000"}

    responses = await asyncio.gather(
        client.post(ORDERS_URL, json=payload, headers=headers),
        client.post(ORDERS_URL, json=payload, headers=headers),
    )

    statuses = sorted(r.status_code for r in responses)
    assert statuses == [201, 400]
    assert await db_session.scalar(select(func.count()).select_from(OrderOrm)) == 1

    balances = {
        item["currency"]: item for item in (await client.get(BALANCES_URL, headers=headers)).json()
    }
    assert Decimal(balances["USDT"]["amount"]) == Decimal(4000)
    assert Decimal(balances["BTC"]["amount"]) == Decimal("0.06")
