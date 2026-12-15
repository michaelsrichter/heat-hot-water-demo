# Live Mosaic token-saving proof

The Data Path Lab proves that Strategy Mosaic can answer a business question
without sending the raw source file into a model. It runs two read-only calls
for the same saved question:

1. The app asks the Foundry hosted agent to query an Azure Data Lake Storage
   (ADLS) CSV with its Managed Identity.
2. The app invokes a read-only Microsoft Foundry prompt agent. The agent uses
   Strategy Model Context Protocol (MCP) to query the Mosaic model.

The two paths start at the same time. The API compares the returned answer
before it reports a match.

## What the three views prove

The public lab keeps one clear focus: Mosaic token savings. The other two
views make the comparison fair and measurable.

| View | What happens | What it proves |
|---|---|---|
| Direct ADLS code | The app reads a fixed CSV and calculates the control answer | The live Mosaic result is correct |
| Raw file to model | A teaching baseline estimates the tokens if the whole CSV entered the prompt | How much raw data Mosaic keeps out of the model |
| Strategy Mosaic via MCP | The agent uses approved read-only tools and returns the governed result | The same answer needs far fewer tokens and one shared meaning |

Direct ADLS code may finish faster for one fixed calculation. The lab does not
claim otherwise. Its main result is the lower token volume, plus the shared
definitions that every AI tool gets from Mosaic.

## What the live proof measures

For the ADLS path, the API records:

- elapsed server time;
- the allowlisted file path;
- bytes read;
- source rows read;
- the token volume of the saved file if that text were sent to a model; and
- the returned aggregate.

For the Strategy path, the API records:

- elapsed server time;
- the response model;
- input, cached-input, output, reasoning, and total tokens;
- completed and failed MCP calls;
- estimated model cost from `config/models.json`; and
- rows parsed from the real MCP query output.

The API does not trust the model's prose for the comparison. It reads the
completed `query` tool output and parses that table.

While the request is running, the browser receives safe events from the actual
Foundry response stream. It shows when the agent starts, when it discovers
allowed tools, which MCP tool is running, when each tool completes, and when
the compact answer is ready. It does not show prompts, hidden model reasoning,
tool arguments, or raw tool output.

## Accuracy gate

The page labels a result **Exact match** only when the two parsed results agree.
If either path differs, the API returns **Mismatch** and the page does not use
that run to support a savings claim.

The current questions pin exact Strategy identifiers:

- the approved building borough attribute;
- the `distinct complaints (1)` metric; and
- the `candidate violation count (1)` metric.

An unconstrained natural-language request can choose a different borough
attribute. That can return a different result. The canned query prevents that
demonstration from looking correct by accident.

## Same snapshot rule

The comparison uses the snapshot dated 2026-11-24. Both routes must answer
that same snapshot. A live query against a newer Strategy source or a newer
ADLS file is not a valid comparison.

NYC Open Data can change. For that reason, the demo does not compare a new
public-data download with an older Strategy snapshot.

## Security and authorization

The public browser never receives a storage account key or a Strategy token.
The Container App calls the hosted ADLS benchmark endpoint. That agent runs in
the Foundry managed network and reaches the two allowlisted ADLS files through
Private Link with Storage Blob Data Reader. The Strategy prompt agent uses its
configured read-only Strategy MCP connection.

The Strategy OAuth connection has one operator-approved grant for the app's
Managed Identity. Public visitors do not sign in and do not receive a Strategy
token. If the grant expires, the app reports a one-time authorization link
instead of falling back to a saved answer.

The race endpoint is bounded:

- only two canned question IDs are accepted;
- each browser session receives a short rate limit;
- no arbitrary file path, SQL, or prompt is accepted;
- raw CSV text and MCP secrets are not returned to the browser; and
- errors are shown as errors, not as a false saved success.

## Interpreting the results

The strongest Mosaic result is the token-volume difference from the raw-file
baseline. A direct code route may be faster for one owned calculation. Mosaic
is valuable because many AI tools can use the same approved definition
without each tool sending raw records or rewriting the joins and rules.

In short, the demo shows:

- ADLS provides the exact control answer;
- raw CSV text is the wasteful token baseline; and
- Strategy Mosaic supplies the compact, governed answer that reduces token work.
