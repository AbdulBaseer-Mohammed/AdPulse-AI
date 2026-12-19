from fastapi import APIRouter

from app.api.v1 import (
    ad_studio,
    admin,
    analytics,
    assistant,
    audience,
    auth,
    budgets,
    campaigns,
    competitors,
    experiments,
    imports,
    integrations,
    meta_ads,
    notifications,
    optimization,
    organizations,
    predictions,
    reports,
    support,
    work_progress,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(organizations.router)
api_router.include_router(campaigns.router)
api_router.include_router(analytics.router)
api_router.include_router(imports.router)
api_router.include_router(ad_studio.router)
api_router.include_router(audience.router)
api_router.include_router(predictions.router)
api_router.include_router(optimization.router)
api_router.include_router(assistant.router)
api_router.include_router(competitors.router)
api_router.include_router(reports.router)
api_router.include_router(integrations.router)
api_router.include_router(experiments.router)
api_router.include_router(budgets.router)
api_router.include_router(notifications.router)
api_router.include_router(support.router)
api_router.include_router(work_progress.router)
api_router.include_router(admin.router)
api_router.include_router(meta_ads.router)
