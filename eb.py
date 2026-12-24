#!/usr/bin/env python3
"""
EB CLI Wrapper - Run this from GitBash or PowerShell to access EB commands
Usage: python eb.py deploy
"""

import subprocess
import sys
import os

def main():
    # Change to script directory (project root)
    script_dir = os.path.dirname(os.path.abspath(__file__))
    os.chdir(script_dir)
    
    # EB CLI installed via Python
    eb_path = r"C:\Users\bryan\AppData\Roaming\Python\Python314\Scripts\eb.exe"
    
    if not os.path.exists(eb_path):
        print(f"❌ Error: EB CLI not found at: {eb_path}")
        print("Install with: pip install awsebcli")
        return 1
    
    # If no arguments, default to 'deploy'
    if len(sys.argv) == 1:
        cmd = ["deploy"]
    else:
        cmd = sys.argv[1:]
    
    print(f"🚀 Running: eb {' '.join(cmd)}")
    print("-" * 60)
    
    # Run EB CLI
    try:
        result = subprocess.run([eb_path] + cmd, 
                              stdout=subprocess.PIPE, 
                              stderr=subprocess.STDOUT,
                              universal_newlines=True)
        
        # Print output
        if result.stdout:
            print(result.stdout)
        
        return result.returncode
    
    except Exception as e:
        print(f"❌ Error running EB CLI: {e}")
        return 1

if __name__ == "__main__":
    sys.exit(main())
