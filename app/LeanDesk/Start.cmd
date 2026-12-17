@echo off
setlocal
cd /d "%~dp0"
set "PATH=%USERPROFILE%\.elan\bin;%PATH%"
where node >nul 2>nul
if errorlevel 1 goto node
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)"
if errorlevel 1 goto node
where lean >nul 2>nul
if errorlevel 1 goto lean
echo Checking the Lean toolchain. First use with Elan may download Lean 4.37.0.
lean --version
if errorlevel 1 goto lean
node server\dist\index.mjs --open
if errorlevel 1 pause
exit /b
:node
echo Please install Node.js LTS 22 or later from https://nodejs.org/ and reopen Start.cmd.
pause
exit /b 1
:lean
echo Please install Lean using Elan from https://lean-lang.org/install/
echo For download issues try: elan toolchain install leanprover/lean4:v4.37.0
pause
exit /b 1
