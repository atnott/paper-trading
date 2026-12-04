from typing import Annotated

from fastapi import Depends, Request

from app.core.exceptions import RateLimitError
from app.core.redis import RateLimiter, get_rate_limiter


def rate_limiter_factory(
    endpoint: str,
    max_requests: int,
    window_seconds: int,
):
    async def dependency(
        request: Request, rate_limiter: Annotated[RateLimiter, Depends(get_rate_limiter)]
    ):
        ip_address = request.client.host if request.client else "unknown"

        limited = await rate_limiter.is_limited(
            ip_address=ip_address,
            endpoint=endpoint,
            max_requests=max_requests,
            window_seconds=window_seconds,
        )

        if limited:
            raise RateLimitError()

    return dependency
