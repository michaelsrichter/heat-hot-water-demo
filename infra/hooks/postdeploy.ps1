$ErrorActionPreference = "Stop"

$principalId = $env:AGENT_HPD_REVIEW_AGENT_INSTANCE_IDENTITY_PRINCIPAL_ID
$subscriptionId = $env:AZURE_SUBSCRIPTION_ID
$resourceGroup = $env:RESOURCE_GROUP_NAME
$storageAccount = $env:DATA_STORAGE_ACCOUNT_NAME
$aiAccount = $env:AZURE_AI_ACCOUNT_NAME

if (-not $principalId -or -not $subscriptionId -or -not $resourceGroup -or -not $storageAccount -or -not $aiAccount) {
    throw "The hosted-agent storage role hook is missing required azd environment values."
}

function Set-AgentRole {
    param(
        [string]$Role,
        [string]$Scope,
        [string]$SuccessMessage
    )

    $existingJson = az role assignment list `
        --subscription $subscriptionId `
        --assignee-object-id $principalId `
        --scope $Scope `
        --role $Role `
        --output json

    if ($LASTEXITCODE -ne 0) {
        throw "Could not inspect the hosted-agent '$Role' role."
    }

    $existing = $existingJson | ConvertFrom-Json
    if ($existing.Count -eq 0) {
        az role assignment create `
            --subscription $subscriptionId `
            --assignee-object-id $principalId `
            --assignee-principal-type ServicePrincipal `
            --role $Role `
            --scope $Scope `
            --only-show-errors `
            --output none
        if ($LASTEXITCODE -ne 0) {
            throw "Could not grant the hosted agent '$Role'."
        }
        Write-Host $SuccessMessage
    } else {
        Write-Host "The hosted agent already has '$Role'."
    }
}

$storageScope = "/subscriptions/$subscriptionId/resourceGroups/$resourceGroup/providers/Microsoft.Storage/storageAccounts/$storageAccount"
$foundryScope = "/subscriptions/$subscriptionId/resourceGroups/$resourceGroup/providers/Microsoft.CognitiveServices/accounts/$aiAccount"

Set-AgentRole `
    -Role "Storage Blob Data Reader" `
    -Scope $storageScope `
    -SuccessMessage "Granted Storage Blob Data Reader to the hosted agent."
Set-AgentRole `
    -Role "Cognitive Services OpenAI User" `
    -Scope $foundryScope `
    -SuccessMessage "Granted Cognitive Services OpenAI User to the hosted agent."

$metadataPath = Join-Path (Resolve-Path (Join-Path $PSScriptRoot "..\..")) "frontend\build-metadata.json"
Remove-Item $metadataPath -Force -ErrorAction SilentlyContinue
