# Security

The console runs entirely in the reader's browser and handles a GitHub token, so we take reports seriously.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem. Use GitHub's private reporting instead: go to the repository's **Security** tab and choose **Report a vulnerability**. Include the steps to reproduce, what an attacker could gain, and the browser you used.

We aim to acknowledge a report within a week. We will tell you when a fix is published.

## In scope

- Anything that could send the token, or data read from a repository, anywhere other than `https://api.github.com`.
- Markup, script or link injection through repository content: titles, fields, labels, pull request titles.
- Anything that could make a draft from an open pull request look approved.
- Weaknesses in the Content Security Policy.

## Out of scope

- The security of GitHub itself, or of the reader's own token handling outside this page.
- A reader who pastes a token with more access than this guide asks for. Please use a fine-grained, read-only token for a single repository.
