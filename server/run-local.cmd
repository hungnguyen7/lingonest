@echo off
rem Runs the LingoNest server on this computer (Windows). See docs\local-setup.md.
rem   run-local.cmd              run in this window (or double-click it)
rem   run-local.cmd --install    start in the background at every login
rem   run-local.cmd --uninstall  undo that
setlocal
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" goto run
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY goto nopython
%PY% -m venv .venv
if not exist ".venv\Scripts\python.exe" goto nopython
:run
".venv\Scripts\python.exe" run_local.py %*
pause
exit /b
:nopython
if exist .venv rmdir /s /q .venv
echo Install Python 3.10 or later from https://www.python.org/downloads/
echo (tick "Add python.exe to PATH"), then run this again.
pause
exit /b 1
