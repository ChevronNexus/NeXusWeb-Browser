
$w = New-Object -ComObject WScript.Shell
$shortcutPath = Join-Path $env:USERPROFILE "Desktop\NeXusWeb.lnk"
$iconPath = Join-Path $PSScriptRoot "..\src\assets\app.ico"
if (Test-Path $shortcutPath) {
    $s = $w.CreateShortcut($shortcutPath)
    $s.IconLocation = "$iconPath,0"
    $s.Save()
    Write-Host "Desktop shortcut icon updated to custom NeXusWeb logo!"
}
