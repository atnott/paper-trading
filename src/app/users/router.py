from fastapi import APIRouter

from app.auth.dependencies import AdminUserDep, CurrentUserDep

from .dependencies import UserServiceDep
from .schemas import UserReadSchema

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("", response_model=list[UserReadSchema])
async def get_all_users(
    current_user: AdminUserDep,
    service: UserServiceDep,
) -> list[UserReadSchema]:
    result = await service.get_users()
    return result


@router.get("/me")
async def get_me(
    current_user: CurrentUserDep,
) -> UserReadSchema:
    return current_user
