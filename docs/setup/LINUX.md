# Setup on Linux and other Unix systems

This guide takes a Linux or BSD machine from nothing to running the console's local mode and utilities. If you only want to **read** a workspace, you need none of this: open the hosted page in a browser and paste a read-only token (see the [User guide](../USER-GUIDE.md)).

Commands are for a POSIX shell such as bash.

## 1. Install the tools

Use your distribution's packages. PyYAML is packaged everywhere, so you don't need pip for it.

| Distribution | Command |
|---|---|
| Debian, Ubuntu | `sudo apt install git python3 python3-yaml nodejs` |
| Fedora | `sudo dnf install git gh python3 python3-pyyaml nodejs` |
| Arch | `sudo pacman -S git github-cli python python-yaml nodejs` |
| FreeBSD | `sudo pkg install git gh python3 py311-pyyaml node` (match your Python version) |

`nodejs` is needed only for the readiness check, and it must be **18 or later**. Older releases (for example Debian 11 or Ubuntu 20.04) ship an older Node; get a current one from https://nodejs.org or your distribution's backports.

**GitHub CLI on Debian and Ubuntu:** `sudo apt install gh` works on recent releases but may be an old version. For the current one, follow the apt instructions at https://github.com/cli/cli/blob/trunk/docs/install_linux.md.

Check:

```sh
git --version
gh --version
python3 -c "import yaml; print('PyYAML', yaml.__version__)"
node --version
```

## 2. Sign in and clone

```sh
gh auth login                  # GitHub.com, HTTPS; on a machine without a browser, choose "Paste an authentication token" or follow the device code it prints
gh repo clone OWNER/WORKSPACE
cd WORKSPACE
```

If you were invited to the repository, accept the invitation first at `https://github.com/OWNER/WORKSPACE/invitations`.

## 3. Run

**Local console** (from the top folder of the workspace clone):

```sh
python3 .cairnhold/engine/cairnhold.py console
```

Open `http://127.0.0.1:8737/` (plain `http`) in a browser on the same machine. Stop it with Ctrl+C. To refresh the data, run `git pull` and reload.

**Readiness check** (from a clone of this console repository, `gh repo clone champaignmagazine/cairnhold-console`):

```sh
read -rsp "Read-only token: " GITHUB_TOKEN && export GITHUB_TOKEN; echo   # bash; hides what you type
node tools/check-workspace.mjs OWNER/WORKSPACE
unset GITHUB_TOKEN
```

If you are already signed in with `gh`, `GITHUB_TOKEN=$(gh auth token) node tools/check-workspace.mjs OWNER/WORKSPACE` also works. That token can do more than read, but the script only reads.

**Local preview server** (from the console repository):

```sh
python3 tools/serve.py
```

Then open `http://127.0.0.1:8000/?repo=OWNER/WORKSPACE`.

## 4. Common errors on Linux

**`pip install` fails with `externally-managed-environment`**
Recent distributions protect the system Python. Install PyYAML from the package manager (step 1), or use a virtual environment: `python3 -m venv ~/.cairnhold-venv && ~/.cairnhold-venv/bin/pip install pyyaml`, then start the console with `~/.cairnhold-venv/bin/python`.

**`ModuleNotFoundError: No module named 'yaml'`**
PyYAML is missing from the Python you started. Install the package from step 1, or use the virtual environment's Python.

**`git clone` says `Repository not found` or asks for a password**
"Not found" usually means "no access", and GitHub no longer accepts account passwords for Git. Run `gh auth login`, then `gh repo clone`. Accept any pending invitation first.

**The console runs on a remote server and the browser can't reach it**
The console listens on 127.0.0.1 only, on purpose. Forward the port over SSH from your own computer: `ssh -L 8737:127.0.0.1:8737 user@server`, then open `http://127.0.0.1:8737/` locally. Do not change it to listen on a public address.

**`SyntaxError` or `fetch is not defined` from the readiness check**
Node is older than 18. Check `node --version` and upgrade.

**`Address already in use`**
Another console is already running. Close it, or use `--port 8740` and open that port.

More problems, on every platform: [Common issues and solutions](../COMMON-ISSUES.md).
