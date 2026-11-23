from uuid import uuid4

from sqlalchemy import String
from sqlalchemy.orm import (
    Mapped, 
    mapped_column,
    DeclarativeBase
)
from sqlalchemy.sql.base import _DefaultDescriptionTuple
from sqlalchemy.util.typing import DescriptorProto

class BaseOrm(DeclarativeBase):
    id: Mapped[str] = mapped_column(
        String,
        primary_key=True,
        default=lambda: str(uuid4()),
    )

class ProductOrm(BaseOrm):
    __tablename__ = 'products'

    name: Mapped[str]
    description: Mapped[str]
    price: Mapped[int]
    image: Mapped[str]
    category: Mapped[str]
