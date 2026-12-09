# Developer guide

## Architecture

```
GitHub (workspace repository, may be private)
  views/index.json      records, links, progress, collections, label colours, members, recent log
  views/queue.json      waiting on approver, questions, returned to author
  views/integrity.json  log chain, history audit, pause switch
  open pull requests    (read at view time, for the draft overlay)
        │   HTTPS, reader's own token, conditional requests (ETag / 304)
        ▼
data.js   the data layer: loads the views, adds drafts from open PRs, progress "in review", polling, search
logic.js  pure helpers for the interface: filters, sorting, safe GitHub URLs, draft labels
app.js    the interface: renders everything with textContent, never innerHTML
index.html, style.css
```

- **The engine is the only parser of approved material.** The Cairnhold tool's engine (`cairnhold.py`) runs in each workspace's GitHub Actions on every change. It writes the three views. The console never parses approved files itself.
- **`data.js` adds only what files cannot show.** That is the open pull requests. For each open PR it reads the changed files that match a declared collection, using the parse settings `index.json` carries. It marks each record from a PR `draft: true`, with the PR's number, title, URL and author. For register tables, only the rows a PR adds or changes count.
- **No server and no build.** The page is ES modules served as static files. It has no dependencies.

## Files

| File | Role |
|---|---|
| `index.html` | Markup and the Content Security Policy (`connect-src 'self' https://api.github.com`) |
| `app.js` | Interface and connection handling |
| `logic.js` | Pure functions used by `app.js` (filters, URLs, labels) |
| `data.js` | Data layer. A copy of `console/data.js` from the Cairnhold tool, kept byte-identical |
| `style.css` | Styles, light and dark themes (colours are variables in `:root`; add any new colour to both themes), responsive |
| `theme.js` | Applies a chosen theme before the page is drawn (plain script, no module) |

## Run it locally

**Against GitHub** (what the hosted page does):

```sh
python3 -m http.server 8000 --bind 127.0.0.1
# open http://127.0.0.1:8000/?repo=OWNER/REPOSITORY and paste a read-only token
```

**Against a local clone of a workspace** (no token, no open PRs). In the workspace clone, with Python 3 and PyYAML:

```sh
python3 .cairnhold/engine/cairnhold.py console   # serves the tool's reference console at http://127.0.0.1:8737/
```

That local server also serves files under `/repo/`. To run this interface against the clone, put these files in a folder of the clone and open `http://127.0.0.1:8737/repo/<that folder>/index.html`. The page detects local mode through `/local.json`.

## The data contract

```js
import { githubSource, localSource, loadSnapshot, startLive, allRecords, search, linksOf } from "./data.js";

const source = githubSource({ owner, repo, token });          // or localSource()
const stop = startLive(source, (snap, { checkedAt }) => {
  if (snap) render(snap);                                     // null: checked, nothing changed
}, { intervalMs: 60000, onError: e => show(e.message) });

const past = await loadSnapshot(source, { at: "2026-12-01T23:59:59Z" });   // main as of a time; no drafts
```

A snapshot is `{ mode, sha, at, index, queue, integrity, drafts, pulls, progress, builtFrom, problems }`.
- `progress[]`: groups with `units[]`. Each unit has a `stage` (`approved`, `review`, `drafting`, `planned`, plus `prs` for `review`) and a `counts` per stage.
- `drafts[]`: records from open PRs, with `draft: true`, `change` (`new` or `changed`) and `pr`.
- `index.records[]`: approved records, with `collection`, `kind`, `id`, `title`, `status`, `date`, `group`, `labels`, `fields`, `path` and `row`.

The full description is in the Cairnhold tool's `console/README.md`.

### Rules any change must keep

1. **Everything from the repository is data.** Insert it with `textContent`. Link only to `https://github.com/` URLs, through `safeGitHubUrl`.
2. **Drafts are always marked** "Draft · PR #n · not approved", and never counted as approved.
3. **Colour never carries meaning alone.** Print the stage or label as text.
4. **No data in this repository.** Never commit a snapshot, sample from a real workspace, or screenshot of private content. Use made-up sample data in tests.
5. **No new origins.** The CSP allows only `'self'` and `https://api.github.com`. Do not add analytics, CDNs, fonts or third-party scripts.
6. **Read-only.** The console takes no actions on GitHub. Adding any would need a decision by the project's approver.
7. **Only CORS-allowed request headers.** GitHub's preflight allows `Authorization` and `If-None-Match`; `Accept` is safelisted. Adding another header can break every hosted reader.

## Testing

Every pull request runs two jobs in GitHub Actions (`.github/workflows/ci.yml`). Run them yourself first:

```sh
npm test                                  # unit tests: logic.js, the demo data, refresh recovery (Node 18+, no installs)
npm install --no-save playwright && npx playwright install chromium
npm run smoke                             # browser smoke test at desktop and phone widths, GitHub mocked
```

The unit tests use the made-up demo workspace in `demo/` as their fixture. The smoke test serves the page with `tools/serve.py` and checks demo mode (no request leaves the site, drafts marked, no overflow), a rate-limited GitHub answer, the "last successful refresh" status, and, on a second server started with `--signin`, a full sign-in against a mocked relay.

`data.js` itself is tested in the Cairnhold tool repository (`node --test tests/console/*.test.mjs`, with a mock GitHub). The tool's Python suite also checks that `data.js` reads files exactly as the engine does. For changes to the interface, also:

- open the page locally against a workspace you can read, and check the browser console for errors;
- check the page at a phone width as well as a desktop width;
- check drafts in all three catalog tabs.

## Updating the data layer

When the Cairnhold tool releases a new `console/data.js`:
1. Copy it over `data.js` unchanged.
2. Note the tool version in the pull request.
3. Check that `sha256sum data.js` matches the tool's file.

Never edit `data.js` here. Change it in the tool, then copy it.

## Deploying

GitHub Pages serves the `main` branch root. A merged pull request goes live within a few minutes. Nothing else needs deploying. To host your own copy, see the [Deployment guide](DEPLOY.md).

## Releasing

1. Open a pull request that sets `CONSOLE_VERSION` in `app.js` and moves the `CHANGELOG.md` entry from "unreleased" to the release date. Name the data layer it ships and the Cairnhold versions it works with, and update the README compatibility table if they changed.
2. After the pull request is merged and CI passes on `main`, tag the merge commit `vX.Y.Z` and publish a GitHub Release whose notes are the changelog entry.
3. Tags are never moved or deleted. A fix is a new patch release.

## Sign in with GitHub

Built in phase 1 of issue #11 ([design](design/sign-in.md), [setup](SIGN-IN.md)): GitHub's device flow, with no secret anywhere. `signin.js` is the page's client (pure, tested with a fake relay in `tests/signin.test.mjs`); `tools/signin_relay.py` is the only server code, standard library only, tested in `tests/test_signin_relay.py` (`python3 -m unittest discover -s tests -p "test_*.py"`) against a fake GitHub. The smoke test runs a second `serve.py --signin` and signs in with a mocked relay. Any change to the relay needs a security review in the pull request: what it forwards, to where, and what it logs. Phase 2 (a hosted relay for the GitHub Pages copy) is not built.
