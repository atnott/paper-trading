from fastapi import APIRouter, status

from app.users.schemas import UserCreateSchema, UserReadSchema
from app.auth.schemas import TokenSchema, UserAuthSchema

from .dependencies import AuthServiceDep

router = APIRouter(prefix='/auth')

@router.post('/register', status_code=status.HTTP_201_CREATED, response_model=UserReadSchema)
async def create_user(
    auth_service: AuthServiceDep,
    user_data: UserCreateSchema,
) -> UserReadSchema:
    return await auth_service.register_user(user_data)

@router.post('/login')
async def login(
    auth_service: AuthServiceDep,
    user_data: UserAuthSchema,
) -> TokenSchema:
    return await auth_service.login(user_data=user_data)
