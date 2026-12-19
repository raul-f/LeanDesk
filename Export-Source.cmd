@echo off
setlocal
py -3 -I "%~dp0tools\export-source.py"
if errorlevel 1 (
  pause
  exit /b 1
)
exit /b 0
