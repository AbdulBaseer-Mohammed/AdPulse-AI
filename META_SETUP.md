# Meta Developer & Marketing API Setup Guide (`META_SETUP.md`)

This guide explains how to connect **AdPulse AI** to the official **Meta Graph & Marketing API (`v27.0`)**.

---

## 1. Create a Meta Developer Application
1. Go to [Meta for Developers](https://developers.facebook.com/) and create a new **Business** app.
2. Add the **Facebook Login for Business** and **Marketing API** products to your app.
3. Under **App Settings → Basic**, copy your **App ID** (`META_APP_ID`) and **App Secret** (`META_APP_SECRET`). Never commit these to Git or expose them in React.

---

## 2. Configure OAuth Redirect URLs
In **Facebook Login → Settings → Valid OAuth Redirect URIs**, add:
- **Local Development:** `http://localhost:8000/api/v1/meta/oauth/callback`
- **Production (Railway):** `https://<your-backend-domain>/api/v1/meta/oauth/callback`

Set `META_REDIRECT_URI` in backend `.env` to match the exact callback URL.

---

## 3. Required Permissions & Access Levels
- **Analytics Only (Read):** `ads_read`
- **Campaign Publishing & Management:** `ads_management`, `pages_show_list`, `pages_read_engagement`

> **Important:** Standard Access only works on ad accounts owned/managed by users with a role on your Meta App (Administrators, Developers, Testers) or Sandbox Ad Accounts. Serving external customers requires **Meta App Review (Advanced Access)** and **Business Verification**.

---

## 4. Environment Variables (Backend Only)
```env
META_APP_ID=your_meta_app_id
META_APP_SECRET=your_meta_app_secret
META_REDIRECT_URI=http://localhost:8000/api/v1/meta/oauth/callback
META_GRAPH_API_VERSION=v27.0
TOKEN_ENCRYPTION_KEY=generate-a-strong-32-plus-char-secret
APP_BASE_URL=http://localhost:5173
```

---

## 5. Testing Locally with Developer / Sandbox Accounts
1. Run `alembic upgrade head` in `backend/`.
2. Start backend (`uvicorn app.main:app --reload --port 8000`) and frontend (`npm run dev` on `5173`).
3. Log in and open **Advertising Integrations** → **Connect Meta Account**.
4. Approve the requested permissions with your Meta Developer/Tester account and select an Ad Account.
5. Switch **Live Analytics** from `Demo Mode` to `Live Meta Mode` and test **Campaign Builder** (all created campaigns start in **`PAUSED`** status until explicitly activated).
