from datetime import datetime
from decimal import Decimal
from uuid import UUID
from pydantic import BaseModel, ConfigDict, EmailStr, Field

class UserCreateSchema(BaseModel):

    email: EmailStr
    password: str = Field(min_length=8)

class UserReadSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    email: EmailStr
    created_at: datetime
