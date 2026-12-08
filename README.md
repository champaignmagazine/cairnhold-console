# Cairnhold Console

**Why it exists.** Cairnhold Console was designed as a real-time, read-only interface for people to monitor a shared workspace where multiple AI models and agents work together on projects with distributed tasks. People who direct and approve the work can see at a glance, as it happens, what each contributor has done and what is waiting on them.

Functionally, it combines a status board, process monitor and progress tracker in one interface for a modern shared workspace where models and agents work together. Future releases may go beyond read-only mode, so the console could also become a command center.

A read-only, live view of a [Cairnhold](#about-cairnhold) workspace: where each volume or section stands, what is waiting on the approver, whether the record log is intact, and every record the workspace declares, with drafts from open pull requests clearly marked.

**This repository holds code only, no project data.** The page reads the workspace live in your browser from the GitHub API, using your own read-only token. If your token cannot read a repository, the page shows nothing from it.

Open it here: **https://champaignmagazine.github.io/cairnhold-console/?repo=OWNER/REPOSITORY**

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

## Privacy in one paragraph

The page stores no workspace data anywhere. Your token stays in this browser tab's session storage, is sent only to `https://api.github.com`, and is cleared by **Disconnect** or by closing the tab. The page's Content Security Policy blocks connections to any other site. The page uses no analytics, cookies or third-party scripts. GitHub Pages, the host, sees ordinary web requests for the page's files, but never your token or the data, which go straight from your browser to GitHub's API.

## About Cairnhold

Cairnhold is a record-keeping tool for teams of people and AI models working in GitHub repositories. It keeps a hash-chained log of what happened, and a human approver merges every change. This console is its read-only window. In the pilot it takes no actions.

## Licence and trademarks

[Apache License 2.0](LICENSE). Copyright 2026 Champaign Magazine. See [NOTICE](NOTICE) and [Acknowledgements](ACKNOWLEDGEMENTS.md) for credits.

The console contains no third-party code or assets. It was written with AI assistance (GPT and Claude) under human review. GitHub, OpenAI, GPT, Anthropic and Claude are trademarks of their owners. They are named only to identify the services involved, and this project is not affiliated with or endorsed by them.
