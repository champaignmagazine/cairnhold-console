# Setup on Windows

This guide takes a Windows 10 or 11 computer from nothing to running the console's local mode and utilities. If you only want to **read** a workspace, you need none of this: open the hosted page in a browser and paste a read-only token (see the [User guide](../USER-GUIDE.md)).

These steps have not yet been tried on a Windows machine by the maintainers. If one fails, please [open an issue](../../../../issues/new/choose) with the exact message.

Commands are for **PowerShell**, the default terminal on Windows 10 and 11. Where `cmd.exe` differs, it says so.

## 1. Install the tools

Open PowerShell and use `winget`, which comes with Windows:

```powershell
winget install --id Git.Git -e
winget install --id GitHub.cli -e
winget install --id Python.Python.3.12 -e
winget install --id OpenJS.NodeJS.LTS -e     # only for the readiness check
```

Then **close PowerShell and open a new window**, so it picks up the new programs. Check:

```powershell
git --version
gh --version
py --version
node --version        # must be 18 or later
```

No `winget`? Download the installers from https://git-scm.com, https://cli.github.com, https://www.python.org and https://nodejs.org. In the Python installer, tick **Add python.exe to PATH**.

## 2. Install PyYAML

```powershell
py -m pip install --user pyyaml
```

On Windows, use `py` (the Python launcher) rather than `python` or `python3`. See [Common errors](#5-common-errors-on-windows) for why.

## 3. Sign in and clone

```powershell
gh auth login                  # GitHub.com, HTTPS, log in with a web browser
gh repo clone OWNER/WORKSPACE
cd WORKSPACE
```

If you were invited to the repository, accept the invitation first at `https://github.com/OWNER/WORKSPACE/invitations`.

## 4. Run

**Local console** (from the top folder of the workspace clone):

```powershell
py .cairnhold\engine\cairnhold.py console
```

Open `http://127.0.0.1:8737/` (plain `http`). Stop it with Ctrl+C. To refresh the data, run `git pull` and reload the page.

**Readiness check** (from a clone of this console repository, `gh repo clone champaignmagazine/cairnhold-console`):

```powershell
$env:GITHUB_TOKEN = Read-Host -MaskInput "Read-only token"   # PowerShell 7.1 or later; see note below
node tools/check-workspace.mjs OWNER/WORKSPACE
Remove-Item Env:GITHUB_TOKEN
```

In Windows PowerShell 5.1, which has no `-MaskInput`, type `$env:GITHUB_TOKEN = "<token>"` instead. In `cmd.exe`, type `set GITHUB_TOKEN=<token>` with no quotes. Either way, the token ends up in your command history, so use a short-lived token.

**Local preview server** (from the console repository):

```powershell
py tools\serve.py
```

Then open `http://127.0.0.1:8000/?repo=OWNER/WORKSPACE`.

## 5. Common errors on Windows

**Typing `python` opens the Microsoft Store, or says "Python was not found"**
Windows ships "app execution aliases" that stand in for Python until it is installed. Use `py` instead. Or turn the aliases off under **Settings → Apps → Advanced app settings → App execution aliases** (switch off `python.exe` and `python3.exe`).

**`'py' is not recognized`, `'git' is not recognized`, or the same for `gh` or `node`**
The terminal was open before the install. Close it and open a new one. If that doesn't help, reinstall Python with **Add python.exe to PATH** ticked.

**"running scripts is disabled on this system" (execution policy)**
PowerShell blocks `.ps1` scripts by default. None of the steps above runs one, but `npm` and a virtual environment's `Activate.ps1` do. Either call `npm.cmd` instead of `npm`, or allow your own signed and local scripts for your account only:
```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

**`ModuleNotFoundError: No module named 'yaml'`**
PyYAML went into a different Python. Run step 2 with the same `py` you use to start the console.

**`can't open file '...\.cairnhold\engine\cairnhold.py'`**
You are not in the top folder of the workspace clone. `cd` into it first. The folder holds `workspace.yaml`.

**A Windows Firewall prompt when the console or preview starts**
Both listen only on your own computer (127.0.0.1). You can choose **Cancel**; the page still works on this computer.

**`Address already in use` (or `WinError 10048`)**
Another program is using the port. Stop it, or start on another port: `py .cairnhold\engine\cairnhold.py console --port 8740`.

**Copying `data.js` to another host from a Windows clone**
Git on Windows may have changed line endings in your working copy. Take `data.js` straight from GitHub instead, so it stays identical to the release.

More problems, on every platform: [Common issues and solutions](../COMMON-ISSUES.md).
