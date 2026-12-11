
from app.core.config import settings

from uuid import UUID
from app.trading.repositories import TradingRepository


class TradingService:
    def __init__(self, repo: TradingRepository) -> None:
        self.repo = repo

    async def init_wallet(self, user_id: UUID):
        return await self.repo.create_balance(
            user_id=user_id,
            currency=settings.initial_user_balance.currency,
            amount=settings.initial_user_balance.amount,
        )
