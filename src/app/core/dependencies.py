from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import db_helper
from app.core.exceptions import RateLimitError
from app.core.redis import RateLimiter, get_rate_limiter

SessionDep = Annotated[AsyncSession, Depends(db_helper.session_getter)]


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
