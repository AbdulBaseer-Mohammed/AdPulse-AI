import uuid
from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel


class KPISummary(BaseModel):
    impressions: int
    reach: int
    clicks: int
    spend: float
    conversions: int
    conversion_value: float
    ctr: float
    cpc: float
    cpa: float
    cpm: float
    conversion_rate: float
    roas: float
    has_demo_data: bool
    has_imported_data: bool


class CampaignPerformanceItem(BaseModel):
    campaign_id: uuid.UUID
    name: str
    platform: str
    status: str
    is_demo: bool
    impressions: int
    clicks: int
    spend: float
    conversions: int
    conversion_value: float
    ctr: float
    cpc: float
    cpa: float
    roas: float


class ActivityItem(BaseModel):
    id: uuid.UUID
    action: str
    resource_type: str
    created_at: datetime
    details: dict


class KPIDeltas(BaseModel):
    spend_pct: float
    conversion_value_pct: float
    roas_pct: float
    conversions_pct: float
    ctr_pct: float
    cpa_pct: float


class FunnelStage(BaseModel):
    stage: str
    value: int
    rate_from_previous: float


class BudgetSummary(BaseModel):
    total_budget: float
    total_spend: float
    utilization_pct: float


class MarketingInsightItem(BaseModel):
    severity: str
    title: str
    summary: str
    metric_context: str


class AnalyticsOverviewResponse(BaseModel):
    kpis: KPISummary
    previous_kpis: Optional[KPISummary] = None
    deltas: Optional[KPIDeltas] = None
    conversion_funnel: list[FunnelStage] = []
    budget_summary: Optional[BudgetSummary] = None
    insights: list[MarketingInsightItem] = []
    top_campaigns: list[CampaignPerformanceItem]
    underperforming_campaigns: list[CampaignPerformanceItem]
    recent_activity: list[ActivityItem]


class TrendPoint(BaseModel):
    period: str
    impressions: int
    clicks: int
    spend: float
    conversions: int
    conversion_value: float
    ctr: float
    roas: float


class AnalyticsTrendsResponse(BaseModel):
    granularity: str
    points: list[TrendPoint]


class PlatformComparisonItem(BaseModel):
    platform: str
    impressions: int
    clicks: int
    spend: float
    conversions: int
    conversion_value: float
    ctr: float
    cpc: float
    cpa: float
    roas: float


class AnalyticsPlatformsResponse(BaseModel):
    platforms: list[PlatformComparisonItem]
