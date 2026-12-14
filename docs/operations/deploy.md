# Deploy

The source of truth for Azure resources is `infra/main.bicep`.

```bash
make deploy
```

The target Azure environment creates:

- ADLS Gen2 with hierarchical namespace;
- the `heat-hot-water` container;
- Storage Blob role-based access for the app and developer;
- a storage diagnostic setting;
- Storage shared-key access disabled;
- Container Registry and Container Apps;
- Log Analytics and Application Insights; and
- a resource-group budget;
- a Microsoft Foundry account and project; and
- the configured `gpt-5.4-mini` model deployment.

## Custom domain

The production hostname is `https://strategy-heat.eps-demos.site`. Azure
Container Apps uses a free managed certificate. The certificate is bound only
after the public DNS records exist and Azure has issued the certificate.

The Bicep configuration reads the hostname and certificate resource ID from
`AZURE_APP_CUSTOM_DOMAIN_NAME` and
`AZURE_APP_CUSTOM_DOMAIN_CERTIFICATE_ID`. Production deployment stops if the
certificate ID is missing. This prevents a later deployment from removing the
live HTTPS binding.

See [Custom domain](custom-domain.md) for the exact DNS records, certificate
commands, and verification steps.

After deployment:

```bash
make ingest
```

`make ingest` writes:

- stable `current/` CSV files;
- `current/manifest.json`; and
- matching `archive/<date>/` copies.

Then complete the Strategy ADLS connector steps in
`manual-strategy-setup.md`.

## Deploy the briefing agent

Use the Azure Developer CLI with the same tenant and subscription as Azure CLI:

1. Provision the Foundry account, project, fixed model, and cost-mode Model Router.
2. Confirm the router deployment name is `hpd-assistant-router` and its pool
   contains GPT-5.4 mini and GPT-5.4 nano.
3. Deploy the `hpd-review-agent` code service.
4. Copy the generated `AGENT_HPD_REVIEW_AGENT_RESPONSES_ENDPOINT` value into
   `FOUNDRY_AGENT_ENDPOINT` for the public app.
5. Clear `FAKE_AI=1` in the deployed app only after a live health and citation
   smoke test succeeds.

The current environment is live. The Foundry project, fixed model, cost-mode
router, hosted agent, and public app are deployed. The live public API review
returns `briefing.mode: live`, provider usage, actual router model attribution,
and safe tool-call status.

## Storage authentication

The public deployment uses Microsoft Entra managed identity. The storage
account does not allow shared-key authentication. Any external Strategy
connector must be configured and governed outside the public repository.

The current Storage account keeps public network access disabled. The Container
App does not read the raw file directly. It invokes the Foundry hosted agent,
which reads the two allowlisted files through the Azure trusted-service path
and a Storage Blob Data Reader role. The post-deploy hook grants that role.
Anonymous Blob access and shared-key authentication stay disabled.

