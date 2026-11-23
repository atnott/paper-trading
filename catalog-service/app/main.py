from fastapi import FastAPI
from contextlib import asynccontextmanager
from fastapi.middleware.cors import CORSMiddleware

from .dependencies import ProductServiceDep

from .schemas import ProductSchema
from .database import db_helper

@asynccontextmanager
async def lifespan(_: FastAPI):
    yield

    await db_helper.dispose()

app = FastAPI(
    lifespan=lifespan
)

from fastapi import FastAPI

origins = [
    "http://localhost",
    "http://localhost:8080",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get('/', response_model=list[ProductSchema])
async def get_all_products(
    service: ProductServiceDep,
) -> list[ProductSchema]:
    result = await service.get_all_products()
    return result
