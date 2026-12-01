# 🚀 Easy Deploy Solution

Since the EB CLI has some PATH issues, here's the **simplest way** to deploy:

---

## ✅ Option 1: Run from PowerShell (Easiest Right Now)

**Steps:**
1. Open **PowerShell** (not GitBash)
2. Navigate to project:
   ```powershell
   cd "C:\Users\bryan\Mental Health WS\grant-platform"
   ```

3. Run this command:
   ```powershell
   python -m ebcli.core deploy
   ```

4. Wait 5-7 minutes for deployment to complete

5. Check status:
   ```powershell
   python -m ebcli.core status
   python -m ebcli.core health
   ```

---

## ✅ Option 2: Create a PowerShell Alias

1. Open **PowerShell**
2. Run this once:
   ```powershell
   Function eb {
       python -m ebcli.core @args
   }
   ```

3. Now you can use:
   ```powershell
   eb deploy
   eb status
   eb health
   ```

---

## ✅ Option 3: Create Persistent PowerShell Alias

If you want `eb` to work permanently in PowerShell:

1. Create a PowerShell profile:
   ```powershell
   if (!(Test-Path $PROFILE)) { New-Item -Path $PROFILE -Type File -Force }
   ```

2. Edit it:
   ```powershell
   notepad $PROFILE
   ```

3. Add this line:
   ```powershell
   Function eb { python -m ebcli.core @args }
   ```

4. Save and restart PowerShell

5. Now `eb deploy` works forever!

---

## 🚀 Deploy Right Now (Fastest)

**In PowerShell:**
```powershell
cd "C:\Users\bryan\Mental Health WS\grant-platform"
python -m ebcli.core deploy
```

**That's it! No special setup needed!** ✅

---

## 📋 Common Commands

```powershell
# Deploy
python -m ebcli.core deploy

# Check status
python -m ebcli.core status

# View health
python -m ebcli.core health

# Watch events
python -m ebcli.core events -f

# View logs
python -m ebcli.core logs --all

# SSH into instance
python -m ebcli.core ssh

# Open in browser
python -m ebcli.core open
```

---

## 🎯 My Recommendation

**Use PowerShell with this command right now:**

```powershell
cd "C:\Users\bryan\Mental Health WS\grant-platform"
python -m ebcli.core deploy
```

It will work immediately, no setup needed! 🚀

---

## Why This Works

- Python can find the ebcli module
- Calling it as `-m ebcli.core` works
- GitBash has issues with Python module imports
- PowerShell handles it better

---

**Ready? Open PowerShell and run the deployment command above! 👍**
