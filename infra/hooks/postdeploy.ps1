$ErrorActionPreference = "Stop"

$principalId = $env:AGENT_HPD_REVIEW_AGENT_INSTANCE_IDENTITY_PRINCIPAL_ID
$subscriptionId = $env:AZURE_SUBSCRIPTION_ID
$resourceGroup = $env:RESOURCE_GROUP_NAME
$storageAccount = $env:DATA_STORAGE_ACCOUNT_NAME

if (-not $principalId -or -not $subscriptionId -or -not $resourceGroup -or -not $storageAccount) {
    throw "The hosted-agent storage role hook is missing required azd environment values."
}

$scope = "/subscriptions/$subscriptionId/resourceGroups/$resourceGroup/providers/Microsoft.Storage/storageAccounts/$storageAccount"
$existingJson = az role assignment list `
    --subscription $subscriptionId `
    --assignee-object-id $principalId `
    --scope $scope `
    --role "Storage Blob Data Reader" `
    --output json

if ($LASTEXITCODE -ne 0) {
    throw "Could not inspect the hosted-agent storage role."
}

$existing = $existingJson | ConvertFrom-Json
if ($existing.Count -eq 0) {
    az role assignment create `
        --subscription $subscriptionId `
        --assignee-object-id $principalId `
        --assignee-principal-type ServicePrincipal `
        --role "Storage Blob Data Reader" `
        --scope $scope `
        --only-show-errors `
        --output none
    if ($LASTEXITCODE -ne 0) {
        throw "Could not grant the hosted agent read access to the ADLS benchmark files."
    }
    Write-Host "Granted Storage Blob Data Reader to the hosted agent."
} else {
    Write-Host "The hosted agent already has Storage Blob Data Reader."
}
