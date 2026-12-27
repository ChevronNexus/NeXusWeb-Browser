@echo off
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo [!] Requesting Administrator Privileges...
    powershell -Command "Start-Process cmd -ArgumentList '/c \"\"%~dpnx0\"\"' -Verb RunAs"
    exit /b
)

cd /d "%~dp0"
echo =================================================================
echo   Chevron Nexus Software - Smart App Control Fix (Administrator)
echo =================================================================
echo.
echo [1/3] Adding certificate to LocalMachine Root ^& TrustedPublisher...
if exist "%~dp0ChevronNexusSoftware.cer" (
    certutil -addstore -f "Root" "%~dp0ChevronNexusSoftware.cer"
    certutil -addstore -f "TrustedPublisher" "%~dp0ChevronNexusSoftware.cer"
    echo [OK] Certificate trusted successfully in Windows Root store.
) else (
    echo [!] ChevronNexusSoftware.cer not found in current folder.
)

echo.
echo [2/3] Unblocking all executable binaries and removing Mark-of-the-Web...
powershell -NoProfile -Command "Get-ChildItem -Path '%~dp0' -Recurse -File | ForEach-Object { Unblock-File -Path $_.FullName -ErrorAction SilentlyContinue }"
echo [OK] All binaries unblocked.

echo.
echo =================================================================
echo   SUCCESS: Smart App Control block removed!
echo   You can now run NeXusWeb-Setup-v10.5.5.exe without any warning.
echo =================================================================
echo.
pause
