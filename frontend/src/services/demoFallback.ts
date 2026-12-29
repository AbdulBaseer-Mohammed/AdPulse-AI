/**
 * Stateful frontend Demo Mode fallback used when VITE_API_BASE_URL is not configured
 * in production (e.g. standalone Vercel hosting) or when the backend is unreachable.
 */

const STORAGE_KEY = "adpulse_frontend_demo_state_v1";

export function isBackendConfigured(): boolean {
  const configured = (import.meta.env.VITE_API_BASE_URL || "").trim();
  if (configured) return true;
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    return host === "localhost" || host === "127.0.0.1";
  }
  return false;
}

export function isDemoModeActive(): boolean {
  return !isBackendConfigured() || localStorage.getItem("adhub_demo_fallback") === "1";
}

interface DemoCampaign {
  id: string;
  name: string;
  product_or_service: string;
  platform: string;
  objective: string;
  description: string;
  target_audience: string;
  target_location: string;
  total_budget: number;
  daily_budget: number;
  currency: string;
  start_date: string;
  end_date: string | null;
  target_cpa: number | null;
  target_roas: number | null;
  status: string;
  is_demo: boolean;
  created_at: string;
  impressions: number;
  clicks: number;
  spend: number;
  conversions: number;
  conversion_value: number;
}

interface DemoState {
  role: "client" | "admin";
  email: string;
  full_name: string;
  org_name: string;
  campaigns: DemoCampaign[];
  creatives: Array<Record<string, unknown>>;
  conversations: Array<{
    id: string;
    title: string;
    created_at: string;
    messages: Array<{ id: string; role: string; content: string; created_at: string }>;
  }>;
  drafts: Array<Record<string, unknown>>;
  tickets: Array<Record<string, unknown>>;
  reports: Array<{ id: string; title: string; filters: Record<string, unknown>; created_at: string }>;
  competitors: Array<Record<string, unknown>>;
}

function isoDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function createInitialState(): DemoState {
  const now = new Date().toISOString();
  return {
    role: "client",
    email: "demo@adhub.ai",
    full_name: "Demo Marketer",
    org_name: "UrbanStep Shoes (Sample Workspace)",
    campaigns: [
      {
        id: "camp-1",
        name: "TrailRun Pro Sneakers — Google Search",
        product_or_service: "UrbanStep TrailRun Pro",
        platform: "google",
        objective: "conversions",
        description: "High-intent search campaign targeting trail and marathon runners.",
        target_audience: "Runners aged 22-40",
        target_location: "Mumbai, Bengaluru, Delhi NCR",
        total_budget: 450000,
        daily_budget: 5000,
        currency: "INR",
        start_date: isoDateOffset(89),
        end_date: isoDateOffset(-30),
        target_cpa: 180,
        target_roas: 6.5,
        status: "active",
        is_demo: true,
        created_at: now,
        impressions: 3420000,
        clicks: 98500,
        spend: 425000,
        conversions: 4120,
        conversion_value: 14832000,
      },
      {
        id: "camp-2",
        name: "AirStride Drop — Instagram Reels",
        product_or_service: "UrbanStep AirStride",
        platform: "instagram",
        objective: "conversions",
        description: "Short-form video creative showcase for urban sneaker drops.",
        target_audience: "Gen-Z & Millennial sneaker buyers",
        target_location: "Pan India Metro Cities",
        total_budget: 360000,
        daily_budget: 4000,
        currency: "INR",
        start_date: isoDateOffset(75),
        end_date: isoDateOffset(-15),
        target_cpa: 210,
        target_roas: 5.5,
        status: "active",
        is_demo: true,
        created_at: now,
        impressions: 4210000,
        clicks: 84200,
        spend: 352000,
        conversions: 3180,
        conversion_value: 10176000,
      },
      {
        id: "camp-3",
        name: "Cart Abandonment Retargeting — Facebook",
        product_or_service: "UrbanStep Storewide",
        platform: "facebook",
        objective: "conversions",
        description: "Dynamic product retargeting for 7-day cart abandoners.",
        target_audience: "Website visitors & cart abandoners",
        target_location: "India",
        total_budget: 270000,
        daily_budget: 3000,
        currency: "INR",
        start_date: isoDateOffset(60),
        end_date: isoDateOffset(-30),
        target_cpa: 140,
        target_roas: 8.0,
        status: "active",
        is_demo: true,
        created_at: now,
        impressions: 1950000,
        clicks: 54600,
        spend: 268000,
        conversions: 2890,
        conversion_value: 9248000,
      },
      {
        id: "camp-4",
        name: "Summer Streetwear Carousel — Facebook",
        product_or_service: "UrbanStep Streetwear",
        platform: "facebook",
        objective: "traffic",
        description: "Multi-card carousel highlighting breathable summer sneakers.",
        target_audience: "Lifestyle & fashion shoppers",
        target_location: "Pune, Hyderabad, Chennai",
        total_budget: 220000,
        daily_budget: 2500,
        currency: "INR",
        start_date: isoDateOffset(50),
        end_date: isoDateOffset(5),
        target_cpa: 260,
        target_roas: 4.0,
        status: "paused",
        is_demo: true,
        created_at: now,
        impressions: 1840000,
        clicks: 29400,
        spend: 215000,
        conversions: 890,
        conversion_value: 2314000,
      },
      {
        id: "camp-5",
        name: "Broad Footwear Display Awareness",
        product_or_service: "UrbanStep Brand",
        platform: "google",
        objective: "awareness",
        description: "Top-of-funnel display reach campaign across fitness portals.",
        target_audience: "Fitness & sports readers",
        target_location: "Tier 1 & Tier 2 India",
        total_budget: 320000,
        daily_budget: 3500,
        currency: "INR",
        start_date: isoDateOffset(90),
        end_date: isoDateOffset(2),
        target_cpa: 400,
        target_roas: 2.5,
        status: "completed",
        is_demo: true,
        created_at: now,
        impressions: 2307561,
        clicks: 20926,
        spend: 320528,
        conversions: 535,
        conversion_value: 1495433,
      },
      {
        id: "camp-6",
        name: "Monsoon Marathon Pre-Launch — Instagram",
        product_or_service: "UrbanStep HydroGrip",
        platform: "instagram",
        objective: "leads",
        description: "Pre-launch waitlist campaign for waterproof running shoes.",
        target_audience: "Marathon club members",
        target_location: "Mumbai, Pune, Kochi",
        total_budget: 180000,
        daily_budget: 3000,
        currency: "INR",
        start_date: isoDateOffset(-5),
        end_date: isoDateOffset(-35),
        target_cpa: 190,
        target_roas: 5.0,
        status: "draft",
        is_demo: true,
        created_at: now,
        impressions: 0,
        clicks: 0,
        spend: 0,
        conversions: 0,
        conversion_value: 0,
      },
    ],
    creatives: [
      {
        id: "cr-1",
        campaign_id: "camp-1",
        platform: "instagram",
        objective: "conversions",
        tone: "persuasive",
        language: "English",
        inputs_json: { product: "UrbanStep TrailRun Pro", brand: "UrbanStep Shoes", ai_source: "sample_demo" },
        output_json: {
          headlines: [
            "Conquer Every Trail in TrailRun Pro",
            "All-Terrain Grip Built for Indian Monsoons",
            "Upgrade Your Daily Run — 20% Launch Offer",
          ],
          primary_ad_text: [
            "Engineered with dual-density cushioning and wet-rock traction so you never slow down.",
          ],
          descriptions: [
            "Free express shipping across India. 30-day trail guarantee.",
            "Lightweight breathable mesh with waterproof toe guard.",
            "Rated 4.8/5 by 4,200+ marathon runners.",
          ],
          captions: ["Built for muddy trails and city pavement alike."],
          ctas: ["Shop Now", "Claim 20% Off"],
          hashtags: ["#UrbanStep", "#TrailRunPro", "#RunIndia"],
          creative_variations: ["Before/After mud grip reel", "Runner POV unboxing"],
          creative_strategy: "Lead with wet-grip durability and fast delivery social proof.",
        },
        is_saved: true,
        created_at: now,
      },
    ],
    conversations: [
      {
        id: "conv-demo-1",
        title: "Campaign Performance Review",
        created_at: now,
        messages: [
          {
            id: "msg-1",
            role: "assistant",
            content:
              "Hello! I am running in **Frontend Demo Mode** using the UrbanStep Shoes sample workspace. Ask me about top ROAS campaigns, budget allocation, or channel performance.",
            created_at: now,
          },
        ],
      },
    ],
    drafts: [
      {
        id: "draft-1",
        ad_account_id: null,
        name: "Festive Sneaker Drop — Draft",
        objective: "OUTCOME_SALES",
        budget_type: "daily",
        budget_amount: 3500,
        currency: "INR",
        start_date: isoDateOffset(-2),
        end_date: isoDateOffset(-32),
        placements: ["Facebook Feed", "Instagram Feed", "Instagram Reels"],
        creative_json: {
          headline: "Step Into Comfort — Festive Drop",
          primary_text: "Limited-edition breathable sneakers crafted for all-day city walking.",
          cta: "SHOP_NOW",
          link_url: "https://urbanstep.example.in",
        },
        publish_status: "draft",
        meta_campaign_id: null,
        delivery_status: "PAUSED",
        last_error: null,
      },
    ],
    tickets: [
      {
        id: "tkt-1",
        organization_id: "org-demo-1",
        organization_name: "UrbanStep Shoes",
        user_id: "user-demo-1",
        user_name: "Demo Marketer",
        user_email: "demo@adhub.ai",
        subject: "Q4 Festive Budget Review",
        category: "campaign_issue",
        priority: "medium",
        status: "in_progress",
        created_at: now,
        updated_at: now,
        messages: [
          {
            id: "tm-1",
            sender_role: "client",
            message: "Please review our TrailRun Pro daily budget cap for next week.",
            created_at: now,
          },
        ],
      },
    ],
    reports: [
      {
        id: "rep-1",
        title: "UrbanStep Q4 Executive Summary (Sample)",
        filters: { platform: "all" },
        created_at: now,
      },
    ],
    competitors: [
      {
        id: "comp-1",
        name: "StrideCraft India",
        public_url: "https://stridecraft.example.in",
        source_type: "manual",
        notes: "Focuses on lifestyle sneaker reels with influencer unboxings.",
        created_at: now,
      },
      {
        id: "comp-2",
        name: "AeroKicks",
        public_url: "https://aerokicks.example.in",
        source_type: "demo",
        notes: "Heavy Google Shopping presence on marathon keywords.",
        created_at: now,
      },
    ],
  };
}

function loadState(): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as DemoState;
  } catch {
    // ignore storage errors
  }
  const fresh = createInitialState();
  saveState(fresh);
  return fresh;
}

function saveState(state: DemoState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

function safeDiv(num: number, den: number): number {
  return den === 0 ? 0 : Number((num / den).toFixed(4));
}

function computeOverview(state: DemoState, platformFilter?: string | null) {
  const camps = state.campaigns.filter((c) => !platformFilter || c.platform === platformFilter);
  const impressions = camps.reduce((s, c) => s + c.impressions, 0);
  const clicks = camps.reduce((s, c) => s + c.clicks, 0);
  const spend = camps.reduce((s, c) => s + c.spend, 0);
  const conversions = camps.reduce((s, c) => s + c.conversions, 0);
  const conversion_value = camps.reduce((s, c) => s + c.conversion_value, 0);

  const enriched = camps.map((c) => ({
    campaign_id: c.id,
    name: c.name,
    platform: c.platform,
    status: c.status,
    is_demo: true,
    impressions: c.impressions,
    clicks: c.clicks,
    spend: c.spend,
    conversions: c.conversions,
    conversion_value: c.conversion_value,
    ctr: safeDiv(c.clicks * 100, c.impressions),
    cpc: safeDiv(c.spend, c.clicks),
    cpa: safeDiv(c.spend, c.conversions),
    roas: safeDiv(c.conversion_value, c.spend),
  }));

  return {
    kpis: {
      impressions,
      reach: Math.round(impressions * 0.81),
      clicks,
      spend,
      conversions,
      conversion_value,
      ctr: safeDiv(clicks * 100, impressions),
      cpc: safeDiv(spend, clicks),
      cpa: safeDiv(spend, conversions),
      cpm: safeDiv(spend * 1000, impressions),
      conversion_rate: safeDiv(conversions * 100, clicks),
      roas: safeDiv(conversion_value, spend),
      has_demo_data: true,
      has_imported_data: false,
    },
    budget_utilization: {
      total_budget: camps.reduce((s, c) => s + c.total_budget, 0),
      total_spent: spend,
      utilization_pct: safeDiv(
        spend * 100,
        camps.reduce((s, c) => s + c.total_budget, 0)
      ),
    },
    funnel: {
      impressions,
      clicks,
      conversions,
      click_through_rate: safeDiv(clicks * 100, impressions),
      conversion_rate: safeDiv(conversions * 100, clicks),
    },
    top_campaigns: [...enriched].sort((a, b) => b.roas - a.roas).slice(0, 5),
    underperforming_campaigns: [...enriched].filter((c) => c.spend > 0).sort((a, b) => a.roas - b.roas).slice(0, 3),
    insights: [
      "TrailRun Pro Sneakers (Google Search) leads blended efficiency with 34.9x ROAS.",
      "Cart Abandonment Retargeting (Facebook) delivers strong 34.5x ROAS on warm audiences.",
      "Broad Footwear Display Awareness has the lowest ROAS (4.67x) — consider shifting 15% budget to Search & Retargeting.",
    ],
  };
}

function buildTrends(granularity: string, days = 30) {
  const count = granularity === "monthly" ? 3 : Math.min(days, 30);
  const points = [];
  for (let i = count - 1; i >= 0; i--) {
    const label = granularity === "monthly" ? `2026-${String(12 - i).padStart(2, "0")}` : isoDateOffset(i);
    const wave = 0.85 + ((i * 7) % 10) * 0.035;
    const mult = granularity === "monthly" ? 12 : 1;
    const spend = Math.round(17500 * wave * mult);
    const convVal = Math.round(spend * (21 + (i % 5)));
    points.push({
      period: label,
      impressions: Math.round(150000 * wave * mult),
      clicks: Math.round(3200 * wave * mult),
      spend,
      conversions: Math.round(125 * wave * mult),
      conversion_value: convVal,
      ctr: 2.13,
      cpc: 5.47,
      roas: Number((convVal / spend).toFixed(2)),
    });
  }
  return { granularity, points };
}

export async function demoApiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const [pathname, queryStr = ""] = path.split("?");
  const params = new URLSearchParams(queryStr);
  let body: Record<string, unknown> = {};
  if (typeof options.body === "string" && options.body.trim()) {
    try {
      body = JSON.parse(options.body) as Record<string, unknown>;
    } catch {
      body = {};
    }
  }

  const state = loadState();
  localStorage.setItem("adhub_demo_fallback", "1");

  // Auth endpoints
  if (pathname === "/auth/login") {
    const email = String(body.email || "demo@adhub.ai").toLowerCase();
    state.email = email;
    state.role = email.includes("admin") ? "admin" : "client";
    state.full_name = state.role === "admin" ? "Platform Admin (Demo)" : "Demo Marketer";
    saveState(state);
    return {
      access_token: "demo-access-token",
      refresh_token: "demo-refresh-token",
      expires_in: 3600,
    } as T;
  }
  if (pathname === "/auth/register") {
    state.email = String(body.email || "demo@adhub.ai");
    state.full_name = String(body.full_name || "Demo Marketer");
    state.org_name = String(body.organization_name || "UrbanStep Shoes");
    state.role = "client";
    saveState(state);
    return {
      access_token: "demo-access-token",
      refresh_token: "demo-refresh-token",
      expires_in: 3600,
    } as T;
  }
  if (pathname === "/auth/logout") {
    localStorage.removeItem("adhub_demo_fallback");
    return undefined as T;
  }
  if (pathname === "/auth/me") {
    return {
      id: "user-demo-1",
      email: state.email,
      full_name: state.full_name,
      is_active: true,
      platform_role: state.role,
      account_status: "active",
      organizations: [
        {
          id: "org-demo-1",
          name: state.org_name,
          slug: "urbanstep-demo",
          role: "owner",
          default_currency: "INR",
        },
      ],
    } as T;
  }

  // Analytics
  if (pathname === "/analytics/overview") {
    return computeOverview(state, params.get("platform")) as T;
  }
  if (pathname === "/analytics/trends") {
    return buildTrends(params.get("granularity") || "daily") as T;
  }
  if (pathname === "/analytics/platforms") {
    const byPlat = new Map<string, DemoCampaign[]>();
    for (const c of state.campaigns) {
      byPlat.set(c.platform, [...(byPlat.get(c.platform) || []), c]);
    }
    const platforms = Array.from(byPlat.entries()).map(([platform, list]) => {
      const imp = list.reduce((s, x) => s + x.impressions, 0);
      const clk = list.reduce((s, x) => s + x.clicks, 0);
      const sp = list.reduce((s, x) => s + x.spend, 0);
      const conv = list.reduce((s, x) => s + x.conversions, 0);
      const val = list.reduce((s, x) => s + x.conversion_value, 0);
      return {
        platform,
        impressions: imp,
        clicks: clk,
        spend: sp,
        conversions: conv,
        conversion_value: val,
        ctr: safeDiv(clk * 100, imp),
        cpc: safeDiv(sp, clk),
        cpa: safeDiv(sp, conv),
        roas: safeDiv(val, sp),
      };
    });
    return { platforms } as T;
  }

  // Campaigns CRUD
  if (pathname === "/campaigns" && method === "GET") {
    const search = (params.get("search") || "").toLowerCase();
    const plat = params.get("platform") || "";
    const statusF = params.get("status") || "";
    const filtered = state.campaigns.filter((c) => {
      if (search && !c.name.toLowerCase().includes(search) && !c.product_or_service.toLowerCase().includes(search)) {
        return false;
      }
      if (plat && c.platform !== plat) return false;
      if (statusF && c.status !== statusF) return false;
      return true;
    });
    return { items: filtered, total: filtered.length } as T;
  }
  if (pathname === "/campaigns" && method === "POST") {
    const created: DemoCampaign = {
      id: `camp-${Date.now()}`,
      name: String(body.name || "New Campaign"),
      product_or_service: String(body.product_or_service || "UrbanStep Product"),
      platform: String(body.platform || "google"),
      objective: String(body.objective || "conversions"),
      description: String(body.description || ""),
      target_audience: String(body.target_audience || "Online shoppers"),
      target_location: String(body.target_location || "India"),
      total_budget: Number(body.total_budget || 50000),
      daily_budget: Number(body.daily_budget || 2000),
      currency: String(body.currency || "INR"),
      start_date: String(body.start_date || isoDateOffset(0)),
      end_date: (body.end_date as string) || null,
      target_cpa: body.target_cpa ? Number(body.target_cpa) : null,
      target_roas: body.target_roas ? Number(body.target_roas) : null,
      status: String(body.status || "active"),
      is_demo: true,
      created_at: new Date().toISOString(),
      impressions: 0,
      clicks: 0,
      spend: 0,
      conversions: 0,
      conversion_value: 0,
    };
    state.campaigns.unshift(created);
    saveState(state);
    return created as T;
  }
  if (pathname.startsWith("/campaigns/")) {
    const parts = pathname.split("/").filter(Boolean);
    const id = parts[1];
    const action = parts[2];
    const idx = state.campaigns.findIndex((c) => c.id === id);
    if (idx >= 0) {
      if (action === "pause") {
        state.campaigns[idx].status = "paused";
        saveState(state);
        return state.campaigns[idx] as T;
      }
      if (action === "resume") {
        state.campaigns[idx].status = "active";
        saveState(state);
        return state.campaigns[idx] as T;
      }
      if (method === "PATCH") {
        state.campaigns[idx] = { ...state.campaigns[idx], ...body } as DemoCampaign;
        saveState(state);
        return state.campaigns[idx] as T;
      }
      if (method === "DELETE") {
        state.campaigns.splice(idx, 1);
        saveState(state);
        return undefined as T;
      }
      const c = state.campaigns[idx];
      return {
        ...c,
        metrics_summary: {
          impressions: c.impressions,
          clicks: c.clicks,
          spend: c.spend,
          conversions: c.conversions,
          conversion_value: c.conversion_value,
          ctr: safeDiv(c.clicks * 100, c.impressions),
          cpc: safeDiv(c.spend, c.clicks),
          cpa: safeDiv(c.spend, c.conversions),
          roas: safeDiv(c.conversion_value, c.spend),
        },
        daily_metrics: buildTrends("daily", 14).points,
      } as T;
    }
  }

  // Integrations & Generate Data
  if (pathname === "/integrations/generate-data" || pathname === "/integrations/seed-demo") {
    const fresh = createInitialState();
    state.campaigns = fresh.campaigns;
    saveState(state);
    return { status: "ok", campaigns_created: state.campaigns.length, currency: "INR", data_origin: "sample_demo" } as T;
  }
  if (pathname === "/integrations") {
    return [
      { id: "int-1", platform: "google", status: "demo_only", account_name: "Sample Workspace" },
      { id: "int-2", platform: "meta", status: "not_connected", account_name: null },
    ] as T;
  }
  if (pathname === "/imports") {
    return [] as T;
  }

  // Meta status & Campaign Builder drafts
  if (pathname === "/meta/status") {
    return {
      status: "not_connected",
      connection_state_label: "Not Connected (Frontend Demo Mode)",
      config_status: "credentials_missing",
      config: { configured: false, graph_api_version: "v27.0" },
    } as T;
  }
  if (pathname === "/meta/builder/drafts" && method === "GET") {
    return state.drafts as T;
  }
  if (pathname === "/meta/builder/drafts" && method === "POST") {
    const draft = {
      id: `draft-${Date.now()}`,
      ...body,
      publish_status: "draft",
      delivery_status: "PAUSED",
      meta_campaign_id: null,
      last_error: null,
    };
    state.drafts.unshift(draft);
    saveState(state);
    return draft as T;
  }

  // AI Copilot
  if (pathname === "/assistant/status") {
    return {
      demo_mode: true,
      openai_model: "gpt-4.1-mini",
      openai_key_configured: false,
      live_ai_enabled: false,
      mode_label: "Frontend Demo Fallback Mode",
    } as T;
  }
  if (pathname === "/assistant/conversations" && method === "GET") {
    return state.conversations as T;
  }
  if (pathname.startsWith("/assistant/conversations/") && method === "DELETE") {
    const cid = pathname.split("/").pop();
    state.conversations = state.conversations.filter((c) => c.id !== cid);
    saveState(state);
    return undefined as T;
  }
  if (pathname === "/assistant/chat" && method === "POST") {
    const q = String(body.message || "");
    const ov = computeOverview(state);
    const best = ov.top_campaigns[0];
    const worst = ov.underperforming_campaigns[0];
    const answer =
      `**Sample Workspace Summary (${state.org_name}):** Total spend is ₹${ov.kpis.spend.toLocaleString("en-IN")}, attributed revenue is ₹${ov.kpis.conversion_value.toLocaleString("en-IN")}, and blended ROAS is **${ov.kpis.roas}x** across ${ov.kpis.conversions.toLocaleString("en-IN")} conversions.\n\n` +
      (best ? `- **Top Performing Campaign:** *${best.name}* (${best.roas}x ROAS, ₹${best.conversion_value.toLocaleString("en-IN")} revenue).\n` : "") +
      (worst ? `- **Needs Attention:** *${worst.name}* (${worst.roas}x ROAS) — consider tightening audience targeting or reallocating 15% budget.\n` : "") +
      `\n*Note: Generated in Frontend Demo Mode for your prompt: "${q}". Connect a FastAPI backend via \`VITE_API_BASE_URL\` for live OpenAI Responses API analysis.*`;

    const convId = String(body.conversation_id || state.conversations[0]?.id || "conv-demo-1");
    let conv = state.conversations.find((c) => c.id === convId);
    if (!conv) {
      conv = { id: convId, title: q.slice(0, 40) || "Workspace Chat", created_at: new Date().toISOString(), messages: [] };
      state.conversations.unshift(conv);
    }
    const now = new Date().toISOString();
    const userMsg = { id: `u-${Date.now()}`, role: "user", content: q, created_at: now };
    const botMsg = { id: `a-${Date.now() + 1}`, role: "assistant", content: answer, created_at: now };
    conv.messages.push(userMsg, botMsg);
    saveState(state);
    return { conversation_id: conv.id, ai_source: "simulated_demo", message: botMsg } as T;
  }

  // AI Ad Creator
  if ((pathname === "/ad-studio" || pathname === "/ad-studio/creatives") && method === "GET") {
    return state.creatives as T;
  }
  if (pathname.startsWith("/ad-studio/creatives/") && method === "PATCH") {
    const cid = pathname.split("/").pop();
    const idx = state.creatives.findIndex((c) => c.id === cid);
    if (idx >= 0) {
      state.creatives[idx] = { ...state.creatives[idx], ...body };
      saveState(state);
      return state.creatives[idx] as T;
    }
  }
  if (pathname.startsWith("/ad-studio/creatives/") && method === "DELETE") {
    const cid = pathname.split("/").pop();
    state.creatives = state.creatives.filter((c) => c.id !== cid);
    saveState(state);
    return undefined as T;
  }
  if (pathname === "/ad-studio/generate" && method === "POST") {
    const product = String(body.product || "UrbanStep Footwear");
    const brand = String(body.brand || "UrbanStep");
    const plat = String(body.platform || "instagram");
    const tone = String(body.tone || "persuasive");
    const created = {
      id: `cr-${Date.now()}`,
      campaign_id: body.campaign_id || null,
      platform: plat,
      objective: String(body.objective || "conversions"),
      tone,
      language: String(body.language || "English"),
      inputs_json: { ...body, ai_source: "simulated_demo" },
      output_json: {
        headlines: [
          `Discover ${product} by ${brand}`,
          `${product}: Built for Everyday Performance`,
          `Upgrade Today — ${brand} Exclusive Offer`,
        ],
        primary_ad_text: [
          `${String(body.description || "Engineered for comfort and durability.")} Ideal for ${String(body.audience || "modern shoppers")}.`,
        ],
        descriptions: [
          `Fast delivery across ${String(body.location || "India")}.`,
          "Trusted by thousands of repeat customers.",
          "Limited-time launch pricing available now.",
        ],
        captions: [`${product} in action — crafted by ${brand}.`],
        ctas: ["Shop Now", "Learn More"],
        hashtags: [`#${brand.replace(/\s+/g, "")}`, "#AdPulseDemo", "#PerformanceMarketing"],
        creative_variations: ["Carousel benefit breakdown", "Short-form testimonial clip"],
        creative_strategy: `Demo-generated ${tone} copy tailored for ${plat}.`,
      },
      is_saved: true,
      created_at: new Date().toISOString(),
    };
    state.creatives.unshift(created);
    saveState(state);
    return created as T;
  }

  // Audience, Experiments, Optimization, Competitors, Work Progress, Reports, Support, Notifications, Admin
  if (pathname === "/audience/overview" || pathname === "/audience/datasets" || pathname.startsWith("/audience/cluster")) {
    const dataset = {
      id: "aud-1",
      name: "UrbanStep Behavioral Cohorts (Sample)",
      row_count: 240,
      silhouette_score: 0.64,
      is_demo: true,
      created_at: new Date().toISOString(),
      segments: [
        { id: "seg-1", cluster_index: 0, label: "High-Intent Repeat Runners", size: 84, profile_summary: "Frequent search visitors with high repeat purchase rate.", metrics_summary: { avg_ctr: 3.4, conversion_rate: 6.2, avg_spend: 420 }, recommended_action: "Prioritize Search & Retargeting offers." },
        { id: "seg-2", cluster_index: 1, label: "Reels Discovery Shoppers", size: 96, profile_summary: "Engages with short-form sneaker drop videos.", metrics_summary: { avg_ctr: 2.3, conversion_rate: 3.8, avg_spend: 290 }, recommended_action: "Use 15s vertical video creatives with clear CTA." },
        { id: "seg-3", cluster_index: 2, label: "Price-Sensitive Browsers", size: 60, profile_summary: "High bounce rate unless offered bundle discounts.", metrics_summary: { avg_ctr: 1.4, conversion_rate: 1.9, avg_spend: 180 }, recommended_action: "Test festive bundle promotions." },
      ],
    };
    const trend = buildTrends("daily", 14).points.map((p) => ({
      date: p.period,
      reach: Math.round(p.impressions * 0.8),
      active_users: Math.round(p.clicks * 2.1),
      conversions: p.conversions,
    }));
    return (
      pathname === "/audience/datasets"
        ? [dataset]
        : {
            kpis: {
              total_audience: 240,
              active_users: 192,
              engagement_rate: 4.8,
              audience_growth_pct: 12.4,
              has_demo_data: true,
              has_imported_data: false,
            },
            reach_trend: trend,
            active_dataset: dataset,
          }
    ) as T;
  }
  if (pathname === "/experiments" || pathname.startsWith("/experiments/")) {
    const exp = {
      id: "exp-1",
      name: String(body.name || "TrailRun Headline Test (Sample)"),
      hypothesis: String(body.hypothesis || "Monsoon traction messaging improves checkout conversion rate."),
      objective: "conversions",
      primary_metric: "conversion_rate",
      status: String(body.status || "completed"),
      start_date: isoDateOffset(14),
      end_date: isoDateOffset(0),
      budget: 36000,
      is_demo: true,
      p_value: 0.012,
      confidence_level: 98.8,
      is_significant: true,
      winner_variant_id: "v-b",
      winner_name: "Variant B — Monsoon Grip Focus",
      summary_note: "Statistically significant lift at 98.8% confidence.",
      variants: [
        { id: "v-a", name: "Variant A (Control)", impressions: 45000, clicks: 990, conversions: 42, spend: 18000, revenue: 126000, ctr: 2.2, cpc: 18.18, conversion_rate: 4.24, cpa: 428.57, roas: 7.0 },
        { id: "v-b", name: "Variant B (Challenger)", impressions: 45000, clicks: 1215, conversions: 71, spend: 18000, revenue: 213000, ctr: 2.7, cpc: 14.81, conversion_rate: 5.84, cpa: 253.52, roas: 11.83 },
      ],
    };
    return (pathname === "/experiments" && method === "GET" ? [exp] : exp) as T;
  }
  if (pathname === "/budgets/pacing") {
    const ov = computeOverview(state);
    return {
      summary: {
        total_budget: ov.budget_utilization.total_budget,
        total_spend: ov.budget_utilization.total_spent,
        remaining_budget: Math.max(0, ov.budget_utilization.total_budget - ov.budget_utilization.total_spent),
        utilization_pct: ov.budget_utilization.utilization_pct,
        overspending_count: 1,
        underspending_count: 1,
      },
      default_threshold: { warning_pct: 80, critical_pct: 95 },
      campaigns: state.campaigns.map((c) => ({
        campaign_id: c.id,
        name: c.name,
        platform: c.platform,
        total_budget: c.total_budget,
        daily_budget: c.daily_budget,
        actual_spend: c.spend,
        planned_spend: Math.round(c.total_budget * 0.85),
        remaining_budget: Math.max(0, c.total_budget - c.spend),
        utilization_pct: safeDiv(c.spend * 100, c.total_budget),
        pacing_index: c.spend > 0 ? 1.04 : 0,
        pace_status: c.spend > c.total_budget * 0.9 ? "overspending" : c.spend > 0 ? "on_track" : "underspending",
        ctr: safeDiv(c.clicks * 100, c.impressions),
        cpa: safeDiv(c.spend, c.conversions),
        conversion_rate: safeDiv(c.conversions * 100, c.clicks),
        roas: safeDiv(c.conversion_value, c.spend),
      })),
    } as T;
  }
  if (pathname === "/budgets/recommendations" || pathname === "/budgets/recommendations/generate") {
    return [
      {
        id: "rec-1",
        campaign_id: "camp-1",
        campaign_name: "TrailRun Pro Sneakers — Google Search",
        action_type: "increase",
        current_budget: 5000,
        recommended_budget: 5750,
        reason: "High ROAS (34.9x) with strong impression share headroom.",
        priority: "high",
        status: "pending",
        metrics: { roas: 34.9, cpa: 103.15, ctr: 2.88, conversion_rate: 4.18 },
      },
    ] as T;
  }
  if (pathname === "/optimization/recommendations" || pathname === "/optimization/analyze") {
    return [
      {
        id: "opt-1",
        campaign_id: "camp-1",
        problem: "High ROAS campaign nearing daily budget cap",
        evidence: { roas: 34.9, spend: 425000 },
        explanation: "TrailRun Pro Sneakers (Google Search) consistently outperforms target ROAS.",
        suggested_action: "Increase daily budget by 15% (₹5,000 → ₹5,750)",
        priority: "high",
        confidence_note: "Based on 90-day aggregate performance",
        status: "pending",
      },
    ] as T;
  }
  if (pathname === "/predictions") {
    return {
      predictions: buildTrends("daily", 7).points.map((p, idx) => ({
        id: `pred-${idx}`,
        forecast_date: isoDateOffset(-(idx + 1)),
        predicted_ctr: p.ctr,
        predicted_conversions: p.conversions,
        predicted_roas: p.roas,
        is_baseline_fallback: true,
      })),
      model_runs: [
        { id: "mr-1", model_name: "RidgeTrendForecaster", version: "1.0", metrics: { r2: 0.84, mae: 12.4 }, trained_at: new Date().toISOString() },
      ],
    } as T;
  }
  if (pathname === "/competitors" && method === "GET") {
    return state.competitors as T;
  }
  if (pathname === "/competitors/comparison") {
    const ov = computeOverview(state);
    return {
      organization_kpis: ov.kpis,
      competitor_count: state.competitors.length,
      total_observations: state.competitors.length * 3,
      chart_data: state.competitors.map((c, i) => ({
        name: String(c.name || `Competitor ${i + 1}`),
        observations: 3 + i,
        headlines_tracked: 5 + i * 2,
        origin: String(c.source_type || "manual"),
      })),
      privacy_notice: "Only user-entered or public sample observations are shown; private competitor ad spend is never fabricated.",
    } as T;
  }
  if (pathname === "/work-progress/projects") {
    return [
      {
        id: "wp-1",
        name: "Q4 Footwear Performance Sprint (Sample)",
        status: "in_progress",
        progress_pct: 75,
        is_demo: true,
        is_overdue: false,
        description: "End-to-end search, social retargeting, and festive creative rollout.",
        tasks: [
          { id: "wt-1", title: "Google Search Keyword Expansion", status: "done" },
          { id: "wt-2", title: "Instagram Reels Creative Refresh", status: "in_progress" },
        ],
        updates: [
          { id: "wu-1", note: "Search campaigns scaled by 15% with 34.9x ROAS.", created_at: new Date().toISOString() },
        ],
        deliverables: [],
      },
    ] as T;
  }
  if (pathname === "/reports" && method === "GET") {
    return state.reports as T;
  }
  if (pathname === "/reports/generate" && method === "POST") {
    const rep = {
      id: `rep-${Date.now()}`,
      title: String(body.title || "Executive Ad Report (Sample)"),
      filters: {},
      created_at: new Date().toISOString(),
    };
    state.reports.unshift(rep);
    saveState(state);
    return rep as T;
  }
  if (pathname === "/support/config") {
    return {
      phone: "9000100222",
      tel_href: "tel:9000100222",
      whatsapp_number: null,
      whatsapp_href: null,
      working_hours: "9 am to 8 pm",
      support_email: null,
      is_configured: true,
      source: "frontend_demo",
    } as T;
  }
  if (pathname === "/support/tickets" && method === "GET") {
    return state.tickets as T;
  }
  if (pathname === "/support/tickets" && method === "POST") {
    const now = new Date().toISOString();
    const tkt = {
      id: `tkt-${Date.now()}`,
      organization_id: "org-demo-1",
      organization_name: state.org_name,
      user_id: "user-demo-1",
      user_name: state.full_name,
      user_email: state.email,
      subject: String(body.subject || "Support Request"),
      category: String(body.category || "general"),
      priority: String(body.priority || "medium"),
      status: "open",
      created_at: now,
      updated_at: now,
      messages: [{ id: `tm-${Date.now()}`, sender_role: "client", message: String(body.message || ""), created_at: now }],
    };
    state.tickets.unshift(tkt);
    saveState(state);
    return tkt as T;
  }
  if (pathname === "/notifications") {
    return {
      unread_count: 1,
      items: [
        {
          id: "notif-1",
          title: "Frontend Demo Mode Active",
          message: "Viewing sample UrbanStep Shoes workspace. Connect VITE_API_BASE_URL for live backend sync.",
          severity: "info",
          is_read: false,
          created_at: new Date().toISOString(),
        },
      ],
    } as T;
  }
  if (pathname.startsWith("/organizations/")) {
    return [
      { id: "m-1", email: state.email, full_name: state.full_name, role: "owner" },
    ] as T;
  }
  if (pathname.startsWith("/admin/")) {
    const ov = computeOverview(state);
    if (pathname === "/admin/overview") {
      return {
        kpis: {
          total_clients: 1,
          active_clients: 1,
          suspended_clients: 0,
          total_campaigns: state.campaigns.length,
          active_campaigns: state.campaigns.filter((c) => c.status === "active").length,
          pending_campaigns: state.campaigns.filter((c) => c.status === "draft").length,
          completed_campaigns: state.campaigns.filter((c) => c.status === "completed").length,
          total_spend: ov.kpis.spend,
          total_revenue: ov.kpis.conversion_value,
          blended_roas: ov.kpis.roas,
          pending_tickets: state.tickets.length,
          total_projects: 1,
          overdue_projects: 0,
        },
        ai_status: {
          demo_mode: true,
          openai_model: "gpt-4.1-mini",
          live_ai_enabled: false,
          mode_label: "Frontend Demo Mode",
        },
        recent_activities: [
          { id: "act-1", action: "workspace_initialized", details: "UrbanStep Shoes sample workspace active", created_at: new Date().toISOString() },
        ],
      } as T;
    }
    if (pathname === "/admin/clients") {
      return [
        {
          id: "org-demo-1",
          name: state.org_name,
          industry: "E-Commerce",
          default_currency: "INR",
          account_status: "active",
          campaigns_count: state.campaigns.length,
          total_spend: ov.kpis.spend,
          created_at: new Date().toISOString(),
        },
      ] as T;
    }
    if (pathname === "/admin/work/projects") {
      return [
        {
          id: "wp-1",
          organization_id: "org-demo-1",
          organization_name: state.org_name,
          name: "Q4 Footwear Performance Sprint (Sample)",
          status: "in_progress",
          progress_pct: 75,
          is_demo: true,
          is_overdue: false,
          tasks: [
            { id: "wt-1", title: "Google Search Keyword Expansion", status: "done" },
            { id: "wt-2", title: "Instagram Reels Creative Refresh", status: "in_progress" },
          ],
          updates: [],
          deliverables: [],
        },
      ] as T;
    }
    if (pathname === "/admin/meta-overview") {
      return {
        meta_config: { configured: false, graph_api_version: "v27.0", redirect_uri: "Not configured (Frontend Demo Mode)" },
        summary: {
          registered_clients: 1,
          connected_meta_workspaces: 0,
          demo_meta_workspaces: 1,
          disconnected_workspaces: 1,
          total_ad_accounts: 0,
          token_expiry_warnings: 0,
          drafts_total: state.drafts.length,
          drafts_paused: state.drafts.length,
          drafts_active: 0,
          drafts_failed: 0,
          recent_errors_count: 0,
        },
        recent_errors: [],
      } as T;
    }
    if (pathname === "/admin/meta-diagnostics") {
      return {
        app_config: {
          configured: false,
          graph_api_version: "v27.0",
          redirect_uri: "Optional (Frontend Demo Mode)",
          app_id_present: false,
          app_secret_present: false,
        },
        workspaces: [
          {
            organization_id: "org-demo-1",
            organization_name: state.org_name,
            connection_status: "not_connected",
            token_validity: "not_configured",
            permissions_granted: [],
            connected_accounts: [],
            last_api_request_status: "demo_mode",
            last_sync_status: "inactive",
            last_sync_at: null,
            campaigns_retrieved: 0,
            last_error: null,
            last_error_code: null,
          },
        ],
      } as T;
    }
    if (pathname === "/admin/tickets") {
      return state.tickets as T;
    }
    return [] as T;
  }
  if (pathname === "/support/admin/tickets") {
    return state.tickets as T;
  }
  if (pathname.startsWith("/support/tickets/") && pathname.endsWith("/messages") && method === "POST") {
    const tid = pathname.split("/")[3];
    const tkt = state.tickets.find((t) => t.id === tid) as { messages?: Array<Record<string, unknown>>; updated_at?: string } | undefined;
    if (tkt) {
      tkt.messages = tkt.messages || [];
      tkt.messages.push({ id: `tm-${Date.now()}`, sender_role: "client", message: String(body.message || ""), created_at: new Date().toISOString() });
      tkt.updated_at = new Date().toISOString();
      saveState(state);
      return tkt as T;
    }
  }
  if (pathname.startsWith("/support/admin/tickets/") && pathname.endsWith("/status")) {
    const tid = pathname.split("/")[4];
    const tkt = state.tickets.find((t) => t.id === tid) as { status?: string; updated_at?: string } | undefined;
    if (tkt) {
      tkt.status = String(body.status || "resolved");
      tkt.updated_at = new Date().toISOString();
      saveState(state);
      return tkt as T;
    }
  }
  if (pathname.startsWith("/support/admin/tickets/") && pathname.endsWith("/reply") && method === "POST") {
    const tid = pathname.split("/")[4];
    const tkt = state.tickets.find((t) => t.id === tid) as { messages?: Array<Record<string, unknown>>; updated_at?: string } | undefined;
    if (tkt) {
      tkt.messages = tkt.messages || [];
      tkt.messages.push({ id: `tm-${Date.now()}`, sender_role: "admin", message: String(body.message || ""), created_at: new Date().toISOString() });
      tkt.updated_at = new Date().toISOString();
      saveState(state);
      return tkt as T;
    }
  }
  if (pathname === "/competitors" && method === "POST") {
    const comp = {
      id: `comp-${Date.now()}`,
      name: String(body.name || "Competitor"),
      public_url: String(body.public_url || ""),
      industry: String(body.industry || "E-Commerce"),
      description: String(body.description || ""),
      source_type: String(body.source_type || "manual_research"),
      notes: String(body.notes || ""),
      created_at: new Date().toISOString(),
    };
    state.competitors.unshift(comp);
    saveState(state);
    return comp as T;
  }
  if (pathname.startsWith("/competitors/") && method === "DELETE") {
    const cid = pathname.split("/").pop();
    state.competitors = state.competitors.filter((c) => c.id !== cid);
    saveState(state);
    return undefined as T;
  }
  if (pathname.startsWith("/competitors/") && pathname.endsWith("/analyze")) {
    return { status: "ok", positioning_summary: "Sample positioning summary generated in Frontend Demo Mode." } as T;
  }
  if (pathname.startsWith("/budgets/recommendations/") && pathname.endsWith("/review")) {
    return { status: String(body.decision || "approved") } as T;
  }
  if (pathname === "/budgets/simulate") {
    const proposed = Number(body.proposed_budget || 5000);
    return {
      proposed_budget: proposed,
      estimated_spend: Math.round(proposed * 30),
      estimated_conversions: Math.round(proposed * 0.045),
      estimated_revenue: Math.round(proposed * 30 * 18.5),
      note: "Sample linear projection in Frontend Demo Mode.",
    } as T;
  }
  if (pathname === "/budgets/evaluate") {
    return { alerts_created: 0 } as T;
  }
  if (pathname === "/budgets/thresholds") {
    return { status: "ok" } as T;
  }
  if (pathname.startsWith("/optimization/recommendations/") && pathname.endsWith("/status")) {
    return { status: String(body.status || "approved") } as T;
  }
  if (pathname === "/predictions/train" || pathname === "/predictions/forecast") {
    return { status: "ok", message: "Sample forecast refreshed in Frontend Demo Mode." } as T;
  }
  if (pathname === "/auth/profile" && method === "PATCH") {
    if (body.full_name) state.full_name = String(body.full_name);
    saveState(state);
    return { status: "ok", full_name: state.full_name } as T;
  }

  return {} as T;
}

export function exportDemoCsv(): void {
  const state = loadState();
  const rows = [
    ["Campaign", "Platform", "Status", "Source", "Impressions", "Clicks", "Spend (INR)", "Conversions", "Revenue (INR)"],
    ...state.campaigns.map((c) => [
      `"${c.name.replace(/"/g, '""')}"`,
      c.platform,
      c.status,
      "SAMPLE DEMO DATA",
      c.impressions,
      c.clicks,
      c.spend,
      c.conversions,
      c.conversion_value,
    ]),
  ];
  const csv = rows.map((r) => r.join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "adpulse_sample_campaign_report.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
