@echo off
title 60 SECONDS TO BETRAYAL - PWA Launcher
cd /d "%~dp0"

where py >nul 2>nul
if %errorlevel%==0 (
    py -3 serve_app.py %*
    goto :end
)

where python >nul 2>nul
if %errorlevel%==0 (
    python serve_app.py %*
    goto :end
)

echo ERROR: Python 3 is required to run serve_app.py.
echo Download Python 3 from https://www.python.org/downloads/
pause
exit /b 1

:end
if %errorlevel% neq 0 pause
