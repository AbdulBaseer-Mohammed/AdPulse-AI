import re
import secrets
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.security import hash_password
from app.models.auth import Organization, OrganizationMember, User
from app.schemas.auth import (
    MemberInviteRequest,
    MemberResponse,
    OrganizationCreateRequest,
    OrganizationSummary,
)

router = APIRouter(prefix="/organizations", tags=["Organizations"])


@router.get("", response_model=list[OrganizationSummary])
async def list_organizations(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[OrganizationSummary]:
    rows = (
        await db.execute(
            select(Organization, OrganizationMember.role)
            .join(OrganizationMember, OrganizationMember.organization_id == Organization.id)
            .where(OrganizationMember.user_id == current_user.id)
        )
    ).all()
    return [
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


@router.post("", response_model=OrganizationSummary, status_code=status.HTTP_201_CREATED)
async def create_organization(
    payload: OrganizationCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> OrganizationSummary:
    base = re.sub(r"[^a-z0-9]+", "-", payload.name.lower()).strip("-") or "org"
    org = Organization(
        name=payload.name,
        slug=f"{base}-{uuid.uuid4().hex[:6]}",
        industry=payload.industry,
        default_currency=payload.default_currency,
    )
    db.add(org)
    await db.flush()
    db.add(OrganizationMember(organization_id=org.id, user_id=current_user.id, role="owner"))
    await log_audit_event(
        db,
        action="organization_created",
        resource_type="organization",
        organization_id=org.id,
        user_id=current_user.id,
        resource_id=str(org.id),
    )
    await db.commit()
    return OrganizationSummary(
        id=org.id,
        name=org.name,
        slug=org.slug,
        industry=org.industry,
        default_currency=org.default_currency,
        role="owner",
        created_at=org.created_at,
    )


async def _verify_org_membership(
    db: AsyncSession, org_id: uuid.UUID, user_id: uuid.UUID
) -> OrganizationMember:
    membership = await db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == org_id,
            OrganizationMember.user_id == user_id,
        )
    )
    if not membership:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a member of this organization")
    return membership


@router.get("/{org_id}/members", response_model=list[MemberResponse])
async def list_members(
    org_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[MemberResponse]:
    await _verify_org_membership(db, org_id, current_user.id)
    rows = (
        await db.execute(
            select(OrganizationMember, User)
            .join(User, User.id == OrganizationMember.user_id)
            .where(OrganizationMember.organization_id == org_id)
            .order_by(OrganizationMember.joined_at.asc())
        )
    ).all()
    return [
        MemberResponse(
            id=m.id,
            user_id=u.id,
            email=u.email,
            full_name=u.full_name,
            role=m.role,
            joined_at=m.joined_at,
        )
        for m, u in rows
    ]


@router.post("/{org_id}/members", response_model=MemberResponse, status_code=status.HTTP_201_CREATED)
async def invite_member(
    org_id: uuid.UUID,
    payload: MemberInviteRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MemberResponse:
    actor = await _verify_org_membership(db, org_id, current_user.id)
    if actor.role not in ("owner", "admin"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only owners or admins can invite members")

    target_user = await db.scalar(select(User).where(User.email == payload.email.lower()))
    if not target_user:
        target_user = User(
            email=payload.email.lower(),
            password_hash=hash_password(secrets.token_urlsafe(24)),
            full_name=payload.full_name or payload.email.split("@")[0],
            is_active=True,
        )
        db.add(target_user)
        await db.flush()

    existing_member = await db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == org_id,
            OrganizationMember.user_id == target_user.id,
        )
    )
    if existing_member:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User is already a member")

    member = OrganizationMember(
        organization_id=org_id,
        user_id=target_user.id,
        role=payload.role,
    )
    db.add(member)
    await db.flush()
    await log_audit_event(
        db,
        action="member_invited",
        resource_type="organization_member",
        organization_id=org_id,
        user_id=current_user.id,
        resource_id=str(member.id),
        details={"invited_email": target_user.email, "role": payload.role},
    )
    await db.commit()
    return MemberResponse(
        id=member.id,
        user_id=target_user.id,
        email=target_user.email,
        full_name=target_user.full_name,
        role=member.role,
        joined_at=member.joined_at,
    )
