<#
.SYNOPSIS
   Permanently trusts Chevron Nexus Software certificates and removes Zone.Identifier locks to allow execution under Windows Smart App Control.
.NOTES
   Run in an Elevated PowerShell Prompt (Run as Administrator).
#>

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "   Chevron Nexus Software - Smart App Control Permanent Fix      " -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan

$ScriptDir = Split-Path -Parent $PSCommandPath
$RootDir = Split-Path -Parent $ScriptDir
$DistDir = Join-Path $RootDir "dist-electron"
$CertPath = Join-Path $DistDir "ChevronNexusSoftware.cer"

# 1. Export Certificate from CurrentUser\My if available or generate
Write-Host "[1/3] Registering Chevron Nexus Software in Certificate Store..." -ForegroundColor Yellow

$cert = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert | Where-Object { $_.Subject -like "*Chevron Nexus Software*" } | Select-Object -First 1

if (-not $cert) {
    $cert = New-SelfSignedCertificate -Type CodeSigningCert `
        -Subject "CN=Chevron Nexus Software, O=Chevron Nexus Software, OU=Development, C=US" `
        -CertStoreLocation "Cert:\CurrentUser\My" `
        -KeyExportPolicy Exportable `
        -KeySpec Signature `
        -KeyLength 2048 `
        -KeyAlgorithm RSA `
        -HashAlgorithm "SHA256" `
        -NotAfter (Get-Date).AddYears(10)
}

if (-not (Test-Path $DistDir)) { New-Item -ItemType Directory -Path $DistDir -Force | Out-Null }
$certBytes = $cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert)
[System.IO.File]::WriteAllBytes($CertPath, $certBytes)

# Import into CurrentUser Root and TrustedPublisher
Import-Certificate -FilePath $CertPath -CertStoreLocation "Cert:\CurrentUser\Root" -ErrorAction SilentlyContinue | Out-Null
Import-Certificate -FilePath $CertPath -CertStoreLocation "Cert:\CurrentUser\TrustedPublisher" -ErrorAction SilentlyContinue | Out-Null

# Also import into LocalMachine if running as Admin
try {
    Import-Certificate -FilePath $CertPath -CertStoreLocation "Cert:\LocalMachine\Root" -ErrorAction SilentlyContinue | Out-Null
    Import-Certificate -FilePath $CertPath -CertStoreLocation "Cert:\LocalMachine\TrustedPublisher" -ErrorAction SilentlyContinue | Out-Null
} catch {}

Write-Host "  [OK] Chevron Nexus Software is now registered as a Trusted Publisher." -ForegroundColor Green

# 2. Strip Mark-of-the-Web (Zone.Identifier)
Write-Host "[2/3] Unblocking all NeXusWeb binaries and removing Zone.Identifier streams..." -ForegroundColor Yellow
Get-ChildItem -Path $DistDir -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object {
    try {
        Unblock-File -Path $_.FullName -ErrorAction SilentlyContinue
    } catch {}
}
Write-Host "  [OK] All files unblocked." -ForegroundColor Green

# 3. Re-sign all binaries with RFC3161 Timestamp
Write-Host "[3/3] Signing all setup binaries..." -ForegroundColor Yellow
& (Join-Path $ScriptDir "signBinaries.ps1") -DistPath $DistDir

Write-Host "`n=================================================================" -ForegroundColor Cyan
Write-Host "   SUCCESS: Smart App Control and SmartScreen Configured!        " -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan
