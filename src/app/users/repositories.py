from sqlalchemy import select
from sqlalchemy.ext.asyncio import (
    AsyncSession, 
)
from .models import UserOrm

class UserRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_all_products(self) -> list[UserOrm]:
        stmt = select(UserOrm)
        result = await self.session.scalars(stmt)
        return list(result.all())
