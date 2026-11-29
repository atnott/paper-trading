import logging
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.auth.services import AuthService
from app.core.exceptions import (
    ForbiddenException,
    RateLimitError,
    TokenInvalidError,
    UnauthedUserError,
    UserInactiveError,
)
from app.core.redis import RateLimiter, get_rate_limiter
from app.core.security import auth_helper
from app.users.dependencies import UserServiceDep
from app.users.models import UserRole
from app.users.schemas import UserReadSchema

logger = logging.getLogger(__name__)


def get_auth_service(
    user_service: UserServiceDep,
) -> AuthService:
    return AuthService(user_service=user_service)


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]

http_bearer = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(http_bearer)],
    user_service: UserServiceDep,
) -> UserReadSchema:
    if credentials is None:
        raise UnauthedUserError("Токен авторизации не передан")

    payload = auth_helper.decode_jwt(credentials.credentials)

    sub = payload.get("sub")
    if payload.get("type") != "access" or not sub:
        raise TokenInvalidError()

    user_id = user_service.get_id_by_sub(sub)
    user = await user_service.get_by_id(user_id)

    if user is None:
        raise UnauthedUserError("Пользователь не найден")

    if not user.is_active:
        raise UserInactiveError("Пользователь заблокирован")

    return UserReadSchema.model_validate(user)


CurrentUserDep = Annotated[UserReadSchema, Depends(get_current_user)]


def require_roles(*allowed_roles: UserRole):
    async def checker_role(current_user: CurrentUserDep) -> UserReadSchema:
        if current_user.role not in allowed_roles:
            raise ForbiddenException()
        return current_user

    return checker_role


AdminUserDep = Annotated[UserReadSchema, Depends(require_roles(UserRole.admin))]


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
