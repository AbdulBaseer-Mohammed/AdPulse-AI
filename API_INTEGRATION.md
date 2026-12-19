# Meta Marketing API & AdPulse AI Integration Architecture (`API_INTEGRATION.md`)

## 1. Security & Token Flow
- **Zero Frontend Secrets:** `META_APP_ID`, `META_APP_SECRET`, and `TOKEN_ENCRYPTION_KEY` live exclusively in backend environment variables.
- **State Validation:** `POST /api/v1/meta/oauth/initiate` generates a single-use cryptographic `state_token` stored in `meta_oauth_states` with a 15-minute expiry.
- **Server-Side Token Exchange & Encryption:** `GET /api/v1/meta/oauth/callback` exchanges the `code` for a long-lived token and encrypts it at rest with Fernet (`TOKEN_ENCRYPTION_KEY` / `ENCRYPTION_KEY`) in `ad_platform_connections.encrypted_tokens`.

---

## 2. Backend Endpoints (`/api/v1/meta`)

### Connection Management
- `GET /api/v1/meta/status` — Returns connection status, selected ad account, currency, timezone, sync timestamp, token expiry warning, and recent error.
- `POST /api/v1/meta/oauth/initiate` — Generates OAuth URL (`ads_read` + optional `ads_management`).
- `GET /api/v1/meta/oauth/callback` — Validates `state`, exchanges code, discovers `me/adaccounts`, and redirects back to `APP_BASE_URL/integrations`.
- `GET /api/v1/meta/accounts` & `POST /api/v1/meta/accounts/{ad_account_id}/select` — Lists and selects authorized ad accounts.
- `POST /api/v1/meta/disconnect` — Clears encrypted token and marks connection `disconnected`.

### Live Analytics (`MODE B: LIVE META DATA`)
- `GET /api/v1/meta/insights/account` — Queries `/{ad_account_id}/insights` at `account` and `campaign` levels with `today`, `yesterday`, `last_7d`, `last_30d`, `this_month`, and `custom` date ranges, 15-minute server-side caching (`meta_analytics_syncs`), stale-cache fallback on Meta API errors, and `None` ("Not Available") when conversions are absent.
- `GET /api/v1/meta/campaigns` — Lists live Meta campaigns for the selected account.

### PAUSED-First Campaign Builder
- `GET /api/v1/meta/builder/drafts` & `POST /api/v1/meta/builder/drafts` — Saves validated campaign drafts with unique `idempotency_key`.
- `POST /api/v1/meta/builder/drafts/{id}/publish-paused` — Requires `confirmed: true`; creates `Campaign -> AdSet -> AdCreative -> Ad` in **`PAUSED`** status on Meta and prevents duplicate submissions (`409 Conflict`).
- `POST /api/v1/meta/builder/drafts/{id}/activate` & `/pause` — Requires explicit confirmation to activate or pause a published campaign.
- `GET /api/v1/meta/builder/drafts/{id}/delivery-status` — Reads actual `effective_status` from Meta.

### Admin Monitoring
- `GET /api/v1/admin/meta-overview` — Aggregates connected workspaces, token expiry warnings, draft counts, and `meta_integration_errors` without exposing any private tokens.
