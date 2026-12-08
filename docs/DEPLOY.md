# Deployment guide

This guide shows how to run your own copy of the Cairnhold Console for your own workspace. The console is a static site: six files, no build step and no server code. Anywhere that serves static files over HTTPS can host it.

The page holds no data. It reads your workspace live, in each reader's browser, with that reader's own GitHub token. Your workspace repository can therefore stay private while the page itself is public.

## Before you start

You need:

- **A Cairnhold workspace repository on GitHub**, running Cairnhold v0.7.0 or later. Its automation must have written `views/index.json`, `views/queue.json` and `views/integrity.json` on `main`. Check that `views/index.json` exists in the repository. If it does not, upgrade the workspace first (see the Cairnhold tool's `docs/UPGRADING.md`).
- **Optional:** a `policies/console.yaml` in the workspace that declares its collections, progress groups and label colours. Without one, the console still shows members, the approval queue, integrity and recent activity, but no records or volume cards.
- **A GitHub account or organization** where you can create a public repository, if you host on GitHub Pages.

## Option A: GitHub Pages (recommended, free)

GitHub Pages serves public repositories on GitHub Free. Serving a site from a private repository needs a paid plan, but the console has nothing to hide, so a public repository is fine.

1. **Get a copy of the code.** Choose one:
   - **Fork** `champaignmagazine/cairnhold-console` into your account or organization. This makes updating easy later.
   - Or **create a new public repository** and upload the files from this repository's `main` branch: `index.html`, `app.js`, `logic.js`, `data.js`, `style.css` and the empty `.nojekyll`. The docs are optional.
2. **Turn on Pages.** In your repository, open **Settings → Pages**. Under *Build and deployment*, set *Source* to **Deploy from a branch**, *Branch* to **main** and the folder to **/ (root)**, then choose **Save**.
3. **Wait for the first build.** It usually takes a minute or two. The address appears at the top of **Settings → Pages**, for example `https://YOUR-NAME.github.io/cairnhold-console/`.
4. **Open it for your workspace.** Add your repository to the address:

   ```
   https://YOUR-NAME.github.io/cairnhold-console/?repo=OWNER/WORKSPACE
   ```

   Share this link with your readers.
5. **Each reader makes a read-only token and connects.** See [step 6](#6-reader-tokens-and-organization-approval).

### Custom domain (optional)

In **Settings → Pages → Custom domain**, enter your domain and follow GitHub's DNS instructions. Tick **Enforce HTTPS**. The page refuses to send tokens anywhere but GitHub's API, so the domain changes nothing for privacy.

## Option B: another static host

Any host that serves static files over HTTPS works. Examples are Cloudflare Pages, Netlify, an S3 bucket behind a CDN, or your own web server.

1. Publish the six files listed above at the site root, or in a sub-folder. All paths in the page are relative.
2. There is no build command. If the host asks for one, leave it empty and set the output folder to the folder holding `index.html`.
3. **Optional, recommended:** have the server send these headers too. `index.html` already sets the same policy in a `<meta>` tag.

   ```
   Content-Security-Policy: default-src 'self'; connect-src 'self' https://api.github.com; img-src 'self' data:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
   Referrer-Policy: no-referrer
   X-Content-Type-Options: nosniff
   ```
4. Serve `.js` files as `text/javascript`. Browsers refuse to run modules served with the wrong type.
5. Open `https://YOUR-SITE/?repo=OWNER/WORKSPACE`.

**Caution:** if the host deploys from a repository that also holds workspace data, set the publish folder so that only the console files are served. The safest setup is a repository that holds the console code only.

## Option C: local only, for one person

Step-by-step installs for each system: [Windows](setup/WINDOWS.md), [macOS](setup/MACOS.md), [Linux and Unix](setup/LINUX.md).

In a clone of the workspace, with Python 3 and PyYAML installed, run `python3 .cairnhold/engine/cairnhold.py console` and open `http://127.0.0.1:8737/`. This serves the Cairnhold tool's reference console. It needs no token, and it shows the clone as checked out, without open pull requests. See the [Developer guide](DEVELOPER-GUIDE.md#run-it-locally) to run this interface against a clone instead.

## 6. Reader tokens and organization approval

Each reader needs a **fine-grained personal access token** with **read-only** access to Contents, Pull requests and Metadata on the workspace repository only. The [User guide](USER-GUIDE.md#1-make-a-read-only-token) has the steps.

If the workspace belongs to an organization, an organization owner may need to approve each token. GitHub requires approval by default. Owners find pending tokens under the organization's **Settings → Personal access tokens → Pending requests**. Owners can also change the policy on the same settings page.

Readers who can only see the workspace as outside collaborators can still use the console. They must have read access to the repository.

## 7. Updating

- **Forked copy:** on your fork's page, choose **Sync fork → Update branch**. Pages redeploys by itself.
- **Uploaded copy or other host:** replace the files with those from this repository's latest `main`, or from a release.
- **`data.js`** must stay a byte-identical copy of `console/data.js` from the Cairnhold tool. Upgrade it only when your workspace runs a compatible Cairnhold release; the tool's changelog says when.

After updating, readers may need to reload the page once to drop the cached copy.

## 8. Utilities

Two small helpers live in `tools/`. Neither needs anything installed beyond Node or Python. Both only read: neither writes to GitHub.

- **Readiness check:** `tools/check-workspace.mjs` (Node 18 or later). Before you share the link, it confirms that a token can read the workspace and that the console's views are there:

  ```sh
  GITHUB_TOKEN=<read-only token> node tools/check-workspace.mjs OWNER/WORKSPACE
  ```

  It checks:
  - that the token can read `main`;
  - that the three views are present;
  - the collections and progress groups;
  - whether drafts are supported;
  - the log chain and history audit;
  - that open pull requests are readable.

  It exits with 1 if anything fails. It reads the token from the environment, never from the command line, so the token stays out of your shell history.
- **Local preview:** `tools/serve.py` (Python 3, standard library only) serves your copy at `http://127.0.0.1:8000/`, with the same security headers as a production host and the correct JavaScript type. It listens only on your own computer and refuses hidden files.

  ```sh
  python3 tools/serve.py            # then open http://127.0.0.1:8000/?repo=OWNER/WORKSPACE
  ```

No deployment workflow is needed. GitHub Pages publishes `main` by itself.

## 9. Troubleshooting

See [Common issues and solutions](COMMON-ISSUES.md) for the full list. The most frequent are:

| Symptom | Likely cause | Fix |
|---|---|---|
| Pages shows 404 | Pages not enabled, still building, or a wrong branch or folder | Check **Settings → Pages** and wait a few minutes. The repository must be public on GitHub Free. |
| Page loads but stays blank | Scripts blocked or served with the wrong type | Open the browser console. Serve `.js` as `text/javascript`. Do not add a CSP that is stricter than the one above. |
| "GitHub denied this request" | Wrong `owner/name`, a token without access, an expired token, or one awaiting organization approval | Fix the repository name. Make a new read-only token, or ask an owner to approve it. |
| Connected, but no volumes or records | The workspace has no `views/index.json`, or no `policies/console.yaml` | Upgrade the workspace to Cairnhold v0.7.0 or later, and declare collections and progress groups. |
| A "problems" notice | The workspace engine could not read some files | Fix those files in the workspace. The rest of the page is still correct. |
| "Refresh failed" now and then | Network blip or GitHub rate limit | Choose **Retry**. Unchanged checks cost almost nothing against the limit. |

## Security checklist for your copy

- The repository holds code only: no snapshots, exports or screenshots of private workspaces.
- The CSP allows only `'self'` and `https://api.github.com`. No analytics or third-party scripts are added.
- Readers use fine-grained, read-only, single-repository tokens with an expiry date.
- HTTPS is enforced.
