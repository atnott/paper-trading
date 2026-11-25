
from typing import Annotated
from fastapi import Depends
from app.users.dependencies import UserServiceDep
from app.auth.services import AuthService

def get_auth_service(
    user_service: UserServiceDep,
) -> AuthService:
    return AuthService(user_service=user_service)

AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]
