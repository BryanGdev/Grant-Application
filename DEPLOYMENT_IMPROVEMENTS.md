# Grant Application - Elastic Beanstalk Deployment Guide

## Recent Improvements (Deployment Attempt 2)

We've implemented the following fixes to resolve the 502 Bad Gateway error:

### Configuration Files Created/Updated:

1. **`.ebextensions/00_environment.config`** (Updated)
   - Enhanced environment variables: NODE_OPTIONS for memory optimization
   - Improved health reporting system
   - Reduced minimum instances to 1 for cost efficiency
   - Added enhanced health checking

2. **`.ebextensions/01_build.config`** (Updated)
   - Changed to use `npm ci` for deterministic builds (instead of `npm install`)
   - Removed error suppression - build failures now properly reported
   - Added explicit working directory path
   - Added `--prefer-offline --no-audit` flags for faster, cleaner installs

3. **`.ebextensions/02_nodejs.config`** (New)
   - Specifies Node.js version 20.17.0
   - Configures Nginx as the proxy server
   - Sets up proper logging
   - Includes build commands at the platform level for better integration
   - Implements clean build process without cached artifacts

4. **`.ebextensions/03_nginx.config`** (New)
   - Increases proxy timeouts (600s) to handle slower builds
   - Increases client max body size to 50MB
   - Creates post-deploy hooks to ensure app starts properly
   - Includes automatic Nginx reload and health check

### Key Improvements Over Previous Attempt:

| Issue | Previous | Now |
|-------|----------|-----|
| **Build approach** | npm install with error suppression | npm ci with deterministic builds |
| **Platform config** | Minimal | Explicit Node.js 20 + Nginx setup |
| **Proxy timeout** | Default (60s) | 600s to allow slow builds |
| **Memory** | Default | NODE_OPTIONS set to 512MB |
| **Health checking** | Basic | Enhanced with explicit endpoints |
| **Post-deploy** | None | Automatic app startup verification |
| **Error handling** | Silently continued on build fail | Properly reported and fails deployment |

## Deployment Steps

### Step 1: Set Environment Variables in EB Console

1. Go to AWS Elastic Beanstalk Console
2. Select `grant-platform` application → `grant-app-env` environment
3. Click **Configuration** → **Environment properties**
4. Add/Update these variables:
   ```
   NODE_ENV: production
   PORT: 3000
   NODE_OPTIONS: --max-old-space-size=512
   AWS_REGION: us-east-1
   BEDROCK_AGENT_ID: <your_agent_id>
   BEDROCK_AGENT_ALIAS_ID: TSTALIASID
   JWT_SECRET: <generate a strong secret>
   DATABASE_URL: <if using external database>
   ```

5. Apply configuration

### Step 2: Deploy Application

**Option A: Using EB CLI** (Recommended)
```bash
cd "C:\Users\bryan\Mental Health WS\grant-platform"

# Deploy the application
eb deploy

# Monitor deployment
eb status

# View recent logs
eb logs

# SSH into instance (if needed for debugging)
eb ssh
```

**Option B: Using Git**
```bash
git archive --format zip --output grant-platform.zip HEAD
# Upload zip to S3 and create application version in EB console
```

### Step 3: Verify Deployment

1. Check environment health:
   ```bash
   eb health
   ```

2. Test the application:
   ```bash
   curl https://grant-app-env.eba-snt2knfj.us-east-1.elasticbeanstalk.com
   # Should return HTML, not 502
   ```

3. Check logs for errors:
   ```bash
   eb logs --all
   # Look for Node.js startup messages and any build errors
   ```

## Troubleshooting

### If Still Getting 502 Error:

1. **SSH into instance:**
   ```bash
   eb ssh
   ```

2. **Check if Node.js app is running:**
   ```bash
   ps aux | grep node
   # Look for "npm start" or "node" process
   ```

3. **Check Nginx proxy status:**
   ```bash
   curl -v http://localhost/
   # Should proxy to localhost:3000
   ```

4. **Check app logs:**
   ```bash
   tail -f /var/log/eb-engine.log
   tail -f /var/log/eb-activity.log
   # May need: sudo cat /var/log/nodejs/nodejs.log
   ```

5. **Manually start the app to test:**
   ```bash
   cd /var/app/current
   npm run start
   # Watch for startup errors
   ```

### Common Issues:

| Symptom | Cause | Solution |
|---------|-------|----------|
| **502 Error** | Node.js not running | Check if `npm run start` succeeds locally; ensure build completes |
| **npm install fails** | Network/permissions | EB CLI logs show this; may need to retry deployment |
| **Build takes too long** | Large dependencies | npm ci with offline flag should help; check for unnecessary deps |
| **Port already in use** | Stale Node process | EB scripts kill previous process; check Procfile |
| **Out of memory** | Build uses too much RAM | NODE_OPTIONS already optimized; may need larger instance |

## Next Steps After Successful Deployment

1. **Test Bedrock Integration:**
   - POST to `/api/ai/bedrock` with test payload
   - Verify Bedrock agent credentials are set in EB environment

2. **Set Up Custom Domain:**
   - Point your domain to the EB environment URL
   - Configure SSL/TLS certificate (via ACM or EB)

3. **Monitor Application:**
   - Set up CloudWatch alarms for error rates
   - Configure auto-scaling policies based on load

4. **Enable Database Connection:**
   - If using RDS, ensure security groups allow EB → DB communication
   - Verify DATABASE_URL in environment variables

## Deployment Checklist

- [ ] Environment variables configured in EB console
- [ ] `.ebextensions` files committed to Git
- [ ] EB CLI installed and configured with AWS credentials
- [ ] `eb deploy` command executed successfully
- [ ] Application returns 200 status (not 502) at root URL
- [ ] Logs show "npm run start" executing without errors
- [ ] Health check passes (green environment status)
- [ ] Bedrock endpoint responds to test request
- [ ] Database connection works (if applicable)
