# Changelog

Each release names the data layer it ships (`data.js`, a byte-identical copy of `console/data.js` from the Cairnhold tool) and the Cairnhold workspace versions it works with.

## Unreleased

- **Sign in with GitHub** (issue #11), off unless the host turns it on; pasting a token still works. The reader enters a one-time code at github.com/login/device and gets a read-only token that expires after 8 hours and is renewed while the tab is open. Needs a read-only GitHub App (Contents, Pull requests, Metadata; device flow on) that an organization owner registers and installs, and a relay on the same host, because GitHub's sign-in addresses can't be called from a browser. New: `signin.js`, `tools/signin_relay.py` (standard library; no secret, no storage, origin allow-list, 1 KB requests, rate limit, no codes or tokens in logs), `python3 tools/serve.py --signin --client-id …` for one computer, and `signin.json` for any other host. Setup and test plan: `docs/SIGN-IN.md`; design: `docs/design/sign-in.md`. The GitHub Pages copy needs the relay elsewhere (next entry).
- **Sign-in relay as a Cloudflare Worker** (`deploy/cloudflare-worker/`), so a console on GitHub Pages or another static host can offer sign-in. Same contract as `tools/signin_relay.py` (two routes, device flow only, no secret, no storage, origin and client-ID allow-lists, 1 KB requests, per-address rate limit, optional Workers rate limiting binding); runs on the free plan. Tests run it against a fake GitHub, including a full sign-in and renewal through `signin.js`. Off until a deployment adds the Worker's address to `connect-src` and serves `signin.json`.

- **Dark mode** (issue #12). Follows the system's light or dark setting; the **Theme** button switches between system, dark and light and remembers the choice (only the word `light` or `dark` is stored). A small `theme.js` applies it before the page is drawn. Colours moved into theme variables; a unit test checks text contrast (WCAG AA, 4.5:1) for both themes.
- From GPT's review of 0.1.0: **Waiting on the approver: N** beside the activity summary jumps to the approval queue; the demo's sidebar says it includes simulated pull requests instead of showing the local-mode note; result counts say "1 draft", not "1 drafts".
- **Recent activity: what changed since your last visit** (issue #8). The newest log entries with time, type, author and link; entries past your last visit from this browser are marked **New**. **Mark all as seen**, **Show all**, and **Forget my visits**, which deletes the stored visits and stops storing them. The browser keeps only a log position and a time per workspace, in local storage; the demo stores nothing.
- **Members** in the side rail: type, tier, GitHub account and scopes.
- **Shareable links** (issue #10). The address's `#` part follows the view (volume, tab, search, filters, sort, page, picked record), and **Copy link** copies it. Opening a link restores the view after connecting; a linked record that is gone (for example a merged or closed draft) is reported. Unknown or malformed link values are ignored. Links never carry the token.
- **View as of** (issue #9, GitHub mode). Pick a date and time, or **24 hours ago** / **1 week ago**, to see the workspace as it stood at the last change on main before then: approved work only, no drafts, no live updates, under a banner naming the commit, with **Back to the live view**. The time is part of a shareable link. A historical view never moves the last-visit mark.
- Fix: opening a shared link and then signing in now connects. Before, the page tried to reload an address that differed only after `#`, which browsers don't reload, so nothing happened.
- **Logo.** The glasses mark (two "C" lenses, bridge and temple arms) replaces the "C" monogram in the top bar and follows the light or dark theme; new favicon and home-screen icon. Files in `assets/logo/`.

## 0.1.0 (2026-12-09)

First versioned release of the hosted console.

- Data layer 0.8.2 (Cairnhold tool PR 17): a failed read is retried even when GitHub then answers "not modified"; open pull requests are read past 100 (up to 1000, with a "partial" notice beyond); a rate limit is no longer treated as a refused token.
- The status line shows the last successful refresh. A rate limit keeps the token and the data, and says when GitHub resets it.
- The page refuses to run inside a frame (GitHub Pages cannot send `frame-ancestors`).
- **Demo mode:** "Try the demo" on the connect form, or `?demo` in the address, shows a made-up sample workspace with no token. Its data (`demo/`) was built by the Cairnhold engine from a sample workspace and is read through the same data layer. README screenshot and a version compatibility table.
- **Tests and CI:** unit tests (`npm test`) on the logic, the demo data and refresh recovery, and a browser smoke test (`npm run smoke`) at desktop and phone widths, both run by GitHub Actions on every pull request.
- Footer shows the console and data-layer versions and GitHub requests left this hour.
- Token help: link from the connect form, outside-collaborator limitation, hidden prompt in `tools/check-workspace.mjs`, note that readers trust the host's JavaScript.

Works with Cairnhold workspaces on v0.7.0 or later (indexed views); drafts from open pull requests need v0.8.0 or later.
