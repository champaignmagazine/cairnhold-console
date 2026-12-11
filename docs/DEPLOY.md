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

1. Publish the five page files (`index.html`, `app.js`, `logic.js`, `data.js`, `style.css`) at the site root, or in a sub-folder. The empty `.nojekyll` is needed only on GitHub Pages. All paths in the page are relative.
2. There is no build command. If the host asks for one, leave it empty and set the output folder to the folder holding `index.html`.
3. **Optional, recommended:** have the server send these headers too. `index.html` already sets the same policy in a `<meta>` tag.

   ```
   Content-Security-Policy: default-src 'self'; connect-src 'self' https://api.github.com; img-src 'self' data:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
   Referrer-Policy: no-referrer
   X-Content-Type-Options: nosniff
   ```
4. Serve `.js` files with a JavaScript type (`text/javascript`, or `application/javascript`, which nginx uses). Browsers refuse to run modules served as anything else, such as `text/plain`.
5. Open `https://YOUR-SITE/?repo=OWNER/WORKSPACE`.

Ready-made header files for each host are in [`deploy/`](../deploy). They all send the same headers, plus `X-Frame-Options: DENY` (the `<meta>` tag cannot stop framing) and `Cache-Control: no-cache` (readers get updates at once). None of them is served as part of the page.

### Cloud static hosts

| Host | What to do | Headers file |
|---|---|---|
| **Cloudflare Pages** | Connect the console repository, or upload the files with *Direct Upload*. Framework preset *None*, build command empty, output directory `/`. | Copy [`deploy/netlify-cloudflare/_headers`](../deploy/netlify-cloudflare/_headers) next to `index.html`. |
| **Netlify** | *Add new site* → import the repository, or drag the folder onto *Deploys*. Build command empty, publish directory `.`. | The same `_headers` file, next to `index.html`. |
| **Azure Static Web Apps** | Create the app with *Build presets: Custom*, app location `/`, output location empty. | Copy [`deploy/azure/staticwebapp.config.json`](../deploy/azure/staticwebapp.config.json) next to `index.html`. |
| **Amazon S3 + CloudFront** | Upload the five page files to a private bucket. Serve it through a CloudFront distribution with origin access control and *Redirect HTTP to HTTPS*, default root object `index.html`. | Create a response headers policy from [`deploy/aws/response-headers-policy.json`](../deploy/aws/response-headers-policy.json) (`aws cloudfront create-response-headers-policy --response-headers-policy-config file://deploy/aws/response-headers-policy.json`) and attach it to the default behaviour. |

On S3, check that `.js` files were uploaded with a JavaScript content type. `aws s3 cp` and `aws s3 sync` set it from the file extension.

### On-premises web servers

Copy the five page files to a folder on the server, add the snippet for your server, and serve the site over HTTPS. Readers' browsers still talk to `api.github.com` directly, so the server needs no outbound access, but readers do.

| Server | Snippet | Where it goes |
|---|---|---|
| **nginx** | [`deploy/nginx/console.conf`](../deploy/nginx/console.conf) | A complete `server` block on port 8080. On an existing server, copy its `add_header` lines and `location` blocks into your own HTTPS server block, and set `root` to the console folder. |
| **Apache httpd 2.4** | [`deploy/apache/console.conf`](../deploy/apache/console.conf) | Inside the `<VirtualHost>` or `<Directory>` for the console folder. Enable headers first: `a2enmod headers`. |
| **IIS 10** | [`deploy/iis/web.config`](../deploy/iis/web.config) | In the site folder, next to `index.html`. It also allows only GET and HEAD. |

Only the five page files belong in the web folder. Do not publish a whole clone: `.git` and other dotfiles must never be served. The nginx and Apache snippets refuse dotfiles anyway.

**Caution:** if the host deploys from a repository that also holds workspace data, set the publish folder so that only the console files are served. The safest setup is a repository that holds the console code only.

## Option C: local only, for one person

Step-by-step installs for each system: [Windows](setup/WINDOWS.md), [macOS](setup/MACOS.md), [Linux and Unix](setup/LINUX.md).

In a clone of the workspace, with Python 3 and PyYAML installed, run `python3 .cairnhold/engine/cairnhold.py console` and open `http://127.0.0.1:8737/`. This serves the Cairnhold tool's reference console. It needs no token, and it shows the clone as checked out, without open pull requests. See the [Developer guide](DEVELOPER-GUIDE.md#run-it-locally) to run this interface against a clone instead.

## Option D: container

A small image serves the page with nginx, as a non-root user on port 8080, with the same headers as above. It holds only the five page files and the nginx config. From the root of a clone of this repository:

```sh
docker build -f deploy/container/Dockerfile -t cairnhold-console .
docker run --rm -p 127.0.0.1:8080:8080 --read-only --tmpfs /tmp cairnhold-console
```

Open `http://127.0.0.1:8080/?repo=OWNER/WORKSPACE`. Or use Docker Compose, which adds the same hardening (read-only file system, all capabilities dropped, no privilege escalation):

```sh
cd deploy/container
docker compose up -d --build
```

The port is published on 127.0.0.1 only, so only that computer can reach it. To share it with others, put an HTTPS reverse proxy in front (for example Caddy, Traefik or your existing nginx) rather than publishing port 8080 openly. Readers' tokens should not travel over plain `http` across a network. Podman works with the same commands.

To update, pull this repository and rebuild the image.

## 6. Reader tokens and organization approval

Each reader needs a **fine-grained personal access token** with **read-only** access to Contents, Pull requests and Metadata on the workspace repository only. The [User guide](USER-GUIDE.md#1-make-a-read-only-token) has the steps.

If the workspace belongs to an organization, an organization owner may need to approve each token. GitHub requires approval by default. Owners find pending tokens under the organization's **Settings → Personal access tokens → Pending requests**. Owners can also change the policy on the same settings page.

**Outside collaborators.** GitHub does not yet let fine-grained tokens reach an organization's repository for a user who is an *outside collaborator* there (invited to the repository but not a member of the organization). See GitHub's [list of fine-grained token limitations](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#fine-grained-personal-access-tokens-limitations). Such a reader has three choices:
- **Become an organization member** with read access to the workspace, then use a fine-grained read-only token as above. This is the safest.
- **Use local mode** from a clone ([Option C](#option-c-local-only-for-one-person)), which needs no token in the browser.
- **Use a classic token** with the `repo` scope. It works, but it can read *and write* every private repository the reader can reach, so the page would be holding far more power than it needs. If you choose this, give it a short expiry, use it only on a console copy you trust, and disconnect when done.

**Sign in with GitHub instead of tokens.** A copy you host yourself can offer sign-in through a read-only GitHub App, which an organization owner registers and installs once. On GitHub Pages or another static host, the relay runs as a free Cloudflare Worker ([deploy/cloudflare-worker](../deploy/cloudflare-worker/README.md)). It is expected to work for outside collaborators too; [SIGN-IN.md](SIGN-IN.md) has the setup steps and a test to confirm it.

## 7. Updating

- **Forked copy:** on your fork's page, choose **Sync fork → Update branch**. Pages redeploys by itself.
- **Uploaded copy or other host:** replace the files with those from this repository's latest `main`, or from a release.
- **`data.js`** must stay a byte-identical copy of `console/data.js` from the Cairnhold tool. Upgrade it only when your workspace runs a compatible Cairnhold release; the tool's changelog says when.

After updating, readers may need to reload the page once to drop the cached copy.

## 8. Utilities

Two small helpers live in `tools/`. Neither needs anything installed beyond Node or Python. Both only read: neither writes to GitHub.

- **Readiness check:** `tools/check-workspace.mjs` (Node 18 or later). Before you share the link, it confirms that a token can read the workspace and that the console's views are there:

  ```sh
  node tools/check-workspace.mjs OWNER/WORKSPACE      # asks for the token without showing it
  ```

  It checks:
  - that the token can read `main`;
  - that the three views are present;
  - the collections and progress groups;
  - whether drafts are supported;
  - the log chain and history audit;
  - that open pull requests are readable.

  It exits with 1 if anything fails. The token is never a command-line argument. For scripts, set `GITHUB_TOKEN` from a credential manager instead of typing it, for example `export GITHUB_TOKEN="$(security find-generic-password -s cairnhold-console -w)"` (macOS Keychain) or `export GITHUB_TOKEN="$(secret-tool lookup service cairnhold-console)"` (Linux). **Do not** write `GITHUB_TOKEN=<token> node ...` on one line: the shell saves that line, token included, in its history.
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
