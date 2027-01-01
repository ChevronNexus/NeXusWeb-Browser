param(
    [Parameter(Mandatory = $true)][string]$InstallerPath,
    [string]$Version = "11.5.0",
    [string]$OutManifest = (Join-Path $PSScriptRoot "..\dist\setup-manifest.json")
)
$ErrorActionPreference = "Stop"

$item = Get-Item $InstallerPath
$hash = (Get-FileHash -Path $item.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
$manifest = [ordered]@{
    version = $Version
    channel = "stable"
    engine = "cef-chromium-158"
    installerName = $item.Name
    installerSize = $item.Length
    setupSha256 = $hash
    publishedAt = (Get-Date).ToUniversalTime().ToString("o")
}
$dir = Split-Path $OutManifest -Parent
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
$manifest | ConvertTo-Json -Depth 4 | Set-Content -Path $OutManifest -Encoding UTF8
Write-Output ("Wrote {0} (SHA-256: {1})" -f $OutManifest, $hash)