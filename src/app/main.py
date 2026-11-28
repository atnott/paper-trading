from fastapi import FastAPI, Request
from contextlib import asynccontextmanager
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from pathlib import Path
from fastapi import staticfiles

from app.core.database import db_helper
from app.core.exceptions import DomainError
from app.core.redis import get_redis
from .users.router import router as user_router
from app.core.config import settings

from app.auth.routers import router as auth_router

@asynccontextmanager
async def lifespan(_: FastAPI):
    redis = get_redis()
    
    yield

    await db_helper.dispose()
    await redis.aclose()

app = FastAPI(
    lifespan=lifespan
)
app.include_router(user_router, prefix='/api/v1')
app.include_router(auth_router, prefix='/api/v1')

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors.origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.exception_handler(DomainError)
async def domain_error_handler(request: Request, exc: DomainError) -> JSONResponse:
    headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None

    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=headers,
    )

@app.get("/health")
async def health():
    return {"status": "ok"}

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
if FRONTEND_DIR.exists():
    app.mount("/", staticfiles.StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
