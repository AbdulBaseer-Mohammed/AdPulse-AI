import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  apiFetch,
  clearAuthStorage,
  getStoredAccessToken,
  getStoredOrgId,
  getStoredRefreshToken,
  setAuthTokens,
} from "../services/api";
import type { OrganizationSummary, UserMe } from "../types/api";

interface AuthContextValue {
  user: UserMe | null;
  activeOrg: OrganizationSummary | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    organization_name: string;
    industry?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  selectOrg: (orgId: string) => void;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserMe | null>(null);
  const [activeOrg, setActiveOrg] = useState<OrganizationSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    const token = getStoredAccessToken();
    if (!token) {
      setUser(null);
      setActiveOrg(null);
      setIsLoading(false);
      return;
    }
    try {
      const me = await apiFetch<UserMe>("/auth/me");
      setUser(me);
      const savedOrgId = getStoredOrgId();
      const matched =
        me.organizations.find((o) => o.id === savedOrgId) || me.organizations[0] || null;
      if (matched) {
        localStorage.setItem("adhub_org_id", matched.id);
      }
      setActiveOrg(matched);
    } catch {
      clearAuthStorage();
      setUser(null);
      setActiveOrg(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async (email: string, password: string) => {
    const tokens = await apiFetch<{ access_token: string; refresh_token: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setAuthTokens(tokens.access_token, tokens.refresh_token);
    await refreshMe();
  };

  const register = async (payload: {
    email: string;
    password: string;
    full_name: string;
    organization_name: string;
    industry?: string;
  }) => {
    const tokens = await apiFetch<{ access_token: string; refresh_token: string }>(
      "/auth/register",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    setAuthTokens(tokens.access_token, tokens.refresh_token);
    await refreshMe();
  };

  const logout = async () => {
    const refresh = getStoredRefreshToken();
    if (refresh) {
      try {
        await apiFetch("/auth/logout", {
          method: "POST",
          body: JSON.stringify({ refresh_token: refresh }),
        });
      } catch {
        // ignore
      }
    }
    clearAuthStorage();
    setUser(null);
    setActiveOrg(null);
  };

  const selectOrg = (orgId: string) => {
    if (!user) return;
    const found = user.organizations.find((o) => o.id === orgId);
    if (found) {
      localStorage.setItem("adhub_org_id", found.id);
      setActiveOrg(found);
    }
  };

  return (
    <AuthContext.Provider
      value={{ user, activeOrg, isLoading, login, register, logout, selectOrg, refreshMe }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};
