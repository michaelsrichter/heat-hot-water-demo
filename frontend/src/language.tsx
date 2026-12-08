import { Fragment, useId, type ReactNode } from "react";

export type GlossaryTerm =
  | "candidateViolation"
  | "complaint"
  | "borough"
  | "fixedModel"
  | "governedSnapshot"
  | "kpi"
  | "modelRouter"
  | "mcp"
  | "open"
  | "problemRow"
  | "record"
  | "request311"
  | "serviceArea"
  | "syntheticBuilding"
  | "threshold"
  | "token"
  | "toolCall";

type GlossaryEntry = {
  term: string;
  short: string;
  example?: string;
  spokenPattern?: string;
};

export const glossaryEntries: Record<GlossaryTerm, GlossaryEntry> = {
  candidateViolation: {
    term: "Candidate violation",
    short:
      "A possible violation found by matching heat or hot-water words in public records. A person must confirm it before treating it as an official violation.",
    example:
      "Think of it as a flagged record on a checklist, not a final finding.",
    spokenPattern: "candidate violations?",
  },
  borough: {
    term: "Borough",
    short:
      "One of New York City’s five main areas: Bronx, Brooklyn, Manhattan, Queens, and Staten Island.",
    spokenPattern: "boroughs?",
  },
  complaint: {
    term: "Complaint",
    short:
      "One report about a heat or hot-water problem. A single complaint can contain more than one problem row.",
    spokenPattern: "complaints?",
  },
  fixedModel: {
    term: "Fixed model",
    short:
      "One selected AI model is used every time. This makes the model choice predictable, but it may cost more than the best model selected for the request.",
    spokenPattern: "fixed models?|fixed deployed model",
  },
  governedSnapshot: {
    term: "Governed snapshot",
    short:
      "A saved copy of counts that uses one approved set of definitions. It is not live data unless the page says so.",
    example: "A snapshot is like taking one saved photo of a changing counter.",
    spokenPattern:
      "governed (?:Strategy Mosaic )?snapshots?|Strategy Mosaic snapshot",
  },
  kpi: {
    term: "KPI",
    short:
      "A key count used to judge what needs attention. In this demo, each KPI has an approved name and rule for counting it.",
    spokenPattern: "KPIs?",
  },
  modelRouter: {
    term: "Foundry Model Router",
    short:
      "A service that chooses a suitable AI model for each request. Cost mode tries to keep quality while using a lower-cost model.",
    spokenPattern: "model routers?|Foundry Model Router",
  },
  mcp: {
    term: "MCP",
    short:
      "Model Context Protocol. It is a standard way for an assistant to ask an approved outside service for data or tools.",
    spokenPattern: "MCP",
  },
  open: {
    term: "Unresolved or open",
    short:
      "The saved source record still marks the item as open. This does not prove what is true right now.",
    spokenPattern:
      "unresolved|open work|open complaints?|open candidate violations?",
  },
  problemRow: {
    term: "Problem row",
    short:
      "One detail line inside a complaint. Several problem rows can still be one complaint.",
    spokenPattern: "problem rows?",
  },
  record: {
    term: "Source record",
    short:
      "The saved public-data or practice item used as evidence for a count or plan. The demo links to it so a person can check it.",
    spokenPattern: "source records?",
  },
  request311: {
    term: "311 request",
    short:
      "A service request sent through NYC 311. In this demo it gives extra context; it does not prove that heat or hot water was restored.",
    spokenPattern: "311 requests?",
  },
  serviceArea: {
    term: "Service area",
    short:
      "A smaller part of a borough used to send a building to the right team.",
    spokenPattern: "service areas?",
  },
  syntheticBuilding: {
    term: "Synthetic building",
    short:
      "A made-up example building used only for this practice demo. Its name, ID, counts, and team assignment are not a real HPD case.",
    spokenPattern: "synthetic buildings?|synthetic practice records?",
  },
  threshold: {
    term: "Alert threshold",
    short:
      "The count that starts an alert. Reaching either threshold queues a plan for a person to review. It does not create a violation or order an action.",
    spokenPattern: "alert thresholds?|thresholds?",
  },
  token: {
    term: "Token",
    short:
      "A small piece of text used by an AI model. A token is often part of a word, not always a whole word. Providers use token counts to measure work and cost.",
    spokenPattern: "tokens?",
  },
  toolCall: {
    term: "Tool call",
    short:
      "A request from the assistant to another approved service, such as Strategy. A failed tool call means the assistant did not get that outside result.",
    spokenPattern: "tool calls?",
  },
};

export function GlossaryTip({
  term,
  children,
}: {
  term: GlossaryTerm;
  children?: ReactNode;
}) {
  const id = useId();
  const entry = glossaryEntries[term];
  return (
    <span className="term-with-tip">
      {children}
      <button
        className="term-tip-button"
        type="button"
        aria-label={`Explain ${entry.term}`}
        aria-describedby={id}
      >
        ?
      </button>
      <span className="term-tip" id={id} role="tooltip">
        <strong>{entry.term}</strong>
        <span>{entry.short}</span>
        {entry.example && <em>{entry.example}</em>}
      </span>
    </span>
  );
}

export function GlossarySection() {
  return (
    <section
      className="glossary"
      id="glossary"
      aria-labelledby="glossary-title"
    >
      <div className="section-heading">
        <div>
          <p className="eyebrow">Plain-language guide</p>
          <h2 id="glossary-title">Words used in this demo</h2>
          <p className="section-copy">
            Use these definitions while you explore the counts, alerts, charts,
            and assistant plan.
          </p>
        </div>
        <a className="secondary-link" href="#review">
          Back to the alert
        </a>
      </div>
      <dl className="glossary-grid">
        {Object.entries(glossaryEntries).map(([key, entry]) => (
          <div key={key}>
            <dt>{entry.term}</dt>
            <dd>
              <p>{entry.short}</p>
              {entry.example && <small>{entry.example}</small>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const spokenTerms = Object.entries(glossaryEntries)
  .filter((entry): entry is [string, GlossaryEntry] =>
    Boolean(entry[1].spokenPattern),
  )
  .sort(
    (left, right) =>
      (right[1].spokenPattern?.length ?? 0) -
      (left[1].spokenPattern?.length ?? 0),
  );

function inlineWithGlossary(text: string): ReactNode {
  const patterns = spokenTerms
    .map(([, entry]) => `(?:${entry.spokenPattern})`)
    .join("|");
  if (!patterns) return text;
  const matcher = new RegExp(`\\b(${patterns})\\b`, "gi");
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(matcher)) {
    const value = match[0];
    const index = match.index ?? 0;
    if (index > lastIndex) nodes.push(text.slice(lastIndex, index));
    const entry = spokenTerms.find(([, glossary]) =>
      new RegExp(`^(?:${glossary.spokenPattern})$`, "i").test(value),
    );
    const key = entry?.[0] as GlossaryTerm | undefined;
    nodes.push(
      key ? (
        <GlossaryTip term={key} key={`${key}-${index}`}>
          {value}
        </GlossaryTip>
      ) : (
        value
      ),
    );
    lastIndex = index + value.length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes.length ? nodes : text;
}

function clarifyTechnicalLabels(text: string): string {
  const replacements: Array<[RegExp, string]> = [
    [/\bexternal connector failure\b/gi, "outside tool connection failure"],
    [/\bMCP tool status\b/gi, "outside tool status"],
    [/\bStrategy object\b/gi, "Strategy count name"],
    [/\blive dashboard refresh\b/gi, "live data update"],
    [/\bauthoritative snapshot\b/gi, "approved saved counts"],
    [/\bgoverning source\b/gi, "source used for the counts"],
    [/\bauthoritative\b/gi, "approved"],
    [/\bcandidate_violation_count\b/gi, "possible violation count"],
    [/\bcomplaint_count\b/gi, "complaint count"],
    [/\bviolation_count\b/gi, "possible violation count"],
    [/\bwindow_days\b/gi, "days in the alert window"],
    [/\bplanning_horizon_days\b/gi, "days in the plan"],
    [/\bdetail_level\b/gi, "detail level"],
    [/\bmodel_mode\b/gi, "model choice"],
    [/\bservice_area\b/gi, "service area"],
    [/\bsource_snapshot_date\b/gi, "saved source date"],
    [/\balert_reasons\b/gi, "reasons for the alert"],
    [/\btool_calls\b/gi, "outside tool calls"],
    [/\binput_tokens\b/gi, "input tokens"],
    [/\boutput_tokens\b/gi, "output tokens"],
    [/\bresponse_model\b/gi, "model that answered"],
  ];
  return replacements.reduce(
    (value, [pattern, replacement]) => value.replace(pattern, replacement),
    text,
  );
}

function renderInlineMarkdown(text: string): ReactNode {
  const clarifiedText = clarifyTechnicalLabels(text);
  const matcher = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  for (const match of clarifiedText.matchAll(matcher)) {
    const value = match[0];
    const index = match.index ?? 0;
    if (index > lastIndex) {
      nodes.push(inlineWithGlossary(clarifiedText.slice(lastIndex, index)));
    }
    if (value.startsWith("**")) {
      nodes.push(
        <strong key={`bold-${index}`}>
          {inlineWithGlossary(value.slice(2, -2))}
        </strong>,
      );
    } else if (value.startsWith("`")) {
      nodes.push(
        <code key={`code-${index}`}>
          {clarifyTechnicalLabels(value.slice(1, -1))}
        </code>,
      );
    } else {
      const link = value.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (link && /^https?:\/\//i.test(link[2])) {
        nodes.push(
          <a
            href={link[2]}
            key={`link-${index}`}
            target="_blank"
            rel="noreferrer"
          >
            {link[1]}
          </a>,
        );
      } else {
        nodes.push(inlineWithGlossary(link?.[1] ?? value));
      }
    }
    lastIndex = index + value.length;
  }
  if (lastIndex < clarifiedText.length) {
    nodes.push(inlineWithGlossary(clarifiedText.slice(lastIndex)));
  }
  return nodes.length ? nodes : inlineWithGlossary(clarifiedText);
}

export function DefinedText({ text }: { text: string }) {
  return <>{renderInlineMarkdown(text)}</>;
}

export function FormattedAssistantPlan({ text }: { text: string }) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) {
      index += 1;
      continue;
    }

    if (line.startsWith("```")) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith("```")) {
        code.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push(
        <pre key={`code-block-${index}`}>
          <code>{code.map(clarifyTechnicalLabels).join("\n")}</code>
        </pre>,
      );
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const headingText = renderInlineMarkdown(heading[2]);
      blocks.push(
        heading[1].length <= 2 ? (
          <h3 key={`heading-${index}`}>{headingText}</h3>
        ) : (
          <h4 key={`heading-${index}`}>{headingText}</h4>
        ),
      );
      index += 1;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index].trim())) {
        items.push(
          <li key={`bullet-${index}`}>
            {renderInlineMarkdown(lines[index].trim().replace(/^[-*]\s+/, ""))}
          </li>,
        );
        index += 1;
      }
      blocks.push(<ul key={`list-${index}`}>{items}</ul>);
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (index < lines.length && /^\d+\.\s+/.test(lines[index].trim())) {
        items.push(
          <li key={`step-${index}`}>
            {renderInlineMarkdown(lines[index].trim().replace(/^\d+\.\s+/, ""))}
          </li>,
        );
        index += 1;
      }
      blocks.push(<ol key={`steps-${index}`}>{items}</ol>);
      continue;
    }

    if (line.startsWith("> ")) {
      const quote: string[] = [];
      while (index < lines.length && lines[index].trim().startsWith("> ")) {
        quote.push(lines[index].trim().slice(2));
        index += 1;
      }
      blocks.push(
        <blockquote key={`quote-${index}`}>
          {renderInlineMarkdown(quote.join(" "))}
        </blockquote>,
      );
      continue;
    }

    const paragraph: string[] = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,4})\s+/.test(lines[index].trim()) &&
      !/^[-*]\s+/.test(lines[index].trim()) &&
      !/^\d+\.\s+/.test(lines[index].trim())
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push(
      <p key={`paragraph-${index}`}>
        {renderInlineMarkdown(paragraph.join(" "))}
      </p>,
    );
  }

  return <div className="formatted-plan">{blocks}</div>;
}

export function PlainPhrase({
  children,
  term,
}: {
  children: ReactNode;
  term: GlossaryTerm;
}) {
  return (
    <Fragment>
      {children}
      <GlossaryTip term={term} />
    </Fragment>
  );
}
