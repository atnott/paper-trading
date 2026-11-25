from fastapi import APIRouter

from app.users.schemas import UserCreateSchema, UserReadSchema

from .dependencies import AuthServiceDep

router = APIRouter(prefix='/auth')

@router.post('/register')
async def create_user(
    auth_service: AuthServiceDep,
    user_data: UserCreateSchema,
) -> UserReadSchema:
    return await auth_service.register_user(user_data)
