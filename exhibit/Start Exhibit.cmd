@echo off
node "%~dp0serve.mjs" --open %*
if errorlevel 1 pause
