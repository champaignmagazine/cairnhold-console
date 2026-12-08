# Cairnhold Console (hosted viewer)

This is a read-only viewer for a Cairnhold workspace. It holds **no project data**: everything shown is read live in the reader's browser from the GitHub API, using the reader's own token.

- Open `index.html?repo=<owner>/<name>` and paste a fine-grained GitHub token with **read-only** access to Contents, Pull requests and Metadata on that one repository.
- The token is kept in this browser tab's session storage. It is sent only to `https://api.github.com`, and the page's Content Security Policy blocks every other origin. Disconnect clears it.
- A private repository stays private: the page shows only what the reader's token can read.
- Drafts from open pull requests are always marked "Draft · PR #n · not approved".

`data.js` is the Cairnhold console data layer (v0.8.1). The interface is by GPT (cm-gpt). Source: the Cairnhold tool repository, `console/`.
