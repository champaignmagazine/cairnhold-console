# Design: "Sign in with GitHub" (issue #11)

Status: **proposal, not built.** Nothing in this document is implemented until the maintainer approves it.

Today a reader pastes a read-only GitHub token. This proposal adds an optional **Sign in with GitHub** button that gets a short-lived, read-only token for the reader without making them create one by hand. Pasting a token stays, unchanged, for everyone who prefers it.

The four requirements, and where each is met:

| Requirement | How |
|---|---|
| 1. Simple | One sign-in method (GitHub's *device flow*), one small relay with two fixed routes, one setting in the page. |
| 2. Lightweight | Relay = one Python file, standard library only (`http.server`, `urllib`, `json`), about 150 lines. No database, no packages, no build step. |
| 3. Flexible | Sign-in is off unless a deployment turns it on. Token paste always works. Any deployment can use the included relay, its own relay (any language or platform), its own GitHub App, or no sign-in at all. |
| 4. Safe and reliable | No secret anywhere: device flow needs only the app's public client ID. Read-only app permissions, tokens expire after 8 hours, the relay stores and logs nothing, and every failure falls back to token paste. |

## 1. What GitHub allows (checked 2026-12-09)

These facts decide the design. Sources are at the end.

- **A GitHub App can issue user access tokens by the device flow.** The page asks for a code at `https://github.com/login/device/code` with only the app's `client_id`. The reader enters that code at `https://github.com/login/device`. The page then polls `https://github.com/login/oauth/access_token` until the reader approves. The device flow needs **no client secret**, and the app owner must enable it in the app's settings.
- **The browser cannot call those two endpoints itself.** `github.com/login/...` sends no CORS headers, so a page on another origin cannot read the replies. GitHub staff confirmed in July 2025 that CORS on the token endpoint is still missing. Their roadmap item for browser-only sign-in (github/roadmap#1153) was missed in late 2025 and later shown as paused. So a static page such as GitHub Pages needs a small relay on the way. `api.github.com`, which the console already uses, does send CORS headers, so nothing else changes.
- **The web (redirect) flow needs the client secret, even with PKCE.** GitHub added PKCE in July 2025, but staff confirmed the token exchange still requires the secret. Using that flow would put a secret in the relay. The device flow avoids this.
- **Tokens expire.** User access tokens last 8 hours. Refresh tokens last 6 months. A token from the device flow **can be refreshed without the client secret**.
- **Access is the intersection.** A user token can do only what both the app and the user may do, and only on repositories where the app is installed. With a read-only app, the token is read-only even for an owner.
- **GitHub's caution about the device flow.** GitHub advises enabling it only when needed, because it has no redirect URL: an attacker could start a flow and trick someone into entering the code. Section 5 covers how this design limits the damage.

## 2. How it works

```
Reader's browser                 Relay (stores nothing)              github.com
----------------                 ----------------------              ----------
Sign in with GitHub ─POST /signin/code──▶ forward client_id ───────▶ /login/device/code
        ◀─────────────── user_code, device_code, interval ◀─────────
Shows the code and opens https://github.com/login/device in a new tab
(reader types the code on GitHub and approves read-only access)
every `interval` s ─POST /signin/token─▶ forward client_id + device_code ▶ /login/oauth/access_token
        ◀─────────────── access_token (8 h) + refresh_token (6 months) ◀─
Uses access_token with https://api.github.com exactly as a pasted token
```

- The page sends only the public `client_id` and the one-time `device_code`. The relay adds nothing and returns GitHub's answer unchanged.
- Refresh uses the same route with `grant_type=refresh_token`. Shortly before the 8 hours run out, the page refreshes in the background. If refreshing fails, it asks the reader to sign in again or paste a token.
- After sign-in, the page behaves exactly as it does with a pasted token. The data layer (`data.js`) does not change.

## 3. The pieces

### 3.1 A GitHub App, read-only

- Permissions: **Contents: read**, **Pull requests: read**, **Metadata: read**. Nothing else, no webhooks.
- "Enable Device Flow" on, "Expire user authorization tokens" on.
- Installed only on the workspace repositories the console should read.
- Only the **client ID** goes into the page's settings. It is public by design. The app's client secret and private key are never created for this purpose. If GitHub creates them anyway, they are never stored or used.

Each organization runs its own app. This repository ships no client ID, so a fork or copy never signs in through someone else's app.

### 3.2 The relay: `tools/signin_relay.py` (proposed)

- Python 3 standard library only. It runs anywhere Python runs: Linux, macOS or Windows; a laptop, a small VM, or a container next to the page.
- It has exactly two routes, `POST /signin/code` and `POST /signin/token`, and forwards only to the two GitHub URLs above. It is not a general proxy: no other host, path or parameter passes.
- **Origin check:** it answers only to the origins listed in `--allow-origin` (for example `https://example.github.io`), with matching CORS headers. Everything else gets a 403.
- **Stateless:** it keeps no tokens, sessions, cookies or files. Its access log records the time, route and status only, never bodies or codes.
- **Limits:** request bodies are capped at 1 KB, there is a 10-second upstream timeout, and a simple per-IP rate limit applies (for example 30 requests a minute). It sends no credentials of its own.
- **Two ways to run it:**
  - Same origin: `tools/serve.py --signin` serves the page and the relay together, for local or on-prem use. No CORS and no CSP change are needed. This answers the question about Python's built-in server.
  - Separate origin: `python3 tools/signin_relay.py --allow-origin https://<page-host> --port 8740`, behind any HTTPS reverse proxy. The page's CSP `connect-src` must then list the relay's origin.

Anyone can replace it with their own relay that has the same two routes. The contract is in section 6, and a Cloudflare Worker, a cloud function or nginx rules would all do. The page doesn't care what runs the relay.

### 3.3 The page

- A same-origin file, `signin.json`, turns sign-in on: `{"client_id": "Iv23...", "relay": "/signin"}`. With no file, or `"enabled": false`, the page shows exactly what it shows today.
- On the connect form, **Sign in with GitHub** appears above **Use a token instead**, and the token field stays.
- Where tokens live: the access token and refresh token go in **this tab's session storage**, as a pasted token does today. They are cleared by **Disconnect** or by closing the tab, never written to local storage, and sent only to `api.github.com` and the relay.
- **Disconnect** clears the tokens in the page. To fully revoke a token, a reader removes the app under GitHub → Settings → Applications. Revoking through the API needs the client secret, which this design never holds. The user guide will say this.

## 4. Modes

| Mode | Sign-in | What runs |
|---|---|---|
| **Local** (`cairnhold.py console` reading a clone) | Not needed: it reads files from disk. | Nothing new. |
| **Self-hosted** (on a laptop, an internal server or a container) | `tools/serve.py --signin`, same origin | Python only |
| **Hosted on GitHub Pages** | A relay on another origin, plus one CSP line | The Python relay on a small server, or an equivalent Worker or function |
| **No sign-in** (any host) | Token paste only | Nothing new. This is today's behaviour, and the default. |

## 5. Safety

| Risk | Answer |
|---|---|
| A secret leaks from the public repository | There is none. The device flow uses only the public client ID. |
| The relay is compromised | It holds nothing, and it sees tokens only as they pass through. Tokens are read-only and expire in 8 hours. Run it on HTTPS, and keep it small enough to read in five minutes. |
| The relay is used as an open proxy | It has two fixed routes, two fixed GitHub URLs, an origin allow-list, a size cap and a rate limit. |
| Device-flow phishing (an attacker sends a reader a code) | The app is read-only and installed only on chosen repositories, and its tokens expire. GitHub's approval page names the app and its permissions. The user guide will say: only enter a code that this page just showed you. |
| A token stolen from the browser | Same exposure as a pasted token today, but expiring and read-only. The existing CSP, framing guard and no-third-party-scripts rule still apply. |
| The relay is down, GitHub changes the flow, or the app isn't installed | The page says what failed and offers token paste. Nothing else depends on the relay. |
| Rate limits | User tokens get GitHub's normal per-user limit. The relay makes one call per page request and adds no polling of its own. |

## 6. Relay contract (for anyone writing their own)

- `POST {relay}/code`, form body `client_id`. Forward to `https://github.com/login/device/code` with `Accept: application/json`, and return the JSON unchanged.
- `POST {relay}/token`, form body `client_id` plus either `device_code` (with `grant_type=urn:ietf:params:oauth:grant-type:device_code`) or `refresh_token` (with `grant_type=refresh_token`). Forward to `https://github.com/login/oauth/access_token` with `Accept: application/json`, and return the JSON unchanged.
- CORS: `Access-Control-Allow-Origin` set to the requesting origin only if it is allowed, `Access-Control-Allow-Methods: POST`, and `Access-Control-Allow-Headers: Content-Type`. No credentials.
- Store nothing. Log no bodies.

## 7. What the maintainer would set up

1. **Register the GitHub App** with the permissions in 3.1. If it is registered under the organization, an organization owner or a "GitHub App manager" must do it. A personal account can also own it.
2. **Install it** on the workspace repositories. Installing on an organization's repositories needs an organization owner, or an owner's approval of the request.
3. Put its **client ID** in that deployment's `signin.json`.
4. Choose where the relay runs: `serve.py --signin` for self-hosting, or a relay plus one CSP line for the public GitHub Pages console.
5. **To check in the pilot:** that a reader who is an outside collaborator can sign in and read through the app. GitHub's documents say access is the intersection of app and user. Fine-grained personal tokens fail for outside collaborators, so this must be tested, not assumed.

## 8. Recommendation

- **Phase 1, approve first:** the device flow, the stdlib Python relay with `serve.py --signin`, and the page button behind `signin.json`. Token paste stays. Tests mock GitHub and the relay, as the smoke test does now. This covers local and self-hosted use with only Python.
- **Phase 2, optional and later:** a relay for the public GitHub Pages console, which adds one outside service. Decide after Phase 1 is in use, and after section 7 step 5 is confirmed.
- **Not proposed:** the web redirect flow (it needs a secret in the relay) or storing tokens beyond the tab.

## Sources

- GitHub Docs, [Generating a user access token for a GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app): device flow steps and endpoints, 8-hour and 6-month expiry, permission intersection.
- GitHub Docs, [Refreshing user access tokens](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/refreshing-user-access-tokens): client secret not needed for device-flow tokens.
- GitHub Docs, [Best practices for creating a GitHub App](https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps/best-practices-for-creating-a-github-app): device-flow caution, expiring tokens.
- GitHub Changelog, [PKCE support for OAuth and GitHub App authentication](https://github.blog/changelog/2025-07-14-pkce-support-for-oauth-and-github-app-authentication/) (2025-07-14).
- GitHub Community, [Support PKCE flow for OAuth apps #15752](https://github.com/orgs/community/discussions/15752): staff statements on missing CORS and the required secret (July and October 2025), and the paused roadmap item github/roadmap#1153.
