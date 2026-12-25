@echo off
title 60 SECONDS TO BETRAYAL - Native Python Edition
cd /d "%~dp0"

where py >nul 2>nul
if %errorlevel%==0 (
    py -3 main.py %*
    goto :end
)

where python >nul 2>nul
if %errorlevel%==0 (
    python main.py %*
    goto :end
)

echo ERROR: Python 3 with pygame-ce is required.
pause
exit /b 1

:end
if %errorlevel% neq 0 pause
