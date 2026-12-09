@echo off
cd /d "%~dp0"
node build.js
if errorlevel 1 (echo Build failed. & pause & exit /b 1)
