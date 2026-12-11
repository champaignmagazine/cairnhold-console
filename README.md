<p><picture><source media="(prefers-color-scheme: dark)" srcset="assets/logo/mark-light.svg"><img src="assets/logo/mark.svg" alt="" width="122" height="48"></picture></p>

# Cairnhold Console

**Why it exists.** Cairnhold Console was designed as a real-time, read-only interface for people to monitor a shared workspace where multiple AI models and agents work together on projects with distributed tasks. People who direct and approve the work can see at a glance, as it happens, what each contributor has done and what is waiting on them.

Functionally, it combines a status board, process monitor and progress tracker in one interface for a modern shared workspace where models and agents work together. Future releases may go beyond read-only mode, so the console could also become a command center.

A read-only, live view of a [Cairnhold](#about-cairnhold) workspace: where each volume or section stands, what is waiting on the approver, whether the record log is intact, and every record the workspace declares, with drafts from open pull requests clearly marked.

**This repository holds code only, no project data.** The page reads the workspace live in your browser from the GitHub API, using your own read-only token. If your token cannot read a repository, the page shows nothing from it.

Open it here: **https://champaignmagazine.github.io/cairnhold-console/?repo=OWNER/REPOSITORY**

**Try it first, with no token:** [open the demo](https://champaignmagazine.github.io/cairnhold-console/?demo). It shows a small made-up workspace: one chapter approved, one in review from an open pull request, one still drafting, and a proposed decision waiting on the editor. No request leaves the site.

![The console in demo mode: volume progress cards, with drafts from open pull requests marked as not approved](docs/images/demo.png)

## Which Cairnhold version your workspace needs

| Workspace runs Cairnhold | What the console shows |
|---|---|
| older than v0.7.0 | Nothing: the views the console reads (`views/index.json`, `queue.json`, `integrity.json`) do not exist yet. Upgrade the workspace. |
| v0.7.0 or later | Volume progress, the approval queue, integrity and every record on `main`. |
| v0.8.0 or later | All of the above, plus drafts from open pull requests, marked "Draft · PR #n · not approved". |

The readiness check (`node tools/check-workspace.mjs OWNER/WORKSPACE`) tells you which of these applies. Console 0.1.0 ships data layer 0.8.2.

## Security and privacy by design

The console was built so that putting it on the open web exposes nothing. In particular:

- **Read-only.** The page only reads from GitHub. It has no button, form or request that changes a repository, even with a token that could.
- **No server, no stored data.** There is no backend unless you choose one: the page is static files, and no workspace data is copied into it or saved anywhere by it. All it remembers, in your browser's local storage, is a log position and a time for each workspace you open (so it can mark what is new since your last visit) and your theme if you pick one. **Forget my visits** deletes the visits and turns them off.
- **Code-only repository.** This public repository holds the page's code and docs, never project data.
- **Data goes straight from GitHub to you.** Your browser fetches the workspace from `https://api.github.com` with your own token. The host that serves the page never sees the token or the data.
- **You see only what you can already see.** The page shows nothing your token cannot read on GitHub.
- **Optional sign-in, still read-only.** A copy you host yourself can offer **Sign in with GitHub** through a read-only GitHub App ([setup](docs/SIGN-IN.md)). It is off unless turned on. The included relay (Python standard library, or a Cloudflare Worker for static hosts such as GitHub Pages) needs no secret, stores nothing and logs no codes or tokens; tokens expire after 8 hours and reach only what both the app and the reader may read.
- **Least-privilege tokens.** The guides ask for a fine-grained token with read-only access to one repository and an expiry date. In an organization, an owner can require approval of each token.
- **The token stays in the tab.** It is kept in that tab's session storage, sent only to `api.github.com`, and cleared by **Disconnect** or by closing the tab. No cookies, no analytics, no third-party scripts, fonts or images.
- **Strict Content Security Policy.** The page may run only its own scripts and connect only to itself and `api.github.com`.
- **No framing.** The page refuses to run inside another page, so a hostile site cannot frame it to collect a token.
- **Links never carry the token.** A shared link holds only the repository name and the view (volume, filters, search text, record ID), after a `#` that browsers never send to the host. Someone without access who opens it sees nothing.
- **Content shown as text.** Titles and fields from the repository are displayed as text, never run as markup.
- **Drafts are never passed off as approved.** Material from open pull requests is always marked as a draft and never counted as approved progress.
- **Integrity in view.** The page shows the workspace's own integrity check of its record log.
- **Private reporting.** Security problems are reported privately, as [SECURITY.md](SECURITY.md) explains, not in public issues.

**Limits.** These measures protect the token and the data on their way from GitHub to the page. They cannot protect a browser that is already compromised, for example by a malicious extension, and anyone holding a token can read whatever that token allows. **You trust the host's JavaScript.** Your token is handed to whatever code the page's host serves, so a host that altered `app.js` or `data.js` could misuse it. Any script running on the page, including a tampered copy of its own files, can read the token. Use only a copy you trust, such as this one or your own deployment of it, and give it only a read-only token.

## For users

1. Make a read-only GitHub token for the one workspace repository you want to see. See [the user guide](docs/USER-GUIDE.md#1-make-a-read-only-token).
2. Open the link above with your workspace in `?repo=`, paste the token and choose **Connect**.
3. Read, search and browse. Nothing on the page can change the repository. Approving and merging always happen on GitHub.

Read the [User guide](docs/USER-GUIDE.md) for:
- what each part of the page shows;
- how drafts are marked;
- privacy;
- troubleshooting.

## For developers

The page is a static site: plain HTML, CSS and JavaScript modules. It has no build step, no dependencies and no server of its own. The engine of the Cairnhold tool writes three JSON views into each workspace on every change, and the page reads those views plus the workspace's open pull requests.

Read the [Developer guide](docs/DEVELOPER-GUIDE.md) for:
- the architecture;
- running the page locally;
- the data contract;
- testing;
- updating the data layer;
- deploying.

To host your own copy for your own workspace, follow the step-by-step [Deployment guide](docs/DEPLOY.md). It covers GitHub Pages, other static hosts, reader tokens, updating, and two small utilities: a readiness check and a local preview server.

Setting up a computer for local mode or the utilities? Follow the guide for yours: [Windows](docs/setup/WINDOWS.md), [macOS](docs/setup/MACOS.md), [Linux and Unix](docs/setup/LINUX.md).

Stuck? See [Common issues and solutions](docs/COMMON-ISSUES.md).

See also [Contributing](CONTRIBUTING.md), [Security](SECURITY.md) and our [Code of Conduct](CODE_OF_CONDUCT.md).

## Get involved

Bug reports, suggestions, feature ideas and code contributions are very welcome.

- Found a problem? [Report a bug](../../issues/new?template=bug_report.yml).
- Have an idea? [Suggest a feature or improvement](../../issues/new?template=feature_request.yml).
- Want to build something? Read [Contributing](CONTRIBUTING.md) and the [Developer guide](docs/DEVELOPER-GUIDE.md), then open an issue or a pull request.

Please report security problems privately, as [SECURITY.md](SECURITY.md) explains.

## About Cairnhold

Cairnhold is a record-keeping tool for teams of people and AI models working in GitHub repositories. It keeps a hash-chained log of what happened, and a human approver merges every change. This console is its read-only window. In the pilot it takes no actions.

## Licence and trademarks

[Apache License 2.0](LICENSE). Copyright 2026 Champaign Magazine. See [NOTICE](NOTICE) and [Acknowledgements](ACKNOWLEDGEMENTS.md) for credits.

The console contains no third-party code or assets. The logo, a pair of glasses whose lenses are two Cs (with them we can see our projects better), was designed for the project by its editor with GPT and redrawn by Claude; its files are in [assets/logo](assets/logo). It was written with AI assistance (GPT and Claude) under human review. GitHub, OpenAI, GPT, Anthropic and Claude are trademarks of their owners. They are named only to identify the services involved, and this project is not affiliated with or endorsed by them.
