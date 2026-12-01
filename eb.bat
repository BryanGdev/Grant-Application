@echo off
REM EB CLI wrapper for Windows Command Prompt and GitBash
REM This simplifies running eb commands

setlocal enabledelayedexpansion

REM EB CLI location
set "EB_EXE=C:\Users\bryan\AppData\Roaming\Python\Python314\Scripts\eb.exe"

REM Check if EB exists
if not exist "!EB_EXE!" (
    echo Error: EB CLI not found at !EB_EXE!
    echo Install with: pip install awsebcli
    exit /b 1
)

REM If no arguments, default to 'deploy'
if "%1"=="" (
    set "CMD=deploy"
) else (
    set "CMD=%*"
)

REM Run EB
"!EB_EXE!" !CMD!
