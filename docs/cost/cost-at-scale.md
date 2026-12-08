# Cost at scale

Storage cost changes with retained dated archives, file format, and refresh
frequency. Strategy's scheduled import affects compute in the Strategy
environment, not every visitor.

Measure these cases after deployment:

| Usage | Measure |
|---|---|
| Current demo | Blob GB, write operations, Strategy refresh duration, Log Analytics GB |
| 10x refreshes | Blob operations, Strategy refresh jobs, Container App starts |
| 100x refreshes | Quotas, rate limits, archive retention, and global review run cap |

Model Router uses cost mode and can choose a smaller model for a bounded plan.
Watch actual inner-model distribution, input and output tokens, and savings
compared with the fixed baseline. Do not multiply one sample plan's savings
across all traffic. The router choice and token counts can change by request.

Delete archives by retention policy only after evidence retention is approved.
Do not increase the archive window merely to preserve every demo run.

