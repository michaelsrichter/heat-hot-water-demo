param(
    [Parameter(Mandatory = $true)]
    [string]$SourceProjectEndpoint,

    [string]$TargetProjectEndpoint
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$azdPath = Join-Path $env:LOCALAPPDATA "Programs\Azure Dev CLI\azd.exe"
if (-not (Test-Path $azdPath)) {
    $azdPath = (Get-Command azd -ErrorAction Stop).Source
}

Push-Location $repoRoot
try {
    if (-not $TargetProjectEndpoint) {
        $TargetProjectEndpoint = (& $azdPath env get-value AZURE_AI_PROJECT_ENDPOINT).Trim().Trim('"')
    }
    if (-not $TargetProjectEndpoint) {
        throw "The target Foundry project endpoint could not be resolved from the selected azd environment."
    }

    $sourceJson = & $azdPath ai connection show strategy-mosaic-mcp `
        --project-endpoint $SourceProjectEndpoint `
        --show-credentials `
        --output json
    if ($LASTEXITCODE -ne 0) {
        throw "Could not read the source Strategy connection."
    }

    $source = $sourceJson | ConvertFrom-Json
    $clientId = $source.credentials.clientid
    $clientSecret = $source.credentials.clientsecret
    if (-not $clientId -or -not $clientSecret) {
        throw "The source Strategy connection does not contain reusable OAuth client credentials."
    }

    & $azdPath ai connection create strategy-mosaic-mcp `
        --project-endpoint $TargetProjectEndpoint `
        --kind remote-tool `
        --target "https://studio.strategy.com/collaboration/mcp/mosaic" `
        --auth-type oauth2 `
        --authorization-url "https://studio.strategy.com/collaboration/authorize" `
        --token-url "https://studio.strategy.com/collaboration/token" `
        --refresh-url "https://studio.strategy.com/collaboration/token" `
        --client-id $clientId `
        --client-secret $clientSecret `
        --scopes "offline_access,openid,mcp:stream" `
        --force `
        --output json | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Could not create the Strategy connection in the target Foundry project."
    }

    Write-Host "Migrated the Strategy connection to $TargetProjectEndpoint."
} finally {
    Pop-Location
}
