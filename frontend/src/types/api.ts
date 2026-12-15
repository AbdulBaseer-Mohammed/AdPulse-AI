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
