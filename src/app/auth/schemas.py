from pydantic import BaseModel, EmailStr

class TokenSchema(BaseModel):
    access_token: str
    token_type: str = 'Bearer'

class UserAuthSchema(BaseModel):
    email: EmailStr
    password: str
