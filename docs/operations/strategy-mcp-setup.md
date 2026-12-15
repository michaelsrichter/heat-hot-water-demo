# Connect Strategy Mosaic MCP in Microsoft Foundry

## Values for the Add Model Context Protocol tool dialog

| Foundry field | Value |
|---|---|
| Name | `strategy-mosaic-mcp` |
| Remote MCP Server endpoint | `https://studio.strategy.com/collaboration/mcp/mosaic` |
| Authentication | `OAuth Identity Passthrough` |
| Client ID | The OAuth Client ID supplied by the Strategy environment |
| Client secret | The matching OAuth Client Secret supplied by the Strategy environment |
| Token URL | `https://studio.strategy.com/collaboration/token` |
| Auth URL | `https://studio.strategy.com/collaboration/authorize` |
| Refresh URL | `https://studio.strategy.com/collaboration/token` |
| Scopes | `offline_access openid mcp:stream` |

Use the user-visible Strategy environment URL
`https://studio.strategy.com` when Foundry asks for a separate Strategy MCP
base address.

Do not use a Strategy user name, password, tenant code, or API token in the
Client ID or Client Secret fields.

## Callback allowlist

The Foundry connection created for this project uses:

`https://global.consent.azure-apim.net/redirect/7562f5510708426eacbf4e931db046ad`

A Strategy administrator should allow that exact URL, or the supported
wildcard:

`https://global.consent.azure-apim.net/redirect/*`

They add it in Strategy Workstation under **Environment Properties > Library >
Model Context Protocol for Agent > Callback URL**, save, and restart the
Library/Collaboration service if required.

`global.consent.azure-apim.net` is Microsoft's OAuth consent broker. It
receives the authorization code from Strategy and passes the resulting
connection token to Foundry. It does not store or query HPD data.

## Foundry connection status

The `strategy-mosaic-mcp` connection and `strategy-tools` toolbox are created
in the managed-network Foundry project. OAuth consent is complete for the
operator and the public app's Managed Identity. On 14 December 2026, the
`hpd-strategy-mcp-reader:1` prompt agent called read-only MCP tools:

- `get_projects`;
- `get_models`;
- `get_semantics`; and
- `query`.

The live Data Path Lab request is now intentionally narrower. Because it pins
the verified Strategy query and object names, that prompt agent uses
`get_projects`, `get_models`, and one `query` call. It does not call
`get_semantics` for the benchmark.

The signed-in Strategy user now sees:

- project: `microsoft`;
- model: `Heat and Hot Water Review Model`;
- project: `Strategy Showcase`;
- model: `Retail Orders Sales Performance Model (global)`.

The `microsoft` project exposes two governed metrics for the Heat model:

- `distinct complaints (1)`; and
- `candidate violation count (1)`.

The model has complaint and violation status attributes, but it does not expose
governed **Open Complaints** or **Open Candidate Violations** measures. A later
raw-status query must be approved and tested before the demo labels it as a
governed open-work metric.

## Verify

From the repository root:

```powershell
$env:AZURE_DEV_USER_AGENT = "microsoft_foundry_skill"
azd ai agent invoke hpd-strategy-mcp-reader --protocol responses --new-session "Use live Strategy MCP only. Confirm project microsoft and model Heat and Hot Water Review Model. Do not call get_semantics. Run this prevalidated query once: SELECT ""borough (4)__id"" AS ""Borough"", SUM(""distinct complaints (1)"") AS ""Distinct Complaints"", SUM(""candidate violation count (1)"") AS ""Candidate Violation Count"" FROM ""microsoft"".""Heat and Hot Water Review Model"" GROUP BY ""borough (4)__id"" ORDER BY ""Borough"" LIMIT 10. Return exact MCP values and the source snapshot timestamp."
```

A successful response returns five borough rows from the `microsoft` project.
On 7 December 2026, the query returned the following totals:

| Borough | Distinct complaints | Candidate violation count |
|---|---:|---:|
| Bronx | 10,291 | 1,875 |
| Brooklyn | 8,860 | 1,086 |
| Manhattan | 7,650 | 1,080 |
| Queens | 4,139 | 375 |
| Staten Island | 249 | 42 |

The MCP model reported a source snapshot end of `2026-11-24 00:00:00.000`.

The Data Path Lab now starts a fresh MCP query under the app's approved Managed
Identity. Public visitors do not complete OAuth and never receive a Strategy
token. The review dashboard keeps its verified governed snapshot. Open-work
counts and 311 context remain labeled as saved metrics until separate approved
measures exist.

## Migrate the connection

When a blue-green Foundry migration creates a new project, run:

```powershell
.\scripts\migrate-strategy-connection.ps1 `
  -SourceProjectEndpoint "https://<old-account>.services.ai.azure.com/api/projects/hpd-heat-hot-water"
```

The script reads the old OAuth client credential into memory, creates the
connection in the selected new project, and does not write the secret to the
repository. Run a Data Path Lab query once. If the response contains a
one-time consent link, complete it as the operator and retry.
