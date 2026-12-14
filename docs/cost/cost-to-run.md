# Cost to run

Azure has created the resource group, ADLS account, container, monitoring,
registry, and Container Apps environment in the signed-in demo subscription.
No measured billing amount is claimed yet.

The new ADLS Gen2 path adds:

- a standard locally redundant StorageV2 account;
- a hot-tier data container;
- storage diagnostic logs; and
- read and write operations from ingestion and Strategy refresh.

The data size is small for a demo. Log Analytics and Container Apps are more
likely cost drivers than Blob capacity.

The template retains a USD 50 monthly budget alert. This is a default ceiling,
not an approved spending commitment. Budget alerts do not stop paid workloads.

Power BI/Fabric capacity is not required by this architecture.

## AI cost per HPD Assistant request

Practice mode makes no model call and costs nothing for inference. Live mode
shows provider-reported input, cached-input, and output tokens for each plan.
Reasoning tokens are part of output tokens. The app does not charge them twice.

The fixed mode uses the configured `gpt-5-4-mini` deployment. The router mode
uses the configured cost-mode `model-router` deployment. The router can select
GPT-5.4 nano or GPT-5.4 mini for this workload.

The app estimates a request with the public Standard Global rates in
`config/models.json`:

| Model | Input per 1M | Cached input per 1M | Output per 1M |
| --- | ---: | ---: | ---: |
| GPT-5.4 mini | $0.75 | $0.075 | $4.50 |
| GPT-5.4 nano | $0.20 | $0.020 | $1.25 |

The savings comparison reprices the same provider-reported token counts at the
fixed GPT-5.4 mini baseline. It is an estimate, not an invoice. If the provider does
not identify the inner model or does not return usage, the app labels cost
"Unavailable" instead of inventing a number.

Price source: [GPT-5.4 mini and nano pricing](https://techcommunity.microsoft.com/blog/azure-ai-foundry-blog/introducing-openai%E2%80%99s-gpt-5-4-mini-and-gpt-5-4-nano-for-low-latency-ai/4500569).

## Data Path Lab cost

The Data Path Lab runs one ADLS read and one read-only Strategy MCP request.
The Strategy request is billed as model and tool use. ADLS data-plane reads and
Container Apps compute are separate Azure charges.

The raw-file lane is a saved token estimate. The app does not send the raw
file to a model. This avoids a wasteful paid call while still showing why a
compact governed result can reduce raw prompt data.

The lab also shows that a fixed ADLS code query can use no model tokens and be
faster than MCP. The Mosaic value is shared metric meaning and a compact
governed result, not a guarantee of the lowest latency.

