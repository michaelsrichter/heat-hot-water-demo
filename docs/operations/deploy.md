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
- a Microsoft Foundry account and project;
- a Microsoft-managed Foundry outbound network;
- managed private endpoints to the Foundry account and ADLS; and
- the configured fixed model and cost-mode Model Router.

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

## Migrate or deploy the Foundry services

Use the Azure Developer CLI with the same tenant and subscription as Azure CLI:

1. Provision the Foundry account, project, models, managed network, and
   private-endpoint role assignments.
2. Let the `postprovision` hook create and approve the self and ADLS Blob
   outbound rules. Both rules must report `Active`.
3. If a previous project has the Strategy OAuth connection, copy it without
   writing its client secret to source:

   ```powershell
   .\scripts\migrate-strategy-connection.ps1 `
     -SourceProjectEndpoint "https://<old-account>.services.ai.azure.com/api/projects/hpd-heat-hot-water"
   ```

4. Deploy the Strategy toolbox:

   ```bash
   azd deploy strategy-tools --no-prompt
   ```

5. Deploy the hosted and prompt agents:

   ```bash
   azd deploy hpd-review-agent --no-prompt
   azd deploy hpd-strategy-mcp-reader --no-prompt
   ```

6. Deploy the public app:

   ```bash
   azd deploy app --no-prompt
   ```

7. Run one Data Path Lab question. If the app returns a one-time Strategy
   consent link, open it and complete operator approval. The connection is then
   reused by the app's Managed Identity.

The `postdeploy` hooks grant the hosted agent:

- Storage Blob Data Reader on the two approved ADLS files' account; and
- Cognitive Services OpenAI User on the Foundry account.

## Verify the deployment

Check these items before retiring an earlier Foundry account:

1. The project, managed network, and both private-endpoint rules are active.
2. Confirm the router deployment name is `hpd-assistant-router` and its pool
   contains GPT-5.4 mini and GPT-5.4 nano.
3. Run both Data Path Lab questions. Each must report live ADLS, live MCP, and
   an exact match.
4. Run one Practice review and confirm citations, model attribution, tokens,
   tool status, and estimated cost.
5. Check `/health` and both the default and custom hostnames.

The current environment is live in a managed-network Foundry project. The old
account should be deleted only after these checks pass.

## Storage authentication

The public deployment uses Microsoft Entra managed identity. The storage
account does not allow shared-key authentication. Any external Strategy
connector must be configured and governed outside the public repository.

The current Storage account keeps public network access disabled. The hosted
agent reads the two allowlisted files through a managed private endpoint. It
uses Storage Blob Data Reader, not a storage key. The public app does not read
raw ADLS files directly. Anonymous Blob access and shared-key authentication
stay disabled.

