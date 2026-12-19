@echo off
title Blue Card Command Trainer
cd /d "%~dp0"
echo.
echo   Starting the Blue Card Command Trainer...
echo.
start "" http://localhost:8099
python serve.py 8099
if errorlevel 1 (
  echo.
  echo   Python was not found. Install it from https://python.org
  echo   or just double-click index.html for solo practice.
  pause
)
