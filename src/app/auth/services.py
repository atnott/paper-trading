import logging

from app.core.exceptions import UnauthedUserError, UserInactiveError
from app.core.security import auth_helper
from app.trading.services import TradingService
from app.users.models import UserOrm
from app.users.schemas import UserCreateSchema
from app.users.services import UserService

from .schemas import TokenSchema, UserAuthSchema

logger = logging.getLogger(__name__)

DUMMY_HASH = "$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW"


class AuthService:
    def __init__(
        self, 
        user_service: UserService,
        trading_service: TradingService,
    ):
        self.user_service = user_service
        self.trading_service = trading_service

    def _create_token_for_user(self, user: UserOrm) -> TokenSchema:
        jwt_payload = {"sub": str(user.id), "type": "access"}
        access_token = auth_helper.encode_jwt(payload=jwt_payload)
        return TokenSchema(access_token=access_token)

    async def register_user(self, user: UserCreateSchema) -> TokenSchema:

        hashed_password = await auth_helper.hash_password(user.password)

        created_user = await self.user_service.create_user(
            email=user.email,
            hashed_password=hashed_password,
        )

        await self.trading_service.init_wallet(user_id=created_user.id)

        logger.info(
            "Зарегистрирован новый пользователь: %s (id=%s)", created_user.email, created_user.id
        )
        return self._create_token_for_user(created_user)

    async def login(self, user_data: UserAuthSchema) -> TokenSchema:
        user: UserOrm | None = await self.user_service.get_by_email(user_data.email)

        if user is None:
            await auth_helper.validate_password(user_data.password, DUMMY_HASH)
            raise UnauthedUserError()

        if not await auth_helper.validate_password(user_data.password, user.hashed_password):
            raise UnauthedUserError()

        if not user.is_active:
            raise UserInactiveError()

        logger.info("Успешный вход пользователя: %s (id=%s)", user.email, user.id)
        return self._create_token_for_user(user)
