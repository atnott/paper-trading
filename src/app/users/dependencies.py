from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import SessionDep

from .repositories import UserRepository
from .services import UserService


def get_user_repository(
    session: SessionDep,
) -> UserRepository:
    return UserRepository(session=session)


UserRepositoryDep = Annotated[UserRepository, Depends(get_user_repository)]


def get_user_service(repo: UserRepositoryDep) -> UserService:
    return UserService(repo=repo)


UserServiceDep = Annotated[UserService, Depends(get_user_service)]
