# 🔑 IAM Role Fix - Quick Console Guide

## The Problem

Your EB environment shows:
```
❌ ERROR: Unable to assume role "arn:aws:iam::176184594356:role/aws-elasticbeanstalk-service-role"
```

This role doesn't exist in your AWS account. Without it, EB cannot start your application.

---

## The Fix (3 Simple Steps)

### STEP 1️⃣: Create Service Role

**In AWS Console:**
1. Go to: https://console.aws.amazon.com/iamv2/home#/roles
2. Click **Create role**
3. Select **AWS service** → **Elastic Beanstalk** → **Next**
4. Keep all suggested policies → **Next**
5. Enter name: `aws-elasticbeanstalk-service-role`
6. Click **Create role**

✅ Done! Service role created.

---

### STEP 2️⃣: Create EC2 Instance Role

**In AWS Console:**
1. Click **Create role** again
2. Select **AWS service** → **EC2** → **Next**
3. Add these permissions:
   - `AWSElasticBeanstalkWorkerTier`
   - `AmazonEC2ContainerRegistryPowerUser`
   - `AmazonSSMManagedInstanceCore`
4. Click **Next**
5. Enter name: `aws-elasticbeanstalk-ec2-role`
6. Click **Create role**

✅ Done! EC2 instance role created.

---

### STEP 3️⃣: Assign Roles to EB Environment

**In AWS Console:**
1. Go to: https://console.aws.amazon.com/elasticbeanstalk/home
2. Click on **grant-app-env** environment
3. Click **Configuration** (tab)
4. Find **Security** section
5. Set:
   - **Service role**: `aws-elasticbeanstalk-service-role`
   - **EC2 instance profile**: `aws-elasticbeanstalk-ec2-role`
6. Click **Apply**

✅ Done! Roles assigned.

---

## Expected Result

After ~5-10 minutes:
- Environment health changes from **Degraded (Red)** → **OK (Green)**
- All instances get the correct version
- Application responds with HTTP 200 (not 500)
- Requests succeed instead of failing

---

## 🚀 Then Redeploy

Once roles are created and associated:

```bash
cd "C:\Users\bryan\Mental Health WS\grant-platform"
python -m ebcli deploy
# OR
eb deploy
```

The app should now start successfully!

---

## ⚡ Faster Method: AWS CLI

If you prefer command line, see **IAM_ROLE_FIX.md** for AWS CLI commands.

---

**Once completed, let me know and we'll verify the deployment! ✅**
