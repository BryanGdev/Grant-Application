# Elastic Beanstalk Deployment Guide

## Overview
This guide explains how to deploy the Goodgrant application to AWS Elastic Beanstalk with Bedrock AI Agent integration.

## Prerequisites

1. **AWS Account** with appropriate permissions
2. **AWS CLI** installed and configured
3. **Elastic Beanstalk CLI** (`eb` command)
4. **GitHub repository** at BryanGdev/Grant-Application
5. **AWS Bedrock Agent** created and deployed

## Step 1: Set Up AWS Bedrock Agent

### Create a Bedrock Agent for Grant Analysis

1. Go to AWS Bedrock Console → Agents
2. Click "Create Agent"
3. Configure agent details:
   - **Name**: `grant-discovery-agent`
   - **Description**: AI agent for grant discovery and analysis
   - **Foundation Model**: Choose Claude 3 Opus
   
4. Create Action Groups:
   - **Grant Analysis**: Analyze grant opportunities for fit
   - **Proposal Generation**: Generate proposal drafts
   - **Funder Research**: Research funder requirements
   - **Grant Discovery**: Search and discover opportunities

5. Deploy the agent and note:
   - Agent ID (e.g., `XXXXX`)
   - Agent Alias ID (usually `TSTALIASID` for testing)

## Step 2: Prepare Application for Deployment

### Install Dependencies
```bash
npm install
```

### Build Locally
```bash
npm run build
```

### Test Production Build
```bash
npm run build
npm start
# Visit http://localhost:3000
```

## Step 3: Configure Environment Variables

Update `.env.production` with your AWS and Bedrock credentials:

```
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your_access_key
AWS_SECRET_ACCESS_KEY=your_secret_key
BEDROCK_AGENT_ID=your_agent_id
BEDROCK_AGENT_ALIAS_ID=TSTALIASID
NODE_ENV=production
PORT=3000
DATABASE_URL=your_database_url
```

## Step 4: Initialize Elastic Beanstalk

```bash
# Install EB CLI if not already installed
# On Windows (PowerShell as Admin):
# pip install awsebcli

# Initialize Elastic Beanstalk
eb init -p "Node.js 24 running on 64bit Amazon Linux 2" grant-application --region us-east-1

# Create environment
eb create grant-application-prod --instance-type t3.medium --envvars NODE_ENV=production,AWS_REGION=us-east-1
```

## Step 5: Set Environment Variables in Elastic Beanstalk

```bash
# Set Bedrock-related variables
eb setenv \
  BEDROCK_AGENT_ID=your_agent_id \
  BEDROCK_AGENT_ALIAS_ID=TSTALIASID \
  AWS_REGION=us-east-1 \
  DATABASE_URL=your_database_url \
  JWT_SECRET=your_jwt_secret
```

## Step 6: Deploy to Elastic Beanstalk

```bash
# Deploy the latest code
eb deploy

# Monitor deployment
eb logs

# View environment status
eb status
```

## Step 7: Configure IAM Role for Bedrock

The Elastic Beanstalk EC2 instance needs IAM permissions for Bedrock:

1. Go to IAM Console
2. Find the role: `aws-elasticbeanstalk-ec2-role`
3. Add inline policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "bedrock:InvokeAgent"
      ],
      "Resource": "arn:aws:bedrock:us-east-1::agent/YOUR_AGENT_ID"
    },
    {
      "Effect": "Allow",
      "Action": [
        "bedrock:InvokeModel"
      ],
      "Resource": "arn:aws:bedrock:us-east-1::foundation-model/*"
    }
  ]
}
```

## Step 8: Monitor and Troubleshoot

### View Logs
```bash
eb logs --all
```

### SSH into Instance
```bash
eb ssh
# Then check logs:
# tail -f /var/log/eb-engine.log
# tail -f /var/log/node-startup.log
```

### Test Bedrock Integration
```bash
curl -X POST http://your-eb-url/api/ai/bedrock \
  -H "Content-Type: application/json" \
  -d '{
    "action": "invoke",
    "sessionId": "test-session",
    "inputText": "What are common grant requirements?"
  }'
```

## Step 9: Set Up HTTPS

1. Request SSL certificate in AWS Certificate Manager
2. Update Application Load Balancer to use HTTPS
3. Configure automatic HTTP→HTTPS redirect in `.ebextensions/02_nginx.config`

## Step 10: Set Up Custom Domain

1. Update DNS records to point to your Elastic Beanstalk domain
2. Configure health check endpoint at `/health`

## Troubleshooting

### Bedrock Agent Not Responding
- Check Agent is published
- Verify IAM role has permissions
- Check CloudWatch logs for errors
- Ensure agent ID and alias ID are correct

### Application Not Starting
- SSH into instance and check logs
- Verify Node.js version matches
- Check environment variables are set
- Verify database connectivity

### High Latency
- Check instance type (upgrade if needed)
- Monitor Bedrock API latency
- Consider caching common responses
- Implement request throttling

## Scaling Configuration

For production use:

```bash
# Create auto-scaling configuration
eb config

# Set min/max instances in .ebextensions/03_app.config
```

## Monitoring

Set up CloudWatch alarms for:
- CPU usage
- Error rate
- Response time
- Database connections
- Bedrock API latency

## Useful Commands

```bash
# Terminate environment
eb terminate

# View environment config
eb printenv

# Update application code
eb deploy

# Check environment health
eb health --refresh

# Open in browser
eb open
```

## Support & Documentation

- [AWS Elastic Beanstalk Docs](https://docs.aws.amazon.com/elasticbeanstalk/)
- [AWS Bedrock Agents](https://docs.aws.amazon.com/bedrock/latest/userguide/agents.html)
- [Next.js Deployment](https://nextjs.org/docs/deployment)
