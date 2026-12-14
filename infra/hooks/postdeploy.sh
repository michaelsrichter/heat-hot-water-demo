#!/usr/bin/env sh
set -eu

principal_id="${AGENT_HPD_REVIEW_AGENT_INSTANCE_IDENTITY_PRINCIPAL_ID:-}"
subscription_id="${AZURE_SUBSCRIPTION_ID:-}"
resource_group="${RESOURCE_GROUP_NAME:-}"
storage_account="${DATA_STORAGE_ACCOUNT_NAME:-}"
ai_account="${AZURE_AI_ACCOUNT_NAME:-}"

if [ -z "$principal_id" ] || [ -z "$subscription_id" ] || [ -z "$resource_group" ] || [ -z "$storage_account" ] || [ -z "$ai_account" ]; then
  echo "The hosted-agent storage role hook is missing required azd environment values." >&2
  exit 1
fi

set_agent_role() {
  role="$1"
  scope="$2"
  success_message="$3"
  existing="$(az role assignment list \
    --subscription "$subscription_id" \
    --assignee-object-id "$principal_id" \
    --scope "$scope" \
    --role "$role" \
    --query "length(@)" \
    --output tsv)"

  if [ "$existing" -eq 0 ]; then
    az role assignment create \
      --subscription "$subscription_id" \
      --assignee-object-id "$principal_id" \
      --assignee-principal-type ServicePrincipal \
      --role "$role" \
      --scope "$scope" \
      --only-show-errors \
      --output none
    echo "$success_message"
  else
    echo "The hosted agent already has '$role'."
  fi
}

storage_scope="/subscriptions/$subscription_id/resourceGroups/$resource_group/providers/Microsoft.Storage/storageAccounts/$storage_account"
foundry_scope="/subscriptions/$subscription_id/resourceGroups/$resource_group/providers/Microsoft.CognitiveServices/accounts/$ai_account"

set_agent_role \
  "Storage Blob Data Reader" \
  "$storage_scope" \
  "Granted Storage Blob Data Reader to the hosted agent."
set_agent_role \
  "Cognitive Services OpenAI User" \
  "$foundry_scope" \
  "Granted Cognitive Services OpenAI User to the hosted agent."

rm -f "$(git rev-parse --show-toplevel)/frontend/build-metadata.json"
