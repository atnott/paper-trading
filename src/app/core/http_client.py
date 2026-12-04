import httpx
from fastapi import Request
from tenacity import AsyncRetrying, retry_if_exception, stop_after_attempt, wait_exponential

from app.core.config import settings

RETRYABLE_EXCEPTIONS = (
    httpx.TimeoutException,
    httpx.NetworkError,
    httpx.LocalProtocolError,
)
RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}


def _should_retry(exc: BaseException) -> bool:
    if isinstance(exc, RETRYABLE_EXCEPTIONS):
        return True
    if isinstance(exc, httpx.HTTPStatusError):
        return exc.response.status_code in RETRYABLE_STATUS_CODES
    return False


class AsyncHTTPClient:
    def __init__(
        self,
        connect_timeout: float = settings.http_client.connect_timeout,
        read_timeout: float = settings.http_client.read_timeout,
        write_timeout: float = settings.http_client.write_timeout,
        pool_timeout: float = settings.http_client.pool_timeout,
        max_connections: int = settings.http_client.max_connections,
        max_keepalive_connections: int = settings.http_client.max_keepalive_connections,
        keepalive_expiry: float = settings.http_client.keepalive_expiry,
        max_attempts: int = settings.http_client.max_attempts,
        default_headers: dict | None = settings.http_client.default_headers,
    ) -> None:
        self.max_attempts = max_attempts

        httpx_timeout = httpx.Timeout(
            connect=connect_timeout,
            read=read_timeout,
            write=write_timeout,
            pool=pool_timeout,
        )

        client_kwargs = {
            "timeout": httpx_timeout,
            "headers": default_headers,
            "limits": httpx.Limits(
                max_keepalive_connections=max_keepalive_connections,
                max_connections=max_connections,
                keepalive_expiry=keepalive_expiry,
            ),
        }

        self.client = httpx.AsyncClient(**client_kwargs)

    async def close(self):
        await self.client.aclose()

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        await self.close()

    async def request_with_retry(self, method: str, url: str, **kwargs) -> httpx.Response:
        async for attempt in AsyncRetrying(
            retry=retry_if_exception(_should_retry),
            stop=stop_after_attempt(self.max_attempts),
            wait=wait_exponential(multiplier=1, min=0.2, max=1.0),
            reraise=True,
        ):
            with attempt:
                response = await self.client.request(method, url, **kwargs)
                if response.status_code in RETRYABLE_STATUS_CODES:
                    response.raise_for_status()
                return response
        raise RuntimeError("Unreachable")

    async def get(self, url: str, **kwargs) -> httpx.Response:
        return await self.request_with_retry("GET", url, **kwargs)

    async def post(self, url: str, **kwargs) -> httpx.Response:
        return await self.client.request("POST", url, **kwargs)

    async def put(self, url: str, **kwargs) -> httpx.Response:
        return await self.request_with_retry("PUT", url, **kwargs)

    async def delete(self, url: str, **kwargs) -> httpx.Response:
        return await self.request_with_retry("DELETE", url, **kwargs)


def get_http_client(request: Request):
    return request.app.state.http_client
