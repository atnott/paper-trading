
from .repositories import UserRepository
from .schemas import UserReadSchema

class UserService:
    def __init__(self, repo: UserRepository) -> None:
        self.repo = repo

    async def get_users(self) -> list[UserReadSchema]:
        products = await self.repo.get_all_users()
        return [UserReadSchema.model_validate(p) for p in products]
