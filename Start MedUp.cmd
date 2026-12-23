@echo off
cd /d "%~dp0"
python medup.py serve --open
if errorlevel 1 pause
