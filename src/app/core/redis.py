from app.core import settings
from redis.asyncio import Redis
from time import time
import random


redis_client = Redis.from_url(url=str(settings.redis.url), decode_responses=True)
def get_redis() -> Redis:
    return redis_client


class RateLimiter:
    def __init__(self, redis: Redis) -> None:
        self._redis = redis

    async def is_limited(
        self,
        ip_address: str,
        endpoint: str,
        max_requests: int,
        window_seconds: int,
    ) -> bool:
        key = f'{settings.redis.key}:{endpoint}:{ip_address}'

        current_ms = time() * 1000
        window_start_ms = current_ms - window_seconds * 1000

        current_requests = f'{current_ms}-{random.randint(0, 100_000)}'

        async with self._redis.pipeline() as pipe:
            pipe.zremrangebyscore(key, 0, window_start_ms)

            pipe.zcard(key)

            pipe.zadd(key, {current_requests: current_ms})

            pipe.expire(key, window_seconds)

            result = await pipe.execute()
        
        _, current_count, _, _ = result
        return current_count >= max_requests
    

def get_rate_limiter() -> RateLimiter:
    return RateLimiter(redis_client)

