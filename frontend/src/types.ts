export type ScenarioSummary = {
  id: string;
  title: string;
  kind: "observed_snapshot" | "synthetic_overlay";
  source_snapshot_date: string;
  simulated_review_date: string;
  eligible_count: number;
  building_count: number;
  window_counts: BuildingWindowCount[];
  buildings: BuildingAlertSignal[];
};

export type BuildingWindowCount = {
  window_days: 7 | 14 | 30;
  complaints: number;
  candidate_violations: number;
};

export type BuildingAlertSignal = {
  building_id: string;
  label: string;
  borough: string;
  service_area: string;
  owner_team: string;
  window_counts: BuildingWindowCount[];
};

export type Overview = {
  mode: "practice";
  rule_version: string;
  rule_description: string;
  source_limitations: string[];
  scenarios: ScenarioSummary[];
  service_areas: string[];
  data_pipeline: DataPipeline;
  strategy_connection: "not_configured" | "snapshot" | "adls_scheduled";
  foundry_connection: "not_configured" | "configured";
  assistant: AssistantConfiguration;
};

export type AssistantConfiguration = {
  display_name: string;
  default_model_mode: "fixed" | "router";
  model_modes: Array<{
    id: "fixed" | "router";
    display_name: string;
    description: string;
    requested_model: string;
    status: "practice" | "configured" | "not_configured";
    baseline: boolean;
  }>;
  pricing_source: string;
};

export type BenchmarkColumn = {
  key: string;
  label: string;
  kind: "text" | "number";
};

export type BenchmarkTable = {
  columns: BenchmarkColumn[];
  rows: Array<Record<string, string | number>>;
};

export type SavedStrategyBenchmark = {
  mode: "saved";
  captured_at: string;
  elapsed_ms_min: number;
  elapsed_ms_max: number;
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens_min: number;
  output_tokens_max: number;
  total_tokens_min: number;
  total_tokens_max: number;
  model: string;
  estimated_cost_usd_min: number;
  estimated_cost_usd_max: number;
  tool_call_count: number;
  query: string;
  result: BenchmarkTable;
};

export type SavedAdlsBenchmark = {
  path: string;
  description: string;
  source_bytes: number;
  source_rows: number;
  data_tokens_if_sent_to_model: number;
  result: BenchmarkTable;
};

export type DataPathQuestion = {
  id: "borough-totals" | "complaint-deduplication";
  title: string;
  question: string;
  purpose: string;
  semantic_risk: string;
  takeaway: string;
  adls: SavedAdlsBenchmark;
  strategy: SavedStrategyBenchmark;
  comparison_key: string;
};

export type DataPathCatalog = {
  mode: "live-head-to-head";
  title: string;
  lead: string;
  snapshot_start: string;
  snapshot_end: string;
  notice: string;
  questions: DataPathQuestion[];
};

export type DataPathRun = {
  question_id: DataPathQuestion["id"];
  mode: "live-adls" | "saved-adls";
  executed_at: string;
  elapsed_ms: number;
  path: string;
  source_bytes: number;
  source_rows: number;
  data_tokens_if_sent_to_model: number;
  result: BenchmarkTable;
  matches_strategy: boolean;
  comparison_note: string;
};

export type LiveStrategyBenchmark = {
  mode: "live-mcp" | "saved-mcp";
  executed_at: string;
  elapsed_ms: number;
  model: string;
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  total_tokens: number;
  tool_calls: Array<{
    name: string;
    kind: "mcp" | "function" | "other";
    server_label: string | null;
    status: "completed" | "failed" | "in_progress" | "unknown";
  }>;
  estimated_cost_usd: number | null;
  query: string;
  result: BenchmarkTable;
  notice: string;
};

export type DataPathRaceRun = {
  question_id: DataPathQuestion["id"];
  started_at: string;
  mode: "live-head-to-head" | "saved-replay";
  adls: DataPathRun;
  strategy: LiveStrategyBenchmark;
  matches: boolean;
  comparison_note: string;
};

export type DataPathProgressEvent = {
  type: "progress";
  lane: "race" | "adls" | "mosaic";
  stage: string;
  label: string;
  status: "started" | "running" | "completed" | "failed";
  tool: string | null;
  elapsed_ms: number;
};

export type DataPathStreamEvent =
  | DataPathProgressEvent
  | { type: "result"; result: DataPathRaceRun }
  | { type: "error"; message: string };

export type PipelineStep = {
  order: number;
  id: string;
  title: string;
  owner: string;
  detail: string;
  status:
    | "ready"
    | "configured"
    | "blocked"
    | "snapshot"
    | "not_configured"
    | "needs_action";
  artifact: string;
};

export type DataPipeline = {
  architecture: string;
  mode: "adls-gen2-strategy";
  storage_account: string;
  container: string;
  manifest_path: string;
  source_window_start: string;
  source_window_end: string;
  strategy_model: string;
  strategy_dashboard: string;
  strategy_refresh: "adls-scheduled";
  strategy_as_of: string;
  strategy_source:
    | "strategy-mosaic-snapshot"
    | "strategy-mosaic-mcp"
    | "strategy-mosaic-mcp-mock";
  manifest_source: "adls-live" | "bundled-snapshot";
  manifest_notice: string | null;
  strategy_mcp_status: "configured" | "not_configured" | "mock";
  strategy_mcp_notice?: string | null;
  strategy_mcp_trace: StrategyMcpTrace | null;
  strategy_mcp_scope?: "none" | "borough-metrics";
  totals: Array<{ label: string; value: number }>;
  kpis: PipelineKpi[];
  borough_metrics: BoroughMetric[];
  steps: PipelineStep[];
  limitations: string[];
};

export type StrategyMcpTrace = {
  mode: "mock" | "live";
  project: string;
  model: string;
  notice: string;
  queried_at?: string | null;
  source_snapshot_end?: string | null;
  response_id?: string | null;
  response_model?: string | null;
  trace: Array<{
    tool: string;
    purpose: string;
    request: Record<string, unknown>;
    response_preview: string;
  }>;
};

export type BoroughMetric = {
  borough: string;
  distinct_complaints: number;
  candidate_violations: number;
  unresolved_complaints: number;
  unresolved_candidate_violations: number;
};

export type PipelineKpi = {
  id: string;
  label: string;
  value: number;
  unit: string;
  definition: string;
  why_it_matters: string;
  strategy_object: string;
  source?: "strategy-mosaic-mcp" | "strategy-mosaic-snapshot";
};

export type Citation = {
  title: string;
  url: string;
  scope: "data" | "guidance";
  passage: string;
};

export type ReviewItem = {
  building_id: string;
  building_label: string;
  borough: string;
  service_area: string;
  owner_team: string;
  state: "new" | "carried_forward" | "needs_verification";
  trigger: string;
  rule_version: string;
  alert_reasons: Array<"complaints" | "violations">;
  alert_window_days: 7 | 14 | 30;
  complaint_count: number;
  candidate_violation_count: number;
  observed_facts: string[];
  unknowns: string[];
  suggested_follow_up: string;
  action_plan: string[];
  source_snapshot_date: string;
  simulated_review_date: string;
  citations: Citation[];
};

export type ReviewRun = {
  scenario_id: string;
  mode: "practice";
  started_at: string;
  completed_at: string;
  rule_version: string;
  steps: string[];
  eligible_count: number;
  strategy_count: number;
  alerted_building_count: number;
  alert_thresholds: AlertThresholds;
  preferences: AssistantPreferences;
  items: ReviewItem[];
  briefing: Briefing | null;
};

export type Briefing = {
  mode: "practice" | "live";
  provider: string;
  text: string;
  citations: Citation[];
  telemetry: AssistantTelemetry;
};

export type AlertThresholds = {
  complaint_count: number;
  violation_count: number;
  window_days: 7 | 14 | 30;
};

export type AssistantPreferences = {
  audience: "supervisor" | "borough_lead" | "operations_manager";
  urgency: "routine" | "priority" | "urgent";
  detail_level: "concise" | "standard" | "detailed";
  planning_horizon_days: 7 | 14 | 30;
  model_mode: "fixed" | "router";
  objective: string | null;
};

export type AssistantTelemetry = {
  model_mode: "fixed" | "router";
  requested_model: string;
  response_model: string | null;
  model_attribution: "provider" | "configured" | "unavailable" | "practice";
  response_id: string | null;
  usage: {
    source: "provider" | "practice" | "unavailable";
    input_tokens: number | null;
    cached_input_tokens: number | null;
    output_tokens: number | null;
    reasoning_tokens: number | null;
    total_tokens: number | null;
  };
  tool_call_count: number;
  tool_calls: Array<{
    name: string;
    kind: "mcp" | "function" | "other";
    server_label: string | null;
    status: "completed" | "failed" | "in_progress" | "unknown";
  }>;
  cost: {
    status: "estimated" | "unavailable" | "practice";
    estimated_cost_usd: number | null;
    fixed_baseline_usd: number | null;
    savings_usd: number | null;
    savings_percent: number | null;
    note: string;
  };
};
