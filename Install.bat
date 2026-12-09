@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (echo Node.js 22 or newer is required. & pause & exit /b 1)
where npm.cmd >nul 2>&1 || (echo npm is required. & pause & exit /b 1)
node -e "if(+process.versions.node.split('.')[0]<22)process.exit(1)" || (echo Node.js 22 or newer is required. & pause & exit /b 1)
call npm.cmd ci --offline --ignore-scripts --no-audit --no-fund
if errorlevel 1 (echo Installation failed. & pause & exit /b 1)
call "%~dp0Build.bat"
if errorlevel 1 exit /b 1
echo Installation complete. Use Start.bat to launch.
pause
