from typing import Annotated
from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession
from .database import db_helper
from .repositories import ProductRepository
from .services import ProductService

SessionDep = Annotated[AsyncSession, Depends(db_helper.session_getter)]

def get_product_repository(
    session: SessionDep,
) -> ProductRepository:
    return ProductRepository(
        session=session
    )

ProductRepositoryDep = Annotated[ProductRepository, Depends(get_product_repository)]

def get_product_service(
    repo: ProductRepositoryDep
) -> ProductService:
    return ProductService(
        repo=repo
    )

ProductServiceDep = Annotated[ProductService, Depends(get_product_service)]
