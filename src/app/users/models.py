from datetime import datetime

from sqlalchemy import DateTime, String, func, Enum
from sqlalchemy.orm import (
    Mapped, 
    mapped_column,
)
from app.core.models import BaseOrm
from enum import StrEnum


class UserRole(StrEnum):
    user = 'user'
    admin = 'admin'


class UserOrm(BaseOrm):
    __tablename__ = 'users'

    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    hashed_password: Mapped[str]
    is_active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole, native_enum=False, length=20),
        default=UserRole.user, server_default=UserRole.user.value,
    )
