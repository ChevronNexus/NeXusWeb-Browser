$procs = Get-Process electron -ErrorAction SilentlyContinue
if (-not $procs) {
    Write-Host "No electron processes running."
    exit
}
$pids = $procs.Id
Write-Host "Monitoring Electron PIDs: $($pids -join ', ')"

$samples = (Get-Counter '\GPU Engine(*)\Utilization Percentage' -SampleInterval 1 -MaxSamples 2).CounterSamples
$matched = $samples | Where-Object {
    $p = $_.Path
    $match = $false
    foreach ($id in $pids) {
        if ($p -like "*pid_$id*") {
            $match = $true
            break
        }
    }
    return ($match -and $_.CookedValue -gt 0.01)
}

foreach ($item in $matched) {
    [PSCustomObject]@{
        Engine = ($item.Path -replace '.*engtype_([^\)]+)\).*', '$1')
        PID = ($item.Path -replace '.*pid_(\d+)_.*', '$1')
        UsagePct = [Math]::Round($item.CookedValue, 2)
    } | Format-Table -AutoSize
}
