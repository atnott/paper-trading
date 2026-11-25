
from app.users.schemas import UserCreateSchema, UserReadSchema

from app.core.security import auth_helper

from app.core.exceptions import InvalidCredentialsError
from app.users.services import UserService

class AuthService:
    def __init__(self, user_service: UserService):
        self.user_service = user_service

    async def register_user(self, user: UserCreateSchema) -> UserReadSchema:

        hashed_password = auth_helper.hash_password(user.password)

        try:
            return await self.user_service.create_user(
                email=user.email,
                hashed_password=hashed_password,
            )

        except Exception as e:
            raise InvalidCredentialsError(f'Неверный email или пароль: {e}')
