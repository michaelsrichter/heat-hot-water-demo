$ErrorActionPreference = "Stop"

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Push-Location $repositoryRoot
try {
    $commit = (git rev-parse --short=12 HEAD).Trim()
    if ($LASTEXITCODE -ne 0 -or -not $commit) {
        throw "Could not resolve the release commit."
    }

    $message = (git log -1 --pretty=%s).Trim()
    @{
        commit  = $commit
        message = $message
    } | ConvertTo-Json -Compress |
        Set-Content -Path "frontend\build-metadata.json" -Encoding utf8NoBOM
} finally {
    Pop-Location
}

Write-Host "Prepared frontend build metadata for commit $commit."
