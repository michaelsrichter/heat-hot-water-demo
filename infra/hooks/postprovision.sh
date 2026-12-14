#!/usr/bin/env sh
set -eu

subscription_id="${AZURE_SUBSCRIPTION_ID:-}"
resource_group="${RESOURCE_GROUP_NAME:-}"
account_name="${AZURE_AI_ACCOUNT_NAME:-}"
storage_account="${DATA_STORAGE_ACCOUNT_NAME:-}"

if [ -z "$subscription_id" ] || [ -z "$resource_group" ] || [ -z "$account_name" ] || [ -z "$storage_account" ]; then
  echo "The Foundry managed-network hook is missing required azd environment values." >&2
  exit 1
fi

account_id="/subscriptions/$subscription_id/resourceGroups/$resource_group/providers/Microsoft.CognitiveServices/accounts/$account_name"
storage_id="/subscriptions/$subscription_id/resourceGroups/$resource_group/providers/Microsoft.Storage/storageAccounts/$storage_account"

set_managed_outbound_rule() {
  rule_name="$1"
  destination="$2"
  subresource_target="$3"
  attempt=1

  while [ "$attempt" -le 6 ]; do
    if az cognitiveservices account managed-network outbound-rule set \
      --subscription "$subscription_id" \
      --resource-group "$resource_group" \
      --name "$account_name" \
      --rule "$rule_name" \
      --type privateendpoint \
      --destination "$destination" \
      --subresource-target "$subresource_target" \
      --only-show-errors \
      --output none; then
      echo "Managed outbound rule '$rule_name' is configured."
      break
    fi

    if [ "$attempt" -eq 6 ]; then
      echo "Could not configure managed outbound rule '$rule_name' after six attempts." >&2
      return 1
    fi

    echo "Managed network RBAC may still be propagating; retrying '$rule_name'."
    attempt=$((attempt + 1))
    sleep 30
  done

  attempt=1
  while [ "$attempt" -le 10 ]; do
    status="$(az cognitiveservices account managed-network outbound-rule show \
      --subscription "$subscription_id" \
      --resource-group "$resource_group" \
      --name "$account_name" \
      --rule "$rule_name" \
      --query "properties.status" \
      --output tsv 2>/dev/null || true)"
    if [ "$status" = "Active" ]; then
      echo "Managed outbound rule '$rule_name' is active."
      return 0
    fi
    if [ "$attempt" -eq 10 ]; then
      echo "Managed outbound rule '$rule_name' did not become active." >&2
      return 1
    fi
    attempt=$((attempt + 1))
    sleep 30
  done
}

set_managed_outbound_rule "aiservices-account-rule" "$account_id" "account"
set_managed_outbound_rule "storage-blob-rule" "$storage_id" "blob"
