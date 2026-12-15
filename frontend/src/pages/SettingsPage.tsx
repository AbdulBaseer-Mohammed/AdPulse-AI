import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Moon, Sun, UserPlus } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { apiFetch } from "../services/api";

interface MemberItem {
  id: string;
  user_id: string;
  email: string;
  full_name: string;
  role: string;
  joined_at: string;
}

export const SettingsPage: React.FC = () => {
  const { activeOrg } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("analyst");
  const [error, setError] = useState<string | null>(null);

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
          Manage organization members, roles (owner, admin, analyst, viewer), and appearance.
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
