# 🚨 Critical Issue: Missing IAM Role - Fix Required

## Problem Identified

From your EB console screenshot, the environment is showing:
```
❌ Unable to assume role
"arn:aws:iam::176184594356:role/aws-elasticbeanstalk-service-role"
Verify that the role exists and is configured correctly.
```

This is a **blocker** - EB cannot start any services without this role.

## Solution: Create the Missing IAM Role

### Step 1: Go to AWS IAM Console

1. Open AWS Console: https://console.aws.amazon.com/
2. Navigate to **IAM** → **Roles**
3. Click **Create role**

### Step 2: Create the Service Role

**Configure trust relationship:**
1. Select trust policy type: **AWS service**
2. Use case: **Elastic Beanstalk** 
3. Click **Next**

**Add permissions:**
1. Search for and add these policies:
   - `AWSElasticBeanstalkFullAccess`
   - `AWSElasticBeanstalkWorkerTier`
   - `AWSElasticBeanstalkMulticontainerDocker`
   - `AmazonEC2FullAccess` (or more restrictive: `AmazonEC2ContainerRegistryPowerUser`)

2. Click **Next**

**Name the role:**
1. Role name: `aws-elasticbeanstalk-service-role`
2. Description: "Service role for Elastic Beanstalk"
3. Click **Create role**

### Step 3: Verify Trust Relationship

1. Click on the newly created role
2. Go to **Trust relationships** tab
3. Verify it has this trust policy (or edit to add):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "elasticbeanstalk.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

If needed, click **Edit trust relationship** and add/update the above.

### Step 4: Create EC2 Instance Profile Role

This is ALSO needed for the EC2 instances themselves:

1. Create another role with name: `aws-elasticbeanstalk-ec2-role`
2. Trust policy - select **EC2** as the service
3. Add permissions:
   - `AWSElasticBeanstalkWorkerTier`
   - `AWSElasticBeanstalkMulticontainerDocker`
   - `AmazonEC2ContainerRegistryPowerUser`
   - `AmazonSSMManagedInstanceCore` (for EB SSH access)
   - Custom policy for Bedrock (see below)

4. Create the role

### Step 5: Add Bedrock Permissions (for AI features)

For your Bedrock integration to work, add this inline policy to the EC2 role:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "bedrock:InvokeAgent",
        "bedrock:InvokeModel",
        "bedrock-agent:InvokeAgent"
      ],
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject"
      ],
      "Resource": "arn:aws:s3:::*/*"
    }
  ]
}
```

### Step 6: Associate Roles with EB Environment

1. Go back to EB Console → grant-platform → grant-app-env
2. Click **Configuration** → **Security**
3. Set:
   - **Service role**: `aws-elasticbeanstalk-service-role`
   - **EC2 instance profile**: `aws-elasticbeanstalk-ec2-role`
4. Click **Apply**

This will restart the environment with proper IAM permissions.

## Alternative: Use AWS CLI (Faster)

If you have AWS CLI configured, run these commands:

```bash
# Create service role trust policy
cat > trust-policy.json <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "elasticbeanstalk.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
EOF

# Create the service role
aws iam create-role \
  --role-name aws-elasticbeanstalk-service-role \
  --assume-role-policy-document file://trust-policy.json

# Attach policies
aws iam attach-role-policy \
  --role-name aws-elasticbeanstalk-service-role \
  --policy-arn arn:aws:iam::aws:policy/AWSElasticBeanstalkFullAccess

aws iam attach-role-policy \
  --role-name aws-elasticbeanstalk-service-role \
  --policy-arn arn:aws:iam::aws:policy/AWSElasticBeanstalkWorkerTier

# Create EC2 instance role
cat > ec2-trust-policy.json <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "ec2.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
EOF

aws iam create-role \
  --role-name aws-elasticbeanstalk-ec2-role \
  --assume-role-policy-document file://ec2-trust-policy.json

# Attach EC2 policies
aws iam attach-role-policy \
  --role-name aws-elasticbeanstalk-ec2-role \
  --policy-arn arn:aws:iam::aws:policy/AWSElasticBeanstalkWorkerTier

aws iam attach-role-policy \
  --role-name aws-elasticbeanstalk-ec2-role \
  --policy-arn arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryPowerUser

# Create instance profile
aws iam create-instance-profile \
  --instance-profile-name aws-elasticbeanstalk-ec2-role

aws iam add-role-to-instance-profile \
  --instance-profile-name aws-elasticbeanstalk-ec2-role \
  --role-name aws-elasticbeanstalk-ec2-role
```

## Step 7: Redeploy Application

After roles are created and associated:

```bash
cd "C:\Users\bryan\Mental Health WS\grant-platform"
eb deploy
```

The environment should now:
- ✅ Assume the IAM role successfully
- ✅ Start the application
- ✅ Return HTTP 200 (not 500)
- ✅ All instances get the same version

## Expected Timeline

1. IAM role creation: ~1 minute
2. EB configuration update: ~1-2 minutes
3. Environment restart: ~2-3 minutes
4. Application deployment: ~3-5 minutes

**Total: 7-11 minutes**

---

**This is the root cause of your 500 errors.** Once the IAM roles are created and associated, the deployment should succeed. Let me know when you've completed these steps and I'll help you verify!
