@echo off
cd /d "%~dp0"
call "%~dp0Build.bat" || exit /b 1
title LaserJoinery Local Server
node server.js --open
if errorlevel 1 (echo Startup failed. & pause & exit /b 1)
