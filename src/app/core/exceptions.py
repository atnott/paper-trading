class DomainError(Exception):
    status_code: int = 400
    detail: str = "Ошибка бизнес-логики"

    def __init__(self, detail: str | None = None) -> None:
        if detail is not None:
            self.detail = detail
        super().__init__(self.detail)


class AuthError(DomainError):
    status_code = 401
    detail = "Не авторизован"


class ForbiddenException(DomainError):
    status_code = 403
    detail = "Не хватает прав для выполнения"


class TokenExpiredError(AuthError):
    detail = "Срок действия токена истёк"


class TokenInvalidError(AuthError):
    detail = "Некорректный токен"


class InvalidCredentialsError(AuthError):
    detail = "Неверный email или пароль"


class UnauthedUserError(AuthError):
    detail = "Неверный email или пароль"


class UserInactiveError(DomainError):
    status_code = 403
    detail = "Пользователь заблокирован"


class UserAlreadyExistsError(DomainError):
    status_code = 409
    detail = "Пользователь с таким email уже существует"


class RateLimitError(DomainError):
    status_code = 429
    detail = "Превышен лимит запросов"


class ExternalServiceError(DomainError):
    status_code = 503
    detail = "Сервис котировок временно недоступен"


class InvalidTradingPairError(DomainError):
    status_code = 400
    detail = "Торговая пара не найдена"


class InsufficientFundsError(DomainError):
    status_code = 400
    detail = "Недостаточно средств на балансе"


class InvalidOrderAmountError(DomainError):
    status_code = 400
    detail = "Сумма или количество сделки слишком малы"
