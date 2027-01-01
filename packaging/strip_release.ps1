param(
    [string]$SourceDir = (Join-Path $PSScriptRoot "..\src-cef\target\release"),
    [string]$OutDir = (Join-Path $PSScriptRoot "..\dist\NeXusWeb-V11.5-win32-x64")
)
$ErrorActionPreference = "Stop"

if (Test-Path $OutDir) { Remove-Item $OutDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
New-Item -ItemType Directory -Force -Path "$OutDir\locales" | Out-Null

$skipFiles = @(
    "bootstrap.exe",
    "bootstrapc.exe",
    "CREDITS.html",
    "nexusweb_v11_5.dll",
    "nexusweb_v11_5.dll.exp",
    "nexusweb_v11_5.dll.lib",
    "nexusweb_v11_5.pdb",
    "NeXusWeb-V11.5.pdb",
    "libcef.lib",
    "libcef_dll_wrapper.lib"
)

Get-ChildItem $SourceDir -File | ForEach-Object {
    if ($skipFiles -contains $_.Name -or $_.Extension -eq ".pdb" -or $_.Extension -eq ".lib" -or $_.Extension -eq ".exp") {
        return
    }
    Copy-Item $_.FullName (Join-Path $OutDir $_.Name) -Force
}

# Keep en-US.pak only (saves ~50 MB across 219 unused locales).
Copy-Item (Join-Path $SourceDir "locales\en-US.pak") (Join-Path $OutDir "locales\en-US.pak") -Force
Copy-Item (Join-Path $SourceDir "dist") (Join-Path $OutDir "dist") -Recurse -Force

$totalMB = (Get-ChildItem $OutDir -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
$origMB = ((Get-ChildItem $SourceDir -File | Measure-Object Length -Sum).Sum + (Get-ChildItem "$SourceDir\locales" -File | Measure-Object Length -Sum).Sum + (Get-ChildItem "$SourceDir\dist" -Recurse -File | Measure-Object Length -Sum).Sum) / 1MB
Write-Output ("Portable bundle ready: {0}" -f $OutDir)
Write-Output ("Size: {0:N2} MB (stripped from {1:N2} MB — saved {2:N2} MB)" -f $totalMB, $origMB, ($origMB - $totalMB))