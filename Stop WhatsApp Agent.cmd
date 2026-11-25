@echo off
cd /d "%~dp0"
node scripts\local-agent.mjs stop
if errorlevel 1 pause
