import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, UserPlus } from "lucide-react";
import { apiFetch } from "../services/api";
import type { AdminClientItem } from "../types/api";

export const AdminClientsPage: React.FC = () => {
  const qc = useQueryClient();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [orgName, setOrgName] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [platformRole, setPlatformRole] = useState<"client" | "admin">("client");
  const [msg, setMsg] = useState<string | null>(null);

  const clientsQ = useQuery({
    queryKey: ["admin-clients"],
    queryFn: () => apiFetch<AdminClientItem[]>("/admin/clients"),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch("/admin/clients", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
          organization_name: orgName,
          default_currency: currency,
          platform_role: platformRole,
        }),
      }),
    onSuccess: () => {
      setFullName("");
      setEmail("");
      setPassword("");
      setOrgName("");
      setMsg("Account created successfully.");
      qc.invalidateQueries({ queryKey: ["admin-clients"] });
      qc.invalidateQueries({ queryKey: ["admin-overview"] });
    },
    onError: (err) => setMsg((err as Error).message),
  });

  const updateStatusMut = useMutation({
    mutationFn: ({ id, account_status }: { id: string; account_status: "active" | "suspended" }) =>
      apiFetch(`/admin/clients/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ account_status }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-clients"] });
      qc.invalidateQueries({ queryKey: ["admin-overview"] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Client & User Management
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Create client or admin accounts, inspect campaign/project counts, and activate or suspend access.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMut.mutate();
        }}
        className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="sm:col-span-2 lg:col-span-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <UserPlus className="h-4 w-4 text-indigo-600" /> Create Client / Admin Account
        </div>
        <input
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Full Name"
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        />
        <input
          required
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email Address"
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        />
        <input
          required
          minLength={8}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Initial Password (min 8 chars)"
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        />
        <input
          required
          value={orgName}
          onChange={(e) => setOrgName(e.target.value)}
          placeholder="Workspace / Organization Name"
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        />
        <div className="grid grid-cols-2 gap-2">
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="INR">INR (₹)</option>
            <option value="USD">USD ($)</option>
          </select>
          <select
            value={platformRole}
            onChange={(e) => setPlatformRole(e.target.value as "client" | "admin")}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="client">Client Role</option>
            <option value="admin">Admin Role</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={createMut.isPending}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {createMut.isPending ? "Creating..." : "Create Account"}
        </button>
        {msg && <p className="sm:col-span-3 text-xs text-indigo-600">{msg}</p>}
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
            <tr>
              <th className="py-2.5">User</th>
              <th className="py-2.5">Workspace</th>
              <th className="py-2.5">Role</th>
              <th className="py-2.5">Status</th>
              <th className="py-2.5">Campaigns</th>
              <th className="py-2.5">Projects</th>
              <th className="py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(clientsQ.data || []).map((c) => (
              <tr key={c.id}>
                <td className="py-3">
                  <p className="font-semibold text-slate-900 dark:text-white">{c.full_name}</p>
                  <p className="text-[11px] text-slate-400">{c.email}</p>
                </td>
                <td className="py-3">{c.organization_name || "—"}</td>
                <td className="py-3">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      c.platform_role === "admin"
                        ? "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300"
                        : "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                    }`}
                  >
                    {c.platform_role === "admin" && <ShieldCheck className="h-3 w-3" />}
                    {c.platform_role}
                  </span>
                </td>
                <td className="py-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      c.account_status === "active"
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    {c.account_status}
                  </span>
                </td>
                <td className="py-3 font-medium">{c.campaigns_count}</td>
                <td className="py-3 font-medium">{c.projects_count}</td>
                <td className="py-3 text-right">
                  {c.platform_role !== "admin" && (
                    <button
                      onClick={() =>
                        updateStatusMut.mutate({
                          id: c.id,
                          account_status: c.account_status === "active" ? "suspended" : "active",
                        })
                      }
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      {c.account_status === "active" ? "Suspend" : "Activate"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
