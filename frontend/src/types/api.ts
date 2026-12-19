export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  industry?: string | null;
  default_currency: string;
  role: "owner" | "admin" | "analyst" | "viewer" | string;
  created_at: string;
}

export interface UserMe {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  platform_role: "client" | "admin" | string;
  account_status: "active" | "suspended" | string;
  organizations: OrganizationSummary[];
}

export interface KPISummary {
  impressions: number;
  reach: number;
  clicks: number;
  spend: number;
  conversions: number;
  conversion_value: number;
  ctr: number;
  cpc: number;
  cpa: number;
  cpm: number;
  conversion_rate: number;
  roas: number;
  has_demo_data: boolean;
  has_imported_data: boolean;
}

export interface Campaign {
  id: string;
  organization_id: string;
  name: string;
  product_or_service: string;
  platform: string;
  objective: string;
  description?: string | null;
  target_audience?: string | null;
  target_location?: string | null;
  total_budget: string | number;
  daily_budget: string | number;
  currency: string;
  start_date: string;
  end_date?: string | null;
  target_cpa?: string | number | null;
  target_roas?: string | number | null;
  status: string;
  is_demo: boolean;
  tracking_notice: string;
  created_at: string;
  updated_at: string;
}

export interface CampaignPerformance {
  campaign_id: string;
  name: string;
  platform: string;
  status: string;
  is_demo: boolean;
  impressions: number;
  clicks: number;
  spend: number;
  conversions: number;
  conversion_value: number;
  ctr: number;
  cpc: number;
  cpa: number;
  roas: number;
}

export interface KPIDeltas {
  spend_pct: number;
  conversion_value_pct: number;
  roas_pct: number;
  conversions_pct: number;
  ctr_pct: number;
  cpa_pct: number;
}

export interface FunnelStage {
  stage: string;
  value: number;
  rate_from_previous: number;
}

export interface BudgetSummary {
  total_budget: number;
  total_spend: number;
  utilization_pct: number;
}

export interface MarketingInsightItem {
  severity: string;
  title: string;
  summary: string;
  metric_context: string;
}

export interface AnalyticsOverview {
  kpis: KPISummary;
  previous_kpis?: KPISummary | null;
  deltas?: KPIDeltas | null;
  conversion_funnel?: FunnelStage[];
  budget_summary?: BudgetSummary | null;
  insights?: MarketingInsightItem[];
  top_campaigns: CampaignPerformance[];
  underperforming_campaigns: CampaignPerformance[];
  recent_activity: Array<{
    id: string;
    action: string;
    resource_type: string;
    created_at: string;
    details: Record<string, unknown>;
  }>;
}

export interface ExperimentVariant {
  id: string;
  name: string;
  description?: string | null;
  is_control: boolean;
  impressions: number;
  clicks: number;
  conversions: number;
  spend: number;
  revenue: number;
  ctr: number;
  cpc: number;
  conversion_rate: number;
  cpa: number;
  roas: number;
}

export interface ExperimentItem {
  id: string;
  campaign_id?: string | null;
  name: string;
  hypothesis?: string | null;
  experiment_type: string;
  primary_metric: string;
  status: string;
  budget_allocation: number;
  start_date: string;
  end_date?: string | null;
  is_demo: boolean;
  variants: ExperimentVariant[];
  statistics: {
    p_value: number;
    confidence_pct: number;
    uplift_pct: number;
    sample_size: number;
    is_significant: boolean;
    is_inconclusive: boolean;
    winner_name?: string | null;
    status_note: string;
  };
}

export interface TrendPoint {
  period: string;
  impressions: number;
  clicks: number;
  spend: number;
  conversions: number;
  conversion_value: number;
  ctr: number;
  roas: number;
}

export interface PlatformComparison {
  platform: string;
  impressions: number;
  clicks: number;
  spend: number;
  conversions: number;
  conversion_value: number;
  ctr: number;
  cpc: number;
  cpa: number;
  roas: number;
}

export interface AdCreative {
  id: string;
  campaign_id?: string | null;
  platform: string;
  objective: string;
  tone: string;
  language: string;
  inputs_json: Record<string, unknown>;
  output_json: {
    headlines: string[];
    primary_ad_text?: string[];
    descriptions: string[];
    captions?: string[];
    ctas: string[];
    hashtags: string[];
    creative_variations?: string[];
    creative_strategy: string;
  };
  is_saved: boolean;
  created_at: string;
}

export interface AudienceDataset {
  id: string;
  name: string;
  row_count: number;
  feature_columns: string[];
  silhouette_score: number | null;
  is_demo: boolean;
  created_at: string;
  segments: Array<{
    id: string;
    cluster_index: number;
    label: string;
    profile_summary: string;
    size: number;
    metrics_summary: Record<string, number>;
  }>;
}

export interface PredictionItem {
  id?: string;
  campaign_id?: string | null;
  forecast_date: string;
  predicted_ctr: number | null;
  predicted_conversions: number | null;
  predicted_roas: number | null;
  confidence_note: string;
  is_baseline_fallback: boolean;
}

export interface ModelRun {
  id: string;
  model_name: string;
  target_metric: string;
  version: string;
  metrics: Record<string, unknown>;
  is_active: boolean;
  trained_at: string;
}

export interface Recommendation {
  id: string;
  campaign_id?: string | null;
  problem: string;
  evidence: Record<string, unknown>;
  explanation: string;
  suggested_action: string;
  priority: string;
  confidence_note: string;
  status: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export interface CompetitorSource {
  id: string;
  name: string;
  public_url?: string | null;
  industry?: string | null;
  description?: string | null;
  source_type: string;
  data_origin_label?: string;
  notes?: string | null;
  created_at: string;
  snapshots: Array<{
    id: string;
    collected_at: string;
    extracted_headlines: string[];
    positioning_analysis: Record<string, unknown>;
    comparison_summary: string;
  }>;
}

export interface ReportItem {
  id: string;
  title: string;
  filters: Record<string, unknown>;
  created_at: string;
}

export interface IntegrationItem {
  platform: string;
  status: string;
  last_synced_at?: string | null;
  metadata_json: Record<string, unknown>;
  oauth_scaffold_url: string;
}

export interface SupportConfig {
  phone?: string | null;
  tel_href?: string | null;
  whatsapp_number?: string | null;
  whatsapp_href?: string | null;
  working_hours?: string | null;
  support_email?: string | null;
  is_configured: boolean;
  source: "organization_settings" | "environment" | "unconfigured" | string;
}

export interface WorkTask {
  id: string;
  project_id: string;
  title: string;
  description?: string | null;
  status: "completed" | "in_progress" | "pending";
  milestone_name?: string | null;
  due_date?: string | null;
  sort_order: number;
  updated_at: string;
}

export interface WorkUpdate {
  id: string;
  update_type: string;
  message: string;
  created_at: string;
}

export interface WorkDeliverable {
  id: string;
  title: string;
  file_name: string;
  file_size_bytes: number;
  mime_type: string;
  created_at: string;
}

export interface WorkProject {
  id: string;
  organization_id: string;
  organization_name?: string | null;
  client_user_id?: string | null;
  name: string;
  description?: string | null;
  status: "not_started" | "in_progress" | "under_review" | "waiting_for_client" | "completed" | "on_hold";
  start_date: string;
  expected_delivery_date: string;
  revised_delivery_date?: string | null;
  assigned_team: string[];
  is_demo: boolean;
  is_overdue: boolean;
  completion_pct: number;
  completed_tasks: number;
  in_progress_tasks: number;
  pending_tasks: number;
  total_tasks: number;
  milestones: Array<{
    name: string;
    total: number;
    completed: number;
    in_progress: number;
    pending: number;
    completion_pct: number;
  }>;
  tasks: WorkTask[];
  updates: WorkUpdate[];
  deliverables: WorkDeliverable[];
  created_at: string;
  updated_at: string;
}

export interface SupportTicketMessage {
  id: string;
  sender_role: "client" | "admin" | string;
  message: string;
  created_at: string;
}

export interface SupportTicket {
  id: string;
  organization_id: string;
  organization_name?: string | null;
  user_id: string;
  user_name?: string | null;
  user_email?: string | null;
  subject: string;
  category: string;
  priority: string;
  status: "open" | "in_progress" | "resolved" | "closed";
  created_at: string;
  updated_at: string;
  messages: SupportTicketMessage[];
}

export interface AdminOverview {
  kpis: {
    total_clients: number;
    active_clients: number;
    suspended_clients: number;
    total_campaigns: number;
    active_campaigns: number;
    completed_campaigns: number;
    pending_campaigns: number;
    total_spend: number;
    total_revenue: number;
    total_conversions: number;
    blended_roas: number;
    pending_tickets: number;
    total_projects: number;
    overdue_projects: number;
  };
  ai_status: {
    demo_mode: boolean;
    openai_model: string;
    openai_key_configured: boolean;
    live_ai_enabled: boolean;
    mode_label: string;
  };
  recent_activities: Array<{
    id: string;
    action: string;
    resource_type: string;
    resource_id?: string | null;
    created_at: string;
  }>;
}

export interface AdminClientItem {
  id: string;
  email: string;
  full_name: string;
  platform_role: string;
  account_status: string;
  is_active: boolean;
  organization_id?: string | null;
  organization_name?: string | null;
  default_currency: string;
  campaigns_count: number;
  projects_count: number;
  created_at: string;
}
