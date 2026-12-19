import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Headphones, KeyRound, Moon, Save, Sun, UserCheck, UserPlus } from "lucide-react";
import { SupportDetailsCard, useSupportConfig } from "../components/SupportModal";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { apiFetch } from "../services/api";
import type { SupportConfig } from "../types/api";

interface MemberItem {
  id: string;
  user_id: string;
  email: string;
  full_name: string;
  role: string;
  joined_at: string;
}

export const SettingsPage: React.FC = () => {
  const { user, activeOrg, refreshMe } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("analyst");
  const [error, setError] = useState<string | null>(null);

  const [profileName, setProfileName] = useState(user?.full_name || "");
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwMsg, setPwMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (user?.full_name) setProfileName(user.full_name);
  }, [user?.full_name]);

  const profileMut = useMutation({
    mutationFn: () =>
      apiFetch("/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({ full_name: profileName }),
      }),
    onSuccess: async () => {
      setProfileMsg("Profile updated.");
      await refreshMe();
    },
    onError: (err) => setProfileMsg((err as Error).message),
  });

  const pwMut = useMutation({
    mutationFn: () =>
      apiFetch("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPw, new_password: newPw }),
      }),
    onSuccess: () => {
      setCurrentPw("");
      setNewPw("");
      setPwMsg({ type: "ok", text: "Password changed successfully." });
    },
    onError: (err) => setPwMsg({ type: "err", text: (err as Error).message }),
  });

  const supportQ = useSupportConfig();
  const [carePhone, setCarePhone] = useState("");
  const [careWhatsapp, setCareWhatsapp] = useState("");
  const [careHours, setCareHours] = useState("");
  const [careEmail, setCareEmail] = useState("");
  const [careFeedback, setCareFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  useEffect(() => {
    if (supportQ.data) {
      setCarePhone(supportQ.data.phone || "");
      setCareWhatsapp(supportQ.data.whatsapp_number || "");
      setCareHours(supportQ.data.working_hours || "");
      setCareEmail(supportQ.data.support_email || "");
    }
  }, [supportQ.data]);

  const canManageSupport = activeOrg?.role === "owner" || activeOrg?.role === "admin";

  const saveSupportMut = useMutation({
    mutationFn: () =>
      apiFetch<SupportConfig>("/support/config", {
        method: "PUT",
        body: JSON.stringify({
          phone: carePhone || null,
          whatsapp_number: careWhatsapp || null,
          working_hours: careHours || null,
          support_email: careEmail || null,
        }),
      }),
    onSuccess: () => {
      setCareFeedback({ type: "ok", msg: "Customer Care configuration saved." });
      qc.invalidateQueries({ queryKey: ["support-config"] });
    },
    onError: (err) => setCareFeedback({ type: "err", msg: (err as Error).message }),
  });

  const membersQ = useQuery({
    queryKey: ["org-members", activeOrg?.id],
    enabled: Boolean(activeOrg?.id),
    queryFn: () => apiFetch<MemberItem[]>(`/organizations/${activeOrg!.id}/members`),
  });

  const inviteMut = useMutation({
    mutationFn: () =>
      apiFetch<MemberItem>(`/organizations/${activeOrg!.id}/members`, {
        method: "POST",
        body: JSON.stringify({ email, role }),
      }),
    onSuccess: () => {
      setEmail("");
      setError(null);
      qc.invalidateQueries({ queryKey: ["org-members", activeOrg?.id] });
    },
    onError: (err) => setError((err as Error).message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Workspace Settings & RBAC
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Manage organization members, roles (owner, admin, analyst, viewer), customer care, and appearance.
        </p>
      </div>

      <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Appearance</h2>
          <p className="text-xs text-slate-500">Switch between Light and Dark theme.</p>
        </div>
        <button
          onClick={toggleTheme}
          className="flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold dark:border-slate-700"
        >
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          {theme === "dark" ? "Light Mode" : "Dark Mode"}
        </button>
      </div>

      {/* Account Profile & Password */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            profileMut.mutate();
          }}
          className="space-y-3 rounded-xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <UserCheck className="h-4 w-4 text-indigo-600" /> My Profile ({user?.platform_role?.toUpperCase()})
          </h2>
          <div>
            <label className="mb-1 block text-xs text-slate-500">Email</label>
            <input
              disabled
              value={user?.email || ""}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">Full Name</label>
            <input
              required
              minLength={2}
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          {profileMsg && <p className="text-xs text-indigo-600">{profileMsg}</p>}
          <button
            type="submit"
            disabled={profileMut.isPending}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Update Profile
          </button>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            pwMut.mutate();
          }}
          className="space-y-3 rounded-xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <KeyRound className="h-4 w-4 text-indigo-600" /> Change Password
          </h2>
          <input
            required
            type="password"
            value={currentPw}
            onChange={(e) => setCurrentPw(e.target.value)}
            placeholder="Current password"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <input
            required
            minLength={8}
            type="password"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            placeholder="New password (min 8 characters)"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          {pwMsg && (
            <p className={`text-xs ${pwMsg.type === "ok" ? "text-emerald-600" : "text-red-600"}`}>
              {pwMsg.text}
            </p>
          )}
          <button
            type="submit"
            disabled={pwMut.isPending}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700 dark:bg-indigo-600"
          >
            Update Password
          </button>
        </form>
      </div>

      {/* Customer Care & Support Section */}
      <div className="rounded-xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Headphones className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Customer Care & Support
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Consistent support contact details shown across your workspace.
              </p>
            </div>
          </div>
          {supportQ.data && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              Source: {supportQ.data.source.replace("_", " ")}
            </span>
          )}
        </div>

        <SupportDetailsCard compact />

        {canManageSupport ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveSupportMut.mutate();
            }}
            className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 dark:border-slate-800"
          >
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Official Customer Care Phone
              </label>
              <input
                value={carePhone}
                onChange={(e) => setCarePhone(e.target.value)}
                placeholder="e.g. +91 98765 43210"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Official WhatsApp Support Number
              </label>
              <input
                value={careWhatsapp}
                onChange={(e) => setCareWhatsapp(e.target.value)}
                placeholder="e.g. +91 98765 43210"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Support Working Hours
              </label>
              <input
                value={careHours}
                onChange={(e) => setCareHours(e.target.value)}
                placeholder="e.g. Mon–Sat, 9:00 AM – 6:00 PM IST"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Support Email (Optional)
              </label>
              <input
                type="email"
                value={careEmail}
                onChange={(e) => setCareEmail(e.target.value)}
                placeholder="support@yourdomain.com"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
              {careFeedback ? (
                <p
                  className={`text-xs ${
                    careFeedback.type === "ok"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-red-600 dark:text-red-400"
                  }`}
                >
                  {careFeedback.msg}
                </p>
              ) : (
                <span className="text-[11px] text-slate-400">
                  Leave blank to keep unconfigured or fall back to clearing overrides.
                </span>
              )}
              <button
                type="submit"
                disabled={saveSupportMut.isPending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saveSupportMut.isPending ? "Saving..." : "Save Support Settings"}
              </button>
            </div>
          </form>
        ) : (
          <p className="mt-3 text-xs text-slate-500">
            Only workspace owners and admins can update Customer Care settings.
          </p>
        )}
      </div>

      <div className="rounded-xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-base font-semibold text-slate-900 dark:text-white">
          Organization Members — {activeOrg?.name}
        </h2>

        <div className="mb-4 flex flex-wrap gap-2">
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="teammate@company.com"
            className="flex-1 min-w-[220px] rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="admin">Admin</option>
            <option value="analyst">Analyst</option>
            <option value="viewer">Viewer</option>
          </select>
          <button
            onClick={() => inviteMut.mutate()}
            disabled={!email || inviteMut.isPending}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4" />
            Invite Member
          </button>
        </div>
        {error && <p className="mb-3 text-xs text-red-600">{error}</p>}

        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
            <tr>
              <th className="py-2">Name</th>
              <th className="py-2">Email</th>
              <th className="py-2">Role</th>
              <th className="py-2">Joined</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(membersQ.data || []).map((m) => (
              <tr key={m.id}>
                <td className="py-2 font-medium">{m.full_name}</td>
                <td className="py-2 text-slate-500">{m.email}</td>
                <td className="py-2 uppercase font-semibold text-indigo-600 dark:text-indigo-400">
                  {m.role}
                </td>
                <td className="py-2 text-slate-400">
                  {new Date(m.joined_at).toLocaleDateString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
