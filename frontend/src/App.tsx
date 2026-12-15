import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { useAuth } from "./context/AuthContext";
import { AdStudioPage } from "./pages/AdStudioPage";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { AudiencePage } from "./pages/AudiencePage";
import { BudgetAlertsPage } from "./pages/BudgetAlertsPage";
import { CampaignDetailsPage } from "./pages/CampaignDetailsPage";
import { CampaignsPage } from "./pages/CampaignsPage";
import { CompetitorsPage } from "./pages/CompetitorsPage";
import { CopilotPage } from "./pages/CopilotPage";
import { ExperimentsPage } from "./pages/ExperimentsPage";
import { IntegrationsPage } from "./pages/IntegrationsPage";
import { LoginPage } from "./pages/LoginPage";
import { OverviewPage } from "./pages/OverviewPage";
import { ReportsPage } from "./pages/ReportsPage";
import { SettingsPage } from "./pages/SettingsPage";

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

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/campaigns" element={<CampaignsPage />} />
        <Route path="/campaigns/:id" element={<CampaignDetailsPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/copilot" element={<CopilotPage />} />
        <Route path="/creative-studio" element={<AdStudioPage />} />
        <Route path="/audience" element={<AudiencePage />} />
        <Route path="/experiments" element={<ExperimentsPage />} />
        <Route path="/budget-alerts" element={<BudgetAlertsPage />} />
        <Route path="/competitors" element={<CompetitorsPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/integrations" element={<IntegrationsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
};

export default App;
