import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import App from "./App";
import type {
  DataPathCatalog,
  DataPathRaceRun,
  Overview,
  ReviewRun,
} from "./types";

const overview: Overview = {
  mode: "practice",
  rule_version: "practice-0.1",
  rule_description: "A provisional practice rule.",
  source_limitations: ["The records are synthetic."],
  scenarios: [
    {
      id: "winter-start",
      title: "Start of the review period",
      kind: "observed_snapshot",
      source_snapshot_date: "2026-01-15",
      simulated_review_date: "2026-01-15",
      eligible_count: 2,
      building_count: 5,
      window_counts: [
        { window_days: 7, complaints: 11, candidate_violations: 4 },
        { window_days: 14, complaints: 15, candidate_violations: 6 },
        { window_days: 30, complaints: 20, candidate_violations: 8 },
      ],
      buildings: [
        {
          building_id: "BLD-101",
          label: "River Court",
          borough: "Bronx",
          service_area: "Bronx",
          owner_team: "Bronx Response Team",
          window_counts: [
            { window_days: 7, complaints: 2, candidate_violations: 1 },
            { window_days: 14, complaints: 3, candidate_violations: 1 },
            { window_days: 30, complaints: 3, candidate_violations: 2 },
          ],
        },
      ],
    },
  ],
  service_areas: ["Bronx", "Brooklyn Heights"],
  data_pipeline: {
    architecture:
      "NYC Open Data -> Azure ingestion -> ADLS Gen2 -> Strategy Mosaic -> dashboard and review app",
    mode: "adls-gen2-strategy",
    storage_account: "stexample",
    container: "heat-hot-water",
    manifest_path: "current/manifest.json",
    source_window_start: "2026-11-01T00:00:00",
    source_window_end: "2026-11-19T00:00:00",
    strategy_model: "Heat and Hot Water Review Model",
    strategy_dashboard: "Heat and Hot Water Review Dashboard",
    strategy_refresh: "adls-scheduled",
    strategy_as_of: "2026-11-19",
    strategy_source: "strategy-mosaic-mcp",
    manifest_source: "bundled-snapshot",
    manifest_notice:
      "Using the latest bundled governed Strategy export for this test.",
    strategy_mcp_status: "configured",
    strategy_mcp_notice:
      "Live MCP borough totals were queried from the Microsoft project.",
    strategy_mcp_scope: "borough-metrics",
    strategy_mcp_trace: null,
    totals: [
      { label: "Source rows", value: 54684 },
      { label: "Building rows", value: 9058 },
    ],
    kpis: [
      {
        id: "unresolved-complaints",
        label: "Unresolved heat or hot-water complaints",
        value: 4668,
        unit: "complaints",
        definition: "Distinct complaint IDs still marked OPEN.",
        why_it_matters: "This is the main complaint queue.",
        strategy_object: "Open Complaints",
      },
      {
        id: "unresolved-candidate-violations",
        label: "Unresolved candidate violations",
        value: 4503,
        unit: "violations",
        definition: "Distinct candidate violations still marked Open.",
        why_it_matters: "These records may need verification.",
        strategy_object: "Open Candidate Violations",
      },
      {
        id: "distinct-complaints",
        label: "Distinct heat or hot-water complaints",
        value: 25416,
        unit: "complaints",
        definition: "Distinct complaint IDs in the source window.",
        why_it_matters:
          "One complaint is not counted once for every problem row.",
        strategy_object: "Distinct Complaints",
        source: "strategy-mosaic-mcp",
      },
    ],
    borough_metrics: [
      {
        borough: "Bronx",
        distinct_complaints: 10043,
        candidate_violations: 1851,
        unresolved_complaints: 1153,
        unresolved_candidate_violations: 1922,
      },
    ],
    steps: [
      {
        order: 1,
        id: "public-data",
        title: "Read public NYC data",
        owner: "Azure ingestion job",
        detail: "Read public records.",
        status: "ready",
        artifact: "NYC Open Data",
      },
      {
        order: 2,
        id: "prepare",
        title: "Prepare safe source files",
        owner: "Azure ingestion job",
        detail: "Keep source grains separate.",
        status: "ready",
        artifact: "current/*.csv",
      },
      {
        order: 3,
        id: "store",
        title: "Write ADLS Gen2 snapshots",
        owner: "Azure",
        detail: "Write stable current files.",
        status: "ready",
        artifact: "adls://heat-hot-water/current/",
      },
      {
        order: 4,
        id: "connect",
        title: "Connect Strategy to ADLS",
        owner: "Strategy operator",
        detail: "Use four connected ADLS table folders.",
        status: "configured",
        artifact: "Strategy file storage",
      },
      {
        order: 5,
        id: "model",
        title: "Create Mosaic relationships",
        owner: "Strategy",
        detail: "Map building IDs.",
        status: "configured",
        artifact: "Heat and Hot Water Review Model",
      },
      {
        order: 6,
        id: "briefing",
        title: "Prepare a cited briefing",
        owner: "HPD Assistant",
        detail: "Explain the governed facts.",
        status: "configured",
        artifact: "HPD Review Agent",
      },
      {
        order: 7,
        id: "present",
        title: "Let an HPD official review",
        owner: "Housing staff",
        detail: "Check the facts before acting.",
        status: "configured",
        artifact: "Case review list",
      },
    ],
    limitations: ["The review rule is provisional."],
  },
  strategy_connection: "adls_scheduled",
  foundry_connection: "not_configured",
  assistant: {
    display_name: "HPD Assistant",
    default_model_mode: "router",
    model_modes: [
      {
        id: "fixed",
        display_name: "Fixed deployed model",
        description: "Use the same deployed model.",
        requested_model: "gpt-5-4-mini",
        status: "practice",
        baseline: true,
      },
      {
        id: "router",
        display_name: "Foundry Model Router",
        description: "Choose the lower-cost suitable model.",
        requested_model: "hpd-assistant-router",
        status: "practice",
        baseline: false,
      },
    ],
    pricing_source:
      "https://techcommunity.microsoft.com/blog/azure-ai-foundry-blog/4500569",
  },
};

const review: ReviewRun = {
  scenario_id: "winter-start",
  mode: "practice",
  started_at: "2026-11-18T12:00:00Z",
  completed_at: "2026-11-18T12:00:01Z",
  rule_version: "practice-0.1",
  steps: ["Checked the saved source snapshot.", "Prepared the review items."],
  eligible_count: 1,
  strategy_count: 1,
  alerted_building_count: 1,
  alert_thresholds: {
    complaint_count: 3,
    violation_count: 2,
    window_days: 14,
  },
  preferences: {
    audience: "supervisor",
    urgency: "priority",
    detail_level: "standard",
    planning_horizon_days: 14,
    model_mode: "router",
    objective: null,
  },
  briefing: {
    mode: "practice",
    provider: "HPD Assistant - deterministic Practice plan",
    text: "## What the saved Strategy data shows\n- **3** separate `complaint_count` records.\n- A **candidate violation** is a possible violation a person must verify.",
    citations: [],
    telemetry: {
      model_mode: "router",
      requested_model: "hpd-assistant-router",
      response_model: null,
      model_attribution: "practice",
      response_id: null,
      usage: {
        source: "practice",
        input_tokens: 0,
        cached_input_tokens: 0,
        output_tokens: 0,
        reasoning_tokens: 0,
        total_tokens: 0,
      },
      tool_call_count: 0,
      tool_calls: [],
      cost: {
        status: "practice",
        estimated_cost_usd: 0,
        fixed_baseline_usd: 0,
        savings_usd: 0,
        savings_percent: 0,
        note: "Practice mode makes no paid call.",
      },
    },
  },
  items: [
    {
      building_id: "BLD-101",
      building_label: "River Court",
      borough: "Bronx",
      service_area: "Bronx",
      owner_team: "Bronx Response Team",
      state: "new",
      trigger: "The recorded correction date passed.",
      rule_version: "practice-0.1",
      alert_reasons: ["complaints"],
      alert_window_days: 14,
      complaint_count: 3,
      candidate_violation_count: 1,
      observed_facts: ["The violation is recorded as open."],
      unknowns: [],
      suggested_follow_up: "Check the source records.",
      action_plan: [
        "Assign this record to the Bronx Response Team.",
        "Confirm the violation is still open.",
      ],
      source_snapshot_date: "2026-01-15",
      simulated_review_date: "2026-01-15",
      citations: [
        {
          title: "Practice building record",
          url: "/docs/practice-data",
          scope: "data",
          passage: "Synthetic record.",
        },
      ],
    },
  ],
};

const liveReview: ReviewRun = {
  ...review,
  briefing: {
    ...review.briefing!,
    mode: "live",
    provider: "HPD Assistant - live hosted plan",
    text: "## What this alert shows\n- **Threshold check:** `complaint_count` = **3** or `violation_count` = **2** in 14 days.\n- A **candidate violation** is a possible violation that a person must verify.\n\n## Next checks\n1. Open the source record.\n2. Ask a person to confirm the official status.",
    telemetry: {
      model_mode: "router",
      requested_model: "hpd-assistant-router",
      response_model: "gpt-5.4-nano",
      model_attribution: "provider",
      response_id: "resp_test",
      usage: {
        source: "provider",
        input_tokens: 3350,
        cached_input_tokens: 2304,
        output_tokens: 1088,
        reasoning_tokens: 0,
        total_tokens: 4438,
      },
      tool_call_count: 1,
      tool_calls: [
        {
          name: "strategy_mosaic",
          kind: "mcp",
          server_label: "strategy_tools",
          status: "failed",
        },
      ],
      cost: {
        status: "estimated",
        estimated_cost_usd: 0.00161528,
        fixed_baseline_usd: 0.0058533,
        savings_usd: 0.00423802,
        savings_percent: 72.4,
        note: "Estimated from provider-reported tokens.",
      },
    },
  },
};

const dataPathCatalog: DataPathCatalog = {
  mode: "live-head-to-head",
  title: "Prove the Mosaic model saves model tokens",
  lead: "Use one frozen question to measure the Mosaic token-saving claim.",
  snapshot_start: "2026-11-01",
  snapshot_end: "2026-11-24",
  notice:
    "Data Path Lab runs a fresh live ADLS query and live Strategy MCP query.",
  questions: [
    {
      id: "borough-totals",
      title: "Which borough has the most records?",
      question:
        "Show distinct heat or hot-water complaints and possible violations by borough.",
      purpose: "Compare compact governed facts with a direct file scan.",
      semantic_risk:
        "A natural-language query can choose the wrong borough field.",
      takeaway:
        "Strategy returns compact governed facts after the exact answer is checked.",
      comparison_key: "borough",
      adls: {
        path: "strategy-buildings/building-review.csv",
        description: "Read and aggregate the saved building summary in code.",
        source_bytes: 1581628,
        source_rows: 10163,
        data_tokens_if_sent_to_model: 829869,
        result: {
          columns: [
            { key: "borough", label: "Borough", kind: "text" },
            {
              key: "distinct_complaints",
              label: "Separate complaints",
              kind: "number",
            },
          ],
          rows: [{ borough: "Bronx", distinct_complaints: 10291 }],
        },
      },
      strategy: {
        mode: "saved",
        captured_at: "2026-12-14T16:20:00Z",
        elapsed_ms_min: 17973,
        elapsed_ms_max: 20278,
        input_tokens: 2332,
        cached_input_tokens: 1788,
        output_tokens_min: 424,
        output_tokens_max: 503,
        total_tokens_min: 2756,
        total_tokens_max: 2835,
        model: "gpt-5.4-nano-2026-03-17",
        estimated_cost_usd_min: 0.00067456,
        estimated_cost_usd_max: 0.00077331,
        tool_call_count: 2,
        query:
          'SELECT "borough (4)__id" FROM "Heat and Hot Water Review Model"',
        result: {
          columns: [
            { key: "borough", label: "Borough", kind: "text" },
            {
              key: "distinct_complaints",
              label: "Separate complaints",
              kind: "number",
            },
          ],
          rows: [{ borough: "Bronx", distinct_complaints: 10291 }],
        },
      },
    },
  ],
};

const dataPathRun: DataPathRaceRun = {
  question_id: "borough-totals",
  started_at: "2026-12-14T17:00:00Z",
  mode: "live-head-to-head",
  adls: {
    question_id: "borough-totals",
    mode: "live-adls",
    executed_at: "2026-12-14T17:00:00Z",
    elapsed_ms: 204,
    path: "strategy-buildings/building-review.csv",
    source_bytes: 1581628,
    source_rows: 10163,
    data_tokens_if_sent_to_model: 829869,
    result: dataPathCatalog.questions[0].adls.result,
    matches_strategy: true,
    comparison_note:
      "The direct ADLS result matches the saved Strategy answer.",
  },
  strategy: {
    mode: "live-mcp",
    executed_at: "2026-12-14T17:00:00Z",
    elapsed_ms: 17973,
    model: "gpt-5.4-nano-2026-03-17",
    input_tokens: 2332,
    cached_input_tokens: 1788,
    output_tokens: 424,
    reasoning_tokens: 197,
    total_tokens: 2756,
    tool_calls: [
      {
        name: "query",
        kind: "mcp",
        server_label: "strategy_mosaic",
        status: "completed",
      },
    ],
    estimated_cost_usd: 0.00067456,
    query: dataPathCatalog.questions[0].strategy.query,
    result: dataPathCatalog.questions[0].strategy.result,
    notice: "Live Strategy query.",
  },
  matches: true,
  comparison_note: "Both live paths returned the same governed answer.",
};

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

test("loads the practice overview and runs a bounded review", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      new Response(JSON.stringify(overview), { status: 200 }),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify(review), { status: 200 }),
    );

  render(<App />);

  expect(
    await screen.findByRole("heading", {
      name: "Turn heat and hot-water complaints into clear next actions.",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", {
      name: "The right answer starts with the right facts",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", {
      name: "How a complaint becomes a clear review list",
    }),
  ).toBeInTheDocument();
  expect(screen.getAllByText("25,416")).not.toHaveLength(0);
  expect(screen.getAllByText("4,668")).not.toHaveLength(0);
  expect(screen.getAllByText("4,503")).not.toHaveLength(0);
  expect(
    screen.getAllByText("Possible violations still open (candidate records)"),
  ).not.toHaveLength(0);
  expect(
    screen.queryByText("Unresolved candidate violations"),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Foundry IQ")).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", {
      name: "How much heat and hot-water work is still open?",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", {
      name: "Set the thresholds and queue a plan",
    }),
  ).toBeInTheDocument();
  const glossary = screen.getByRole("region", {
    name: "Words used in this demo",
  });
  expect(within(glossary).getByText("Candidate violation")).toBeInTheDocument();
  expect(within(glossary).getByText("Synthetic building")).toBeInTheDocument();
  expect(
    screen.getAllByRole("button", { name: "Explain Candidate violation" }),
  ).not.toHaveLength(0);
  expect(screen.getAllByText("Strategy Mosaic")).not.toHaveLength(0);
  expect(screen.getByText("Microsoft AI + Strategy")).toBeInTheDocument();
  expect(
    screen.queryByText("Show the simulated Strategy tool conversation"),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText(
      /live MCP borough totals were queried from the Microsoft project/i,
    ),
  ).toBeInTheDocument();
  expect(screen.getByText("Live MCP total")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Documentation" })).toHaveAttribute(
    "href",
    "/docs/",
  );

  await userEvent.selectOptions(
    screen.getByRole("combobox", { name: "Your borough or neighborhood" }),
    "Bronx",
  );
  await userEvent.selectOptions(
    screen.getByRole("combobox", { name: "Detail level" }),
    "detailed",
  );
  await userEvent.click(
    screen.getByRole("radio", { name: /Fixed deployed model/ }),
  );
  await userEvent.type(
    screen.getByRole("textbox", { name: /Optional focus/ }),
    "Sequence checks for the owner team",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Queue a person-reviewed plan" }),
  );

  expect(
    await screen.findByRole("heading", {
      name: "Next steps for Bronx",
    }),
  ).toBeInTheDocument();
  expect(screen.getAllByText("River Court")).not.toHaveLength(0);
  expect(screen.getAllByText("Open item")).not.toHaveLength(0);
  expect(screen.getAllByText("Bronx Response Team")).not.toHaveLength(0);
  expect(
    screen.getByRole("heading", { name: "Action plan by service area" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", {
      name: "What HPD Assistant recommends checking next",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", {
      name: "What the saved Strategy data shows",
    }),
  ).toBeInTheDocument();
  expect(screen.getAllByText("complaint count")).not.toHaveLength(0);
  expect(
    screen.queryByText("## What the saved Strategy data shows"),
  ).not.toBeInTheDocument();
  await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
  const request = vi.mocked(globalThis.fetch).mock.calls[1]?.[1];
  expect(JSON.parse(String(request?.body))).toMatchObject({
    scenario_id: "winter-start",
    service_area: "Bronx",
    alert_thresholds: {
      complaint_count: 3,
      violation_count: 2,
      window_days: 14,
    },
    preferences: {
      audience: "supervisor",
      urgency: "priority",
      detail_level: "detailed",
      planning_horizon_days: 14,
      model_mode: "fixed",
      objective: "Sequence checks for the owner team",
    },
  });
});

test("shows a usable load error instead of a false practice result", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ detail: "Practice data is unavailable." }), {
      status: 503,
    }),
  );

  render(<App />);

  expect(
    await screen.findByText("Practice data is unavailable."),
  ).toBeInTheDocument();
  expect(
    screen.queryByText("Next steps for all practice areas"),
  ).not.toBeInTheDocument();
});

test("switches to the Data Path Lab and verifies an exact result", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      new Response(JSON.stringify(overview), { status: 200 }),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify(dataPathCatalog), { status: 200 }),
    )
    .mockResolvedValueOnce(
      new Response(
        [
          JSON.stringify({
            type: "progress",
            lane: "race",
            stage: "race.started",
            label:
              "The app sent both live requests for the same saved question.",
            status: "started",
            tool: null,
            elapsed_ms: 1,
          }),
          JSON.stringify({
            type: "progress",
            lane: "mosaic",
            stage: "mcp.started",
            label: "The agent is calling query.",
            status: "running",
            tool: "query",
            elapsed_ms: 9000,
          }),
          JSON.stringify({ type: "result", result: dataPathRun }),
        ].join("\n") + "\n",
        { status: 200 },
      ),
    );

  render(<App />);
  await screen.findByRole("heading", {
    name: "Turn heat and hot-water complaints into clear next actions.",
  });
  await userEvent.click(screen.getByRole("button", { name: /Data Path Lab/i }));

  expect(
    await screen.findByRole("heading", {
      name: "Prove the Mosaic model saves model tokens",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", {
      name: "Prove the answer with a direct ADLS read",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", {
      name: "Send governed facts, not raw records, to the model",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("297× less token work than the raw CSV prompt"),
  ).toBeInTheDocument();

  await userEvent.click(
    screen.getByRole("button", { name: "Run the Mosaic proof live" }),
  );

  expect(await screen.findByText("Exact match")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Live Mosaic execution" }))
    .toBeInTheDocument();
  expect(screen.getByText("The agent is calling query.")).toBeInTheDocument();
  expect(screen.getByText("Latest live ADLS answer")).toBeInTheDocument();
  expect(
    screen.getByText("Both live paths returned the same governed answer."),
  ).toBeInTheDocument();
});

test("labels a saved live MCP discovery check without presenting it as live", async () => {
  const savedMcpOverview = structuredClone(overview);
  savedMcpOverview.data_pipeline.strategy_mcp_trace = {
    mode: "live",
    project: "Strategy Showcase",
    model: "Heat and Hot Water Review Model",
    notice:
      "Live MCP result captured for the public page; it is not queried again for this visitor.",
    queried_at: "2026-12-07T16:20:19Z",
    source_snapshot_end: "2026-11-19T00:00:00",
    response_id: "resp-test",
    response_model: "gpt-5.4-nano",
    trace: [
      {
        tool: "get_projects",
        purpose: "Find accessible projects.",
        request: {},
        response_preview: "Strategy Showcase",
      },
    ],
  };
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(savedMcpOverview), { status: 200 }),
  );

  render(<App />);

  expect(
    await screen.findByText("Show the verified Strategy MCP query"),
  ).toBeInTheDocument();
  await userEvent.click(
    screen.getByText("Show the verified Strategy MCP query"),
  );
  expect(
    screen.getByText(
      "Live MCP result captured — not queried again for this visitor.",
    ),
  ).toBeInTheDocument();
});

test("shows measured router attribution, tools, tokens, and savings", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      new Response(JSON.stringify(overview), { status: 200 }),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify(liveReview), { status: 200 }),
    );

  render(<App />);
  await screen.findByRole("heading", {
    name: "Turn heat and hot-water complaints into clear next actions.",
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Queue a person-reviewed plan" }),
  );

  expect(
    await screen.findByText("Provider-reported usage"),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "What this alert shows" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByText("## What this alert shows"),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("complaint_count")).not.toBeInTheDocument();
  expect(screen.getAllByText("complaint count")).not.toHaveLength(0);
  expect(document.querySelector(".formatted-plan ol li")).toHaveTextContent(
    "Open the source record",
  );
  expect(screen.getByText("gpt-5.4-nano")).toBeInTheDocument();
  expect(screen.getAllByText("$0.00162")).not.toHaveLength(0);
  expect(screen.getByText(/72\.4%/)).toBeInTheDocument();
  await userEvent.click(screen.getByText("Technical request details"));
  expect(screen.getByText("strategy_mosaic")).toBeInTheDocument();
  expect(screen.getByText(/strategy_tools · failed/)).toBeInTheDocument();
});

test("does not queue a plan when no building crosses either threshold", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(overview), { status: 200 }),
  );

  render(<App />);
  const complaintInput = await screen.findByRole("spinbutton", {
    name: "Complaint count X",
  });
  const violationInput = screen.getByRole("spinbutton", {
    name: "Possible violation count Y",
  });
  await userEvent.clear(complaintInput);
  await userEvent.type(complaintInput, "20");
  await userEvent.clear(violationInput);
  await userEvent.type(violationInput, "10");

  expect(
    screen.getByRole("button", { name: "Queue a person-reviewed plan" }),
  ).toBeDisabled();
  expect(
    screen.getByText(/No selected building crosses the current thresholds/),
  ).toBeInTheDocument();
});
