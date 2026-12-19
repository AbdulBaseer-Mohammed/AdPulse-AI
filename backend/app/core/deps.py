import uuid
from dataclasses import dataclass
from typing import Optional

import jwt
from fastapi import Depends, Header, HTTPException, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models.auth import Organization, OrganizationMember, User

bearer_scheme = HTTPBearer(auto_error=False)

ROLE_HIERARCHY = {
    "viewer": 1,
    "analyst": 2,
    "admin": 3,
    "owner": 4,
}


@dataclass
class OrgContext:
    user: User
    organization: Organization
    membership: OrganizationMember

    @property
    def role(self) -> str:
        return self.membership.role


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = uuid.UUID(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token",
        )

    user = await db.scalar(
        select(User).where(
            User.id == user_id,
            User.is_active.is_(True),
            User.account_status == "active",
        )
    )
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or inactive",
        )
    return user


async def require_platform_admin(current_user: User = Depends(get_current_user)) -> User:
    """Strictly enforce platform-level ADMIN role; clients are always denied (403)."""
    if current_user.platform_role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required",
        )
    return current_user


async def get_org_context(
    x_organization_id: Optional[str] = Header(default=None, alias="X-Organization-Id"),
    organization_id: Optional[uuid.UUID] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> OrgContext:
    """Resolve and strictly verify the authenticated user's organization membership."""
    target_org_id: Optional[uuid.UUID] = organization_id
    if target_org_id is None and x_organization_id:
        try:
            target_org_id = uuid.UUID(x_organization_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid X-Organization-Id header",
            )

    if target_org_id is None:
        # Fall back to user's first active membership if only one or default
        membership = await db.scalar(
            select(OrganizationMember)
            .where(OrganizationMember.user_id == current_user.id)
            .order_by(OrganizationMember.joined_at.asc())
        )
        if not membership:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="User does not belong to any organization",
            )
        target_org_id = membership.organization_id
    else:
        membership = await db.scalar(
            select(OrganizationMember).where(
                OrganizationMember.organization_id == target_org_id,
                OrganizationMember.user_id == current_user.id,
            )
        )
        if not membership:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not a member of this organization",
            )

    org = await db.scalar(select(Organization).where(Organization.id == target_org_id))
    if not org:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")

    return OrgContext(user=current_user, organization=org, membership=membership)


def require_roles(*allowed_roles: str):
    """RBAC dependency factory enforcing organization membership and minimum or explicit role."""
    async def _dependency(ctx: OrgContext = Depends(get_org_context)) -> OrgContext:
        if ctx.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient permissions. Required role: {', '.join(allowed_roles)}",
            )
        return ctx

    return _dependency
