import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

PlatformType = Literal[
    "google",
    "facebook",
    "instagram",
    "google_ads",
    "meta_ads",
    "linkedin_ads",
    "tiktok_ads",
    "other",
]
CampaignStatusType = Literal["draft", "active", "paused", "completed", "archived"]


class CampaignCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    product_or_service: str = Field(min_length=2, max_length=255)
    platform: PlatformType
    objective: str = Field(min_length=2, max_length=80)
    description: Optional[str] = None
    target_audience: Optional[str] = Field(default=None, max_length=500)
    target_location: Optional[str] = Field(default=None, max_length=255)
    total_budget: Decimal = Field(ge=0, default=Decimal("0.0000"))
    daily_budget: Decimal = Field(ge=0, default=Decimal("0.0000"))
    currency: str = Field(default="USD", max_length=10)
    start_date: date
    end_date: Optional[date] = None
    target_cpa: Optional[Decimal] = Field(default=None, ge=0)
    target_roas: Optional[Decimal] = Field(default=None, ge=0)
    status: CampaignStatusType = "draft"

    @model_validator(mode="after")
    def validate_dates_and_budgets(self) -> "CampaignCreateRequest":
        if self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("end_date cannot be earlier than start_date")
        if self.total_budget > 0 and self.daily_budget > self.total_budget:
            raise ValueError("daily_budget cannot exceed total_budget")
        return self


class CampaignUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    product_or_service: Optional[str] = Field(default=None, min_length=2, max_length=255)
    platform: Optional[PlatformType] = None
    objective: Optional[str] = Field(default=None, min_length=2, max_length=80)
    description: Optional[str] = None
    target_audience: Optional[str] = Field(default=None, max_length=500)
    target_location: Optional[str] = Field(default=None, max_length=255)
    total_budget: Optional[Decimal] = Field(default=None, ge=0)
    daily_budget: Optional[Decimal] = Field(default=None, ge=0)
    currency: Optional[str] = Field(default=None, max_length=10)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    target_cpa: Optional[Decimal] = Field(default=None, ge=0)
    target_roas: Optional[Decimal] = Field(default=None, ge=0)
    status: Optional[CampaignStatusType] = None

    @model_validator(mode="after")
    def validate_partial_dates_and_budgets(self) -> "CampaignUpdateRequest":
        if self.start_date is not None and self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("end_date cannot be earlier than start_date")
        if (
            self.total_budget is not None
            and self.daily_budget is not None
            and self.total_budget > 0
            and self.daily_budget > self.total_budget
        ):
            raise ValueError("daily_budget cannot exceed total_budget")
        return self


class CampaignResponse(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    product_or_service: str
    platform: str
    objective: str
    description: Optional[str]
    target_audience: Optional[str]
    target_location: Optional[str]
    total_budget: Decimal
    daily_budget: Decimal
    currency: str
    start_date: date
    end_date: Optional[date]
    target_cpa: Optional[Decimal]
    target_roas: Optional[Decimal]
    status: str
    is_demo: bool
    tracking_notice: str = "Internal tracking record (not published live to ad networks)"
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class CampaignListResponse(BaseModel):
    items: list[CampaignResponse]
    total: int
