from datetime import timedelta, datetime, timezone
import jwt
import bcrypt

from functools import cached_property

import asyncio

from jwt.exceptions import ExpiredSignatureError, InvalidTokenError

from app.core.config import settings
from app.core.exceptions import (
    TokenExpiredError,
    TokenInvalidError,
)

class AuthHelper:
    def __init__(self) -> None:
        self.algorithm: str = settings.auth_jwt.algorithm
        self.expire_minutes: int = settings.auth_jwt.access_token_expire_minutes

    @cached_property
    def private_key(self) -> str:
        return settings.auth_jwt.private_key_path.read_text()

    @cached_property
    def public_key(self) -> str:
        return settings.auth_jwt.public_key_path.read_text()

    def encode_jwt(
        self,
        payload: dict,
        expire_timedelta: timedelta | None = None,
    ) -> str:
        to_encode = payload.copy()
        now = datetime.now(timezone.utc)

        if expire_timedelta:
            expire = now + expire_timedelta
        else:
            expire = now + timedelta(minutes=self.expire_minutes)

        to_encode.update(
            exp=expire,
            iat=now,
        )
        encoded = jwt.encode(
            payload=to_encode,
            key=self.private_key,
            algorithm=self.algorithm,
        )
        return encoded

    def decode_jwt(
        self,
        token: str | bytes,
    ) -> dict:
        try:
            return jwt.decode(
                token,
                self.public_key,
                algorithms=[self.algorithm],
            )
        except ExpiredSignatureError:
            raise TokenExpiredError('Token has expired')
        except InvalidTokenError:
            raise TokenInvalidError('Could not validate token')

    @staticmethod
    def _hash_password_sync(password: str) -> str:
        salt = bcrypt.gensalt()
        pwd_bytes: bytes = password.encode('utf-8')
        return bcrypt.hashpw(pwd_bytes, salt).decode('utf-8')

    @staticmethod
    async def hash_password(
        password: str
    ) -> str:
        return await asyncio.to_thread(AuthHelper._hash_password_sync, password)

    @staticmethod
    async def validate_password(
        password: str,
        hashed_password: str,
    ) -> bool:
        return await asyncio.to_thread(bcrypt.checkpw,
            password=password.encode('utf-8'),
            hashed_password=hashed_password.encode('utf-8'),
        )

auth_helper = AuthHelper()
