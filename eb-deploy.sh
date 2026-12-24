#!/bin/bash
# Elastic Beanstalk deployment helper script for grant-platform

set -e

ENVIRONMENT_NAME="grant-app-env"
APP_NAME="grant-platform"
REGION="us-east-1"

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

print_status() {
    echo -e "${GREEN}[*]${NC} $1"
}

print_error() {
    echo -e "${RED}[!]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[?]${NC} $1"
}

# Check if EB CLI is installed
check_eb_cli() {
    if ! command -v eb &> /dev/null; then
        print_error "EB CLI not found. Install with: pip install awsebcli or npm install -g awsebcli"
        exit 1
    fi
    print_status "EB CLI found"
}

# Deploy application
deploy() {
    print_status "Starting deployment to $ENVIRONMENT_NAME..."
    eb deploy
    print_status "Deployment command sent"
}

# Check environment status
status() {
    print_status "Checking environment status..."
    eb status
}

# View real-time health
health() {
    print_status "Checking environment health..."
    eb health --refresh
}

# View logs
logs() {
    print_status "Retrieving environment logs..."
    eb logs --all || print_warning "Could not retrieve logs via EB CLI, check console instead"
}

# SSH into instance
ssh_instance() {
    print_status "Connecting to instance..."
    eb ssh
}

# Check if app is responding
test_app() {
    print_status "Testing application endpoint..."
    URL=$(eb open --print-url)
    if [ -z "$URL" ]; then
        URL="https://$ENVIRONMENT_NAME.eba-snt2knfj.us-east-1.elasticbeanstalk.com"
    fi
    
    print_status "Testing URL: $URL"
    
    HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" "$URL" || echo "000")
    
    if [ "$HTTP_CODE" == "200" ]; then
        print_status "✓ Application is responding with HTTP 200"
        return 0
    elif [ "$HTTP_CODE" == "000" ]; then
        print_error "✗ Unable to reach application - check URL or network"
        return 1
    else
        print_error "✗ Application returned HTTP $HTTP_CODE (expected 200)"
        return 1
    fi
}

# Full deployment workflow
full_deploy() {
    print_status "Starting full deployment workflow..."
    
    # Verify everything is committed
    if ! git diff-index --quiet HEAD --; then
        print_warning "Uncommitted changes detected. Committing..."
        git add -A
        git commit -m "Pre-deployment changes"
    fi
    
    print_status "Step 1/5: Verifying EB CLI..."
    check_eb_cli
    
    print_status "Step 2/5: Checking current environment status..."
    eb status
    
    print_status "Step 3/5: Deploying application..."
    deploy
    
    print_status "Step 4/5: Waiting for deployment to complete (this may take 2-5 minutes)..."
    # Wait and check status multiple times
    for i in {1..30}; do
        sleep 10
        HEALTH=$(eb health --refresh 2>/dev/null | grep -i "environment health" | head -1 || echo "Unknown")
        echo -n "."
        
        # Check if environment is ready
        eb status | grep -q "Ready" && break
    done
    echo ""
    
    print_status "Step 5/5: Verifying deployment..."
    test_app
    
    print_status "Deployment workflow completed!"
}

# Show help
show_help() {
    cat << EOF
Grant Platform - Elastic Beanstalk Deployment Helper

Usage: ./eb-deploy.sh [COMMAND]

Commands:
    deploy          Deploy the application immediately
    status          Check current environment status
    health          View real-time environment health
    logs            Retrieve environment logs
    ssh             SSH into an instance
    test            Test if application is responding
    full            Run complete deployment workflow with verification
    help            Show this help message

Examples:
    ./eb-deploy.sh deploy      # Deploy code and wait
    ./eb-deploy.sh health      # Check if everything is healthy
    ./eb-deploy.sh logs        # View detailed logs
    ./eb-deploy.sh full        # Full deployment from commit to verification

Environment: $ENVIRONMENT_NAME
Region: $REGION

EOF
}

# Main script logic
main() {
    if [ $# -eq 0 ]; then
        show_help
        exit 0
    fi
    
    case "$1" in
        deploy)
            check_eb_cli
            deploy
            ;;
        status)
            check_eb_cli
            status
            ;;
        health)
            check_eb_cli
            health
            ;;
        logs)
            check_eb_cli
            logs
            ;;
        ssh)
            check_eb_cli
            ssh_instance
            ;;
        test)
            test_app
            ;;
        full)
            check_eb_cli
            full_deploy
            ;;
        help|--help|-h)
            show_help
            ;;
        *)
            print_error "Unknown command: $1"
            show_help
            exit 1
            ;;
    esac
}

main "$@"
