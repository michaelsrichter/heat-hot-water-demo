#!/usr/bin/env sh
set -eu

principal_id="${AGENT_HPD_REVIEW_AGENT_INSTANCE_IDENTITY_PRINCIPAL_ID:-}"
subscription_id="${AZURE_SUBSCRIPTION_ID:-}"
resource_group="${RESOURCE_GROUP_NAME:-}"
storage_account="${DATA_STORAGE_ACCOUNT_NAME:-}"

if [ -z "$principal_id" ] || [ -z "$subscription_id" ] || [ -z "$resource_group" ] || [ -z "$storage_account" ]; then
  echo "The hosted-agent storage role hook is missing required azd environment values." >&2
  exit 1
fi

scope="/subscriptions/$subscription_id/resourceGroups/$resource_group/providers/Microsoft.Storage/storageAccounts/$storage_account"
existing="$(az role assignment list \
  --subscription "$subscription_id" \
  --assignee-object-id "$principal_id" \
  --scope "$scope" \
  --role "Storage Blob Data Reader" \
  --query "length(@)" \
  --output tsv)"

if [ "$existing" -eq 0 ]; then
  az role assignment create \
    --subscription "$subscription_id" \
    --assignee-object-id "$principal_id" \
    --assignee-principal-type ServicePrincipal \
    --role "Storage Blob Data Reader" \
    --scope "$scope" \
    --only-show-errors \
    --output none
  echo "Granted Storage Blob Data Reader to the hosted agent."
else
  echo "The hosted agent already has Storage Blob Data Reader."
fi
