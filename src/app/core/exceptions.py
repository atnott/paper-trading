
class AuthError(Exception):
    '''Базовая ошибка аутентификации'''


class TokenExpiredError(AuthError):
    '''Срок действия токена истёк'''


class TokenInvalidError(AuthError):
    '''Некорректный или подделанный токен'''

class UserAlreadyExistsError(Exception):
    '''Пользователь с таким email уже существует'''

class InvalidCredentialsError(AuthError):
    '''Неверный email или пароль'''
