
from app.users.schemas import UserCreateSchema, UserReadSchema
from .schemas import TokenSchema, UserAuthSchema

from app.core.security import auth_helper

from app.core.exceptions import UnauthedUserError, UserInactiveError

from app.users.services import UserService
from app.all_models import UserOrm

class AuthService:
    def __init__(self, user_service: UserService):
        self.user_service = user_service

    async def register_user(self, user: UserCreateSchema) -> UserReadSchema:

        hashed_password = auth_helper.hash_password(user.password)

        return await self.user_service.create_user(
            email=user.email,
            hashed_password=hashed_password,
        )

    async def login(self, user_data: UserAuthSchema) -> TokenSchema:
        user: UserOrm = await self.user_service.get_by_email(user_data.email)
        
        if user is None or not auth_helper.validate_password(
            user_data.password,
            user.hashed_password,
        ):
            raise UnauthedUserError("Неверный email или пароль")

        if not user.is_active:
            raise UserInactiveError("Пользователь заблокирован")

        jwt_payload = {
            'sub': str(user.id),
            'email': str(user.email),
            'role': str(user.role),
        }

        access_token = auth_helper.encode_jwt(payload=jwt_payload)

        return TokenSchema(access_token=access_token)
