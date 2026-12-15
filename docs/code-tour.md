# HPD Assistant integration code tour

The live demo uses two separate jobs.

Strategy Mosaic defines the numbers. HPD Assistant explains the supplied facts
and official guidance. Its technical runtime is Microsoft Foundry. A staff member
still checks every suggested action.

## Current path

The public review uses the hosted HPD Assistant with a governed pipeline. Its
dashboard keeps verified borough totals from an operator-run Strategy Model
Context Protocol (MCP) query. The separate Data Path Lab starts a new ADLS query
and a new MCP query when the visitor presses the race button.

1. The browser sends a saved scenario, alert thresholds, one service area, and
   bounded presentation choices.
2. The review coordinator finds synthetic buildings that cross either threshold.
3. The API reads the governed pipeline manifest.
4. The API sends the manifest, alert items, and citations to HPD Assistant.
5. The hosted agent calls the fixed model or the Foundry Model Router.
6. The browser shows the plan, model attribution, tokens, tools, and estimated
   cost only after the backend receives them.

The Strategy MCP connection, OAuth consent, and Foundry toolbox exist. The
read-only `hpd-strategy-mcp-reader:1` prompt agent runs in the managed-network
Foundry project. Its app-identity grant was approved on 14 December 2026. MCP
returns the `microsoft` project, the Heat and Hot Water Review Model, governed
semantics, and the live query table.

The review dashboard keeps a verified snapshot for repeat visits. The Data Path
Lab is live head-to-head. Public visitors do not complete Strategy OAuth and do
not receive a Strategy token. Open-work counts and 311 context remain saved
governed metrics.

## 1. The browser starts a bounded alert review

The frontend never accepts an arbitrary model prompt. It sends a saved scenario
ID, bounded complaint and violation counts, a 7-, 14-, or 30-day window, one
service area, one of a few presentation choices, and an optional 180-character
focus. The focus is untrusted presentation guidance.

{{snippet:frontend-request}}

## 2. The API joins practice records with Strategy facts

The API first creates the review list from the selected saved scenario. It then
loads the same pipeline manifest that powers the Strategy KPI cards.

{{snippet:review-route}}

This is the point where the governed values and the synthetic building records
meet. The public endpoint does not read raw ADLS files.

## 3. The backend selects live HPD Assistant or Practice

The briefing provider is deterministic during local testing or CI. In the
deployed environment, a configured `FOUNDRY_AGENT_ENDPOINT` selects the live
hosted agent.

{{snippet:provider-selection}}

Practice output is labeled. A missing endpoint does not pretend to be a live
model call.

## 4. The API sends governed evidence, not raw source rows

The live provider sends the pipeline contract, triggered review items, threshold
settings, and bounded presentation choices to the hosted agent's Responses
endpoint. It also sends a fixed-or-router mode. The caller's authorization token
comes from Azure managed or developer credentials.

{{snippet:live-provider}}

The request includes:

- Strategy KPI values and approved object names;
- live MCP provenance and source snapshot time when present;
- the rule version and source dates;
- synthetic building review items;
- owner teams and service areas; and
- approved citations.

It does not include a resident name, apartment, address, or raw 311 resolution
text.

## 5. The hosted agent explains the evidence

The agent service exposes the Responses protocol at `/responses`. It keeps the
instructions in code and reads the model deployment from environment
configuration.

{{snippet:agent-instructions}}

{{snippet:agent-live-call}}

The instructions prevent the model from recalculating Strategy metrics or
choosing an enforcement action. The model deployment remains config-driven.

## 6. The API returns one response shape with honest request facts

The hosted agent returns a Responses payload. The backend extracts the first
assistant text block, the actual response model, provider usage, and safe
MCP/tool call metadata. It combines these with citations from the review items.

{{snippet:response-parser}}

The public UI renders the plan and citations. Technical details show requested
model, actual inner model, token categories, MCP tool calls, and an estimated
cost. If the provider does not return a value, the UI says "Unavailable."

The assistant response can contain a small, safe Markdown subset. The frontend
converts headings, bold text, links, quotes, code, and lists into semantic HTML
elements. It does not insert provider HTML. Known request-field names become
plain phrases, such as "complaint count." Known terms receive accessible
definition tooltips.

The router cost uses the actual response model's configured Standard Global
rate. It compares the same provider-reported tokens with the fixed GPT-5.4 mini
baseline. Reasoning tokens are part of output tokens and are not charged twice.

## How Strategy MCP is used

The Data Path Lab uses a direct live path:

1. The app's Managed Identity calls the `hpd-strategy-mcp-reader` prompt agent.
2. The agent confirms the project and model with `get_projects` and `get_models`,
   then calls the prevalidated `query` exactly once.
3. The API parses the completed `query` tool output. It does not trust prose.
4. The API compares that table with the hosted agent's ADLS aggregate.
5. The page says **Exact match** only when both parsed tables agree.

The main review dashboard still uses the governed manifest. Its open-work and
311 values stay labeled as saved metrics until the Mosaic model exposes approved
versions.

## 7. The rest of the data path

`backend/app/ingest_adls.py` reads the three public NYC sources, applies a
privacy allowlist, preserves each source grain, and writes four stable Strategy
CSV folders plus `current/manifest.json` and a dated archive.

`infra/resources.bicep` creates ADLS Gen2 with anonymous access disabled. It
uses Managed Identity for Azure jobs and disables storage shared-key
authentication. Any external Strategy connector is configured by the deployment
operator outside this public repository.

`strategy/mosaic-contract.yaml` defines table grains, the shared model key
`building_id`,
the Borough-to-Building hierarchy, distinct-count measures, and the rule version.

`backend/app/pipeline.py` reads the manifest. The frontend renders all seven
steps: sources, preparation, storage, Strategy meaning, dashboard, HPD Assistant
plan, and staff review.

## Tests

`backend/tests/test_adls_ingest.py` checks the privacy allowlist, distinct
complaint count, building grain, rule state, and seven-step manifest.

`backend/tests/test_review.py` checks both threshold directions, 7/14/30-day
windows, bounded presentation options, citations, rate limits, router model
attribution, provider usage, and fixed-baseline savings.

`frontend/src/App.test.tsx` checks the alert form, model-mode request, four chart
views, and the visible Practice or live plan behavior.
