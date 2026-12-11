from fastapi import APIRouter, Depends, status

from app.auth.schemas import TokenSchema, UserAuthSchema
from app.core import settings
from app.core.dependencies import rate_limiter_factory
from app.users.schemas import UserCreateSchema

from .dependencies import AuthServiceDep

router = APIRouter(prefix="/auth", tags=["Auth"])


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    response_model=TokenSchema,
    dependencies=[
        Depends(
            rate_limiter_factory(
                endpoint=settings.redis.endpoint.register.api,
                max_requests=settings.redis.endpoint.register.max_requests_for_redis,
                window_seconds=settings.redis.endpoint.register.window_seconds_for_redis,
            )
        )
    ],
)
async def create_user(
    auth_service: AuthServiceDep,
    user_data: UserCreateSchema,
) -> TokenSchema:
    return await auth_service.register_user(user=user_data)


@router.post(
    "/login",
    dependencies=[
        Depends(
            rate_limiter_factory(
                endpoint=settings.redis.endpoint.login.api,
                max_requests=settings.redis.endpoint.login.max_requests_for_redis,
                window_seconds=settings.redis.endpoint.login.window_seconds_for_redis,
            )
        )
    ],
)
async def login(
    auth_service: AuthServiceDep,
    user_data: UserAuthSchema,
) -> TokenSchema:
    return await auth_service.login(user_data=user_data)
