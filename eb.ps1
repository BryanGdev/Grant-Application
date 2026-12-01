# EB CLI wrapper for PowerShell
# This script makes it easy to run EB CLI commands from anywhere

$ebPath = "C:\Users\bryan\AppData\Roaming\Python\Python314\Scripts\eb.exe"

if (-Not (Test-Path $ebPath)) {
    Write-Host "Error: EB CLI not found at $ebPath" -ForegroundColor Red
    Write-Host "Install with: pip install awsebcli" -ForegroundColor Yellow
    exit 1
}

# Pass all arguments to the EB CLI
& $ebPath @args
