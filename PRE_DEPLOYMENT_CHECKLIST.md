# Pre-Deployment Checklist

## ✅ Code & Git

- [ ] All changes committed locally:
  ```bash
  git status  # Should show "nothing to commit, working tree clean"
  ```

- [ ] All changes pushed to GitHub:
  ```bash
  git log -1  # Should show latest commit
  ```

- [ ] Latest commits include:
  - [ ] `.ebextensions/00_environment.config` (updated)
  - [ ] `.ebextensions/01_build.config` (updated)
  - [ ] `.ebextensions/02_nodejs.config` (new)
  - [ ] `.ebextensions/03_nginx.config` (new)
  - [ ] `DEPLOYMENT_IMPROVEMENTS.md`
  - [ ] `eb-deploy.sh`

## ✅ AWS Credentials

- [ ] AWS credentials configured locally:
  ```bash
  # Check credentials are set
  echo $AWS_ACCESS_KEY_ID
  echo $AWS_SECRET_ACCESS_KEY
  # Both should show values, not empty
  ```

- [ ] EB CLI installed and working:
  ```bash
  eb --version  # Should show version number
  ```

- [ ] EB CLI configured for correct region:
  ```bash
  eb init  # Will show current settings
  # Should show: region = us-east-1
  ```

## ✅ EB Environment

- [ ] Environment exists and is accessible:
  ```bash
  eb status  # Should show grant-app-env status
  ```

- [ ] Environment shows "Green" or "Yellow" health (not Red)

- [ ] Instance type is `t3.medium` as configured

## ✅ Application Configuration

- [ ] Check package.json has correct scripts:
  ```bash
  # Should have:
  # "build": "next build"
  # "start": "next start"
  # "dev": "next dev"
  ```

- [ ] Procfile is correct:
  ```bash
  # Should contain: web: npm run start
  cat Procfile
  ```

- [ ] No uncommitted changes:
  ```bash
  git status  # Must be clean
  ```

## ✅ Environment Variables in EB Console

Before deploying, set these in AWS EB Console → Configuration → Environment properties:

- [ ] `NODE_ENV` = `production`
- [ ] `PORT` = `3000`
- [ ] `NODE_OPTIONS` = `--max-old-space-size=512`
- [ ] `AWS_REGION` = `us-east-1`
- [ ] `BEDROCK_AGENT_ID` = `<your_agent_id>` (get from Bedrock console)
- [ ] `BEDROCK_AGENT_ALIAS_ID` = `TSTALIASID`
- [ ] `AWS_ACCESS_KEY_ID` = `<your_key>`
- [ ] `AWS_SECRET_ACCESS_KEY` = `<your_secret>`

> **Note:** Environment variables in `.env.production` are NOT automatically loaded on EB. You MUST set them in the EB console.

## ✅ Local Testing (Optional but Recommended)

- [ ] Application builds successfully locally:
  ```bash
  npm run build
  # Should complete without major errors
  ```

- [ ] Application starts successfully locally:
  ```bash
  NODE_ENV=production npm run start
  # Should start on port 3000
  ```

- [ ] Application responds to requests:
  ```bash
  curl http://localhost:3000
  # Should return HTML, not error
  ```

## 🚀 Ready to Deploy!

When all checkboxes are complete, you can deploy:

### Quick Deploy
```bash
cd "C:\Users\bryan\Mental Health WS\grant-platform"
eb deploy
# Wait 2-5 minutes for deployment
# Then check: eb status
```

### Full Deployment Workflow (Recommended)
```bash
./eb-deploy.sh full
# This will:
# 1. Verify EB CLI is working
# 2. Check environment status
# 3. Deploy the application
# 4. Monitor the deployment
# 5. Test if the app is responding
```

## ⏱️ Expected Timeline

- **Deployment command**: Immediate
- **Code upload to S3**: 1-2 minutes
- **EB creates new environment version**: 1 minute
- **EC2 instances pull code and build**: 2-3 minutes
  - npm ci: ~1-2 minutes
  - npm run build: ~1-2 minutes
- **npm run start**: ~30 seconds
- **Nginx proxy starts**: ~30 seconds
- **Health check passes**: ~1-2 minutes

**Total: 6-10 minutes**

## 🎯 Success Criteria

✅ Deployment completes without errors  
✅ Environment health shows "Green"  
✅ `eb status` shows "Ready"  
✅ Application returns HTTP 200 at root URL  
✅ No "502 Bad Gateway" errors  
✅ Logs show "npm run start" executing  

## 🔧 If Deployment Fails

1. **Check deployment logs immediately:**
   ```bash
   eb logs --all
   ```

2. **Review the troubleshooting section in:**
   - DEPLOYMENT_IMPROVEMENTS.md
   - DEPLOYMENT_READY.md

3. **Most common issues:**
   - Build fails → Fix Next.js build errors, retry: `eb deploy`
   - npm ci fails → Network issue, retry: `eb deploy`
   - App doesn't start → Check PORT and NODE_ENV variables
   - 502 error persists → SSH into instance and check logs (see DEPLOYMENT_IMPROVEMENTS.md)

---

**Before clicking deploy, please verify all checkboxes above are checked! ✅**
