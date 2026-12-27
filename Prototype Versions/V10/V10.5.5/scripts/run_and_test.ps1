Start-Process -FilePath ".\node_modules\.bin\electron.cmd" -ArgumentList ". https://www.youtube.com/watch?v=xQaMR72mUD4"
Write-Host "Waiting 12 seconds for NeXusWeb and YouTube to load..."
Start-Sleep -Seconds 12

$procs = Get-Process electron -ErrorAction SilentlyContinue
if ($procs) {
    Write-Host "Found Electron processes:"
    $procs | Format-Table Id, ProcessName, WorkingSet64
    & .\scripts\check_gpu.ps1
    Start-Sleep -Seconds 2
    & .\scripts\check_gpu.ps1
} else {
    Write-Host "No electron processes found!"
}

Write-Host "Cleaning up Electron processes..."
Stop-Process -Name electron -Force -ErrorAction SilentlyContinue
