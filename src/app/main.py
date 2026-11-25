from fastapi import FastAPI
from contextlib import asynccontextmanager
from fastapi.middleware.cors import CORSMiddleware

from app.core.database import db_helper
from .users.router import router as user_router
from app.core.config import settings

from app.auth.routers import router as auth_router

@asynccontextmanager
async def lifespan(_: FastAPI):
    yield

    await db_helper.dispose()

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
