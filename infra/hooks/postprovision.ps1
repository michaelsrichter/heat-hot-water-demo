$ErrorActionPreference = "Stop"

$subscriptionId = $env:AZURE_SUBSCRIPTION_ID
$resourceGroup = $env:RESOURCE_GROUP_NAME
$accountName = $env:AZURE_AI_ACCOUNT_NAME
$storageAccount = $env:DATA_STORAGE_ACCOUNT_NAME

if (-not $subscriptionId -or -not $resourceGroup -or -not $accountName -or -not $storageAccount) {
    throw "The Foundry managed-network hook is missing required azd environment values."
}

$accountId = "/subscriptions/$subscriptionId/resourceGroups/$resourceGroup/providers/Microsoft.CognitiveServices/accounts/$accountName"
$storageId = "/subscriptions/$subscriptionId/resourceGroups/$resourceGroup/providers/Microsoft.Storage/storageAccounts/$storageAccount"

function Set-ManagedOutboundRule {
    param(
        [string]$RuleName,
        [string]$Destination,
        [string]$SubresourceTarget
    )

    for ($attempt = 1; $attempt -le 6; $attempt++) {
        az cognitiveservices account managed-network outbound-rule set `
            --subscription $subscriptionId `
            --resource-group $resourceGroup `
            --name $accountName `
            --rule $RuleName `
            --type privateendpoint `
            --destination $Destination `
            --subresource-target $SubresourceTarget `
            --only-show-errors `
            --output none

        if ($LASTEXITCODE -eq 0) {
            Write-Host "Managed outbound rule '$RuleName' is configured."
            break
        }

        if ($attempt -eq 6) {
            throw "Could not configure managed outbound rule '$RuleName' after six attempts."
        }

        Write-Host "Managed network RBAC may still be propagating; retrying '$RuleName'."
        Start-Sleep -Seconds 30
    }
}

for ($attempt = 1; $attempt -le 10; $attempt++) {
    $ruleJson = az cognitiveservices account managed-network outbound-rule show `
        --subscription $subscriptionId `
        --resource-group $resourceGroup `
        --name $accountName `
        --rule $RuleName `
        --output json
    if ($LASTEXITCODE -eq 0) {
        $rule = $ruleJson | ConvertFrom-Json
        if ($rule.properties.status -eq "Active") {
            Write-Host "Managed outbound rule '$RuleName' is active."
            return
        }
    }
    if ($attempt -eq 10) {
        throw "Managed outbound rule '$RuleName' did not become active."
    }
    Start-Sleep -Seconds 30
}

Set-ManagedOutboundRule -RuleName "aiservices-account-rule" -Destination $accountId -SubresourceTarget "account"
Set-ManagedOutboundRule -RuleName "storage-blob-rule" -Destination $storageId -SubresourceTarget "blob"
