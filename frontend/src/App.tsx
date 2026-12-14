import { useEffect, useMemo, useState, type CSSProperties } from "react";
import DataPathLab from "./DataPathLab";
import { getOverview, runReview } from "./api";
import { getBrowserSessionId } from "./session";
import { siteShell } from "./generated/site-shell";
import {
  DefinedText,
  FormattedAssistantPlan,
  GlossarySection,
  GlossaryTip,
} from "./language";
import type {
  DataPipeline,
  Overview,
  AlertThresholds,
  AssistantPreferences,
  AssistantTelemetry,
  PipelineKpi,
  PipelineStep,
  ReviewItem,
  ReviewRun,
} from "./types";
import "./styles.css";

const stateLabels: Record<ReviewItem["state"], string> = {
  new: "Open item",
  carried_forward: "Still open",
  needs_verification: "Needs verification",
};

const pipelineStateLabels: Record<PipelineStep["status"], string> = {
  ready: "Working",
  configured: "Connected",
  blocked: "Blocked",
  snapshot: "Saved snapshot",
  not_configured: "Not connected yet",
  needs_action: "Staff action needed",
};

function formatDate(value: string): string {
  const dateValue = value.includes("T")
    ? /Z$|[+-]\d{2}:\d{2}$/.test(value)
      ? value
      : `${value}Z`
    : `${value}T00:00:00Z`;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(dateValue));
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(value));
}

function KpiCard({ kpi }: { kpi: PipelineKpi }) {
  const term = kpi.id.includes("violation")
    ? "candidateViolation"
    : kpi.id.includes("complaint")
      ? "complaint"
      : kpi.id.includes("problem")
        ? "problemRow"
        : kpi.id.includes("311")
          ? "request311"
          : null;
  const plainLanguage: Partial<
    Record<
      PipelineKpi["id"],
      { label: string; definition: string; why: string }
    >
  > = {
    "unresolved-complaints": {
      label: "Heat or hot-water complaints still open",
      definition:
        "Separate complaint IDs that the saved source marks open. The live source may have changed since that saved copy.",
      why: "Shows the complaint queue that a supervisor should check now.",
    },
    "unresolved-candidate-violations": {
      label: "Possible violations still open (candidate records)",
      definition:
        "Separate possible violation records that the saved source marks open. A person must confirm the heat or hot-water classification.",
      why: "Shows possible violation records that still need a person to verify them.",
    },
    "distinct-complaints": {
      label: "Separate heat or hot-water complaints",
      definition:
        "One count for each complaint ID. Several problem rows can belong to one complaint.",
      why: "Keeps one complaint from being counted once for every detail row.",
    },
    "candidate-violations": {
      label: "Possible violation records (candidate)",
      definition:
        "Separate records found by a heat or hot-water word match. They are flagged for review, not confirmed violations.",
      why: "Gives staff a useful review lead without calling it a final violation.",
    },
    "buildings-with-candidate-violations": {
      label: "Buildings with a possible violation to review",
      definition:
        "Buildings with at least one possible violation record in the saved source window. A person must still verify it.",
      why: "Narrows the review set to buildings with a complaint and a flagged violation record.",
    },
    "supporting-311-requests": {
      label: "Related 311 requests (extra context)",
      definition:
        "Heat or hot-water requests sent through NYC 311 in the saved window. These give context only.",
      why: "Shows when a request was made without proving that the heat problem was fixed.",
    },
  };
  const plain = plainLanguage[kpi.id];
  return (
    <article className="kpi-card">
      <span className="kpi-card__label">
        {plain?.label ?? kpi.label}
        {term && <GlossaryTip term={term} />}
      </span>
      <span className="kpi-card__source">
        {kpi.source === "strategy-mosaic-mcp"
          ? "Live MCP total"
          : "Saved snapshot"}
      </span>
      <strong>{kpi.value.toLocaleString("en-US")}</strong>
      <span className="kpi-card__unit">{kpi.unit}</span>
      <p>{plain?.why ?? kpi.why_it_matters}</p>
      <details>
        <summary>How Strategy counts this</summary>
        <p>{plain?.definition ?? kpi.definition}</p>
        <code>{kpi.strategy_object}</code>
      </details>
    </article>
  );
}

function metricValue(pipeline: DataPipeline, id: string): number {
  return pipeline.kpis.find((item) => item.id === id)?.value ?? 0;
}

function barStyle(value: number, max: number): CSSProperties {
  return {
    "--bar-size": `${max > 0 ? (value / max) * 100 : 0}%`,
  } as CSSProperties;
}

function ChartBars({
  rows,
  firstLabel,
  secondLabel,
  kind,
}: {
  rows: Array<{ label: string; first: number; second: number }>;
  firstLabel: string;
  secondLabel: string;
  kind: "volume" | "open";
}) {
  const max = Math.max(...rows.flatMap((row) => [row.first, row.second]), 1);
  return (
    <div className={`chart-bars chart-bars--${kind}`}>
      {rows.map((row) => (
        <div className="chart-bars__row" key={row.label}>
          <strong>{row.label}</strong>
          <div className="chart-bars__tracks">
            <div className="chart-bar">
              <span
                className="chart-bar__fill chart-bar__fill--first"
                style={barStyle(row.first, max)}
              />
              <span>
                <b>{row.first.toLocaleString("en-US")}</b> {firstLabel}
              </span>
            </div>
            <div className="chart-bar">
              <span
                className="chart-bar__fill chart-bar__fill--second"
                style={barStyle(row.second, max)}
              />
              <span>
                <b>{row.second.toLocaleString("en-US")}</b> {secondLabel}
              </span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function StrategyVisualizations({
  pipeline,
  overview,
}: {
  pipeline: DataPipeline;
  overview: Overview;
}) {
  const usesLiveMcp = pipeline.strategy_source === "strategy-mosaic-mcp";
  const boroughVolumes = pipeline.borough_metrics.map((item) => ({
    label: item.borough,
    first: item.distinct_complaints,
    second: item.candidate_violations,
  }));
  const boroughOpen = pipeline.borough_metrics.map((item) => ({
    label: item.borough,
    first: item.unresolved_complaints,
    second: item.unresolved_candidate_violations,
  }));
  const recordRows = [
    {
      label: "Separate complaints",
      value: metricValue(pipeline, "distinct-complaints"),
    },
    {
      label: "Possible violation records",
      value: metricValue(pipeline, "candidate-violations"),
    },
    {
      label: "Related 311 requests",
      value: metricValue(pipeline, "supporting-311-requests"),
    },
  ];
  const recordMax = Math.max(...recordRows.map((row) => row.value), 1);
  const practicePoints = [...overview.scenarios].sort((a, b) =>
    a.simulated_review_date.localeCompare(b.simulated_review_date),
  );
  const practiceMax = Math.max(
    ...practicePoints.flatMap((point) => {
      const window = point.window_counts.find(
        (item) => item.window_days === 14,
      );
      return [window?.complaints ?? 0, window?.candidate_violations ?? 0];
    }),
    1,
  );

  return (
    <section className="visualizations" aria-labelledby="visualizations-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Four clear views</p>
          <h2 id="visualizations-title">Where the work is concentrated</h2>
          <p className="section-copy">
            {usesLiveMcp
              ? "Borough complaint and candidate-violation totals come from the latest live Strategy MCP query. Open-work and 311 counts use the saved governed snapshot."
              : "Three views use the latest saved Strategy counts."}{" "}
            The last view is a made-up Practice trend{" "}
            <GlossaryTip term="syntheticBuilding" />.
          </p>
        </div>
        <span className="connection-badge">
          {usesLiveMcp ? "Live MCP borough totals" : "Saved Strategy data"}
        </span>
      </div>
      <div className="visualization-grid">
        <figure className="visual-card">
          <figcaption>
            <strong>Complaints and possible violations by borough</strong>
            <GlossaryTip term="borough" />
            <span>
              {usesLiveMcp ? "Live MCP query of " : "Saved "}
              separate records in the Strategy source window. A possible
              violation is still a{" "}
              <span className="inline-term">
                candidate violation <GlossaryTip term="candidateViolation" />
              </span>
              .
            </span>
          </figcaption>
          <ChartBars
            rows={boroughVolumes}
            firstLabel="complaints"
            secondLabel="candidate violations"
            kind="volume"
          />
        </figure>
        <figure className="visual-card">
          <figcaption>
            <strong>Open work by borough</strong>
            <GlossaryTip term="borough" />
            <span>
              Saved snapshot records still marked unresolved. The MCP model does
              not expose a governed open-work metric yet.
            </span>
          </figcaption>
          <ChartBars
            rows={boroughOpen}
            firstLabel="open complaints"
            secondLabel="open candidate violations"
            kind="open"
          />
        </figure>
        <figure className="visual-card visual-card--records">
          <figcaption>
            <strong>Different record types, shown separately</strong>
            <span>
              {usesLiveMcp
                ? "The first two counts are live MCP totals. The 311 count is saved snapshot context."
                : "Each count comes from a different saved Strategy record type."}{" "}
              Do not add them together.
            </span>
          </figcaption>
          <div className="record-chart">
            {recordRows.map((row) => (
              <div key={row.label}>
                <span>{row.label}</span>
                <b style={barStyle(row.value, recordMax)} />
                <strong>{row.value.toLocaleString("en-US")}</strong>
              </div>
            ))}
          </div>
        </figure>
        <figure className="visual-card visual-card--trend">
          <figcaption>
            <strong>Practice counts over two saved checkpoints</strong>
            <span>
              Synthetic 14-day building counts. This is not a live Strategy time
              series.
            </span>
          </figcaption>
          <div className="trend-chart">
            {practicePoints.map((point) => {
              const window = point.window_counts.find(
                (item) => item.window_days === 14,
              );
              return (
                <div className="trend-point" key={point.id}>
                  <span>{formatDate(point.simulated_review_date)}</span>
                  <div>
                    <i
                      className="trend-bar trend-bar--complaints"
                      style={barStyle(window?.complaints ?? 0, practiceMax)}
                    />
                    <b>{window?.complaints ?? 0}</b>
                  </div>
                  <div>
                    <i
                      className="trend-bar trend-bar--violations"
                      style={barStyle(
                        window?.candidate_violations ?? 0,
                        practiceMax,
                      )}
                    />
                    <b>{window?.candidate_violations ?? 0}</b>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="chart-legend">
            <span className="chart-legend--complaints">Complaints</span>
            <span className="chart-legend--violations">
              Candidate violations
            </span>
          </div>
        </figure>
      </div>
      <p className="chart-help">
        The MCP model exposes dates, but this public demo keeps event-date
        trends in Practice until those queries have an approved metric and a
        repeatable refresh job.
      </p>
    </section>
  );
}

function OpenWorkDashboard({ pipeline }: { pipeline: DataPipeline }) {
  const openKpis = pipeline.kpis.filter((kpi) =>
    [
      "unresolved-complaints",
      "unresolved-candidate-violations",
      "buildings-with-candidate-violations",
    ].includes(kpi.id),
  );
  const contextKpis = pipeline.kpis.filter(
    (kpi) => !openKpis.some((openKpi) => openKpi.id === kpi.id),
  );

  return (
    <section className="open-work" aria-labelledby="open-work-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Today&apos;s supervisor view</p>
          <h2 id="open-work-title">
            How much heat and hot-water work is still open?
          </h2>
          <p className="section-copy">
            Borough totals were checked through Strategy MCP on{" "}
            <strong>
              {pipeline.strategy_mcp_trace?.queried_at
                ? formatDateTime(pipeline.strategy_mcp_trace.queried_at)
                : formatDate(pipeline.strategy_as_of)}
            </strong>
            . The model source snapshot ends{" "}
            <strong>{formatDate(pipeline.strategy_as_of)}</strong>. Open-work
            counts remain saved snapshot metrics. HPD Assistant does not
            recalculate them. <GlossaryTip term="governedSnapshot" />
          </p>
        </div>
        <span className="connection-badge">
          {pipeline.strategy_source === "strategy-mosaic-mcp"
            ? "Live MCP verified"
            : "Latest Strategy snapshot"}
        </span>
      </div>

      <div className="open-work__explain">
        <div className="open-work__message">
          <strong>Start with these two queues.</strong>
          <span>
            An <b>unresolved complaint</b> <GlossaryTip term="complaint" /> is a
            separate complaint that the saved record still marks open. A{" "}
            <b>candidate violation</b> <GlossaryTip term="candidateViolation" />{" "}
            is a possible violation that a person must confirm.
          </span>
        </div>
        <div className="open-work__assistant">
          <strong>What HPD Assistant adds</strong>
          <span>
            It reads the selected{" "}
            <span className="inline-term">
              building records <GlossaryTip term="record" />
            </span>
            , these approved counts <GlossaryTip term="kpi" />, and current HPD
            guidance. Then it suggests what to check next.
          </span>
        </div>
      </div>

      <p className="strategy-source-status">
        <strong>Where the numbers come from:</strong>{" "}
        {pipeline.strategy_source === "strategy-mosaic-mcp"
          ? "A signed-in operator queried the live Strategy MCP server for the borough totals. The public page caches that verified result instead of making a per-visitor OAuth call. Open counts and 311 context still come from the governed snapshot."
          : pipeline.manifest_source === "bundled-snapshot"
            ? pipeline.manifest_notice
            : pipeline.strategy_source === "strategy-mosaic-mcp-mock"
              ? "Strategy MCP demo mode. These numbers come from the latest governed Strategy export, wrapped in a clearly labeled mock MCP response."
              : "Strategy Mosaic is the source of truth. This page uses its latest governed export."}
      </p>

      {pipeline.strategy_mcp_notice && (
        <p className="strategy-source-status strategy-source-status--mcp">
          <strong>Live MCP check:</strong> {pipeline.strategy_mcp_notice}
        </p>
      )}

      {pipeline.strategy_mcp_trace && (
        <details className="mcp-trace">
          <summary>
            {pipeline.strategy_mcp_trace.mode === "live"
              ? "Show the verified Strategy MCP query"
              : "Show the simulated Strategy tool conversation"}
          </summary>
          <div className="mcp-trace__notice">
            <strong>
              {pipeline.strategy_mcp_trace.mode === "live"
                ? "Live MCP result captured — not queried again for this visitor."
                : "Demo response — not a live outside tool call."}
            </strong>
            <span>{pipeline.strategy_mcp_trace.notice}</span>
            <GlossaryTip term="mcp" />
          </div>
          <dl className="mcp-trace__meta">
            <div>
              <dt>Project</dt>
              <dd>{pipeline.strategy_mcp_trace.project}</dd>
            </div>
            <div>
              <dt>Model</dt>
              <dd>{pipeline.strategy_mcp_trace.model}</dd>
            </div>
            {pipeline.strategy_mcp_trace.queried_at && (
              <div>
                <dt>Queried at</dt>
                <dd>
                  {formatDateTime(pipeline.strategy_mcp_trace.queried_at)}
                </dd>
              </div>
            )}
            {pipeline.strategy_mcp_trace.source_snapshot_end && (
              <div>
                <dt>Source snapshot end</dt>
                <dd>
                  {formatDate(pipeline.strategy_mcp_trace.source_snapshot_end)}
                </dd>
              </div>
            )}
          </dl>
          <ol className="mcp-trace__steps">
            {pipeline.strategy_mcp_trace.trace.map((step, index) => (
              <li key={step.tool}>
                <span>{index + 1}</span>
                <div>
                  <strong>{step.tool}</strong>
                  <p>{step.purpose}</p>
                  <details>
                    <summary>Request and expected response</summary>
                    <pre>{JSON.stringify(step.request, null, 2)}</pre>
                    <p className="mcp-trace__response">
                      {step.response_preview}
                    </p>
                  </details>
                </div>
              </li>
            ))}
          </ol>
        </details>
      )}

      <div className="kpi-grid open-work__kpis">
        {openKpis.map((kpi) => (
          <KpiCard key={kpi.id} kpi={kpi} />
        ))}
      </div>

      <div className="borough-breakdown">
        <div>
          <p className="eyebrow">Open work by borough</p>
          <h3>Compare total records with records still marked open.</h3>
          <p>
            The first two columns show all separate records in the saved window.
            The last two show records still marked open in that saved copy.{" "}
            <GlossaryTip term="open" />
          </p>
        </div>
        <div className="borough-table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Borough</th>
                <th scope="col">
                  Separate complaints <GlossaryTip term="complaint" />
                </th>
                <th scope="col">
                  Possible violations <GlossaryTip term="candidateViolation" />
                </th>
                <th scope="col">Complaints still open</th>
                <th scope="col">Possible violations still open</th>
              </tr>
            </thead>
            <tbody>
              {pipeline.borough_metrics.map((metric) => (
                <tr key={metric.borough}>
                  <th scope="row">{metric.borough}</th>
                  <td>{metric.distinct_complaints.toLocaleString("en-US")}</td>
                  <td>{metric.candidate_violations.toLocaleString("en-US")}</td>
                  <td>
                    {metric.unresolved_complaints.toLocaleString("en-US")}
                  </td>
                  <td>
                    {metric.unresolved_candidate_violations.toLocaleString(
                      "en-US",
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <details className="metric-library">
        <summary>See the rest of the approved count definitions</summary>
        <p>
          KPI means key count. <GlossaryTip term="kpi" />
        </p>
        <div className="kpi-grid">
          {contextKpis.map((kpi) => (
            <KpiCard key={kpi.id} kpi={kpi} />
          ))}
        </div>
      </details>

      <details className="strategy-source-note">
        <summary>Where these numbers come from</summary>
        <p>
          Strategy Mosaic owns the approved count names, rules, dates, and
          relationships. Borough complaint and candidate-violation totals come
          from a verified live MCP query. Open-work counts and 311 context stay
          on the governed saved export <GlossaryTip term="governedSnapshot" />.
          The public page caches the MCP result because each anonymous visitor
          cannot complete per-user Strategy authorization.
        </p>
        <p>
          Current connection:{" "}
          <code>
            {pipeline.strategy_source === "strategy-mosaic-mcp"
              ? "Strategy Mosaic MCP + governed saved metrics"
              : "Strategy Mosaic governed snapshot"}
          </code>
          . MCP status: <code>{pipeline.strategy_mcp_status}</code>.
        </p>
      </details>
    </section>
  );
}

function ProcessFlow({ pipeline }: { pipeline: DataPipeline }) {
  return (
    <section
      className="process-flow"
      id="how-it-works"
      aria-labelledby="process-title"
    >
      <div className="section-heading process-heading">
        <div>
          <p className="eyebrow">From report to follow-up</p>
          <h2 id="process-title">
            How a complaint becomes a clear review list
          </h2>
          <p className="section-copy">
            NYC public records are counted in Strategy Mosaic. The demo
            assistant can explain those governed facts, but it cannot change the
            numbers or decide an enforcement action.{" "}
            <GlossaryTip term="governedSnapshot" />
          </p>
        </div>
        <div className="architecture-label">
          <span>Number definitions</span>
          <strong>Strategy Mosaic</strong>
          <small>One shared meaning across the dashboard and the app</small>
        </div>
      </div>

      <ol className="process-steps">
        {pipeline.steps.map((step) => (
          <li key={step.id}>
            <div className="process-card__top">
              <span className="process-number">{step.order}</span>
              <span className={`process-state process-state--${step.status}`}>
                {pipelineStateLabels[step.status]}
              </span>
            </div>
            <h3>{step.title}</h3>
            <p>
              <DefinedText
                text={
                  step.id === "briefing"
                    ? "Use approved facts and official guidance to draft a plan for staff review."
                    : step.detail
                }
              />
            </p>
            <div className="process-owner">
              <span>
                {step.id === "briefing" ? "HPD Assistant" : step.owner}
              </span>
              <code>{step.artifact}</code>
            </div>
          </li>
        ))}
      </ol>

      <div className="pipeline-route" aria-label="Data route">
        <span>NYC public records</span>
        <b aria-hidden="true">→</b>
        <span>Azure storage</span>
        <b aria-hidden="true">→</b>
        <span>Strategy Mosaic</span>
        <b aria-hidden="true">→</b>
        <span>HPD Assistant plan</span>
        <b aria-hidden="true">→</b>
        <span>HPD staff review</span>
      </div>
    </section>
  );
}

function DemoStory() {
  return (
    <section className="demo-story" aria-labelledby="demo-story-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Microsoft AI + Strategy</p>
          <h2 id="demo-story-title">
            The right answer starts with the right facts
          </h2>
          <p className="section-copy">
            Strategy keeps the numbers consistent. HPD Assistant explains the
            evidence. Housing teams receive a building-level plan they can
            verify and own.
          </p>
        </div>
      </div>
      <ol className="story-steps">
        <li>
          <span className="story-step-number">1</span>
          <p className="eyebrow">Define in Strategy</p>
          <h3>Everyone uses one metric meaning</h3>
          <p>
            Mosaic shows where the data came from and exactly how complaints,
            possible violations, buildings, and dates are counted.{" "}
            <GlossaryTip term="candidateViolation" />
          </p>
        </li>
        <li>
          <span className="story-step-number">2</span>
          <p className="eyebrow">Explain with HPD Assistant</p>
          <h3>AI reads the governed facts and guidance</h3>
          <p>
            The assistant identifies what is known, what is missing, and what a
            staff member should check next.
          </p>
        </li>
        <li>
          <span className="story-step-number">3</span>
          <p className="eyebrow">Route to an owner</p>
          <h3>Each building gets a practical follow-up plan</h3>
          <p>
            Borough owners can work smaller neighborhood areas when the volume
            is too large for one queue.
          </p>
        </li>
      </ol>
    </section>
  );
}

function AlertPreview({
  currentScenario,
  selectedArea,
  thresholds,
}: {
  currentScenario: Overview["scenarios"][number];
  selectedArea: string;
  thresholds: AlertThresholds;
}) {
  const buildings = currentScenario.buildings.filter(
    (building) =>
      selectedArea === "all" || building.service_area === selectedArea,
  );
  const evaluated = buildings.map((building) => {
    const counts = building.window_counts.find(
      (item) => item.window_days === thresholds.window_days,
    );
    const complaintMatch =
      (counts?.complaints ?? 0) >= thresholds.complaint_count;
    const violationMatch =
      (counts?.candidate_violations ?? 0) >= thresholds.violation_count;
    return {
      building,
      counts,
      alerted: complaintMatch || violationMatch,
      complaintMatch,
      violationMatch,
    };
  });
  const alerted = evaluated.filter((item) => item.alerted).length;

  return (
    <section className="alert-preview" aria-labelledby="alert-preview-title">
      <div className="alert-preview__summary">
        <div>
          <p className="eyebrow">Alert preview</p>
          <h3 id="alert-preview-title">
            {alerted} of {evaluated.length} example buildings cross a threshold
            <GlossaryTip term="syntheticBuilding" />
          </h3>
        </div>
        <span className={alerted ? "alert-state is-alerted" : "alert-state"}>
          {alerted ? "Plan queue ready" : "No alert"}
        </span>
      </div>
      <p>
        Reaching <b>either</b> count queues a plan for the selected{" "}
        {thresholds.window_days}-day window. A person must review it. The alert
        is not an enforcement decision. <GlossaryTip term="threshold" />
      </p>
      <ul className="alert-building-list">
        {evaluated.map((entry) => (
          <li key={entry.building.building_id}>
            <div>
              <strong>{entry.building.label}</strong>
              <span>{entry.building.service_area}</span>
            </div>
            <span>
              {entry.counts?.complaints ?? 0} complaints ·{" "}
              {entry.counts?.candidate_violations ?? 0} possible violations{" "}
              <GlossaryTip term="candidateViolation" />
            </span>
            <b
              className={
                entry.alerted
                  ? "alert-building-state is-alerted"
                  : "alert-building-state"
              }
            >
              {entry.alerted
                ? entry.complaintMatch && entry.violationMatch
                  ? "Both thresholds"
                  : entry.complaintMatch
                    ? "Complaint alert"
                    : "Violation alert"
                : "Below both thresholds"}
            </b>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TelemetryPanel({
  telemetry,
  pricingSource,
}: {
  telemetry: AssistantTelemetry;
  pricingSource: string;
}) {
  const cost = telemetry.cost;
  const usageValue = (value: number | null) =>
    value === null ? "Unavailable" : value.toLocaleString("en-US");
  const money = (value: number | null) =>
    value === null
      ? "Unavailable"
      : value === 0
        ? "$0.00"
        : `$${value < 0.01 ? value.toFixed(5) : value.toFixed(3)}`;
  const responseLabel =
    (telemetry.model_attribution === "provider" ||
      telemetry.model_attribution === "configured") &&
    telemetry.response_model
      ? telemetry.response_model
      : telemetry.model_attribution === "practice"
        ? "No model call in Practice"
        : "Attribution unavailable";

  return (
    <section className="telemetry-panel" aria-labelledby="telemetry-title">
      <div className="telemetry-panel__heading">
        <div>
          <p className="eyebrow">Request facts</p>
          <h3 id="telemetry-title">
            Model, cost, text tokens, and tools <GlossaryTip term="token" />
          </h3>
        </div>
        <span className="telemetry-source">
          {telemetry.usage.source === "provider"
            ? "Provider-reported usage"
            : "Practice - no provider usage"}
        </span>
      </div>
      <dl className="telemetry-grid">
        <div>
          <dt>Requested mode</dt>
          <dd>
            {telemetry.model_mode === "router"
              ? "Foundry Model Router"
              : "Fixed deployed model"}
            <GlossaryTip
              term={
                telemetry.model_mode === "router" ? "modelRouter" : "fixedModel"
              }
            />
          </dd>
        </div>
        <div>
          <dt>Model that answered</dt>
          <dd>{responseLabel}</dd>
        </div>
        <div>
          <dt>
            Input tokens <GlossaryTip term="token" />
          </dt>
          <dd>{usageValue(telemetry.usage.input_tokens)}</dd>
        </div>
        <div>
          <dt>
            Reused input <GlossaryTip term="token" />
          </dt>
          <dd>{usageValue(telemetry.usage.cached_input_tokens)}</dd>
        </div>
        <div>
          <dt>
            Output tokens <GlossaryTip term="token" />
          </dt>
          <dd>{usageValue(telemetry.usage.output_tokens)}</dd>
        </div>
        <div>
          <dt>Reasoning in output</dt>
          <dd>{usageValue(telemetry.usage.reasoning_tokens)}</dd>
        </div>
        <div>
          <dt>
            Outside tool calls <GlossaryTip term="toolCall" />
          </dt>
          <dd>{telemetry.tool_call_count}</dd>
        </div>
        <div>
          <dt>Estimated request cost</dt>
          <dd>{money(cost.estimated_cost_usd)}</dd>
        </div>
      </dl>
      {cost.status === "estimated" && (
        <div className="cost-comparison">
          <div>
            <span>Always use the fixed model</span>
            <strong>{money(cost.fixed_baseline_usd)}</strong>
          </div>
          <div>
            <span>
              HPD Assistant model router <GlossaryTip term="modelRouter" />
            </span>
            <strong>{money(cost.estimated_cost_usd)}</strong>
          </div>
          <div className="cost-comparison__savings">
            <span>Router savings</span>
            <strong>
              {money(cost.savings_usd)} ·{" "}
              {(cost.savings_percent ?? 0).toFixed(1)}%
            </strong>
          </div>
        </div>
      )}
      <p className="telemetry-note">{cost.note}</p>
      <details>
        <summary>Technical request details</summary>
        <dl>
          <div>
            <dt>Requested model</dt>
            <dd>
              <code>{telemetry.requested_model}</code>
            </dd>
          </div>
          <div>
            <dt>Response ID</dt>
            <dd>
              <code>{telemetry.response_id ?? "Unavailable"}</code>
            </dd>
          </div>
        </dl>
        <p>
          Model and token values come from the provider. The cost is an
          estimate, not an invoice.{" "}
          <a href={pricingSource} target="_blank" rel="noreferrer">
            Read the configured public price source
          </a>
          .
        </p>
        <h4>
          Outside tool calls <GlossaryTip term="toolCall" />
        </h4>
        {telemetry.tool_calls.length ? (
          <ul className="tool-call-list">
            {telemetry.tool_calls.map((call, index) => (
              <li key={`${call.name}-${index}`}>
                <strong>{call.name}</strong>
                <span>
                  {call.kind === "mcp" ? "MCP outside tool" : call.kind}{" "}
                  {call.kind === "mcp" && <GlossaryTip term="mcp" />} ·{" "}
                  {call.server_label ?? "No server label"} · {call.status}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p>No provider tool calls were reported for this response.</p>
        )}
      </details>
    </section>
  );
}

function ReviewCard({ item }: { item: ReviewItem }) {
  return (
    <article className="review-card">
      <div className="review-card__top">
        <div>
          <p className="eyebrow">
            {item.service_area} · Made-up practice record{" "}
            <GlossaryTip term="syntheticBuilding" />
          </p>
          <h3>{item.building_label}</h3>
        </div>
        <span className={`state state--${item.state}`}>
          {stateLabels[item.state]}
        </span>
      </div>
      <p className="lead-copy">
        <DefinedText text={item.trigger} />
      </p>
      <dl className="facts">
        {item.observed_facts.map((fact) => (
          <div key={fact}>
            <dt>What the record shows</dt>
            <dd>
              <DefinedText text={fact} />
            </dd>
          </div>
        ))}
      </dl>
      {item.unknowns.length > 0 && (
        <div className="unknowns">
          <strong>What still needs checking</strong>
          <ul>
            {item.unknowns.map((unknown) => (
              <li key={unknown}>
                <DefinedText text={unknown} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="follow-up">
        <strong>Suggested follow-up:</strong>{" "}
        <DefinedText text={item.suggested_follow_up} />
      </p>
      <div className="assignment">
        <strong>Responsible team</strong>
        <span>{item.owner_team}</span>
      </div>
      <ol className="action-list">
        {item.action_plan.map((action) => (
          <li key={action}>
            <DefinedText text={action} />
          </li>
        ))}
      </ol>
      <p className="decision-note">
        A staff member must verify the source and choose the next official
        action.
      </p>
      <div className="citations">
        {item.citations.map((citation) => (
          <a
            href={citation.url}
            key={`${citation.scope}-${citation.title}`}
            target="_blank"
            rel="noreferrer"
          >
            {citation.scope === "data"
              ? "View source record"
              : "Read official guidance"}
            <span className="sr-only">: {citation.title}</span>
          </a>
        ))}
      </div>
    </article>
  );
}

function Results({
  run,
  selectedArea,
  pricingSource,
}: {
  run: ReviewRun;
  selectedArea: string;
  pricingSource: string;
}) {
  const counts = useMemo(
    () => ({
      new: run.items.filter((item) => item.state === "new").length,
      carried: run.items.filter((item) => item.state === "carried_forward")
        .length,
      verify: run.items.filter((item) => item.state === "needs_verification")
        .length,
    }),
    [run.items],
  );
  const ownerGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        serviceArea: string;
        ownerTeam: string;
        items: ReviewItem[];
      }
    >();
    for (const item of run.items) {
      const key = `${item.service_area}:${item.owner_team}`;
      const group = groups.get(key) ?? {
        serviceArea: item.service_area,
        ownerTeam: item.owner_team,
        items: [],
      };
      group.items.push(item);
      groups.set(key, group);
    }
    return [...groups.values()];
  }, [run.items]);

  return (
    <section className="results" aria-labelledby="results-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">HPD Assistant result</p>
          <h2 id="results-title">
            Next steps for{" "}
            {selectedArea === "all" ? "all practice areas" : selectedArea}
          </h2>
          <p>
            The alert rule selected{" "}
            <strong>{run.alerted_building_count}</strong> practice{" "}
            {run.strategy_count === 1 ? "building" : "buildings"}. HPD Assistant
            prepared <strong>{run.alerted_building_count}</strong>{" "}
            {run.alerted_building_count === 1 ? "record" : "records"} for staff
            to verify. <GlossaryTip term="syntheticBuilding" />
          </p>
        </div>
        <div className="result-summary" aria-label="Follow-up list summary">
          <span>{counts.new} new</span>
          <span>{counts.carried} still open</span>
          <span>{counts.verify} to verify</span>
        </div>
      </div>

      <ol className="review-steps">
        {run.steps.map((step) => (
          <li key={step}>
            <span aria-hidden="true">✓</span>
            <DefinedText text={step} />
          </li>
        ))}
      </ol>

      {run.briefing && (
        <section className="briefing-card" aria-labelledby="briefing-title">
          <div>
            <p className="eyebrow">
              {run.briefing.mode === "practice"
                ? "HPD Assistant practice plan"
                : "HPD Assistant live plan"}
            </p>
            <h2 id="briefing-title">
              What HPD Assistant recommends checking next
            </h2>
            <p className="briefing-provider">{run.briefing.provider}</p>
          </div>
          <div className="briefing-text">
            <FormattedAssistantPlan text={run.briefing.text} />
          </div>
          <div className="citations">
            {run.briefing.citations.map((citation) => (
              <a
                href={citation.url}
                key={citation.url}
                target="_blank"
                rel="noreferrer"
              >
                {citation.scope === "data"
                  ? "Open practice record"
                  : citation.title}
              </a>
            ))}
          </div>
          <TelemetryPanel
            telemetry={run.briefing.telemetry}
            pricingSource={pricingSource}
          />
        </section>
      )}

      <section className="owner-plan" aria-labelledby="owner-plan-title">
        <div className="owner-plan__heading">
          <p className="eyebrow">Owner-ready worklist</p>
          <h2 id="owner-plan-title">Action plan by service area</h2>
          <p>
            Each plan names the evidence to check and the responsible role. It
            does not send an official action.
          </p>
        </div>
        <div className="owner-plan-grid">
          {ownerGroups.map((group) => (
            <article
              className="owner-plan-card"
              key={`${group.serviceArea}-${group.ownerTeam}`}
            >
              <p className="eyebrow">{group.serviceArea}</p>
              <h3>{group.ownerTeam}</h3>
              {group.items.map((item) => (
                <div className="building-plan" key={item.building_id}>
                  <strong>{item.building_label}</strong>
                  <span className={`state state--${item.state}`}>
                    {stateLabels[item.state]}
                  </span>
                  <ol>
                    {item.action_plan.map((action) => (
                      <li key={action}>
                        <DefinedText text={action} />
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </article>
          ))}
        </div>
      </section>

      <div className="review-grid">
        {run.items.map((item) => (
          <ReviewCard item={item} key={item.building_id} />
        ))}
      </div>
    </section>
  );
}

export default function App() {
  const [demoMode, setDemoMode] = useState<"review" | "data-path">("review");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [selectedScenario, setSelectedScenario] = useState("");
  const [selectedArea, setSelectedArea] = useState("all");
  const [alertThresholds, setAlertThresholds] = useState<AlertThresholds>({
    complaint_count: 3,
    violation_count: 2,
    window_days: 14,
  });
  const [preferences, setPreferences] = useState<AssistantPreferences>({
    audience: "supervisor",
    urgency: "priority",
    detail_level: "standard",
    planning_horizon_days: 14,
    model_mode: "router",
    objective: null,
  });
  const [run, setRun] = useState<ReviewRun | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">(
    document.documentElement.dataset.theme === "dark" ? "dark" : "light",
  );

  useEffect(() => {
    getOverview()
      .then((next) => {
        setOverview(next);
        setSelectedScenario(next.scenarios.at(-1)?.id ?? "");
        setPreferences((currentPreferences) => ({
          ...currentPreferences,
          model_mode: next.assistant.default_model_mode,
        }));
      })
      .catch((cause: unknown) => {
        setError(
          cause instanceof Error
            ? cause.message
            : "The demo could not load its public-record summary.",
        );
      });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  async function startReview() {
    setLoading(true);
    setError("");
    setRun(null);
    try {
      setRun(
        await runReview(
          selectedScenario,
          getBrowserSessionId(),
          selectedArea === "all" ? undefined : selectedArea,
          alertThresholds,
          preferences,
        ),
      );
    } catch (cause: unknown) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The practice follow-up list could not be prepared.",
      );
    } finally {
      setLoading(false);
    }
  }

  if (!overview) {
    return (
      <main className="loading-page">
        <div className="skeleton skeleton--title" />
        <div className="skeleton skeleton--wide" />
        <div className="skeleton-grid">
          <div className="skeleton" />
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
        {error && <p className="error">{error}</p>}
      </main>
    );
  }

  const current =
    overview.scenarios.find((scenario) => scenario.id === selectedScenario) ??
    overview.scenarios[0];
  const hasAlert = current.buildings
    .filter(
      (building) =>
        selectedArea === "all" || building.service_area === selectedArea,
    )
    .some((building) => {
      const counts = building.window_counts.find(
        (item) => item.window_days === alertThresholds.window_days,
      );
      return (
        (counts?.complaints ?? 0) >= alertThresholds.complaint_count ||
        (counts?.candidate_violations ?? 0) >= alertThresholds.violation_count
      );
    });

  return (
    <>
      <header className="site-header">
        <a className="brand" href="#top">
          <span className="brand-mark" aria-hidden="true">
            H
          </span>
          HPD Heat &amp; Hot Water
        </a>
        <nav aria-label="Main navigation">
          {siteShell.demoNavigation.map((item) => (
            <a
              className={item.href === "/docs/" ? "docs-nav-link" : undefined}
              href={item.href}
              key={item.href}
              onClick={() => {
                if (item.href.startsWith("#")) setDemoMode("review");
              }}
            >
              {item.label}
            </a>
          ))}
          <button
            type="button"
            className="theme-button"
            aria-label={`Use ${theme === "light" ? "dark" : "light"} mode`}
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
          >
            {theme === "light" ? "Dark" : "Light"}
          </button>
        </nav>
      </header>

      <main id="top">
        <nav className="demo-mode-picker" aria-label="Choose a demo experience">
          <span>Choose a demo</span>
          <button
            type="button"
            aria-pressed={demoMode === "review"}
            onClick={() => setDemoMode("review")}
          >
            <strong>Practice review</strong>
            <small>Current housing review journey</small>
          </button>
          <button
            type="button"
            aria-pressed={demoMode === "data-path"}
            onClick={() => setDemoMode("data-path")}
          >
            <strong>Data Path Lab</strong>
            <small>Compare ADLS and Strategy Mosaic</small>
          </button>
        </nav>

        {demoMode === "review" ? (
          <>
            <section className="hero">
              <p className="demo-pill">
                NYC housing response demo · Not an official city service
              </p>
              <div className="hero-grid">
                <div>
                  <h1>
                    Turn heat and hot-water complaints into clear next actions.
                  </h1>
                  <p className="hero-copy">
                    This demo shows how Housing Preservation and Development
                    staff can review complaints, check related violations, and
                    prepare a documented follow-up. Strategy defines the facts.
                    HPD Assistant explains the evidence. Housing staff verify
                    and act.
                  </p>
                  <div className="hero-actions">
                    <a className="primary-link" href="#review">
                      Try the practice review
                    </a>
                    <a className="secondary-link" href="#overview">
                      See today&apos;s open work
                    </a>
                  </div>
                </div>
                <div className="hero-note">
                  <span className="warm-icon" aria-hidden="true">
                    ●
                  </span>
                  <strong>A review aid, not an enforcement decision.</strong>
                  <span>
                    The app does not contact residents, close cases, or decide a
                    violation. A housing staff member checks the source and
                    chooses what happens next.
                  </span>
                </div>
              </div>
            </section>

            <DemoStory />

            <div id="overview">
              <OpenWorkDashboard pipeline={overview.data_pipeline} />
              <StrategyVisualizations
                pipeline={overview.data_pipeline}
                overview={overview}
              />

              <div className="strategy-callout">
                <div>
                  <p className="eyebrow">Why Strategy matters here</p>
                  <h3>One metric has one approved meaning.</h3>
                  <p>
                    One complaint can include several problem rows{" "}
                    <GlossaryTip term="problemRow" />. A possible violation can
                    appear in the same building history without being caused by
                    a complaint. Strategy keeps those record types separate so
                    staff see the right count in every screen.
                  </p>
                </div>
                <dl>
                  <div>
                    <dt>Approved count model</dt>
                    <dd>{overview.data_pipeline.strategy_model}</dd>
                  </div>
                  <div>
                    <dt>Shared dashboard</dt>
                    <dd>{overview.data_pipeline.strategy_dashboard}</dd>
                  </div>
                  <div>
                    <dt>Refresh</dt>
                    <dd>Four ADLS tables, scheduled daily</dd>
                  </div>
                </dl>
              </div>
            </div>

            <ProcessFlow pipeline={overview.data_pipeline} />

            <section
              className="review"
              id="review"
              aria-labelledby="review-title"
            >
              <div className="review-intro">
                <p className="eyebrow">Configure an alert</p>
                <h2 id="review-title">Set the thresholds and queue a plan</h2>
                <p className="section-copy">
                  A building crosses the alert when complaints <b>or</b>{" "}
                  possible violations <GlossaryTip term="candidateViolation" />{" "}
                  reach your count in the selected time window{" "}
                  <GlossaryTip term="threshold" />. HPD Assistant then prepares
                  a plan for a person to review.
                </p>
                <ol className="mini-steps">
                  <li>
                    <span>1</span> Pick a count and a 7-, 14-, or 30-day window.
                  </li>
                  <li>
                    <span>2</span> Choose how the plan should be written and
                    routed.
                  </li>
                  <li>
                    <span>3</span> A staff member verifies the plan before
                    acting.
                  </li>
                </ol>
              </div>
              <div className="scenario-area">
                <fieldset className="control-group">
                  <legend>
                    Alert threshold <GlossaryTip term="threshold" />
                  </legend>
                  <div className="control-grid control-grid--three">
                    <label className="area-field">
                      <span>Complaint count X</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={alertThresholds.complaint_count}
                        onChange={(event) => {
                          setAlertThresholds((value) => ({
                            ...value,
                            complaint_count: Math.min(
                              20,
                              Math.max(1, Number(event.target.value)),
                            ),
                          }));
                          setRun(null);
                        }}
                      />
                    </label>
                    <label className="area-field">
                      <span>Possible violation count Y</span>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={alertThresholds.violation_count}
                        onChange={(event) => {
                          setAlertThresholds((value) => ({
                            ...value,
                            violation_count: Math.min(
                              10,
                              Math.max(1, Number(event.target.value)),
                            ),
                          }));
                          setRun(null);
                        }}
                      />
                    </label>
                    <label className="area-field">
                      <span>Time window</span>
                      <select
                        value={alertThresholds.window_days}
                        onChange={(event) => {
                          setAlertThresholds((value) => ({
                            ...value,
                            window_days: Number(event.target.value) as
                              7 | 14 | 30,
                          }));
                          setRun(null);
                        }}
                      >
                        <option value={7}>7 days</option>
                        <option value={14}>14 days</option>
                        <option value={30}>30 days</option>
                      </select>
                    </label>
                  </div>
                </fieldset>
                <label className="area-field">
                  <span>Your borough or neighborhood</span>
                  <select
                    aria-label="Your borough or neighborhood"
                    value={selectedArea}
                    onChange={(event) => {
                      setSelectedArea(event.target.value);
                      setRun(null);
                    }}
                  >
                    <option value="all">All practice areas</option>
                    {overview.service_areas.map((area) => (
                      <option value={area} key={area}>
                        {area}
                      </option>
                    ))}
                  </select>
                  <small>
                    Practice queue: {current.title}. Saved source copy{" "}
                    <GlossaryTip term="governedSnapshot" />{" "}
                    {formatDate(current.source_snapshot_date)}.
                  </small>
                </label>
                <AlertPreview
                  currentScenario={current}
                  selectedArea={selectedArea}
                  thresholds={alertThresholds}
                />
                <fieldset className="control-group">
                  <legend>Plan options</legend>
                  <div className="control-grid">
                    <label className="area-field">
                      <span>Audience</span>
                      <select
                        value={preferences.audience}
                        onChange={(event) => {
                          setPreferences((value) => ({
                            ...value,
                            audience: event.target
                              .value as AssistantPreferences["audience"],
                          }));
                          setRun(null);
                        }}
                      >
                        <option value="supervisor">
                          Front-line supervisor
                        </option>
                        <option value="borough_lead">Borough lead</option>
                        <option value="operations_manager">
                          Operations manager
                        </option>
                      </select>
                    </label>
                    <label className="area-field">
                      <span>Presentation priority</span>
                      <select
                        value={preferences.urgency}
                        onChange={(event) => {
                          setPreferences((value) => ({
                            ...value,
                            urgency: event.target
                              .value as AssistantPreferences["urgency"],
                          }));
                          setRun(null);
                        }}
                      >
                        <option value="routine">Routine</option>
                        <option value="priority">Priority review</option>
                        <option value="urgent">Urgent presentation</option>
                      </select>
                    </label>
                    <label className="area-field">
                      <span>Detail level</span>
                      <select
                        value={preferences.detail_level}
                        onChange={(event) => {
                          setPreferences((value) => ({
                            ...value,
                            detail_level: event.target
                              .value as AssistantPreferences["detail_level"],
                          }));
                          setRun(null);
                        }}
                      >
                        <option value="concise">Concise</option>
                        <option value="standard">Standard</option>
                        <option value="detailed">Detailed</option>
                      </select>
                    </label>
                    <label className="area-field">
                      <span>Planning horizon</span>
                      <select
                        value={preferences.planning_horizon_days}
                        onChange={(event) => {
                          setPreferences((value) => ({
                            ...value,
                            planning_horizon_days: Number(
                              event.target.value,
                            ) as 7 | 14 | 30,
                          }));
                          setRun(null);
                        }}
                      >
                        <option value={7}>Next 7 days</option>
                        <option value={14}>Next 14 days</option>
                        <option value={30}>Next 30 days</option>
                      </select>
                    </label>
                  </div>
                  <label className="area-field">
                    <span>Optional focus (180 characters maximum)</span>
                    <input
                      type="text"
                      maxLength={180}
                      pattern="[A-Za-z0-9 ,.'()/&-]{3,180}"
                      placeholder="For example: sequence checks for the owner team"
                      value={preferences.objective ?? ""}
                      onChange={(event) => {
                        setPreferences((value) => ({
                          ...value,
                          objective: event.target.value || null,
                        }));
                        setRun(null);
                      }}
                    />
                    <small>
                      This is presentation guidance only. It cannot replace the
                      fixed rules or authorize an action.
                    </small>
                  </label>
                </fieldset>
                <fieldset className="control-group model-options">
                  <legend>
                    AI model mode <GlossaryTip term="modelRouter" />
                  </legend>
                  {overview.assistant.model_modes.map((mode) => (
                    <label className="model-option" key={mode.id}>
                      <input
                        type="radio"
                        name="model-mode"
                        value={mode.id}
                        checked={preferences.model_mode === mode.id}
                        disabled={mode.status === "not_configured"}
                        onChange={() => {
                          setPreferences((value) => ({
                            ...value,
                            model_mode: mode.id,
                          }));
                          setRun(null);
                        }}
                      />
                      <span>
                        <strong>{mode.display_name}</strong>
                        <small>{mode.description}</small>
                        <code>{mode.requested_model}</code>
                      </span>
                      <b
                        className={`model-status model-status--${mode.status}`}
                      >
                        {mode.status === "practice"
                          ? "Practice"
                          : mode.status === "configured"
                            ? "Ready"
                            : "Not configured"}
                      </b>
                    </label>
                  ))}
                </fieldset>
                <div className="assistant-explainer">
                  <strong>What HPD Assistant receives</strong>
                  <ul>
                    <li>
                      Only the made-up example buildings{" "}
                      <GlossaryTip term="syntheticBuilding" /> that crossed
                      either alert threshold <GlossaryTip term="threshold" />
                    </li>
                    <li>
                      Strategy count rules <GlossaryTip term="kpi" /> and
                      records still marked open <GlossaryTip term="open" />
                    </li>
                    <li>
                      Your bounded presentation choices and the official
                      guidance link
                    </li>
                  </ul>
                  <p>
                    The model cannot change Strategy counts or take an official
                    action. A service area <GlossaryTip term="serviceArea" /> is
                    the smaller borough or neighborhood team that receives the
                    plan.
                  </p>
                </div>
                <button
                  className="primary-button"
                  type="button"
                  onClick={startReview}
                  disabled={loading || !current || !hasAlert}
                >
                  {loading
                    ? "HPD Assistant is preparing the plan…"
                    : "Queue a person-reviewed plan"}
                </button>
                {!hasAlert && (
                  <p className="error">
                    No selected building crosses the current thresholds. Lower a
                    count or choose another time window.
                  </p>
                )}
                <p className="practice-reminder">
                  Practice only. No resident data is shown. No official action
                  is sent.
                </p>
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
              </div>
            </section>

            {loading && (
              <section className="working" aria-live="polite">
                <p className="eyebrow">Review in progress</p>
                <h2>Checking the saved practice records…</h2>
                <p>Separating facts, unknowns, and official guidance.</p>
                <div className="skeleton-grid">
                  <div className="skeleton" />
                  <div className="skeleton" />
                  <div className="skeleton" />
                </div>
              </section>
            )}

            {run && (
              <Results
                run={run}
                selectedArea={selectedArea}
                pricingSource={overview.assistant.pricing_source}
              />
            )}

            <GlossarySection />

            <section
              className="limits"
              id="limits"
              aria-labelledby="limits-title"
            >
              <div>
                <p className="eyebrow">Important limits</p>
                <h2 id="limits-title">
                  What this demo can and cannot tell you
                </h2>
              </div>
              <ul>
                {overview.source_limitations.map((limit) => (
                  <li key={limit}>
                    <DefinedText text={limit} />
                  </li>
                ))}
              </ul>
              <details>
                <summary>How Strategy and HPD Assistant work together</summary>
                <p>
                  Strategy Mosaic owns each metric definition, date, and
                  relationship. HPD Assistant reads those approved values and
                  official HPD guidance. It does not recalculate the metric from
                  raw files.
                </p>
                <p>
                  Rule version: <code>{overview.rule_version}</code>. Strategy:{" "}
                  <code>{overview.strategy_connection}</code>. Microsoft Foundry
                  connection: <code>{overview.foundry_connection}</code>.
                </p>
              </details>
              <details>
                <summary>Why every follow-up needs a person</summary>
                <p>
                  <DefinedText text={overview.rule_description} />
                </p>
                <p>
                  A recorded date, complaint count, or violation status does not
                  prove that heat or hot water was restored. Urgent HPD
                  procedures still apply.
                </p>
              </details>
              <details>
                <summary>Technical details</summary>
                <p>
                  Public NYC files are written to ADLS Gen2. Strategy imports
                  four current table folders and refreshes them on a schedule.
                  The app receives a safe process manifest and synthetic
                  practice records.
                </p>
                <p>
                  Storage account:{" "}
                  <code>{overview.data_pipeline.storage_account}</code>.
                  Container: <code>{overview.data_pipeline.container}</code>.
                  Manifest: <code>{overview.data_pipeline.manifest_path}</code>.
                </p>
              </details>
            </section>
          </>
        ) : (
          <DataPathLab />
        )}
      </main>

      <footer>
        <div>
          <strong>{siteShell.footer.title}</strong>
          <p>{siteShell.footer.description}</p>
        </div>
        <nav aria-label="Footer navigation">
          {siteShell.footer.links.map((item) => (
            <a href={item.href} key={item.label}>
              {item.label}
            </a>
          ))}
          <a href="#top">Back to top</a>
        </nav>
        <p className="colophon">
          Last updated {__BUILD_DATE__} · {__BUILD_COMMIT__} ·{" "}
          {__BUILD_MESSAGE__} · Content is current as of this date.
        </p>
      </footer>
    </>
  );
}
