from uuid import UUID, uuid4

from sqlalchemy import MetaData, Uuid
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from .config import settings


class BaseOrm(DeclarativeBase):
    metadata = MetaData(naming_convention=settings.db.naming_convention)
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
