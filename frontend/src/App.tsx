import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { useAuth } from "./context/AuthContext";
import { AdStudioPage } from "./pages/AdStudioPage";
import { AdminClientsPage } from "./pages/AdminClientsPage";
import { AdminDashboardPage } from "./pages/AdminDashboardPage";
import { AdminMetaDiagnosticsPage } from "./pages/AdminMetaDiagnosticsPage";
import { AdminMetaPlatformPage } from "./pages/AdminMetaPlatformPage";
import { AdminTicketsPage } from "./pages/AdminTicketsPage";
import { AdminWorkManagementPage } from "./pages/AdminWorkManagementPage";
import { AudiencePage } from "./pages/AudiencePage";
import { BudgetAlertsPage } from "./pages/BudgetAlertsPage";
import { CampaignBuilderPage } from "./pages/CampaignBuilderPage";
import { CampaignDetailsPage } from "./pages/CampaignDetailsPage";
import { CampaignsPage } from "./pages/CampaignsPage";
import { CompetitorsPage } from "./pages/CompetitorsPage";
import { CopilotPage } from "./pages/CopilotPage";
import { ExperimentsPage } from "./pages/ExperimentsPage";
import { IntegrationsPage } from "./pages/IntegrationsPage";
import { LiveAnalyticsPage } from "./pages/LiveAnalyticsPage";
import { LoginPage } from "./pages/LoginPage";
import { MyWorkProgressPage } from "./pages/MyWorkProgressPage";
import { OverviewPage } from "./pages/OverviewPage";
import { ReportsPage } from "./pages/ReportsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SupportPage } from "./pages/SupportPage";

const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  if (user?.platform_role !== "admin") {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

export const App: React.FC = () => {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500 dark:bg-slate-950">
        Loading AdPulse AI workspace...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const isAdmin = user.platform_role === "admin";

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={isAdmin ? <Navigate to="/admin" replace /> : <OverviewPage />} />
        <Route path="/campaigns" element={<CampaignsPage />} />
        <Route path="/campaigns/:id" element={<CampaignDetailsPage />} />
        <Route path="/campaign-builder" element={<CampaignBuilderPage />} />
        <Route path="/analytics" element={<LiveAnalyticsPage />} />
        <Route path="/copilot" element={<CopilotPage />} />
        <Route path="/creative-studio" element={<AdStudioPage />} />
        <Route path="/audience" element={<AudiencePage />} />
        <Route path="/experiments" element={<ExperimentsPage />} />
        <Route path="/budget-alerts" element={<BudgetAlertsPage />} />
        <Route path="/competitors" element={<CompetitorsPage />} />
        <Route path="/work-progress" element={<MyWorkProgressPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/integrations" element={<IntegrationsPage />} />
        <Route path="/settings" element={<SettingsPage />} />

        {/* Strictly Protected Admin Mode Routes */}
        <Route
          path="/admin"
          element={
            <AdminRoute>
              <AdminDashboardPage />
            </AdminRoute>
          }
        />
        <Route
          path="/admin/clients"
          element={
            <AdminRoute>
              <AdminClientsPage />
            </AdminRoute>
          }
        />
        <Route
          path="/admin/work"
          element={
            <AdminRoute>
              <AdminWorkManagementPage />
            </AdminRoute>
          }
        />
        <Route
          path="/admin/tickets"
          element={
            <AdminRoute>
              <AdminTicketsPage />
            </AdminRoute>
          }
        />
        <Route
          path="/admin/meta"
          element={
            <AdminRoute>
              <AdminMetaPlatformPage />
            </AdminRoute>
          }
        />
        <Route
          path="/admin/diagnostics"
          element={
            <AdminRoute>
              <AdminMetaDiagnosticsPage />
            </AdminRoute>
          }
        />

        <Route path="*" element={<Navigate to={isAdmin ? "/admin" : "/"} replace />} />
      </Route>
    </Routes>
  );
};

export default App;
