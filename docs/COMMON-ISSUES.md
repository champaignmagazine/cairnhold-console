# Common issues and solutions

These are the problems people have actually run into, with the fix for each. If yours is not here, [open an issue](../../../issues/new/choose).

The quickest diagnosis is the readiness check. With Node 18 or later, run this from a copy of this repository:

```sh
GITHUB_TOKEN=<your read-only token> node tools/check-workspace.mjs OWNER/WORKSPACE
```

It reads exactly what the page reads. Each line is marked `ok`, `warn` or `FAIL`.

## Signing in

**"GitHub denied this request" right after Connect**
- **Wrong `?repo=` or repository field.** It must be `owner/name` exactly, for example `champaignmagazine/annals-2026`. It is not a URL and has no `.git` at the end. Check for typos and stray spaces.
- **The token cannot see the repository.** GitHub answers 404 for a private repository the token cannot read, so "not found" usually means "no access". Edit the token. Its *Resource owner* must be the organization that owns the workspace, and the workspace must be among its selected repositories.
- **Missing permissions.** The token needs **Contents**, **Pull requests** and **Metadata**, all *Read-only*.
- **Token pending organization approval.** On the token's page GitHub shows it as *pending*. An organization owner approves it under the organization's **Settings → Personal access tokens → Pending requests**. Until then every request is refused.
- **Expired or revoked token.** Make a new one and connect again.
- **You are not a collaborator yet.** If you were invited to the repository, accept the invitation first (`https://github.com/OWNER/REPO/invitations`). Your token cannot reach further than your own account can.

**It worked yesterday, now it asks for a token again**
This is expected. The token lives only in that browser tab's session storage, so it is gone after the tab or browser closes. Paste it again. Do not save tokens in bookmarks or in the `?repo=` link.

## Empty or partial page

**Connected, but no volume cards and no records**
- The workspace has no `views/index.json` yet. Upgrade it to Cairnhold v0.7.0 or later, then make any change on `main`, or run the workflow, so the views are written.
- Or the workspace has no `policies/console.yaml` declaring its collections and progress groups. Add one. The tool's `defaults/policies/console.yaml` documents the format.

**Volume cards show, but drafts from open pull requests never appear**
- Drafts need Cairnhold v0.8.0 or later, because `index.json` must carry each collection's parse settings. The readiness check warns about this.
- In local mode (`cairnhold.py console`) drafts are never shown, because a clone has no pull requests. Use the hosted page with a token.

**A "problems" notice at the top**
The workspace engine could not parse some files: a malformed header table or invalid YAML, for example. The notice names them. Fix those files in the workspace. Everything else on the page is still correct.

## Browser and network

**The page stays blank, or the console says "Failed to load module script"**
The host is serving `.js` files with the wrong MIME type. They must be `text/javascript`. On GitHub Pages this does not happen. Locally, use `python3 tools/serve.py`, which sets it correctly.

**"Refused to connect" or a Content Security Policy error**
- Something on the page tried to reach a site other than `api.github.com`. This is blocked on purpose. A browser extension that injects scripts can cause it: try a private window.
- If you host your own copy, do not send a CSP header stricter than the one in the [Deployment guide](DEPLOY.md#option-b-another-static-host). In particular, keep `connect-src 'self' https://api.github.com`.

**CORS error on a request to api.github.com**
GitHub's API allows cross-origin requests from any site, but only with certain request headers. The console sends only `Accept`, `Authorization` and `If-None-Match`. If you changed `data.js` to add another header, such as `X-GitHub-Api-Version`, the browser blocks every request. Restore the original `data.js`.

**Corporate network or proxy**
Some networks block or rewrite `api.github.com`. If the page works at home but not at work, that is the cause. Ask your network administrator.

## Rate limits

**"Refresh failed" from time to time**
- Each signed-in reader may make 5,000 GitHub API requests an hour. The console checks about once a minute, and an unchanged check is a cheap "not modified" answer, so normal use stays far below that.
- Many tabs open at once, or many open pull requests changing quickly, can push it higher. Close extra tabs, or wait for the hour to reset.
- Without a token, the limit is 60 requests an hour. Always sign in.

## Hosting and updates

**Pages shows 404**
- Pages is not enabled. Open **Settings → Pages** and choose *Deploy from a branch*, `main`, `/ (root)`.
- The first build is still running. Wait a few minutes.
- The repository is private on GitHub Free, which cannot serve Pages. The console repository holds code only, so make it public.

**I merged a change but the page still shows the old version**
- Pages takes a minute or two to rebuild. Check the build under the repository's **Actions** tab.
- Your browser cached the old files. Do a hard reload: Ctrl+Shift+R, or Cmd+Shift+R on a Mac.

**Updated the console, and now it shows errors**
`data.js` must match a Cairnhold release your workspace supports. Use the `data.js` that comes with the console release, and do not edit it. See [Updating](DEPLOY.md#7-updating).

## Local mode (`cairnhold.py console`)

**`ModuleNotFoundError: No module named 'yaml'`**
Install PyYAML once: `python3 -m pip install --user pyyaml`.

**`git clone` of a private workspace fails**
Sign in first, for example with `gh auth login`, or clone with SSH.

**The browser refuses to open `https://127.0.0.1:8737`**
Use plain `http://`. The local server listens only on your own computer and has no certificate.

**The data looks old**
Local mode shows your clone as checked out. Run `git pull`, then reload the page.
