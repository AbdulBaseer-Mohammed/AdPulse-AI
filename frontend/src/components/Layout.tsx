import React, { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart2,
  Bell,
  Bot,
  Calendar,
  Check,
  Compass,
  FileText,
  FlaskConical,
  FolderKanban,
  Headphones,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Plug,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useDateRange, type DateRangePreset } from "../context/DateRangeContext";
import { useTheme } from "../context/ThemeContext";
import { apiFetch } from "../services/api";
import { SupportModal } from "./SupportModal";

const CLIENT_NAV_ITEMS = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/campaigns", label: "Campaigns", icon: Megaphone },
  { to: "/campaign-builder", label: "Campaign Builder", icon: Sparkles },
  { to: "/analytics", label: "Live Analytics", icon: BarChart2 },
  { to: "/copilot", label: "AI Copilot", icon: Bot },
  { to: "/creative-studio", label: "AI Ad Creator", icon: Sparkles },
  { to: "/audience", label: "Audience Insights", icon: Users },
  { to: "/experiments", label: "Experiments", icon: FlaskConical },
  { to: "/budget-alerts", label: "Budget Optimization", icon: Wallet },
  { to: "/competitors", label: "Competitor Intel", icon: Compass },
  { to: "/work-progress", label: "My Work Progress", icon: FolderKanban },
  { to: "/reports", label: "Reports", icon: FileText },
  { to: "/support", label: "Support & Care", icon: LifeBuoy },
  { to: "/integrations", label: "Advertising Integrations", icon: Plug },
  { to: "/settings", label: "Account & Settings", icon: Settings },
];

const ADMIN_NAV_ITEMS = [
  { to: "/admin", label: "Admin Dashboard", icon: ShieldCheck },
  { to: "/admin/clients", label: "Client Management", icon: Users },
  { to: "/admin/work", label: "Work Management", icon: FolderKanban },
  { to: "/admin/tickets", label: "Support Tickets", icon: LifeBuoy },
  { to: "/admin/meta", label: "Ad Platform Management", icon: Plug },
  { to: "/admin/diagnostics", label: "Data Diagnostics", icon: Compass },
  { to: "/campaigns", label: "Campaign Management", icon: Megaphone },
  { to: "/analytics", label: "Platform Analytics", icon: BarChart2 },
  { to: "/copilot", label: "AI Copilot", icon: Bot },
  { to: "/reports", label: "Reports", icon: FileText },
  { to: "/settings", label: "Admin Settings", icon: Settings },
];

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  severity: string;
  is_read: boolean;
  created_at: string;
}

export const Layout: React.FC = () => {
  const { user, activeOrg, selectOrg, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { preset, setPreset } = useDateRange();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [searchText, setSearchText] = useState("");

  const notifsQ = useQuery({
    queryKey: ["notifications"],
    queryFn: () =>
      apiFetch<{ unread_count: number; items: NotificationItem[] }>("/notifications"),
    refetchInterval: 60000,
  });

  const markAllMut = useMutation({
    mutationFn: () => apiFetch("/notifications/read-all", { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(searchText.trim() ? `/campaigns?search=${encodeURIComponent(searchText.trim())}` : "/campaigns");
  };

  const unread = notifsQ.data?.unread_count || 0;
  const isAdmin = user?.platform_role === "admin";
  const navItems = isAdmin ? ADMIN_NAV_ITEMS : CLIENT_NAV_ITEMS;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white transition-transform dark:border-slate-800 dark:bg-slate-900 lg:static lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <BarChart2 className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="text-sm font-bold leading-none text-slate-900 dark:text-white">
                AdPulse AI
              </p>
              <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                {isAdmin ? "Admin Mode" : "Client Mode"}
              </p>
            </div>
          </div>
          <button
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1 text-slate-500 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/" || to === "/admin"}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition ${
                  isActive
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="space-y-2 border-t border-slate-200 p-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setSupportOpen(true);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-950"
          >
            <Headphones className="h-3.5 w-3.5" />
            Customer Care
          </button>
          <button
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Global Enterprise Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 lg:hidden dark:border-slate-700 dark:text-slate-300"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Workspace Switcher */}
            {user && user.organizations.length > 0 && (
              <select
                aria-label="Workspace Switcher"
                value={activeOrg?.id || ""}
                onChange={(e) => {
                  selectOrg(e.target.value);
                  qc.invalidateQueries();
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {user.organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name} ({org.role})
                  </option>
                ))}
              </select>
            )}

            {/* Global Search */}
            <form onSubmit={handleSearch} className="relative hidden md:block">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search campaigns..."
                className="w-56 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white lg:w-64"
              />
            </form>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Date Range Selector */}
            <div className="hidden items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs sm:flex dark:border-slate-700 dark:bg-slate-800">
              <Calendar className="ml-1.5 h-3.5 w-3.5 text-slate-400" />
              {(["7d", "30d", "90d", "all"] as DateRangePreset[]).map((p) => (
                <button
                  key={p}
                  onClick={() => setPreset(p)}
                  className={`rounded-md px-2 py-1 font-medium uppercase transition ${
                    preset === p
                      ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-white"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Bell className="h-4 w-4" />
                {unread > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Notifications ({unread} unread)
                    </span>
                    {unread > 0 && (
                      <button
                        onClick={() => markAllMut.mutate()}
                        className="flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline"
                      >
                        <Check className="h-3 w-3" /> Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-64 space-y-2 overflow-y-auto">
                    {(notifsQ.data?.items || []).length === 0 ? (
                      <p className="py-4 text-center text-xs text-slate-500">
                        No notifications yet.
                      </p>
                    ) : (
                      notifsQ.data!.items.map((n) => (
                        <div
                          key={n.id}
                          className={`rounded-lg border p-2.5 text-xs ${
                            n.is_read
                              ? "border-slate-100 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/30"
                              : "border-indigo-100 bg-indigo-50/50 dark:border-indigo-900 dark:bg-indigo-950/30"
                          }`}
                        >
                          <p className="font-semibold text-slate-900 dark:text-white">{n.title}</p>
                          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                            {n.message}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Contact Support */}
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-900/60 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-950"
            >
              <Headphones className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Contact Support</span>
            </button>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              title="Toggle Light / Dark Theme"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* User Profile */}
            <div className="hidden items-center gap-2 border-l border-slate-200 pl-2.5 sm:flex dark:border-slate-700">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                {user?.full_name?.slice(0, 1).toUpperCase() || "U"}
              </div>
              <div className="leading-tight">
                <p className="max-w-[120px] truncate text-xs font-semibold text-slate-900 dark:text-white">
                  {user?.full_name}
                </p>
                <p className="max-w-[120px] truncate text-[10px] text-slate-500">{user?.email}</p>
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>

      <SupportModal open={supportOpen} onClose={() => setSupportOpen(false)} />
    </div>
  );
};
