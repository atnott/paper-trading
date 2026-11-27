
from uuid import UUID
from pydantic import EmailStr
from sqlalchemy.exc import IntegrityError

from app.users.models import UserOrm

from .repositories import UserRepository
from .schemas import UserReadSchema, UserRole
from app.core.exceptions import ForbiddenException, TokenInvalidError, UserAlreadyExistsError

class UserService:
    def __init__(self, repo: UserRepository) -> None:
        self.repo = repo

    async def get_users(self, current_user: UserReadSchema) -> list[UserReadSchema]:
        if current_user.role == UserRole.admin:
            users = await self.repo.get_all_users()
            return [UserReadSchema.model_validate(u) for u in users]
        raise ForbiddenException()

    async def create_user(self, email: EmailStr, hashed_password: str) -> UserOrm:
        
        if await self.get_by_email(email) is not None:
            raise UserAlreadyExistsError()
        
        try:
            created_user = await self.repo.create_user(
                email=str(email),
                hashed_password=hashed_password,
            )
        except IntegrityError:
            raise UserAlreadyExistsError()

        return created_user

    async def get_by_email(self, email: EmailStr) -> UserOrm | None:
        return await self.repo.get_by_email(email=email)

    async def get_by_id(self, id: UUID) -> UserOrm | None:
        return await self.repo.get_by_id(id=id)

    def get_id_by_sub(self, sub: str):
        try:
            return UUID(sub)
        except ValueError:
            raise TokenInvalidError()
