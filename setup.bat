@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (python -m venv .venv) else (py -3 -m venv .venv)
if errorlevel 1 (echo Python setup failed. Install Python 3.10 or later.) else (echo Setup complete. No external packages required. Double-click run.bat.)
pause
