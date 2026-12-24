# Elastic Beanstalk & Bedrock Deployment Checklist

## Phase 1: Pre-Deployment Setup ✓

### AWS Account Setup
- [ ] AWS Account created and verified
- [ ] AWS CLI installed (`aws --version`)
- [ ] AWS credentials configured (`aws configure`)
- [ ] Appropriate IAM permissions verified

### Bedrock Agent Setup
- [ ] AWS Bedrock service enabled in region
- [ ] Bedrock Agent created (grant-discovery-agent)
- [ ] Agent actions configured:
  - [ ] Grant Analysis action group
  - [ ] Proposal Generation action group
  - [ ] Funder Research action group
  - [ ] Grant Discovery action group
- [ ] Agent published and deployed
- [ ] Agent ID and Alias ID noted:
  - Agent ID: ___________________
  - Alias ID: ___________________

### GitHub Repository
- [x] Repository created: BryanGdev/Grant-Application
- [x] Initial commit pushed
- [x] Deployment configuration pushed
- [x] Bedrock integration code pushed

### Local Environment
- [x] Node.js 24.19.0 installed
- [x] npm dependencies installed
- [x] Application builds successfully (`npm run build`)
- [x] Development server runs (`npm run dev`)

---

## Phase 2: Elastic Beanstalk Setup

### Install EB CLI
- [ ] PowerShell run as Administrator
- [ ] Run: `pip install awsebcli`
- [ ] Verify: `eb --version`

### Initialize Elastic Beanstalk Project
```bash
# From grant-platform directory
eb init -p "Node.js 24 running on 64bit Amazon Linux 2024.12.1 v5.14.6" grant-application --region us-east-1
```
- [ ] Application name: `grant-application`
- [ ] Region: `us-east-1`
- [ ] Platform: Node.js 24

### Create Elastic Beanstalk Environment
```bash
eb create grant-application-prod \
  --instance-type t3.medium \
  --scale 2 \
  --elb-type application
```
- [ ] Environment: `grant-application-prod`
- [ ] Instance type: t3.medium
- [ ] Load balancer: Application Load Balancer
- [ ] Auto-scaling enabled
- [ ] Deployment successful

---

## Phase 3: AWS Configuration

### Set Environment Variables
```bash
eb setenv \
  NODE_ENV=production \
  AWS_REGION=us-east-1 \
  BEDROCK_AGENT_ID=<your-agent-id> \
  BEDROCK_AGENT_ALIAS_ID=TSTALIASID \
  PORT=3000
```
- [ ] All variables set successfully
- [ ] Variables verified with `eb printenv`

### Configure IAM Role for Bedrock
- [ ] Go to IAM Console
- [ ] Find role: `aws-elasticbeanstalk-ec2-role`
- [ ] Add inline policy with Bedrock permissions:
  ```json
  {
    "Version": "2012-10-17",
    "Statement": [
      {
        "Effect": "Allow",
        "Action": ["bedrock:InvokeAgent"],
        "Resource": "arn:aws:bedrock:us-east-1::agent/<AGENT_ID>"
      },
      {
        "Effect": "Allow",
        "Action": ["bedrock:InvokeModel"],
        "Resource": "arn:aws:bedrock:us-east-1::foundation-model/*"
      }
    ]
  }
  ```
- [ ] Policy created successfully
- [ ] Role attached to EC2 instance

### Configure Load Balancer
- [ ] Go to EC2 → Load Balancers
- [ ] Find: `awseb-...` (application load balancer)
- [ ] Configure health check:
  - [ ] Path: `/health`
  - [ ] Interval: 30s
  - [ ] Timeout: 5s
  - [ ] Healthy threshold: 2
  - [ ] Unhealthy threshold: 3
- [ ] Configure HTTPS listener:
  - [ ] Certificate from ACM
  - [ ] Redirect HTTP → HTTPS

### Database Configuration (if needed)
- [ ] RDS PostgreSQL instance created
- [ ] Security group allows traffic from EB
- [ ] Database credentials stored in Secrets Manager
- [ ] Environment variable set: `DATABASE_URL`

---

## Phase 4: Deploy Application

### Deploy Code
```bash
eb deploy
```
- [ ] Deployment initiated
- [ ] No errors in output
- [ ] All instances healthy

### Monitor Deployment
```bash
eb status      # Check status
eb health      # Check health
eb logs --all  # View logs
```
- [ ] Environment status: "Ready"
- [ ] All instances: "InService"
- [ ] No critical errors in logs

### Verify Deployment
- [ ] Application URL accessible
- [ ] Landing page loads correctly
- [ ] No 502/503 errors
- [ ] Health check endpoint returns 200

---

## Phase 5: Test Bedrock Integration

### Test Health Endpoint
```bash
curl https://<your-domain>/health
# Should return "healthy"
```
- [ ] Response: 200 OK
- [ ] Body: "healthy"

### Test Bedrock API Endpoint
```bash
curl -X GET https://<your-domain>/api/ai/bedrock
# Should return JSON with status
```
- [ ] Response: 200 OK
- [ ] Contains: `"status": "ready"`

### Test Grant Analysis
```bash
curl -X POST https://<your-domain>/api/ai/bedrock \
  -H "Content-Type: application/json" \
  -d '{
    "action": "invoke",
    "sessionId": "test-session",
    "inputText": "What are common grant proposal requirements?"
  }'
```
- [ ] Response: 200 OK
- [ ] Contains: grant proposal requirements
- [ ] No errors in response

### Test Proposal Generation
- [ ] Send request to `/api/ai/bedrock`
- [ ] Action: `generate-proposal`
- [ ] Verify response contains proposal structure

### Test Funder Research
- [ ] Send request to `/api/ai/bedrock`
- [ ] Action: `research-funder`
- [ ] Verify response contains funder details

---

## Phase 6: Domain & HTTPS Setup

### Domain Configuration
- [ ] Domain registered (or existing domain)
- [ ] Route 53 hosted zone created
- [ ] DNS records pointing to EB domain:
  - [ ] A record
  - [ ] CNAME record (if needed)
- [ ] DNS propagation verified

### SSL/TLS Certificate
- [ ] Certificate requested in ACM
- [ ] Certificate validated
- [ ] Certificate attached to ALB
- [ ] HTTPS working on domain
- [ ] HTTP redirects to HTTPS

---

## Phase 7: Monitoring & Logging

### CloudWatch Configuration
- [ ] CloudWatch logs enabled
- [ ] Log groups created:
  - [ ] `/aws/elasticbeanstalk/grant-application-prod`
  - [ ] Application logs
  - [ ] System logs
- [ ] Log retention set to 7 days

### CloudWatch Alarms
- [ ] CPU utilization alarm (>80%)
- [ ] Error rate alarm (>5%)
- [ ] Application response time alarm (>2s)
- [ ] Bedrock API latency alarm
- [ ] SNS topics created for notifications

### X-Ray Tracing (Optional)
- [ ] X-Ray write access enabled
- [ ] Service map visualization working
- [ ] Bedrock API calls traced

---

## Phase 8: Auto-Scaling Configuration

### Auto-Scaling Policies
- [ ] Minimum instances: 2
- [ ] Maximum instances: 4
- [ ] Scale-up threshold: CPU > 70%
- [ ] Scale-down threshold: CPU < 30%
- [ ] Cooldown period: 300s

### Load Testing
- [ ] Load test tool ready (e.g., Apache Bench, wrk)
- [ ] Test: 100 concurrent users
- [ ] Verify auto-scaling triggers
- [ ] Check response times under load

---

## Phase 9: Security & Compliance

### Security Groups
- [ ] ALB security group allows HTTP/HTTPS
- [ ] EC2 security group allows traffic from ALB only
- [ ] RDS security group allows traffic from EC2 only
- [ ] No public access to database

### Secrets Management
- [ ] AWS Secrets Manager enabled
- [ ] Database credentials stored (not in code)
- [ ] API keys stored (not in code)
- [ ] Rotation policy enabled
- [ ] IAM role can access secrets

### Code Security
- [ ] No credentials in .env files
- [ ] No credentials in git history
- [ ] Environment-specific configs used
- [ ] Bedrock Agent ID protected

### Application Security
- [ ] HTTPS enforced
- [ ] CORS configured
- [ ] Rate limiting implemented
- [ ] Input validation on all endpoints
- [ ] Authentication for sensitive endpoints

---

## Phase 10: Performance Optimization

### Application Optimization
- [ ] Next.js build optimizations enabled
- [ ] Image optimization configured
- [ ] Static asset caching enabled
- [ ] API response caching implemented
- [ ] Database query optimization done

### Infrastructure Optimization
- [ ] Instance type appropriate for load
- [ ] EBS volume size adequate
- [ ] Network throughput monitored
- [ ] Bedrock batching implemented (if applicable)

### Monitoring Optimization
- [ ] Only necessary metrics monitored
- [ ] Log level appropriate
- [ ] Sampling configured for high-volume logs

---

## Phase 11: Backup & Disaster Recovery

### Database Backup
- [ ] Automated backups enabled
- [ ] Backup retention: 7+ days
- [ ] Backup storage: S3
- [ ] Restore test performed
- [ ] Backup encryption enabled

### Application Backup
- [ ] Code repository backed up
- [ ] Configuration backed up
- [ ] Disaster recovery plan documented
- [ ] RTO/RPO defined

### Disaster Recovery Testing
- [ ] Restore from backup tested
- [ ] Failover tested
- [ ] Data consistency verified

---

## Phase 12: Documentation & Handoff

### Documentation Completed
- [x] DEPLOYMENT.md created
- [x] BEDROCK_INTEGRATION.md created
- [ ] Architecture diagram created
- [ ] Runbook created for common tasks
- [ ] Troubleshooting guide updated
- [ ] API documentation updated

### Team Training
- [ ] Team members trained on deployment process
- [ ] Monitoring dashboard explained
- [ ] Alert procedures documented
- [ ] Escalation procedures documented

### Post-Deployment
- [ ] Performance baseline established
- [ ] Monitoring dashboards created
- [ ] Alert thresholds set
- [ ] Team notified of go-live
- [ ] Support schedule confirmed

---

## Phase 13: Post-Launch Monitoring (First Week)

### Daily Checks
- [ ] Application health: Green
- [ ] Error rate: < 1%
- [ ] Response time: < 500ms (p95)
- [ ] CPU usage: < 60% average
- [ ] Database connections: Normal
- [ ] Bedrock API latency: < 2s

### Weekly Review
- [ ] Cost analysis
- [ ] Performance trends
- [ ] Error log review
- [ ] User feedback review
- [ ] Scaling events review

---

## Common Issues & Solutions

### Issue: Bedrock Agent Not Responding
**Solution:**
- [ ] Verify BEDROCK_AGENT_ID and BEDROCK_AGENT_ALIAS_ID
- [ ] Check IAM role permissions
- [ ] Review CloudWatch logs for errors
- [ ] Verify agent is published and not in draft

### Issue: Application Not Starting
**Solution:**
- [ ] SSH into instance: `eb ssh`
- [ ] Check logs: `tail -f /var/log/eb-engine.log`
- [ ] Verify Node.js version: `node --version`
- [ ] Check npm install: `npm install`

### Issue: High Latency
**Solution:**
- [ ] Check database query performance
- [ ] Check Bedrock API latency
- [ ] Increase instance size if needed
- [ ] Implement caching for common queries

### Issue: 502/503 Errors
**Solution:**
- [ ] Check health check path
- [ ] Verify application starts correctly
- [ ] Check environment variables
- [ ] Review error logs

---

## Useful Commands Reference

```bash
# Check environment status
eb status

# View health dashboard
eb health

# View all logs
eb logs --all

# SSH into instance
eb ssh

# View environment config
eb config

# Terminate environment
eb terminate

# View events
eb events -f

# Create new environment
eb create <env-name>

# Set environment variables
eb setenv VAR1=value1 VAR2=value2

# Deploy updates
eb deploy

# Rebuild environment
eb abort
eb create <env-name>
```

---

## Success Criteria

- [x] Repository set up with deployment config
- [ ] Elastic Beanstalk environment created
- [ ] Application deployed and accessible
- [ ] Bedrock integration working
- [ ] All endpoints responding correctly
- [ ] SSL/HTTPS configured
- [ ] Monitoring and logging active
- [ ] Auto-scaling configured
- [ ] Backups enabled
- [ ] Team trained and documented

---

## Next Steps

After deployment:
1. Monitor application performance
2. Gather user feedback
3. Optimize based on usage patterns
4. Plan feature releases
5. Scale infrastructure as needed
6. Regular security audits
7. Cost optimization reviews

---

**Deployment Date**: _______________  
**Deployed By**: _______________  
**Approved By**: _______________  
**Notes**: _______________________________________________
