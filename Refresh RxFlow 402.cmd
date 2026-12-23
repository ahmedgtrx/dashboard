@echo off
cd /d "%~dp0"
python rx402.py && python medup.py index
pause
