from typing import Annotated
from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import db_helper
from .repositories import UserRepository
from .services import UserService

SessionDep = Annotated[AsyncSession, Depends(db_helper.session_getter)]

def get_user_repository(
    session: SessionDep,
) -> UserRepository:
    return UserRepository(
        session=session
    )

UserRepositoryDep = Annotated[UserRepository, Depends(get_user_repository)]

def get_user_service(
    repo: UserRepositoryDep
) -> UserService:
    return UserService(
        repo=repo
    )

UserServiceDep = Annotated[UserService, Depends(get_user_service)]
