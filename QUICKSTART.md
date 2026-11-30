# Quick Start: Deploy Goodgrant to Elastic Beanstalk with Bedrock

## 5-Minute Quick Start

### Prerequisites
- AWS Account with Bedrock access
- AWS CLI configured: `aws configure`
- Elastic Beanstalk CLI: `pip install awsebcli`
- Node.js 24+
- Git

### Step 1: Clone Repository
```bash
git clone https://github.com/BryanGdev/Grant-Application.git
cd Grant-Application
npm install
```

### Step 2: Create Bedrock Agent (AWS Console)
1. Go to AWS Bedrock Console
2. Create new Agent with Claude 3 Opus
3. Note your **Agent ID** and **Alias ID**

### Step 3: Initialize Elastic Beanstalk
```bash
eb init -p "Node.js 24 running on 64bit Amazon Linux 2024.12.1 v5.14.6" grant-application --region us-east-1
```

### Step 4: Create Environment
```bash
eb create grant-application-prod --instance-type t3.medium
```

### Step 5: Set Environment Variables
```bash
eb setenv \
  NODE_ENV=production \
  AWS_REGION=us-east-1 \
  BEDROCK_AGENT_ID=<YOUR_AGENT_ID> \
  BEDROCK_AGENT_ALIAS_ID=TSTALIASID \
  PORT=3000
```

### Step 6: Deploy
```bash
eb deploy
```

### Step 7: Test
```bash
eb open
# Application opens in browser - should see Goodgrant landing page

# Test Bedrock integration
curl -X GET https://<your-domain>/api/ai/bedrock
# Should return: {"message": "Bedrock AI Agent API", "status": "ready"}
```

---

## Full Deployment Timeline

| Phase | Time | Task |
|-------|------|------|
| **Pre-Deploy** | 10 min | Clone repo, verify build |
| **Bedrock Setup** | 15 min | Create agent in AWS console |
| **EB Init** | 5 min | Run `eb init` and `eb create` |
| **Config** | 10 min | Set environment variables and IAM |
| **Deploy** | 10 min | Run `eb deploy` |
| **Test** | 5 min | Verify endpoints and functionality |
| **Domain Setup** | 15 min | Configure custom domain and HTTPS |
| **Monitoring** | 10 min | Set up CloudWatch alarms |
| **Total** | **~80 minutes** | Full production deployment |

---

## Directory Structure

```
grant-platform/
├── .ebextensions/              # Elastic Beanstalk configuration
│   ├── 01_nodejs.config       # Node.js runtime config
│   ├── 02_nginx.config        # Nginx proxy config
│   └── 03_app.config          # Application startup config
│
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   └── ai/bedrock/    # NEW: Bedrock API routes
│   │   ├── components/        # React components
│   │   └── page.tsx           # Landing page
│   │
│   └── lib/
│       ├── bedrock.ts         # NEW: Bedrock service
│       └── ...
│
├── DEPLOYMENT.md              # Detailed deployment guide
├── BEDROCK_INTEGRATION.md     # Bedrock API docs
├── DEPLOYMENT_CHECKLIST.md    # Step-by-step checklist
└── package.json               # Node.js dependencies

```

---

## Key Endpoints

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/` | GET | Landing page |
| `/api/ai/bedrock` | GET | Health check |
| `/api/ai/bedrock` | POST | Invoke Bedrock agent |
| `/health` | GET | Load balancer health |

### POST /api/ai/bedrock Request Body

```json
{
  "action": "analyze-grant",
  "sessionId": "unique-session-id",
  "grantData": { /* grant details */ },
  "organizationProfile": { /* org details */ }
}
```

### Response

```json
{
  "success": true,
  "result": "Match Score: 94/100\n...",
  "sessionId": "unique-session-id"
}
```

---

## Environment Variables Reference

| Variable | Required | Example | Description |
|----------|----------|---------|-------------|
| `NODE_ENV` | Yes | `production` | Environment mode |
| `AWS_REGION` | Yes | `us-east-1` | AWS region for Bedrock |
| `BEDROCK_AGENT_ID` | Yes | `A1B2C3D4E5F6G7H8I9` | Your Bedrock Agent ID |
| `BEDROCK_AGENT_ALIAS_ID` | Yes | `TSTALIASID` | Agent alias (usually test alias) |
| `PORT` | No | `3000` | Application port (default: 3000) |
| `DATABASE_URL` | No | `postgresql://...` | Database connection string |

---

## Common Troubleshooting

### "Application failed to start"
```bash
eb logs --all
# Check /var/log/eb-engine.log for errors
```

### "502 Bad Gateway"
```bash
# 1. Check health check path
eb config
# 2. Verify app responds on :3000
eb ssh
curl http://localhost:3000/health
```

### "Bedrock Agent ID not configured"
```bash
eb printenv
# Should show: BEDROCK_AGENT_ID=<your-id>
# If not, run:
eb setenv BEDROCK_AGENT_ID=<your-id>
```

### "Permission denied for Bedrock"
```bash
# 1. Go to IAM Console
# 2. Add policy to aws-elasticbeanstalk-ec2-role
# 3. Redeploy: eb deploy
```

---

## Monitoring

### View Logs
```bash
# Real-time logs
eb logs --all

# Specific log file
eb ssh
tail -f /var/log/eb-engine.log
```

### Check Health
```bash
# Environment status
eb status

# Instance health
eb health

# Domain status
# Visit https://<your-domain>/health
```

### Performance Metrics
```bash
# CloudWatch dashboard
aws cloudwatch get-metric-statistics \
  --namespace AWS/ElasticBeanstalk \
  --metric-name TargetResponseTime \
  --dimensions Name=LoadBalancer,Value=awseb-... \
  --start-time 2024-11-30T00:00:00Z \
  --end-time 2024-11-30T23:59:59Z \
  --period 300 \
  --statistics Average
```

---

## Cost Estimation

| Resource | Tier | Est. Cost/Month |
|----------|------|-----------------|
| EC2 (t3.medium × 2) | On-demand | ~$70 |
| Load Balancer | ALB | ~$20 |
| Data Transfer | Egress | ~$10 |
| RDS (if used) | db.t3.micro | ~$10 |
| Total | | **~$110** |

*Costs vary by region. Use AWS Pricing Calculator for accurate estimates.*

---

## Production Recommendations

### Security
- ✅ Enable HTTPS (ACM certificate)
- ✅ Configure security groups
- ✅ Use IAM roles (no hardcoded credentials)
- ✅ Enable CloudTrail logging
- ✅ Set up WAF rules

### Reliability
- ✅ Auto-scaling enabled
- ✅ Multi-AZ deployment
- ✅ Health checks configured
- ✅ Automated backups enabled
- ✅ CloudWatch alarms set

### Performance
- ✅ Cache Bedrock responses
- ✅ Database query optimization
- ✅ Static asset compression
- ✅ Connection pooling
- ✅ Load testing before launch

### Operations
- ✅ Centralized logging (CloudWatch)
- ✅ Distributed tracing (X-Ray)
- ✅ Performance monitoring
- ✅ Cost monitoring
- ✅ Documentation updated

---

## Scaling

### For 100+ Users
```bash
# Increase instance type
eb config
# Change InstanceType from t3.medium to t3.large

# Increase auto-scaling limits
# Max instances: 4 → 6
# CPU threshold: 70% → 60%
```

### For 1000+ Users
```bash
# Consider multi-region deployment
# Use Route53 for geo-routing
# Add CloudFront CDN
# Implement caching layer (Redis)
# Database read replicas
```

---

## Useful Links

- 📖 [Deployment Guide](./DEPLOYMENT.md)
- 🤖 [Bedrock Integration](./BEDROCK_INTEGRATION.md)
- ✅ [Deployment Checklist](./DEPLOYMENT_CHECKLIST.md)
- 🏠 [Main README](./README.md)
- 🏗️ [Implementation Status](./docs/IMPLEMENTATION_STATUS.md)

---

## Support

### Documentation
- Read `DEPLOYMENT.md` for step-by-step guide
- Read `BEDROCK_INTEGRATION.md` for API details
- Check `DEPLOYMENT_CHECKLIST.md` for verification steps

### AWS Support
- Elastic Beanstalk: https://aws.amazon.com/elasticbeanstalk/
- Bedrock: https://aws.amazon.com/bedrock/
- Support Plan: Create case at https://console.aws.amazon.com/support/

### Application Support
- Repository: https://github.com/BryanGdev/Grant-Application
- Issues: Use GitHub Issues for bug reports
- Discussions: Use GitHub Discussions for questions

---

## Next Steps After Deployment

1. **Week 1**: Monitor performance and fix any issues
2. **Week 2**: Gather user feedback and iterate
3. **Week 3**: Scale infrastructure if needed
4. **Week 4**: Plan next features and improvements

---

**Last Updated**: 2024-11-30  
**Maintained By**: @BryanGdev  
**Repository**: https://github.com/BryanGdev/Grant-Application
