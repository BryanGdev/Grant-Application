# Quick Start Guide: Running EB Deploy

## Option 1: Use GitBash (Easiest) ✅ Recommended

1. Open **GitBash**
   - Right-click in your project folder
   - Select "Git Bash Here"
   - OR press Windows key, type "Git Bash", open it

2. Navigate to project (if not already there):
   ```bash
   cd "/c/Users/bryan/Mental Health WS/grant-platform"
   ```

3. Run deploy:
   ```bash
   eb deploy
   ```

4. Wait 5-7 minutes for deployment to complete

5. Check status:
   ```bash
   eb status
   eb health
   ```

---

## Option 2: Use Python Wrapper

If you're in PowerShell in your project directory:

```powershell
cd "C:\Users\bryan\Mental Health WS\grant-platform"
python eb_deploy.py deploy
```

---

## Option 3: Use Full EB Path from PowerShell

```powershell
cd "C:\Users\bryan\Mental Health WS\grant-platform"

# Set the EB path
$eb = "C:\Users\bryan\AppData\Roaming\Python\Python314\Scripts\eb.exe"

# Run deploy
& $eb deploy
```

---

## Option 4: Add EB to Windows PATH (Permanent)

If you want `eb` to work from anywhere, add to Windows PATH:

1. Press Windows key → type "Environment Variables" → Open
2. Click "Environment Variables" button
3. In "User variables", click "New"
4. Variable name: `PATH`
5. Variable value: `C:\Users\bryan\AppData\Roaming\Python\Python314\Scripts`
6. Click OK three times
7. Restart PowerShell/CMD
8. Now you can use: `eb deploy` anywhere

---

## 🚀 Recommended: GitBash (Option 1)

**Why?**
- Simplest
- EB CLI works out of the box
- Better for Linux-style CLI tools
- Already have Git there

**Steps:**
1. Right-click in folder → "Git Bash Here"
2. Type: `eb deploy`
3. Done! 🚀

---

## Command Reminders

```bash
# Deploy
eb deploy

# Check status (while deploying)
eb status
eb health
eb events -f    # Watch events in real-time

# View logs
eb logs --all

# SSH into instance
eb ssh

# Open in browser
eb open
```

---

## Troubleshooting EB CLI Access

If `eb` command not found:

1. **Check installation:**
   ```bash
   pip install awsebcli
   ```

2. **Verify it's installed:**
   ```bash
   pip list | grep awsebcli
   ```

3. **Check location:**
   ```bash
   pip show awsebcli
   ```

4. **In PowerShell, use full path:**
   ```powershell
   & "C:\Users\bryan\AppData\Roaming\Python\Python314\Scripts\eb.exe" deploy
   ```

---

## ✅ Quick Deploy Steps

**Using GitBash (Recommended):**
```bash
# 1. Open GitBash in project folder
# 2. Run:
eb deploy

# 3. Wait 5-7 minutes
# 4. Check status:
eb status
# Should show: Ready

# 5. Test:
curl https://grant-app-env.eba-snt2knfj.us-east-1.elasticbeanstalk.com
# Should return 200, not 500
```

---

**Ready? Open GitBash and run: `eb deploy` 🚀**
