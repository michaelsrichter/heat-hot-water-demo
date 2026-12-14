from datetime import date
from typing import Literal

from pydantic import BaseModel, Field


class ViolationSnapshot(BaseModel):
    violation_id: str
    status: Literal["open", "closed", "unknown"]
    recorded_correct_by_date: date | None
    correction_recorded_date: date | None = None
    classification: Literal["approved_heat_or_hot_water", "other", "needs_review"]


class BuildingWindowCount(BaseModel):
    window_days: Literal[7, 14, 30]
    complaints: int = Field(ge=0)
    candidate_violations: int = Field(ge=0)


class BuildingSnapshot(BaseModel):
    building_id: str
    label: str
    borough: str
    service_area: str
    owner_team: str
    distinct_complaints: int = Field(ge=0)
    complaint_window_days: int = Field(gt=0)
    window_counts: list[BuildingWindowCount]
    source_snapshot_date: date
    violation: ViolationSnapshot


class Scenario(BaseModel):
    id: str
    title: str
    kind: Literal["observed_snapshot", "synthetic_overlay"]
    source_snapshot_date: date
    simulated_review_date: date
    buildings: list[BuildingSnapshot]


class Citation(BaseModel):
    title: str
    url: str
    scope: Literal["data", "guidance"]
    passage: str


class ReviewItem(BaseModel):
    building_id: str
    building_label: str
    borough: str
    service_area: str
    owner_team: str
    state: Literal["new", "carried_forward", "needs_verification"]
    trigger: str
    rule_version: str
    alert_reasons: list[Literal["complaints", "violations"]]
    alert_window_days: int
    complaint_count: int = Field(ge=0)
    candidate_violation_count: int = Field(ge=0)
    observed_facts: list[str]
    unknowns: list[str]
    suggested_follow_up: str
    action_plan: list[str]
    source_snapshot_date: date
    simulated_review_date: date
    citations: list[Citation]


class ReviewRun(BaseModel):
    scenario_id: str
    mode: Literal["practice"]
    started_at: str
    completed_at: str
    rule_version: str
    steps: list[str]
    eligible_count: int
    strategy_count: int
    alerted_building_count: int
    items: list[ReviewItem]
    alert_thresholds: "AlertThresholds"
    preferences: "AssistantPreferences"
    briefing: "Briefing | None" = None


class TokenUsage(BaseModel):
    source: Literal["provider", "practice", "unavailable"]
    input_tokens: int | None = Field(default=None, ge=0)
    cached_input_tokens: int | None = Field(default=None, ge=0)
    output_tokens: int | None = Field(default=None, ge=0)
    reasoning_tokens: int | None = Field(default=None, ge=0)
    total_tokens: int | None = Field(default=None, ge=0)


class AssistantToolCall(BaseModel):
    name: str
    kind: Literal["mcp", "function", "other"]
    server_label: str | None = None
    status: Literal["completed", "failed", "in_progress", "unknown"]


class CostComparison(BaseModel):
    status: Literal["estimated", "unavailable", "practice"]
    estimated_cost_usd: float | None = Field(default=None, ge=0)
    fixed_baseline_usd: float | None = Field(default=None, ge=0)
    savings_usd: float | None = None
    savings_percent: float | None = None
    note: str


class AssistantTelemetry(BaseModel):
    model_mode: Literal["fixed", "router"]
    requested_model: str
    response_model: str | None = None
    model_attribution: Literal["provider", "configured", "unavailable", "practice"]
    response_id: str | None = None
    usage: TokenUsage
    tool_call_count: int = Field(ge=0)
    tool_calls: list[AssistantToolCall]
    cost: CostComparison


class Briefing(BaseModel):
    mode: Literal["practice", "live"]
    provider: str
    text: str
    citations: list[Citation]
    telemetry: AssistantTelemetry


class AlertThresholds(BaseModel):
    complaint_count: int = Field(default=3, ge=1, le=20)
    violation_count: int = Field(default=2, ge=1, le=10)
    window_days: Literal[7, 14, 30] = 14


class AssistantPreferences(BaseModel):
    audience: Literal["supervisor", "borough_lead", "operations_manager"] = "supervisor"
    urgency: Literal["routine", "priority", "urgent"] = "priority"
    detail_level: Literal["concise", "standard", "detailed"] = "standard"
    planning_horizon_days: Literal[7, 14, 30] = 14
    model_mode: Literal["fixed", "router"] = "router"
    objective: str | None = Field(
        default=None,
        max_length=180,
        pattern=r"^[A-Za-z0-9 ,.'()/&-]{3,180}$",
    )


class ReviewRequest(BaseModel):
    scenario_id: str = Field(min_length=1, max_length=64, pattern=r"^[a-z0-9-]+$")
    service_area: str | None = Field(
        default=None, min_length=1, max_length=64, pattern=r"^[A-Za-z0-9 -]+$"
    )
    alert_thresholds: AlertThresholds = Field(default_factory=AlertThresholds)
    preferences: AssistantPreferences = Field(default_factory=AssistantPreferences)


class ScenarioSummary(BaseModel):
    id: str
    title: str
    kind: Literal["observed_snapshot", "synthetic_overlay"]
    source_snapshot_date: date
    simulated_review_date: date
    eligible_count: int
    building_count: int
    window_counts: list[BuildingWindowCount]
    buildings: list["BuildingAlertSignal"]


class BuildingAlertSignal(BaseModel):
    building_id: str
    label: str
    borough: str
    service_area: str
    owner_team: str
    window_counts: list[BuildingWindowCount]


class PipelineTotal(BaseModel):
    label: str
    value: int


class PipelineStep(BaseModel):
    order: int
    id: str
    title: str
    owner: str
    detail: str
    status: Literal[
        "ready", "configured", "blocked", "snapshot", "not_configured", "needs_action"
    ]
    artifact: str


class PipelineKpi(BaseModel):
    id: str
    label: str
    value: int
    unit: str
    definition: str
    why_it_matters: str
    strategy_object: str
    source: Literal["strategy-mosaic-mcp", "strategy-mosaic-snapshot"] = (
        "strategy-mosaic-snapshot"
    )


class BoroughMetric(BaseModel):
    borough: str
    distinct_complaints: int = Field(ge=0)
    candidate_violations: int = Field(ge=0)
    unresolved_complaints: int = Field(ge=0)
    unresolved_candidate_violations: int = Field(ge=0)


class StrategyMcpTraceStep(BaseModel):
    tool: str
    purpose: str
    request: dict[str, object]
    response_preview: str


class StrategyMcpTrace(BaseModel):
    mode: Literal["mock", "live"]
    project: str
    model: str
    notice: str
    queried_at: str | None = None
    source_snapshot_end: str | None = None
    response_id: str | None = None
    response_model: str | None = None
    trace: list[StrategyMcpTraceStep]


class DataPipeline(BaseModel):
    architecture: str
    mode: Literal["adls-gen2-strategy"]
    storage_account: str
    container: str
    manifest_path: str
    source_window_start: str
    source_window_end: str
    strategy_model: str
    strategy_dashboard: str
    strategy_refresh: Literal["adls-scheduled"]
    strategy_as_of: str
    strategy_source: Literal[
        "strategy-mosaic-snapshot",
        "strategy-mosaic-mcp",
        "strategy-mosaic-mcp-mock",
    ]
    manifest_source: Literal["adls-live", "bundled-snapshot"] = "adls-live"
    manifest_notice: str | None = None
    strategy_mcp_status: Literal["configured", "not_configured", "mock"]
    strategy_mcp_notice: str | None = None
    strategy_mcp_trace: StrategyMcpTrace | None = None
    strategy_mcp_scope: Literal["none", "borough-metrics"] = "none"
    totals: list[PipelineTotal]
    kpis: list[PipelineKpi]
    borough_metrics: list[BoroughMetric]
    steps: list[PipelineStep]
    limitations: list[str]


class AssistantModelOption(BaseModel):
    id: Literal["fixed", "router"]
    display_name: str
    description: str
    requested_model: str
    status: Literal["practice", "configured", "not_configured"]
    baseline: bool


class AssistantConfiguration(BaseModel):
    display_name: str
    default_model_mode: Literal["fixed", "router"]
    model_modes: list[AssistantModelOption]
    pricing_source: str


class BenchmarkColumn(BaseModel):
    key: str
    label: str
    kind: Literal["text", "number"]


class BenchmarkTable(BaseModel):
    columns: list[BenchmarkColumn]
    rows: list[dict[str, str | int | float]]


class SavedStrategyBenchmark(BaseModel):
    mode: Literal["saved"]
    captured_at: str
    elapsed_ms_min: int = Field(ge=0)
    elapsed_ms_max: int = Field(ge=0)
    input_tokens: int = Field(ge=0)
    cached_input_tokens: int = Field(ge=0)
    output_tokens_min: int = Field(ge=0)
    output_tokens_max: int = Field(ge=0)
    total_tokens_min: int = Field(ge=0)
    total_tokens_max: int = Field(ge=0)
    model: str
    estimated_cost_usd_min: float = Field(ge=0)
    estimated_cost_usd_max: float = Field(ge=0)
    tool_call_count: int = Field(ge=0)
    result: BenchmarkTable
    query: str


class SavedAdlsBenchmark(BaseModel):
    path: str
    description: str
    source_bytes: int = Field(ge=0)
    source_rows: int = Field(ge=0)
    data_tokens_if_sent_to_model: int = Field(ge=0)
    result: BenchmarkTable


class DataPathQuestion(BaseModel):
    id: Literal["borough-totals", "complaint-deduplication"]
    title: str
    question: str
    purpose: str
    semantic_risk: str
    takeaway: str
    adls: SavedAdlsBenchmark
    strategy: SavedStrategyBenchmark
    comparison_key: str


class DataPathCatalog(BaseModel):
    mode: Literal["live-head-to-head"]
    title: str
    lead: str
    snapshot_start: str
    snapshot_end: str
    notice: str
    questions: list[DataPathQuestion]


class DataPathRunRequest(BaseModel):
    question_id: Literal["borough-totals", "complaint-deduplication"]


class DataPathRun(BaseModel):
    question_id: Literal["borough-totals", "complaint-deduplication"]
    mode: Literal["live-adls", "saved-adls"]
    executed_at: str
    elapsed_ms: float = Field(ge=0)
    path: str
    source_bytes: int = Field(ge=0)
    source_rows: int = Field(ge=0)
    data_tokens_if_sent_to_model: int = Field(ge=0)
    result: BenchmarkTable
    matches_strategy: bool
    comparison_note: str


class LiveStrategyBenchmark(BaseModel):
    mode: Literal["live-mcp", "saved-mcp"]
    executed_at: str
    elapsed_ms: float = Field(ge=0)
    model: str
    input_tokens: int = Field(ge=0)
    cached_input_tokens: int = Field(ge=0)
    output_tokens: int = Field(ge=0)
    reasoning_tokens: int = Field(ge=0)
    total_tokens: int = Field(ge=0)
    tool_calls: list[AssistantToolCall]
    estimated_cost_usd: float | None = Field(default=None, ge=0)
    query: str
    result: BenchmarkTable
    notice: str


class DataPathRaceRun(BaseModel):
    question_id: Literal["borough-totals", "complaint-deduplication"]
    started_at: str
    mode: Literal["live-head-to-head", "saved-replay"]
    adls: DataPathRun
    strategy: LiveStrategyBenchmark
    matches: bool
    comparison_note: str


class Overview(BaseModel):
    mode: Literal["practice"]
    rule_version: str
    rule_description: str
    source_limitations: list[str]
    scenarios: list[ScenarioSummary]
    service_areas: list[str]
    data_pipeline: DataPipeline
    strategy_connection: Literal["not_configured", "snapshot", "adls_scheduled"]
    foundry_connection: Literal["not_configured", "configured"]
    assistant: AssistantConfiguration

