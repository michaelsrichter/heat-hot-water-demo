# Azure services

| Service | Purpose | Status |
|---|---|---|
| ADLS Gen2 Storage | Stores stable current files and dated archives for Strategy | Implemented in Bicep |
| Azure Container Apps | Hosts the review API and public Practice page | Prepared |
| Azure Container Registry | Stores the application image | Prepared |
| Application Insights | Records safe app operations | Prepared |
| Log Analytics | Stores storage, app, and deployment diagnostics | Prepared |
| Azure Budget | Sends actual and forecast cost alerts | Prepared |
| Microsoft Foundry project | Hosts HPD Assistant, one fixed model, and one cost-mode router deployment | Fixed model deployed; router declared in Bicep |

## HPD Assistant technical runtime

The `hpd-review-agent` is a code-deployed Microsoft Foundry hosted agent. It
uses the Responses protocol. A bounded request chooses either the configured
`gpt-5.4-mini` deployment or the configured `model-router` deployment. The
`hpd-strategy-mcp-reader` prompt agent runs the read-only Mosaic query used by
the live Data Path Lab.

The router uses `cost` mode and a two-model subset: GPT-5.4 mini and GPT-5.4
nano. It reports the inner model that answered. The app does not present the
router alias as the actual model.

Strategy Mosaic remains the source of metric definitions. The agent cannot
recalculate a Strategy metric. It can explain the supplied evidence, unknowns,
suggested follow-up, and linked HPD guidance.

The deployed demo calls `hpd-review-agent` through `FOUNDRY_AGENT_ENDPOINT`.
Local tests use the deterministic Practice provider. That mode is visible in
the user interface and never pretends to be a live model response.

The agent is deployed as an active hosted agent version and the public app is
authorized with the Foundry Agent Consumer role. The agent identity has the
separate Cognitive Services OpenAI User role needed to call the model.

The Foundry data endpoint uses authenticated public access so the public app can
call the deployed agents. Agent outbound traffic uses a Microsoft-managed
network. Two managed private endpoints connect that network to the Foundry
account and the ADLS Blob service. ADLS public network access stays disabled.
The remaining network gap is that the Foundry inbound endpoint is not private.

## ADLS controls

- Hierarchical namespace is enabled.
- Anonymous blob access is disabled.
- Shared storage key access is disabled.
- Public network access stays disabled.
- The Container App reaches ADLS through the Foundry hosted-agent runtime, not
  directly from the browser or public app container.
- A managed Foundry private endpoint connects the hosted-agent network to the
  ADLS Blob service.
- The hosted-agent identity receives Storage Blob Data Reader for the approved
  benchmark files.
- The hosted-agent identity receives Cognitive Services OpenAI User for model
  calls. The public app receives Foundry Agent Consumer for agent calls.
- The app and developer receive Storage Blob Data Contributor only where they
  need to write.
- External Strategy connector credentials are configured outside the repository.

