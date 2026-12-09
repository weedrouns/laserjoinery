@echo off
cd /d "%~dp0"
call npm.cmd test
set "TEST_RESULT=%ERRORLEVEL%"
pause
exit /b %TEST_RESULT%
