
from typing import Annotated
from uuid import UUID
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.users.dependencies import UserServiceDep
from app.auth.services import AuthService
from app.users.schemas import UserReadSchema, UserRole
from app.core.exceptions import ForbiddenException, TokenInvalidError, UnauthedUserError, UserInactiveError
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
    
    id = user_service.get_id_by_sub(sub)
    user = await user_service.get_by_id(id)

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
