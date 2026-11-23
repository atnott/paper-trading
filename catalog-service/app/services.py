
from .repositories import ProductRepository
from .schemas import ProductSchema

class ProductService:
    def __init__(self, repo: ProductRepository) -> None:
        self.repo = repo

    async def get_all_products(self) -> list[ProductSchema]:
        products = await self.repo.get_all_products()
        return [ProductSchema.model_validate(p) for p in products]
