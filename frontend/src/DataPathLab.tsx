import { useEffect, useState } from "react";
import { getDataPathCatalog, runDataPath } from "./api";
import { getBrowserSessionId } from "./session";
import type {
  BenchmarkTable,
  DataPathCatalog,
  DataPathQuestion,
  DataPathRaceRun,
} from "./types";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function formatBytes(value: number): string {
  if (value < 1_000_000) return `${(value / 1_000).toFixed(1)} KB`;
  return `${(value / 1_000_000).toFixed(2)} MB`;
}

function formatDuration(value: number): string {
  if (value < 1_000) return `${Math.round(value).toLocaleString("en-US")} ms`;
  return `${(value / 1_000).toFixed(1)} s`;
}

function formatCost(value: number): string {
  return `$${value.toFixed(5)}`;
}

function ResultTable({
  title,
  table,
}: {
  title: string;
  table: BenchmarkTable;
}) {
  return (
    <div className="benchmark-table">
      <strong>{title}</strong>
      <div className="benchmark-table__scroll">
        <table>
          <thead>
            <tr>
              {table.columns.map((column) => (
                <th scope="col" key={column.key}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, index) => (
              <tr
                key={`${String(row[table.columns[0]?.key ?? "row"])}-${index}`}
              >
                {table.columns.map((column) => (
                  <td key={column.key}>
                    {typeof row[column.key] === "number"
                      ? Number(row[column.key]).toLocaleString("en-US")
                      : row[column.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function QuestionSelector({
  questions,
  selected,
  onSelect,
}: {
  questions: DataPathQuestion[];
  selected: string;
  onSelect: (id: DataPathQuestion["id"]) => void;
}) {
  return (
    <fieldset className="benchmark-question-list">
      <legend>Choose a canned question</legend>
      {questions.map((question, index) => (
        <label
          className={`benchmark-question ${
            selected === question.id ? "benchmark-question--selected" : ""
          }`}
          key={question.id}
        >
          <input
            type="radio"
            name="benchmark-question"
            value={question.id}
            checked={selected === question.id}
            onChange={() => onSelect(question.id)}
          />
          <span>{index + 1}</span>
          <div>
            <strong>{question.title}</strong>
            <p>{question.question}</p>
          </div>
        </label>
      ))}
    </fieldset>
  );
}

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="benchmark-metric">
      <span>{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  );
}

export default function DataPathLab() {
  const [catalog, setCatalog] = useState<DataPathCatalog | null>(null);
  const [selectedId, setSelectedId] =
    useState<DataPathQuestion["id"]>("borough-totals");
  const [run, setRun] = useState<DataPathRaceRun | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getDataPathCatalog()
      .then((next) => {
        setCatalog(next);
        setSelectedId(next.questions[0]?.id ?? "borough-totals");
      })
      .catch((cause: unknown) => {
        setError(
          cause instanceof Error
            ? cause.message
            : "The data-path options could not be loaded.",
        );
      });
  }, []);

  if (!catalog) {
    return (
      <section className="data-path-loading" aria-live="polite">
        <p className="eyebrow">Data Path Lab</p>
        <h1>Loading the saved comparison…</h1>
        <div className="skeleton-grid">
          <div className="skeleton" />
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
    );
  }

  const question =
    catalog.questions.find((item) => item.id === selectedId) ??
    catalog.questions[0];
  if (!question) return null;

  const savedStrategy = question.strategy;
  const liveStrategy = run?.strategy;
  const direct = run?.adls ?? question.adls;
  const adlsResult = run?.adls.result ?? question.adls.result;
  const strategyResult = liveStrategy?.result ?? savedStrategy.result;
  const strategyTokensMin =
    liveStrategy?.total_tokens ?? savedStrategy.total_tokens_min;
  const strategyTokensMax =
    liveStrategy?.total_tokens ?? savedStrategy.total_tokens_max;
  const strategyAverageTokens = (strategyTokensMin + strategyTokensMax) / 2;
  const rawTokens =
    run?.adls.data_tokens_if_sent_to_model ??
    question.adls.data_tokens_if_sent_to_model;
  const strategyElapsedMin =
    liveStrategy?.elapsed_ms ?? savedStrategy.elapsed_ms_min;
  const strategyElapsedMax =
    liveStrategy?.elapsed_ms ?? savedStrategy.elapsed_ms_max;
  const strategyCostMin =
    liveStrategy?.estimated_cost_usd ?? savedStrategy.estimated_cost_usd_min;
  const strategyCostMax =
    liveStrategy?.estimated_cost_usd ?? savedStrategy.estimated_cost_usd_max;
  const strategyModel = liveStrategy?.model ?? savedStrategy.model;
  const strategyCaptured =
    liveStrategy?.executed_at ?? savedStrategy.captured_at;
  const strategyToolCount =
    liveStrategy?.tool_calls.length ?? savedStrategy.tool_call_count;
  const strategyQuery = liveStrategy?.query ?? savedStrategy.query;
  const strategyCachedTokens =
    liveStrategy?.cached_input_tokens ?? savedStrategy.cached_input_tokens;
  const tokenReduction = Math.max(0, 1 - strategyAverageTokens / rawTokens);
  const tokenRatio = Math.max(1, Math.round(rawTokens / strategyAverageTokens));

  async function startRun() {
    setLoading(true);
    setError("");
    setRun(null);
    try {
      setRun(await runDataPath(question.id, getBrowserSessionId()));
    } catch (cause: unknown) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The direct ADLS query could not finish.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="data-path-lab">
      <section className="hero benchmark-hero">
        <div className="benchmark-hero__heading">
          <div>
            <p className="demo-pill">
              Data Path Lab ·{" "}
              {run?.mode === "live-head-to-head"
                ? "Live head-to-head"
                : "Ready to run"}
            </p>
            <h1>{catalog.title}</h1>
            <p className="hero-copy">{catalog.lead}</p>
          </div>
          <div className="benchmark-snapshot">
            <span>Frozen comparison window</span>
            <strong>
              {formatDate(catalog.snapshot_start)} –{" "}
              {formatDate(catalog.snapshot_end)}
            </strong>
            <p>Both answers must describe this same saved data window.</p>
          </div>
        </div>
        <p className="benchmark-notice">{catalog.notice}</p>
      </section>

      <section className="benchmark-section" aria-labelledby="question-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Two short demonstrations</p>
            <h2 id="question-title">Ask one pinned business question</h2>
          </div>
          <p>Keep the question fixed so only the data path changes.</p>
        </div>
        <QuestionSelector
          questions={catalog.questions}
          selected={question.id}
          onSelect={(id) => {
            setSelectedId(id);
            setRun(null);
            setError("");
          }}
        />
      </section>

      <section
        className="benchmark-section benchmark-comparison"
        aria-labelledby="comparison-title"
      >
        <div className="section-heading">
          <div>
            <p className="eyebrow">
              Question {question.id === "borough-totals" ? "1" : "2"}
            </p>
            <h2 id="comparison-title">{question.question}</h2>
            <p className="section-copy">{question.purpose}</p>
          </div>
          <button
            className="primary-button"
            type="button"
            onClick={startRun}
            disabled={loading}
          >
            {loading
              ? "Running both paths…"
              : run?.mode === "live-head-to-head"
                ? "Race both paths again"
                : "Race both paths live"}
          </button>
        </div>

        <div className="benchmark-lanes">
          <article className="benchmark-lane benchmark-lane--adls">
            <span className="benchmark-lane__tag">1 · Direct code query</span>
            <h3>Read ADLS with managed identity</h3>
            <p>{question.adls.description}</p>
            <div className="benchmark-metrics">
              <Metric
                label="Time"
                value={
                  run ? formatDuration(run.adls.elapsed_ms) : "Run to measure"
                }
                detail={
                  run?.adls.mode === "saved-adls"
                    ? "Saved local result"
                    : "This file read"
                }
              />
              <Metric
                label="Source data"
                value={formatBytes(direct.source_bytes)}
                detail={`${direct.source_rows.toLocaleString("en-US")} source rows`}
              />
              <Metric
                label="AI tokens used"
                value="0"
                detail="Code returns a table"
              />
            </div>
            <p className="benchmark-path-note">
              This is often fast. The tradeoff is that application code must
              know the metric rules.
            </p>
          </article>

          <article className="benchmark-lane benchmark-lane--raw">
            <span className="benchmark-lane__tag">2 · Naive raw-to-model</span>
            <h3>Send the file text to an AI model</h3>
            <p>
              This is a teaching baseline, not the recommended design. It is
              much larger than the model needs.
            </p>
            <div className="benchmark-metrics">
              <Metric
                label="Data tokens"
                value={question.adls.data_tokens_if_sent_to_model.toLocaleString(
                  "en-US",
                )}
                detail="Measured with the o200k tokenizer"
              />
              <Metric
                label="Data moved"
                value={formatBytes(question.adls.source_bytes)}
              />
              <Metric
                label="Production fit"
                value="Poor"
                detail="Large prompt and repeated logic"
              />
            </div>
            <p className="benchmark-path-note">
              A large raw file may exceed the model context window. It also asks
              the model to rebuild joins and count rules.
            </p>
          </article>

          <article className="benchmark-lane benchmark-lane--mosaic">
            <span className="benchmark-lane__tag">3 · Strategy Mosaic</span>
            <h3>Ask for governed facts through MCP</h3>
            <p>
              The model orchestrates a read-only query against exact Strategy
              dimensions and measures.
            </p>
            <div className="benchmark-metrics">
              <Metric
                label="Time"
                value={
                  strategyElapsedMin === strategyElapsedMax
                    ? formatDuration(strategyElapsedMin)
                    : `${(strategyElapsedMin / 1_000).toFixed(1)}–${(
                        strategyElapsedMax / 1_000
                      ).toFixed(1)} s`
                }
                detail={liveStrategy ? "This MCP query" : "Two saved live runs"}
              />
              <Metric
                label="Total tokens"
                value={
                  strategyTokensMin === strategyTokensMax
                    ? strategyTokensMin.toLocaleString("en-US")
                    : `${strategyTokensMin.toLocaleString(
                        "en-US",
                      )}–${strategyTokensMax.toLocaleString("en-US")}`
                }
                detail={`${strategyCachedTokens.toLocaleString(
                  "en-US",
                )} cached input tokens`}
              />
              <Metric
                label="Estimated AI cost"
                value={
                  strategyCostMin === null || strategyCostMax === null
                    ? "Unavailable"
                    : strategyCostMin === strategyCostMax
                      ? formatCost(strategyCostMin)
                      : `${formatCost(strategyCostMin)}–${formatCost(
                          strategyCostMax,
                        )}`
                }
              />
            </div>
            <p className="benchmark-path-note">
              This path is governed, but it still includes model reasoning and
              MCP tool overhead.
            </p>
          </article>
        </div>

        <div className="benchmark-savings">
          <div>
            <p className="eyebrow">Compact data path</p>
            <h3>
              {tokenRatio.toLocaleString("en-US")}× less data than the raw CSV
              prompt
            </h3>
            <p>
              Strategy used about {(tokenReduction * 100).toFixed(2)}% fewer
              tokens than sending the saved file text to the model.
            </p>
          </div>
          <div className="benchmark-token-bar" aria-hidden="true">
            <span
              className="benchmark-token-bar__strategy"
              style={{
                width: `${Math.max(0.35, 100 - tokenReduction * 100)}%`,
              }}
            />
          </div>
          <div className="benchmark-token-legend">
            <span>
              Strategy answer:{" "}
              {Math.round(strategyAverageTokens).toLocaleString("en-US")} tokens
            </span>
            <span>
              Raw CSV baseline:{" "}
              {question.adls.data_tokens_if_sent_to_model.toLocaleString(
                "en-US",
              )}{" "}
              tokens
            </span>
          </div>
        </div>

        <div className="benchmark-results">
          <ResultTable
            title={
              run?.adls.mode === "live-adls"
                ? "Latest live ADLS answer"
                : "Saved ADLS answer"
            }
            table={adlsResult}
          />
          <ResultTable
            title={
              liveStrategy?.mode === "live-mcp"
                ? "Latest live Strategy Mosaic answer"
                : "Saved Strategy Mosaic answer"
            }
            table={strategyResult}
          />
        </div>

        <div
          className={`benchmark-verdict ${
            run?.matches === false
              ? "benchmark-verdict--mismatch"
              : run?.matches
                ? "benchmark-verdict--match"
                : ""
          }`}
        >
          <span>
            {run
              ? run.matches
                ? "Exact match"
                : "Mismatch"
              : "Accuracy check ready"}
          </span>
          <div>
            <strong>
              {run
                ? run.comparison_note
                : "Race both paths to check the live ADLS result against the live Strategy answer."}
            </strong>
            <p>{question.takeaway}</p>
          </div>
        </div>

        <div className="benchmark-risk">
          <strong>Accuracy rule:</strong>
          <p>{question.semantic_risk}</p>
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <details className="benchmark-details">
          <summary>Technical request details</summary>
          <dl>
            <div>
              <dt>ADLS object</dt>
              <dd>
                <code>{question.adls.path}</code>
              </dd>
            </div>
            <div>
              <dt>Strategy model</dt>
              <dd>{strategyModel}</dd>
            </div>
            <div>
              <dt>MCP calls</dt>
              <dd>{strategyToolCount}</dd>
            </div>
            <div>
              <dt>Captured</dt>
              <dd>{new Date(strategyCaptured).toLocaleString("en-US")}</dd>
            </div>
          </dl>
          <pre>{strategyQuery}</pre>
        </details>
      </section>

      <section className="benchmark-section benchmark-conclusion">
        <div>
          <p className="eyebrow">No single path wins every goal</p>
          <h2>Choose the path for the job.</h2>
        </div>
        <div className="benchmark-conclusion__grid">
          <article>
            <strong>Direct ADLS code</strong>
            <p>
              Best for fixed, simple queries when one team owns the metric
              logic.
            </p>
          </article>
          <article>
            <strong>Raw file to a model</strong>
            <p>
              Avoid for large files. It wastes tokens and asks AI to rediscover
              rules.
            </p>
          </article>
          <article>
            <strong>Strategy Mosaic</strong>
            <p>
              Best when many tools need one governed meaning and a compact
              result.
            </p>
          </article>
        </div>
      </section>
    </div>
  );
}
