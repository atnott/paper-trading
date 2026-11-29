from uuid import UUID

from pydantic import EmailStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import (
    AsyncSession,
)

from .models import UserOrm


class UserRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_all_users(self) -> list[UserOrm]:
        stmt = select(UserOrm)
        result = await self.session.scalars(stmt)
        return list(result.all())

    async def get_by_email(self, email: EmailStr) -> UserOrm | None:
        stmt = select(UserOrm).where(UserOrm.email == email)
        return await self.session.scalar(stmt)

    async def create_user(self, email: str, hashed_password: str):
        user = UserOrm(email=email, hashed_password=hashed_password)
        self.session.add(user)
        await self.session.flush()
        return user

    async def get_by_id(self, id: UUID) -> UserOrm | None:
        stmt = select(UserOrm).where(UserOrm.id == id)
        return await self.session.scalar(stmt)
