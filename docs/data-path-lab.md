# Live data path comparison

The Data Path Lab runs two read-only paths for the same saved business
question:

1. The app asks the Foundry hosted agent to query an Azure Data Lake Storage
   (ADLS) CSV with its Managed Identity.
2. The app invokes a read-only Microsoft Foundry prompt agent. The agent uses
   Strategy Model Context Protocol (MCP) to query the Mosaic model.

The two paths start at the same time. The API compares the returned answer
before it reports a match.

## Why compare three lanes

The public lab shows three useful cases:

| Lane | What happens | Main benefit | Main tradeoff |
|---|---|---|---|
| Direct ADLS code | The app reads a fixed CSV and applies a short aggregation in code | It can be very fast and uses no model tokens | The application must own every join and count rule |
| Raw file to model | A teaching baseline shows the token volume if the CSV text were sent to the model | It is simple to explain | It is wasteful, may exceed the model context window, and asks AI to rediscover business rules |
| Strategy Mosaic via MCP | A prompt agent calls the read-only Mosaic query and returns the governed result | The answer is compact and uses shared metric definitions | Tool discovery, model reasoning, and remote calls add time and tokens |

The lab is not a promise that one route always wins. A fixed code query can be
faster than an MCP tool call. The Mosaic value is one governed meaning plus a
small result for every AI tool that uses it.

## What the live race measures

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

The strongest Mosaic result in this lab is the token-volume difference from
the raw-file baseline. A direct code route may be faster. A Mosaic route is
most valuable when many AI tools must use the same approved definition without
each tool rewriting the joins and rules.

In short:

- use direct ADLS code for a fixed, owned aggregation;
- do not send a raw CSV to a model when a compact query is available; and
- use Strategy Mosaic when governed meaning must travel across tools.
