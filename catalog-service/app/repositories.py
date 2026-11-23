from sqlalchemy import select
from sqlalchemy.ext.asyncio import (
    AsyncSession, 
)
from .models import ProductOrm

class ProductRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_all_products(self) -> list[ProductOrm]:
        stmt = select(ProductOrm)
        result = await self.session.scalars(stmt)
        return list(result.all())
