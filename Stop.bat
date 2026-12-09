@echo off
cd /d "%~dp0"
node stop.js
set "STOP_RESULT=%ERRORLEVEL%"
pause
exit /b %STOP_RESULT%
