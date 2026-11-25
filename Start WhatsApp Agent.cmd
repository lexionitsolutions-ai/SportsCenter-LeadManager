@echo off
cd /d "%~dp0"
node scripts\local-agent.mjs start
if errorlevel 1 pause
