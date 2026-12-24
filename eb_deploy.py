#!/usr/bin/env python
"""
EB CLI wrapper using Python module directly
Usage: python eb_deploy.py <command> [options]
Example: python eb_deploy.py deploy
"""

import sys
import os

# Change to the application directory
os.chdir(r"C:\Users\bryan\Mental Health WS\grant-platform")

# Import ebcli and run it
try:
    from ebcli.cli import main as eb_main
    
    # Set up sys.argv with the command
    # First argument is the script name, rest are the actual arguments
    sys.argv = ["eb"] + sys.argv[1:]
    
    # Run EB CLI
    eb_main()
except ImportError as e:
    print(f"ERROR: Could not import ebcli: {e}")
    print("Install with: pip install awsebcli")
    sys.exit(1)
except SystemExit as e:
    # eb_main() calls sys.exit(), which we want to pass through
    sys.exit(e.code if e.code is not None else 0)
except Exception as e:
    print(f"ERROR: {e}")
    sys.exit(1)
