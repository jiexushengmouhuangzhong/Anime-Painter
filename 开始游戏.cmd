@echo off
cd /d "%~dp0"
set PORT=8791
set BGM_POWERSHELL=1
where pwsh.exe >nul 2>&1 || set BGM_POWERSHELL=0
echo http://127.0.0.1:8791/
start "" "http://127.0.0.1:8791/"
node local.js
pause
