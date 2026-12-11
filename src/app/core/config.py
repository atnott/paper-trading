from decimal import Decimal
from pathlib import Path

from pydantic import BaseModel, PostgresDsn, RedisDsn
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).parent.parent


class AuthJWT(BaseModel):
    private_key_path: Path = BASE_DIR / "certs" / "jwt-private.pem"
    public_key_path: Path = BASE_DIR / "certs" / "jwt-public.pem"
    algorithm: str = "RS256"
    access_token_expire_minutes: int = 15


class CorsConfig(BaseModel):
    origins: list[str] = [
        "http://localhost",
        "http://localhost:8080",
    ]


class DatabaseConfig(BaseModel):
    url: PostgresDsn
    echo: bool = False
    echo_pool: bool = False
    pool_size: int = 5
    max_overflow: int = 10

    naming_convention: dict[str, str] = {
        "ix": "ix_%(column_0_label)s",
        "uq": "uq_%(table_name)s_%(column_0_N_name)s",
        "ck": "ck_%(table_name)s_%(constraint_name)s",
        "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
        "pk": "pk_%(table_name)s",
    }


class TestDatabaseConfig(DatabaseConfig):
    pass


class LoginConfig(BaseModel):
    api: str = "/login"
    window_seconds_for_redis: int = 60
    max_requests_for_redis: int = 5


class RegisterConfig(LoginConfig):
    api: str = "/register"


class CandlesConfig(BaseModel):
    candle_ttl_by_bar: dict[str, int] = {
        "1m": 5,
        "5m": 10,
        "15m": 15,
        "1H": 30,
        "4H": 60,
        "1D": 120,
    }
    api: str = "/candles"
    window_seconds_for_redis: int = 60
    max_requests_for_redis: int = 60


class TickersConfig(BaseModel):
    api: str = "/tickers"
    window_seconds_for_redis: int = 60
    max_requests_for_redis: int = 60
    ttl: int = 60


class PriceConfig(TickersConfig):
    api: str = "/price"


class EndpointConfig(BaseModel):
    login: LoginConfig = LoginConfig()
    register: RegisterConfig = RegisterConfig()


class RedisConfig(BaseModel):
    url: RedisDsn
    cache_ttl_seconds: int = 300
    key: str = "rate_limiter"
    endpoint: EndpointConfig = EndpointConfig()


class TestRedisConfig(RedisConfig):
    pass


class HttpClientConfig(BaseModel):
    connect_timeout: float = 5.0
    read_timeout: float = 3.0
    write_timeout: float = 5.0
    pool_timeout: float = 2.0
    max_connections: int = 50
    max_keepalive_connections: int = 20
    keepalive_expiry: float = 30.0
    max_attempts: int = 3
    default_headers: dict | None = None


class MarketConfig(BaseModel):
    url: str = "https://www.okx.com/"
    ttl_for_cache: int = 60

    candles: CandlesConfig = CandlesConfig()
    tickers: TickersConfig = TickersConfig()
    price: PriceConfig = PriceConfig()

    excluded_base_currencies: set[str] = {"USDC", "FDUSD", "TUSD", "DAI", "USDP", "USDE", "PYUSD"}

class InitialConfig(BaseModel):
    currency: str = 'USDT'
    amount: Decimal = Decimal("10000")

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BASE_DIR.parent.parent / ".env",
        env_nested_delimiter="__",
        case_sensitive=False,
        extra="ignore",
    )
    db: DatabaseConfig
    log_level: str = "INFO"
    cors: CorsConfig = CorsConfig()
    auth_jwt: AuthJWT = AuthJWT()
    redis: RedisConfig
    test_db: TestDatabaseConfig = TestDatabaseConfig(
        url="postgresql+asyncpg://user:password@localhost:5433/trading_test"
    )
    test_redis: TestRedisConfig = TestRedisConfig(url="redis://localhost:6379/1")
    http_client: HttpClientConfig = HttpClientConfig()
    market: MarketConfig = MarketConfig()
    initial_user_balance: InitialConfig = InitialConfig()


settings = Settings()
