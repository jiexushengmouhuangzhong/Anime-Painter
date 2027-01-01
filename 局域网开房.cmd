@echo off
cd /d "%~dp0"
set HOST=0.0.0.0
set PORT=8792
set BGM_POWERSHELL=1
where pwsh.exe >nul 2>&1 || set BGM_POWERSHELL=0
node local.js
pause
