"""Realistic 90-day multi-platform demo data seeder for AI Campaign & Ad Intelligence Hub.

Usage:
    python -m scripts.seed_demo
"""

import asyncio
import math
import random
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from argon2 import PasswordHasher
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import open_db_session
from app.models import (
    AdCreative,
    AdMetricDaily,
    AdPlatformConnection,
    AudienceDataset,
    AudienceSegment,
    AuditLog,
    BudgetThreshold,
    Campaign,
    CompetitorSnapshot,
    CompetitorSource,
    Experiment,
    ExperimentVariant,
    Notification,
    Organization,
    OrganizationMember,
    SupportTicket,
    SupportTicketMessage,
    User,
    WorkProject,
    WorkTask,
    WorkUpdate,
)

ph = PasswordHasher()


def generate_synthetic_audience_rows(n_rows: int = 240, seed: int = 42) -> list[dict]:
    """Generate non-sensitive behavioral audience records for clustering."""
    rng = random.Random(seed)
    archetypes = [
        # (visit_freq_mean, purchase_freq_mean, engagement_mean, recency_mean, avg_tx_mean)
        (18.0, 5.2, 86.0, 4.0, 210.0),   # High-Value Loyalists
        (9.5, 2.0, 62.0, 14.0, 115.0),   # Steady Mid-Funnel Buyers
        (14.0, 0.5, 74.0, 9.0, 65.0),    # High-Intent Browsers
        (2.5, 0.4, 24.0, 48.0, 48.0),    # Dormant / At-Risk
    ]
    rows: list[dict] = []
    for i in range(n_rows):
        vf, pf, eng, rec, atv = archetypes[i % len(archetypes)]
        rows.append(
            {
                "customer_ref": f"anon_{1000 + i}",
                "visit_frequency": max(1, round(rng.gauss(vf, vf * 0.2), 1)),
                "purchase_frequency": max(0, round(rng.gauss(pf, max(0.3, pf * 0.25)), 1)),
                "engagement_score": round(min(100.0, max(1.0, rng.gauss(eng, 8.0))), 2),
                "recency": max(1, int(round(rng.gauss(rec, max(2.0, rec * 0.3))))),
                "avg_transaction_value": round(max(10.0, rng.gauss(atv, atv * 0.18)), 2),
            }
        )
    return rows


async def seed_adpulse_extras(session: AsyncSession, org: Organization, demo_user: User | None) -> None:
    """Idempotently seed A/B experiments, budget thresholds, and notifications."""
    existing_exp = await session.scalar(
        select(Experiment).where(Experiment.organization_id == org.id)
    )
    if not existing_exp:
        first_camp = await session.scalar(
            select(Campaign).where(Campaign.organization_id == org.id).limit(1)
        )
        exp1 = Experiment(
            organization_id=org.id,
            campaign_id=first_camp.id if first_camp else None,
            created_by=demo_user.id if demo_user else None,
            name="Hero Headline Value Prop Test",
            hypothesis="Quantified time-savings headline increases click-to-trial conversion rate vs feature headline.",
            experiment_type="creative",
            primary_metric="conversion_rate",
            status="running",
            budget_allocation=Decimal("4500.0000"),
            start_date=date.today() - timedelta(days=21),
            is_demo=True,
        )
        session.add(exp1)
        await session.flush()
        session.add_all([
            ExperimentVariant(
                experiment_id=exp1.id,
                organization_id=org.id,
                name="Control A: Feature-Led",
                description="All-in-One Marketing Analytics Dashboard",
                is_control=True,
                impressions=42000,
                clicks=1180,
                conversions=48,
                spend=Decimal("1850.0000"),
                revenue=Decimal("8640.0000"),
            ),
            ExperimentVariant(
                experiment_id=exp1.id,
                organization_id=org.id,
                name="Variant B: Quantified Outcome",
                description="Cut Ad Reporting Time by 70% with AI",
                is_control=False,
                impressions=41800,
                clicks=1320,
                conversions=79,
                spend=Decimal("1890.0000"),
                revenue=Decimal("14220.0000"),
            ),
        ])

        exp2 = Experiment(
            organization_id=org.id,
            campaign_id=first_camp.id if first_camp else None,
            created_by=demo_user.id if demo_user else None,
            name="Retargeting CTA Copy Test",
            hypothesis="Lower-friction CTA 'Explore Collection' improves conversion rate over 'Start Trial'.",
            experiment_type="creative",
            primary_metric="conversion_rate",
            status="running",
            budget_allocation=Decimal("1200.0000"),
            start_date=date.today() - timedelta(days=4),
            is_demo=True,
        )
        session.add(exp2)
        await session.flush()
        session.add_all([
            ExperimentVariant(
                experiment_id=exp2.id,
                organization_id=org.id,
                name="Control: Start Trial",
                is_control=True,
                impressions=2100,
                clicks=52,
                conversions=3,
                spend=Decimal("95.0000"),
                revenue=Decimal("480.0000"),
            ),
            ExperimentVariant(
                experiment_id=exp2.id,
                organization_id=org.id,
                name="Variant B: Explore Collection",
                is_control=False,
                impressions=2050,
                clicks=58,
                conversions=4,
                spend=Decimal("98.0000"),
                revenue=Decimal("640.0000"),
            ),
        ])

    existing_thresh = await session.scalar(
        select(BudgetThreshold).where(BudgetThreshold.organization_id == org.id)
    )
    if not existing_thresh:
        session.add(
            BudgetThreshold(
                organization_id=org.id,
                campaign_id=None,
                warning_pct=80.0,
                critical_pct=95.0,
                is_enabled=True,
            )
        )

    existing_notif = await session.scalar(
        select(Notification).where(Notification.organization_id == org.id)
    )
    if not existing_notif:
        session.add_all([
            Notification(
                organization_id=org.id,
                title="Budget Alert: Broad Display Awareness",
                message="Campaign is approaching high spend with low CTR (0.35%). Review pacing and targeting.",
                severity="critical",
                category="budget",
                is_read=False,
            ),
            Notification(
                organization_id=org.id,
                title="A/B Test Winner Detected",
                message="Hero Headline Value Prop Test reached statistical significance in Variant B.",
                severity="info",
                category="experiment",
                is_read=False,
            ),
            Notification(
                organization_id=org.id,
                title="Workspace Analytics Synced",
                message="90-day multi-platform performance metrics and audience cohorts are ready.",
                severity="info",
                category="system",
                is_read=True,
            ),
        ])

    # Idempotently seed authorized Admin user (admin@adhub.ai / AdminPass123!)
    admin_user = await session.scalar(select(User).where(User.email == "admin@adhub.ai"))
    if not admin_user:
        admin_user = User(
            email="admin@adhub.ai",
            password_hash=ph.hash("AdminPass123!"),
            full_name="AdPulse Platform Admin",
            is_active=True,
            platform_role="admin",
            account_status="active",
        )
        session.add(admin_user)
        await session.flush()
    else:
        admin_user.platform_role = "admin"
        admin_user.account_status = "active"

    admin_mem = await session.scalar(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == org.id,
            OrganizationMember.user_id == admin_user.id,
        )
    )
    if not admin_mem:
        session.add(OrganizationMember(organization_id=org.id, user_id=admin_user.id, role="owner"))

    # Idempotently seed WorkProject & Tasks for Client "My Work Progress"
    existing_wp = await session.scalar(
        select(WorkProject).where(WorkProject.organization_id == org.id)
    )
    if not existing_wp:
        wp = WorkProject(
            organization_id=org.id,
            client_user_id=demo_user.id if demo_user else None,
            created_by=admin_user.id,
            name="Digital Advertising Campaign",
            description="Full-funnel Q4 footwear growth campaign across Google Search, Instagram Reels, and Facebook.",
            status="in_progress",
            start_date=date.today() - timedelta(days=14),
            expected_delivery_date=date.today() + timedelta(days=16),
            assigned_team=["AdPulse Strategy Lead", "Performance Media Buyer", "Creative AI Specialist"],
            is_demo=True,
        )
        session.add(wp)
        await session.flush()
        session.add_all([
            WorkTask(
                project_id=wp.id,
                organization_id=org.id,
                title="Campaign Planning",
                description="Define Q4 conversion goals, INR budget split, and KPI benchmarks.",
                status="completed",
                milestone_name="Phase 1: Strategy & Creative",
                due_date=date.today() - timedelta(days=10),
                sort_order=1,
            ),
            WorkTask(
                project_id=wp.id,
                organization_id=org.id,
                title="Audience Research",
                description="Segment high-intent sneaker buyers and repeat urban commuters.",
                status="completed",
                milestone_name="Phase 1: Strategy & Creative",
                due_date=date.today() - timedelta(days=7),
                sort_order=2,
            ),
            WorkTask(
                project_id=wp.id,
                organization_id=org.id,
                title="Ad Creative Design",
                description="Finalize primary headlines, hooks, and Reels captions.",
                status="completed",
                milestone_name="Phase 1: Strategy & Creative",
                due_date=date.today() - timedelta(days=4),
                sort_order=3,
            ),
            WorkTask(
                project_id=wp.id,
                organization_id=org.id,
                title="Campaign Setup",
                description="Configure ad sets, conversion tracking tags, and UTM parameters.",
                status="in_progress",
                milestone_name="Phase 2: Setup & Launch",
                due_date=date.today() + timedelta(days=3),
                sort_order=4,
            ),
            WorkTask(
                project_id=wp.id,
                organization_id=org.id,
                title="Audience Targeting",
                description="Apply lookalike exclusions and regional geo-bidding.",
                status="in_progress",
                milestone_name="Phase 2: Setup & Launch",
                due_date=date.today() + timedelta(days=5),
                sort_order=5,
            ),
            WorkTask(
                project_id=wp.id,
                organization_id=org.id,
                title="Campaign Launch",
                description="Go live after client creative sign-off.",
                status="pending",
                milestone_name="Phase 2: Setup & Launch",
                due_date=date.today() + timedelta(days=7),
                sort_order=6,
            ),
            WorkTask(
                project_id=wp.id,
                organization_id=org.id,
                title="Performance Analysis",
                description="Evaluate 7-day CTR, CPA, and ROAS trends.",
                status="pending",
                milestone_name="Phase 3: Optimization & Reporting",
                due_date=date.today() + timedelta(days=13),
                sort_order=7,
            ),
            WorkTask(
                project_id=wp.id,
                organization_id=org.id,
                title="Final Report",
                description="Deliver executive PDF report and next-quarter scaling roadmap.",
                status="pending",
                milestone_name="Phase 3: Optimization & Reporting",
                due_date=date.today() + timedelta(days=16),
                sort_order=8,
            ),
        ])
        session.add_all([
            WorkUpdate(
                project_id=wp.id,
                organization_id=org.id,
                author_id=admin_user.id,
                update_type="task_update",
                message="Completed Phase 1 (Campaign Planning, Audience Research, and Ad Creative Design).",
            ),
            WorkUpdate(
                project_id=wp.id,
                organization_id=org.id,
                author_id=admin_user.id,
                update_type="announcement",
                message="Team is currently configuring Campaign Setup and Audience Targeting for Q4 launch.",
            ),
        ])

    # Idempotently seed a sample SupportTicket
    existing_ticket = await session.scalar(
        select(SupportTicket).where(SupportTicket.organization_id == org.id)
    )
    if not existing_ticket and demo_user:
        t = SupportTicket(
            organization_id=org.id,
            user_id=demo_user.id,
            subject="Request Q4 Instagram Reels Creative Review",
            category="campaign_issue",
            priority="medium",
            status="in_progress",
        )
        session.add(t)
        await session.flush()
        session.add_all([
            SupportTicketMessage(
                ticket_id=t.id,
                organization_id=org.id,
                sender_id=demo_user.id,
                sender_role="client",
                message="Could the team confirm when the updated Reels variations will be uploaded for review?",
            ),
            SupportTicketMessage(
                ticket_id=t.id,
                organization_id=org.id,
                sender_id=admin_user.id,
                sender_role="admin",
                message="Our creative specialist is finalizing them alongside Audience Targeting and will upload them to My Work Progress shortly.",
            ),
        ])

    await session.commit()


async def seed_demo_data(session: AsyncSession) -> dict:
    """Seed an idempotent UrbanStep Shoes e-commerce demo workspace, 90-day campaigns, metrics, and ML/AI data."""
    existing_org = await session.scalar(
        select(Organization).where(Organization.slug == "urbanstep-shoes")
    )
    if existing_org:
        demo_user = await session.scalar(select(User).where(User.email == "demo@adhub.ai"))
        await seed_adpulse_extras(session, existing_org, demo_user)
        return {"status": "already_seeded_extras_ensured", "organization_id": str(existing_org.id)}

    demo_user = await session.scalar(select(User).where(User.email == "demo@adhub.ai"))
    if not demo_user:
        demo_user = User(
            email="demo@adhub.ai",
            password_hash=ph.hash("DemoPass123!"),
            full_name="Maya Lin (Marketing Lead)",
            is_active=True,
        )
        session.add(demo_user)
        await session.flush()

    org = Organization(
        name="UrbanStep Shoes India",
        slug="urbanstep-shoes",
        industry="E-Commerce Footwear & Apparel",
        default_currency="INR",
    )
    session.add(org)
    await session.flush()

    membership = OrganizationMember(
        organization_id=org.id,
        user_id=demo_user.id,
        role="owner",
    )
    session.add(membership)

    await seed_urbanstep_for_org(session, org, demo_user)
    await session.commit()
    return {
        "status": "seeded",
        "organization_id": str(org.id),
        "demo_user_email": "demo@adhub.ai",
        "campaigns_created": 5,
    }


async def seed_urbanstep_for_org(
    session: AsyncSession,
    org: Organization,
    actor_user: User | None,
) -> int:
    """Seed 5 UrbanStep Shoes INR e-commerce campaigns (90-day metrics) into a specific organization."""
    existing_camp = await session.scalar(
        select(Campaign).where(Campaign.organization_id == org.id).limit(1)
    )
    if existing_camp:
        await seed_adpulse_extras(session, org, actor_user)
        return 0

    org.default_currency = "INR"
    today = date.today()
    start_90 = today - timedelta(days=89)

    campaign_specs = [
        {
            "name": "TrailRun Pro Sneakers — Google Search",
            "product_or_service": "UrbanStep TrailRun Pro",
            "platform": "google",
            "objective": "conversions",
            "description": "High-intent Google Search campaign targeting runners across Indian metro cities.",
            "target_audience": "Active Runners & Outdoor Athletes (22-45)",
            "target_location": "Bengaluru, Mumbai, Delhi NCR, Pune, Hyderabad",
            "total_budget": Decimal("520000.0000"),
            "daily_budget": Decimal("5800.0000"),
            "target_cpa": Decimal("750.0000"),
            "target_roas": Decimal("4.2000"),
            "status": "active",
            "base_impr": 22000,
            "base_ctr": 0.036,
            "base_cvr": 0.048,
            "base_cpc": 6.2,
            "aov": 3499.0,
        },
        {
            "name": "AirStride Drop — Instagram Reels",
            "product_or_service": "UrbanStep AirStride Knit",
            "platform": "instagram",
            "objective": "conversions",
            "description": "Short-form video Reels showcasing lightweight knit sneakers.",
            "target_audience": "Sneaker Enthusiasts & Urban Commuters",
            "target_location": "Tier 1 & Tier 2 Cities, India",
            "total_budget": Decimal("420000.0000"),
            "daily_budget": Decimal("4600.0000"),
            "target_cpa": Decimal("680.0000"),
            "target_roas": Decimal("3.8000"),
            "status": "active",
            "base_impr": 34000,
            "base_ctr": 0.025,
            "base_cvr": 0.038,
            "base_cpc": 4.8,
            "aov": 2799.0,
        },
        {
            "name": "Cart Abandonment Retargeting — Facebook",
            "product_or_service": "UrbanStep All-Weather Collection",
            "platform": "facebook",
            "objective": "conversions",
            "description": "Dynamic product carousel retargeting 7-day cart abandoners.",
            "target_audience": "Website Cart Abandoners (Last 7 Days)",
            "target_location": "India",
            "total_budget": Decimal("310000.0000"),
            "daily_budget": Decimal("3400.0000"),
            "target_cpa": Decimal("520.0000"),
            "target_roas": Decimal("5.4000"),
            "status": "active",
            "base_impr": 16000,
            "base_ctr": 0.029,
            "base_cvr": 0.058,
            "base_cpc": 5.1,
            "aov": 3699.0,
        },
        {
            "name": "Summer Streetwear Carousel — Facebook",
            "product_or_service": "UrbanStep Classic Low-Top",
            "platform": "facebook",
            "objective": "traffic",
            "description": "Lookbook carousel driving new-season sneaker discovery.",
            "target_audience": "Lifestyle & Streetwear Shoppers",
            "target_location": "Mumbai, Delhi, Chandigarh, Jaipur",
            "total_budget": Decimal("340000.0000"),
            "daily_budget": Decimal("3700.0000"),
            "target_cpa": Decimal("850.0000"),
            "target_roas": Decimal("2.8000"),
            "status": "paused",
            "base_impr": 28000,
            "base_ctr": 0.018,
            "base_cvr": 0.024,
            "base_cpc": 4.2,
            "aov": 2499.0,
        },
        {
            "name": "Broad Footwear Display Awareness",
            "product_or_service": "UrbanStep Brand Awareness",
            "platform": "google",
            "objective": "awareness",
            "description": "Broad display placements currently underperforming target CTR & ROAS.",
            "target_audience": "General Retail Interest",
            "target_location": "India",
            "total_budget": Decimal("210000.0000"),
            "daily_budget": Decimal("2400.0000"),
            "target_cpa": Decimal("900.0000"),
            "target_roas": Decimal("2.4000"),
            "status": "completed",
            "base_impr": 36000,
            "base_ctr": 0.0038,
            "base_cvr": 0.004,
            "base_cpc": 13.5,
            "aov": 1899.0,
        },
        {
            "name": "Monsoon Marathon Pre-Launch — Instagram",
            "product_or_service": "UrbanStep AeroGrip Runner",
            "platform": "instagram",
            "objective": "conversions",
            "description": "Scheduled Q4 pre-launch campaign for waterproof marathon trainers.",
            "target_audience": "Marathon & Trail Runners",
            "target_location": "Mumbai, Pune, Bengaluru",
            "total_budget": Decimal("180000.0000"),
            "daily_budget": Decimal("3000.0000"),
            "target_cpa": Decimal("620.0000"),
            "target_roas": Decimal("4.1000"),
            "status": "draft",
            "base_impr": 9000,
            "base_ctr": 0.031,
            "base_cvr": 0.044,
            "base_cpc": 4.5,
            "aov": 3299.0,
        },
    ]

    rng = random.Random(101)
    created_campaigns: list[Campaign] = []
    actor_id = actor_user.id if actor_user else None

    for spec in campaign_specs:
        camp = Campaign(
            organization_id=org.id,
            created_by=actor_id,
            name=spec["name"],
            product_or_service=spec["product_or_service"],
            platform=spec["platform"],
            objective=spec["objective"],
            description=spec["description"],
            target_audience=spec["target_audience"],
            target_location=spec["target_location"],
            total_budget=spec["total_budget"],
            daily_budget=spec["daily_budget"],
            currency="INR",
            start_date=start_90,
            end_date=today + timedelta(days=30),
            target_cpa=spec["target_cpa"],
            target_roas=spec["target_roas"],
            status=spec["status"],
            is_demo=True,
        )
        session.add(camp)
        await session.flush()
        created_campaigns.append(camp)

        for day_offset in range(90):
            metric_day = start_90 + timedelta(days=day_offset)
            weekend_factor = 0.85 if metric_day.weekday() >= 5 else 1.04
            trend_factor = 1.0 + (day_offset / 90.0) * 0.14
            noise = rng.uniform(0.88, 1.12)
            wave = 1.0 + 0.06 * math.sin(day_offset / 7.0 * math.pi)

            impressions = max(500, int(spec["base_impr"] * weekend_factor * trend_factor * noise))
            reach = int(impressions * rng.uniform(0.74, 0.88))
            ctr = max(0.001, spec["base_ctr"] * wave * rng.uniform(0.92, 1.08))
            clicks = max(1, int(impressions * ctr))
            cpc = max(1.0, spec["base_cpc"] * rng.uniform(0.9, 1.1))
            spend = Decimal(str(round(clicks * cpc, 4)))
            cvr = max(0.001, spec["base_cvr"] * rng.uniform(0.85, 1.15))
            conversions = max(0, int(round(clicks * cvr)))
            if "Broad Footwear" in spec["name"] and day_offset % 3 == 0:
                conversions = 0
            conversion_value = Decimal(
                str(round(conversions * spec["aov"] * rng.uniform(0.9, 1.12), 4))
            )

            session.add(
                AdMetricDaily(
                    organization_id=org.id,
                    campaign_id=camp.id,
                    metric_date=metric_day,
                    impressions=impressions,
                    reach=reach,
                    clicks=clicks,
                    spend=spend,
                    conversions=conversions,
                    conversion_value=conversion_value,
                    currency="INR",
                    is_demo=True,
                )
            )

    for plat in ("google_ads", "meta_ads"):
        existing_conn = await session.scalar(
            select(AdPlatformConnection).where(
                AdPlatformConnection.organization_id == org.id,
                AdPlatformConnection.platform == plat,
            )
        )
        if not existing_conn:
            session.add(
                AdPlatformConnection(
                    organization_id=org.id,
                    platform=plat,
                    status="demo",
                    metadata_json={"mode": "synthetic_demo", "note": "Using seeded UrbanStep Shoes demo dataset"},
                    last_synced_at=datetime.now(timezone.utc),
                )
            )

    session.add(
        AdCreative(
            organization_id=org.id,
            campaign_id=created_campaigns[0].id,
            created_by=actor_id,
            platform="google",
            objective="conversions",
            tone="persuasive",
            language="English",
            inputs_json={
                "product": "UrbanStep TrailRun Pro",
                "audience": "Active Runners & Outdoor Athletes",
                "location": "India",
            },
            output_json={
                "headlines": [
                    "Run Farther, Lighter | UrbanStep TrailRun Pro",
                    "All-Terrain Grip Built for Indian Trails",
                    "Free 30-Day Trail Test & Easy Returns",
                ],
                "descriptions": [
                    "Engineered with responsive foam and wet-rock traction for marathoners and weekend runners.",
                    "Shop the TrailRun Pro drop today — pan-India express shipping and 30-day wear guarantee.",
                    "Rated 4.9/5 by 12,000+ runners. Upgrade your daily mileage.",
                ],
                "ctas": ["Shop TrailRun Pro", "Find Your Size"],
                "hashtags": ["#UrbanStep", "#TrailRunning", "#RunLighter"],
                "creative_strategy": "Leads with performance comfort and removes purchase friction via a 30-day trial guarantee.",
            },
            is_saved=True,
        )
    )

    aud_dataset = AudienceDataset(
        organization_id=org.id,
        created_by=actor_id,
        name="UrbanStep Shopper Behavioral Cohort",
        row_count=240,
        feature_columns=[
            "visit_frequency",
            "purchase_frequency",
            "engagement_score",
            "recency",
            "avg_transaction_value",
        ],
        silhouette_score=0.614,
        is_demo=True,
    )
    session.add(aud_dataset)
    await session.flush()

    demo_segments = [
        (0, "High-Value Loyalists", "Repeat sneaker buyers with high engagement and recent orders.", 60, {"avg_spend": 4200.0, "engagement": 86.0}),
        (1, "Steady Mid-Funnel Buyers", "Consistent seasonal shoppers with moderate order values.", 60, {"avg_spend": 2650.0, "engagement": 62.0}),
        (2, "High-Intent Browsers", "Frequent product-page visitors ready for retargeting offers.", 60, {"avg_spend": 1850.0, "engagement": 74.0}),
        (3, "Dormant / At-Risk", "Long recency gap and low recent engagement; prime for win-back.", 60, {"avg_spend": 1400.0, "engagement": 24.0}),
    ]
    for idx, label, summary, size, m_sum in demo_segments:
        session.add(
            AudienceSegment(
                dataset_id=aud_dataset.id,
                organization_id=org.id,
                cluster_index=idx,
                label=label,
                profile_summary=summary,
                size=size,
                metrics_summary=m_sum,
            )
        )

    comp = CompetitorSource(
        organization_id=org.id,
        name="StrideLab Footwear (Public Benchmark)",
        public_url="https://example.com/stridelab-running",
        source_type="manual_research",
        notes="Publicly available footwear storefront messaging recorded for positioning comparison.",
    )
    session.add(comp)
    await session.flush()
    session.add(
        CompetitorSnapshot(
            source_id=comp.id,
            organization_id=org.id,
            extracted_headlines=[
                "Ultra-Light Marathon Trainers",
                "Flat 20% Off First Pair Today",
            ],
            positioning_analysis={
                "tone": "Discount & speed-focused",
                "primary_value_prop": "First-order promotional discount",
                "gap_opportunity": "UrbanStep can win on durability, 30-day trail guarantee, and all-weather traction.",
            },
            comparison_summary="StrideLab leads with 20% off first-pair promos, whereas UrbanStep Shoes differentiates with all-terrain durability and a risk-free 30-day wear guarantee.",
        )
    )

    session.add(
        AuditLog(
            organization_id=org.id,
            user_id=actor_id,
            action="seed_demo_data",
            resource_type="organization",
            resource_id=str(org.id),
            details={"campaigns": len(created_campaigns), "days_per_campaign": 90, "currency": "INR"},
        )
    )
    await seed_adpulse_extras(session, org, actor_user)
    return len(created_campaigns)


async def _main() -> None:
    async with open_db_session() as session:
        result = await seed_demo_data(session)
        print("Demo seed result:", result)


if __name__ == "__main__":
    asyncio.run(_main())
