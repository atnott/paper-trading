
class AuthError(Exception):
    '''Базовая ошибка аутентификации'''


class TokenExpiredError(AuthError):
    '''Срок действия токена истёк'''


class TokenInvalidError(AuthError):
    '''Некорректный или подделанный токен'''

class DomainError(Exception):
    status_code = 400
    detail = "Ошибка запроса"

class UserAlreadyExistsError(DomainError):
    status_code = 409
    detail = "Email уже зарегистрирован"

class InvalidCredentialsError(DomainError):
    status_code = 401
    detail = "Неверный email или пароль"

class UnauthedUserError(InvalidCredentialsError):
    detail = "Пользователь не зарегистрирован"

class UserInactiveError(DomainError):
    status_code = 403
    detail = 'Пользователь деактивирован'
