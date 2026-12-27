Add-Type -AssemblyName System.Drawing
$jpgPath = "f:\NeXusWeb\prototype V7\V7.5.0\src\assets\chevron_nexus_logo.jpg"
$icoPath1 = "f:\NeXusWeb\prototype V7\V7.5.0\src\assets\app.ico"
$icoPath2 = "f:\NeXusWeb\prototype V7\V7.5.0\src\assets\icon.ico"

$img = [System.Drawing.Bitmap]::FromFile($jpgPath)
$thumb = New-Object System.Drawing.Bitmap(256, 256)
$g = [System.Drawing.Graphics]::FromImage($thumb)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.DrawImage($img, 0, 0, 256, 256)
$g.Dispose()

$hIcon = $thumb.GetHicon()
$icon = [System.Drawing.Icon]::FromHandle($hIcon)
$fs1 = New-Object System.IO.FileStream($icoPath1, [System.IO.FileMode]::Create)
$icon.Save($fs1)
$fs1.Close()

$fs2 = New-Object System.IO.FileStream($icoPath2, [System.IO.FileMode]::Create)
$icon.Save($fs2)
$fs2.Close()

$img.Dispose()
$thumb.Dispose()
Write-Host "Icons generated successfully!"
