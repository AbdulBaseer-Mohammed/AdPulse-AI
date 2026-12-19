import uuid
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, EmailStr, Field

RoleType = Literal["owner", "admin", "analyst", "viewer"]


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=200)
    organization_name: str = Field(min_length=2, max_length=200)
    industry: Optional[str] = Field(default=None, max_length=120)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class LogoutRequest(BaseModel):
    refresh_token: str


class TokenPairResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int


class OrganizationSummary(BaseModel):
    id: uuid.UUID
    name: str
    slug: str
    industry: Optional[str]
    default_currency: str
    role: str
    created_at: datetime


class UserMeResponse(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    is_active: bool
    platform_role: str = "client"
    account_status: str = "active"
    organizations: list[OrganizationSummary]


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8, max_length=128)


class OrganizationCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    industry: Optional[str] = Field(default=None, max_length=120)
    default_currency: str = Field(default="USD", max_length=10)


class MemberInviteRequest(BaseModel):
    email: EmailStr
    role: RoleType = "analyst"
    full_name: Optional[str] = Field(default=None, max_length=200)


class MemberResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    email: str
    full_name: str
    role: str
    joined_at: datetime
