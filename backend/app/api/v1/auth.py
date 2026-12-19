import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_password,
)
from app.models.auth import Organization, OrganizationMember, RefreshToken, User
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    LogoutRequest,
    OrganizationSummary,
    ProfileUpdateRequest,
    RefreshRequest,
    RegisterRequest,
    TokenPairResponse,
    UserMeResponse,
)

router = APIRouter(prefix="/auth", tags=["Auth"])


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "org"
    return f"{base}-{uuid.uuid4().hex[:6]}"


async def _issue_token_pair(db: AsyncSession, user: User, family_id: uuid.UUID | None = None) -> TokenPairResponse:
    settings = get_settings()
    access_token = create_access_token(subject=str(user.id), email=user.email)
    raw_refresh = generate_refresh_token()
    rt = RefreshToken(
        user_id=user.id,
        token_hash=hash_refresh_token(raw_refresh),
        family_id=family_id or uuid.uuid4(),
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        revoked=False,
    )
    db.add(rt)
    return TokenPairResponse(
        access_token=access_token,
        refresh_token=raw_refresh,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


@router.post("/register", response_model=TokenPairResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)) -> TokenPairResponse:
    existing = await db.scalar(select(User).where(User.email == payload.email.lower()))
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    user = User(
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        full_name=payload.full_name,
        is_active=True,
        platform_role="client",
        account_status="active",
    )
    db.add(user)
    await db.flush()

    org = Organization(
        name=payload.organization_name,
        slug=_slugify(payload.organization_name),
        industry=payload.industry,
        default_currency="USD",
    )
    db.add(org)
    await db.flush()

    db.add(OrganizationMember(organization_id=org.id, user_id=user.id, role="owner"))
    await log_audit_event(
        db,
        action="user_registered",
        resource_type="user",
        organization_id=org.id,
        user_id=user.id,
        resource_id=str(user.id),
    )

    tokens = await _issue_token_pair(db, user)
    await db.commit()
    return tokens


@router.post("/login", response_model=TokenPairResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)) -> TokenPairResponse:
    user = await db.scalar(select(User).where(User.email == payload.email.lower(), User.is_active.is_(True)))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if user.account_status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is suspended. Please contact Customer Support.",
        )

    tokens = await _issue_token_pair(db, user)
    await log_audit_event(
        db,
        action="user_login",
        resource_type="user",
        user_id=user.id,
        resource_id=str(user.id),
    )
    await db.commit()
    return tokens


@router.post("/refresh", response_model=TokenPairResponse)
async def refresh_tokens(payload: RefreshRequest, db: AsyncSession = Depends(get_db)) -> TokenPairResponse:
    token_hash = hash_refresh_token(payload.refresh_token)
    rt = await db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    now = datetime.now(timezone.utc)

    if not rt:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    # Reuse detection: if already revoked, revoke entire family
    if rt.revoked:
        family_tokens = (
            await db.scalars(select(RefreshToken).where(RefreshToken.family_id == rt.family_id))
        ).all()
        for ft in family_tokens:
            ft.revoked = True
            ft.revoked_at = now
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token reuse detected")

    expires_at = rt.expires_at if rt.expires_at.tzinfo else rt.expires_at.replace(tzinfo=timezone.utc)
    if expires_at < now:
        rt.revoked = True
        rt.revoked_at = now
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired")

    user = await db.scalar(select(User).where(User.id == rt.user_id, User.is_active.is_(True)))
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User inactive")

    rt.revoked = True
    rt.revoked_at = now
    new_tokens = await _issue_token_pair(db, user, family_id=rt.family_id)
    await db.commit()
    return new_tokens


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    payload: LogoutRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    token_hash = hash_refresh_token(payload.refresh_token)
    rt = await db.scalar(
        select(RefreshToken).where(
            RefreshToken.token_hash == token_hash,
            RefreshToken.user_id == current_user.id,
        )
    )
    if rt and not rt.revoked:
        rt.revoked = True
        rt.revoked_at = datetime.now(timezone.utc)
        await db.commit()


@router.get("/me", response_model=UserMeResponse)
async def get_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserMeResponse:
    rows = (
        await db.execute(
            select(Organization, OrganizationMember.role)
            .join(OrganizationMember, OrganizationMember.organization_id == Organization.id)
            .where(OrganizationMember.user_id == current_user.id)
            .order_by(Organization.created_at.asc())
        )
    ).all()

    orgs = [
        OrganizationSummary(
            id=org.id,
            name=org.name,
            slug=org.slug,
            industry=org.industry,
            default_currency=org.default_currency,
            role=role,
            created_at=org.created_at,
        )
        for org, role in rows
    ]
    return UserMeResponse(
        id=current_user.id,
        email=current_user.email,
        full_name=current_user.full_name,
        is_active=current_user.is_active,
        platform_role=current_user.platform_role,
        account_status=current_user.account_status,
        organizations=orgs,
    )


@router.patch("/profile", response_model=UserMeResponse)
async def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserMeResponse:
    current_user.full_name = payload.full_name.strip()
    await log_audit_event(
        db,
        action="profile_updated",
        resource_type="user",
        user_id=current_user.id,
        resource_id=str(current_user.id),
    )
    await db.commit()
    await db.refresh(current_user)
    return await get_me(current_user=current_user, db=db)


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )
    current_user.password_hash = hash_password(payload.new_password)
    await log_audit_event(
        db,
        action="password_changed",
        resource_type="user",
        user_id=current_user.id,
        resource_id=str(current_user.id),
    )
    await db.commit()
