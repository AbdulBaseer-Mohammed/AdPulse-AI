# AdPulse AI — Meta Ads Upgrade Implementation Notes (`IMPLEMENTATION_NOTES.md`)

## Preserved Existing Architecture
- **Additive Upgrade:** All existing Client Mode, Admin Mode, Demo Mode (`UrbanStep Shoes`), Campaign CRUD, Analytics, AI Copilot, AI Ad Creator, Audience Insights, A/B Experiments, Budget Optimization, Competitor Intelligence, Work Progress, Support Tickets, and Reports remain intact.
- **Modular Provider Layer:** Meta Graph API (`v27.0`, configurable via `META_GRAPH_API_VERSION`) is isolated in `backend/app/services/meta_service.py` and `backend/app/api/v1/meta_ads.py`, alongside `backend/app/integrations/ad_platforms.py` for future Google Ads / LinkedIn Ads expansion.

## Safety & Transparency Guarantees
1. **Strict Mode Separation:** `LiveAnalyticsPage` clearly separates `SAMPLE DATA - DEMO MODE` from `LIVE META DATA` and never silently falls back to demo numbers when Live Mode encounters an error or missing conversions.
2. **No Auto-Spend Publishing:** `CampaignBuilderPage` enforces explicit confirmation to submit drafts to Meta in **`PAUSED`** status (`Campaign -> AdSet -> Creative -> Ad`), and requires a separate explicit confirmation to call `activate`.
3. **Database Migrations:** New Meta tables (`meta_oauth_states`, `meta_ad_accounts`, `meta_campaign_drafts`, `meta_analytics_syncs`, `meta_integration_errors`) are managed cleanly via Alembic migration `0004_meta_ads_integration.py`.
