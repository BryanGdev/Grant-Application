# 🚀 Quick Fix: Install EB CLI via npm (Works in GitBash)

## The Problem
GitBash can't find the EB CLI because it was installed via Python, not npm.

## The Solution
Install EB CLI via npm - it will work in GitBash immediately.

---

## ✅ Install EB CLI via npm

**In GitBash (or PowerShell), run:**

```bash
npm install -g @aws-amplify/cli
# OR (alternative)
npm install -g awsebcli
```

**Wait for installation to complete** (1-2 minutes)

---

## Verify Installation

After npm install completes, verify it works:

```bash
eb --version
# Should show something like: EB CLI 3.27.7
```

If it still says "command not found", you may need to:

```bash
# Check where npm installed it
npm list -g @aws-amplify/cli
# OR
npm list -g awsebcli
```

---

## 🚀 Now Deploy

Once `eb --version` works, you can deploy:

```bash
cd "/c/Users/bryan/Mental Health WS/grant-platform"
eb deploy
```

---

## If npm install still doesn't work in GitBash

**Use PowerShell instead:**

```powershell
# In PowerShell (not GitBash):
npm install -g awsebcli

# Then verify:
eb --version

# Then deploy:
cd "C:\Users\bryan\Mental Health WS\grant-platform"
eb deploy
```

---

## Quick Reference

| Command | Purpose |
|---------|---------|
| `npm install -g awsebcli` | Install EB CLI globally |
| `eb --version` | Verify it's installed |
| `eb deploy` | Deploy your app |
| `eb status` | Check deployment status |
| `eb logs --all` | View logs |

---

**Try the npm install now and report back! 👍**
