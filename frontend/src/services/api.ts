import {
  demoApiFetch,
  exportDemoCsv,
  isBackendConfigured,
  isDemoModeActive,
} from "./demoFallback";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1";

export function getStoredAccessToken(): string | null {
  return localStorage.getItem("adhub_access_token");
}

export function getStoredRefreshToken(): string | null {
  return localStorage.getItem("adhub_refresh_token");
}

export function getStoredOrgId(): string | null {
  return localStorage.getItem("adhub_org_id");
}

export function setAuthTokens(accessToken: string, refreshToken: string): void {
  localStorage.setItem("adhub_access_token", accessToken);
  localStorage.setItem("adhub_refresh_token", refreshToken);
}

export function clearAuthStorage(): void {
  localStorage.removeItem("adhub_access_token");
  localStorage.removeItem("adhub_refresh_token");
  localStorage.removeItem("adhub_org_id");
  localStorage.removeItem("adhub_demo_fallback");
}

async function tryRefreshTokens(): Promise<boolean> {
  const refresh = getStoredRefreshToken();
  if (!refresh) return false;
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refresh }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    setAuthTokens(data.access_token, data.refresh_token);
    return true;
  } catch {
    return false;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true
): Promise<T> {
  const isAuthAttempt = path === "/auth/login" || path === "/auth/register";
  if (!isBackendConfigured() || (isDemoModeActive() && !isAuthAttempt)) {
    return demoApiFetch<T>(path, options);
  }

  const token = getStoredAccessToken();
  const orgId = getStoredOrgId();
  const headers = new Headers(options.headers || {});

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (orgId) {
    headers.set("X-Organization-Id", orgId);
  }
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    // Backend unreachable -> switch gracefully into Frontend Demo Mode
    return demoApiFetch<T>(path, options);
  }

  if (res.status === 401 && retryOn401) {
    const refreshed = await tryRefreshTokens();
    if (refreshed) {
      return apiFetch<T>(path, options, false);
    }
    clearAuthStorage();
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (typeof errBody?.detail === "string") {
        message = errBody.detail;
      }
    } catch {
      // keep default
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export async function downloadReportsCsv(queryString = ""): Promise<void> {
  if (isDemoModeActive()) {
    exportDemoCsv();
    return;
  }
  const token = getStoredAccessToken();
  const orgId = getStoredOrgId();
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (orgId) headers["X-Organization-Id"] = orgId;

  const qs = queryString ? `?${queryString}` : "";
  const res = await fetch(`${API_BASE}/reports/export/csv${qs}`, { headers });
  if (!res.ok) throw new Error("Failed to export CSV");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "adpulse_campaign_report.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}


export async function downloadReportPdf(reportId: string, title: string): Promise<void> {
  if (isDemoModeActive()) {
    window.print();
    return;
  }
  const token = getStoredAccessToken();
  const orgId = getStoredOrgId();
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (orgId) headers["X-Organization-Id"] = orgId;

  const res = await fetch(`${API_BASE}/reports/${reportId}/download`, { headers });
  if (!res.ok) throw new Error("Failed to download PDF");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.replace(/\s+/g, "_")}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
