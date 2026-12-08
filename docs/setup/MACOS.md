# Setup on macOS

This guide takes a Mac from nothing to running the console's local mode and utilities. If you only want to **read** a workspace, you need none of this: open the hosted page in a browser and paste a read-only token (see the [User guide](../USER-GUIDE.md)).

Commands are for the **Terminal** app (zsh, the default shell).

## 1. Install the tools

The easiest route is [Homebrew](https://brew.sh). Install it with the one-line command on its home page, then:

```sh
brew install git gh python node     # node only for the readiness check
```

Without Homebrew: typing `git` or `python3` for the first time offers to install Apple's Command Line Tools, which include both. Get `gh` from https://cli.github.com and Node from https://nodejs.org.

Check:

```sh
git --version
gh --version
python3 --version
node --version        # must be 18 or later
```

## 2. Install PyYAML

```sh
python3 -m pip install --user pyyaml
```

If pip answers `externally-managed-environment` (Homebrew's Python does this), use a virtual environment instead:

```sh
python3 -m venv ~/.cairnhold-venv
~/.cairnhold-venv/bin/pip install pyyaml
```

and in step 4 start the console with `~/.cairnhold-venv/bin/python` in place of `python3`.

## 3. Sign in and clone

```sh
gh auth login                  # GitHub.com, HTTPS, log in with a web browser
gh repo clone OWNER/WORKSPACE
cd WORKSPACE
```

If you were invited to the repository, accept the invitation first at `https://github.com/OWNER/WORKSPACE/invitations`.

## 4. Run

**Local console** (from the top folder of the workspace clone):

```sh
python3 .cairnhold/engine/cairnhold.py console
```

Open `http://127.0.0.1:8737/` (plain `http`). Stop it with Ctrl+C. To refresh the data, run `git pull` and reload the page.

**Readiness check** (from a clone of this console repository, `gh repo clone champaignmagazine/cairnhold-console`):

```sh
read -rs "GITHUB_TOKEN?Read-only token: " && export GITHUB_TOKEN   # zsh; hides what you type
node tools/check-workspace.mjs OWNER/WORKSPACE
unset GITHUB_TOKEN
```

If you are already signed in with `gh`, `GITHUB_TOKEN=$(gh auth token) node tools/check-workspace.mjs OWNER/WORKSPACE` also works. That token can do more than read, but the script only reads.

**Local preview server** (from the console repository):

```sh
python3 tools/serve.py
```

Then open `http://127.0.0.1:8000/?repo=OWNER/WORKSPACE`.

## 5. Common errors on macOS

These are the ones met during the Annals pilot, plus their close relatives.

**`git clone` asks for a password and rejects it, or says `Repository not found`**
GitHub no longer accepts account passwords for Git, and "not found" usually means "no access". Run `gh auth login`, then clone with `gh repo clone`. Accept any pending invitation first.

**`ModuleNotFoundError: No module named 'yaml'`**
Run step 2. If you used a virtual environment, start the console with its Python.

**The browser won't open `https://127.0.0.1:8737`**
Type `http://127.0.0.1:8737/` in full. The local server has no certificate.

**`python: command not found`**
On a Mac the command is `python3`.

**`xcrun: error: invalid active developer path`**
Usually after a macOS upgrade. Reinstall the Command Line Tools: `xcode-select --install`.

**`brew: command not found` right after installing Homebrew**
Run the two "Next steps" commands Homebrew printed at the end of the install (they add it to your PATH), or open a new Terminal window.

**`Address already in use`**
Another console is already running. Close it, or use `--port 8740` and open that port.

**The data looks old**
Local mode shows the clone. Run `git pull`, then reload.

More problems, on every platform: [Common issues and solutions](../COMMON-ISSUES.md).
