from typing import Annotated

from fastapi import Depends
from redis.asyncio import Redis

from app.core import settings
from app.core.http_client import AsyncHTTPClient, get_http_client
from app.core.redis import get_redis
from app.market.client import OkxClient
from app.market.services import MarketService

HttpClientDep = Annotated[AsyncHTTPClient, Depends(get_http_client)]


def get_okx_client(
    http_client: HttpClientDep,
):
    return OkxClient(
        http_client=http_client,
        base_url=settings.market.url,
    )


OkxClientDep = Annotated[OkxClient, Depends(get_okx_client)]
RedisDep = Annotated[Redis, Depends(get_redis)]


def get_market_service(
    client: OkxClientDep,
    redis: RedisDep,
):
    return MarketService(client=client, redis=redis)


MarketServiceDep = Annotated[MarketService, Depends(get_market_service)]
