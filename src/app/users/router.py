from fastapi import APIRouter

from .dependencies import UserServiceDep
from .schemas import UserCreateSchema, UserReadSchema

router = APIRouter(prefix='/users')

@router.get('', response_model=list[UserReadSchema])
async def get_all_users(
    service: UserServiceDep,
) -> list[UserReadSchema]:
    result = await service.get_users()
    return result
