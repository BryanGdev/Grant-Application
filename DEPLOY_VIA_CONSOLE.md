# ⚠️ EB CLI Issue Workaround - Direct AWS Console Deployment

There seems to be a compatibility issue with the EB CLI on this system (FileNotFoundError when trying to execute).

## ✅ WORKAROUND: Deploy Directly via AWS Console (Easiest!)

**This is actually simpler than the CLI!**

### Steps:

1. **Go to AWS Elastic Beanstalk Console:**
   https://console.aws.amazon.com/elasticbeanstalk/

2. **Select your application:**
   - Application: `grant-platform`
   - Environment: `grant-app-env`

3. **Upload and Deploy:**
   - Click **Upload and deploy** button (top right)
   - Select **Upload** tab
   - Click **Choose File**
   - Create a zip of your code:
     ```bash
     cd "C:\Users\bryan\Mental Health WS\grant-platform"
     git archive --format zip --output grant-platform.zip HEAD
     ```
   - Select the `grant-platform.zip` file
   - Click **Deploy**

4. **Monitor deployment:**
   - Watch the Events tab in real-time
   - Should complete in 5-7 minutes
   - Health status should change to Green

5. **Verify success:**
   - Environment health shows "OK"
   - Request success rate is 100%
   - Visit the URL to see your app

---

## 📋 How to Create the Zip File

**Option A: Using GitBash**
```bash
cd "/c/Users/bryan/Mental Health WS/grant-platform"
git archive --format zip --output grant-platform.zip HEAD
# Creates: grant-platform.zip
```

**Option B: Using PowerShell**
```powershell
cd "C:\Users\bryan\Mental Health WS\grant-platform"
git archive --format zip --output grant-platform.zip HEAD
# Creates: grant-platform.zip
```

**Option C: Using Windows File Explorer**
1. Right-click the grant-platform folder
2. Send to → Compressed (zipped) folder
3. Rename to `grant-platform.zip`

---

## 🚀 Deploy via Console (Steps in Detail)

1. **Go to EB Console** (link above)

2. **In grant-app-env, click orange "Upload and deploy" button**
   ![Console location: top right of environment page]

3. **In the dialog:**
   - Leave "Version label" empty (auto-generate)
   - Leave "Description" empty (optional)
   - Click "Browse"
   - Select `grant-platform.zip`
   - Click "Deploy"

4. **Watch the deployment:**
   - Click the "Events" tab
   - Refresh every 30 seconds
   - Look for "Environment update completed"
   - Health should show Green

5. **Verify:**
   - Environment health: Green ✅
   - Status: Ready ✅
   - Visit the domain in browser
   - Should see Goodgrant UI ✅

---

## ⚡ Timeline (Console Deployment)

| Step | Time |
|------|------|
| Create zip file | 1-2 min |
| Upload to S3 | 1-2 min |
| EB creates app version | 1 min |
| Deployment to instances | 2-3 min |
| npm install & build | 2-3 min |
| Health check passes | 1-2 min |
| **TOTAL** | **~10 min** |

---

## ✅ This Is Actually Better Than CLI!

- ✅ No CLI issues
- ✅ Visual progress in console
- ✅ Can see logs in real-time
- ✅ Easy to rollback if needed
- ✅ Works from any computer
- ✅ No command-line knowledge needed

---

## Next Steps

1. **Create the zip file** (see methods above)
2. **Upload via AWS Console** (5 min)
3. **Monitor deployment** (5-7 min)
4. **Verify success** (1 min)

---

**Ready? Create the zip file and upload it! 🚀**

Then let me know when it's deployed and I'll help with Bedrock integration!
