
from typing import Annotated
from uuid import UUID
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.users.dependencies import UserServiceDep
from app.auth.services import AuthService
from app.users.schemas import UserReadSchema
from app.core.exceptions import TokenInvalidError, UnauthedUserError, UserInactiveError
from app.core.security import auth_helper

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
    user = await user_service.get_by_id(UUID(sub))

    # user = await user_service.get_by_email(email)
    if user is None:
        raise UnauthedUserError("Пользователь не найден")

    if not user.is_active:
        raise UserInactiveError("Пользователь заблокирован")

    return UserReadSchema.model_validate(user)

CurrentUserDep = Annotated[UserReadSchema, Depends(get_current_user)]
