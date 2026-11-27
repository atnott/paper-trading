from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.users.models import UserRole


class UserCreateSchema(BaseModel):

    email: EmailStr
    password: str = Field(min_length=8, max_length=72)


class UserReadSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    role: UserRole
    email: EmailStr
    created_at: datetime
