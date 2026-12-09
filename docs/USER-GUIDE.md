# User guide

The Cairnhold Console shows a workspace as it is right now. It is read-only. You can look, search and follow links to GitHub, but nothing on the page changes the repository.

## 1. Make a read-only token

You need a **fine-grained personal access token** that can read the one workspace repository.

1. On GitHub, open **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. **Token name:** for example `console-read`.
3. **Expiration:** 30 to 90 days. Make a new one when it expires.
4. **Resource owner:** the organization that owns the workspace, such as `champaignmagazine`.
5. **Repository access:** *Only select repositories*, then choose the workspace repository only.
6. **Repository permissions.** Set these three to **Read-only** and leave everything else at *No access*:
   - Contents
   - Pull requests
   - Metadata (GitHub sets this automatically)
7. Choose **Generate token** and copy it. GitHub shows it only once.

**Organization approval.** Many organizations require an owner to approve each fine-grained token, and GitHub's default is to require it. If your token shows as *pending*, ask an organization owner to approve it. They find it under the organization's **Settings → Personal access tokens → Pending requests**. Until it is approved, the console cannot read the repository.

Do not use a classic token if you can avoid it. Classic tokens cannot be limited to reading a single repository. One exception: if you are an *outside collaborator* on an organization's repository (invited, but not a member of the organization), GitHub does not yet let fine-grained tokens reach it. See [Outside collaborators](DEPLOY.md#6-reader-tokens-and-organization-approval) for your choices.

**Which page you paste it into matters.** The token goes to the JavaScript that the page's host serves. Any script running on the page, including a tampered copy of its own files, can read the token. Paste it only into a console copy you trust, such as the one linked here or one your own team deployed.

## 2. Sign in

1. Open `https://champaignmagazine.github.io/cairnhold-console/?repo=OWNER/REPOSITORY`, or open the page and type the repository as `owner/name`.
2. Paste the token into **GitHub token** and choose **Connect**.
3. The top right corner shows the connection state and when the page last checked for changes.

The page checks GitHub about once a minute and refreshes by itself when anything changes. A check that finds no change costs almost nothing against your GitHub rate limit.

**Disconnect** clears the token and everything shown. Closing the tab does the same.

### Sign in with GitHub (where the host offers it)

Some copies of the console offer **Sign in with GitHub** under the token box, so you need no token of your own. The GitHub Pages copy does not; copies that a team runs itself may ([setup](SIGN-IN.md)).

1. Type the repository as `owner/name`, then choose **Sign in with GitHub**.
2. The page shows a code such as `WDJB-MJHT`. Choose **Copy**, open **github.com/login/device**, paste the code and approve. Check that GitHub names the app you expect and asks only for read access.
3. The page connects by itself within a few seconds.

The sign-in gives the page read-only access that expires after 8 hours; the page renews it while the tab is open. It can read only what you can already read on GitHub. **Disconnect** or closing the tab forgets it. To withdraw it completely, open GitHub **Settings → Applications → Authorized GitHub Apps** and choose **Revoke** next to the app.

**Only enter a code that this page has just shown you.** If anyone sends you a code and asks you to approve it, don't: that would give them read access to what you can see.

## 3. What the page shows

- **Where the volumes stand.** One card per volume or section the workspace declares:
  - how many of its chapters or units are *Approved*, *In review (draft)*, *Drafting* or *Planned*, as a bar and in words;
  - **View stages**, which lists every unit with its stage;
  - **Browse volume**, which filters the catalog to that volume.
- **Recent activity: what changed since your last visit.** The newest entries in the workspace's log, newest first: what happened, when, who, and a link. Entries added since your last visit from this browser are marked **New** and edged in colour, and the line above the list counts them. On your first visit nothing is marked.
  - **Waiting on the approver: N** jumps to the approval queue, so you can go from what changed to what needs a decision.
  - **Mark all as seen** clears the marks for now.
  - **Show all** lists every recent entry the workspace publishes (50 by default).
  - **Forget my visits** deletes what the page remembers about your visits and stops it remembering. **Remember my visits** turns it back on.
- **Members** (in the side rail). Who is on the workspace: type, tier, GitHub account and the folders each may write to.
- **Approval queue.** Pull requests waiting on the approver, open questions, and work returned to its author, each with its age. Ages are measured to the newest entry in the workspace's log, not to your clock.
- **Workspace integrity.** Whether the hash-chained log verifies, whether the history audit passed, and whether automation is running or paused. Anything other than all three passing deserves a look.
- **Catalog.** Every record the workspace declares: decisions, forecasts, sources, claims, events, reports and so on.
  - **Search** covers IDs, titles, labels and fields. It ignores case and accents. Press `/` to jump to it.
  - **All records / On main / Open PR drafts** chooses what to include.
  - **Filters** narrow by collection, status, category and date. **Sort** orders the list.
  - Selecting a record shows its fields, its category labels, its file, a link to it on GitHub, and its **connections**: other records that name it or that it names.
  - **Shareable links.** The address bar follows what you are looking at: volume, tab, search, filters, sort, page and the record you picked. **Copy link** copies it. Whoever opens it sees the same view after connecting with their own token; without access to the repository they see nothing.
- **View as of** (GitHub mode). Above the volume cards, pick a date and time and press **View**, or use **24 hours ago** or **1 week ago**, to see the workspace as it stood then: the last change on `main` before that time. A banner says it is historical and names the commit. It shows approved work only (no drafts) and does not update. **Back to the live view** returns. The time is part of the link, so you can share a historical view.

### Drafts are always marked

A record that comes from an open pull request, rather than from the approved `main` branch, carries the badge **Draft · PR #n · not approved**. It links to that pull request. Drafts never count toward *Approved*. A unit that an open pull request touches shows as *In review (draft)*. Only the approver's merge on GitHub turns a draft into an approved record.

### Category colours

Where a workspace defines colours for its category labels, each label shows its colour and always its code in text too, so colour is never the only signal.

### Light and dark

The page follows your device's light or dark setting. The **Theme** button at the top switches between *system*, *dark* and *light*, and the page remembers your choice. Both themes keep text contrast at WCAG AA or better, and stages, statuses and labels are always written out, so no meaning depends on colour.

## 4. Privacy

- The page stores no workspace data. It holds what it reads in memory only, for as long as the tab is open.
- To mark what is new since your last visit, the page keeps in your browser's local storage, for each workspace you open, only how far into the log you had seen and when (for example `{"seq": 816, "at": "2026-12-09T01:00:00Z"}`), under a key naming the repository. No token, titles or other content. It stays until you press **Forget my visits** or clear the site's data. The demo stores no visits.
- If you pick a theme with the **Theme** button, the page stores the word `light` or `dark`. Going back to *system* deletes it.
- The token is kept in the tab's session storage and sent only to `https://api.github.com`. The page's Content Security Policy blocks connections to any other site except the page's own host.
- With **Sign in with GitHub**, the one-time code and, when the page renews your sign-in, a renewal token pass through a small relay on the page's own host on their way to `github.com`. The relay stores and logs none of them.
- The page uses no analytics, cookies, fonts or scripts from other sites.
- A shareable link holds the repository name, your view (volume, tab, search text, filters, sort, page) and a record's collection and ID, after a `#`. It never holds the token. Browsers never send the part after `#` to the host, and the page sends no referrer, so GitHub Pages does not see it. Anyone you send the link to can read what it holds, including the search text and record ID, so don't search for something you wouldn't put in a message.
- The page's files are served by GitHub Pages. Pages sees that someone loaded the page, but never the token or the data.
- Anyone can open the page, but it shows nothing without a token that can already read the repository. A private repository stays private.

## 5. Troubleshooting

More problems and their fixes are in [Common issues and solutions](COMMON-ISSUES.md).

| You see | What to do |
|---|---|
| "GitHub denied this request" | Check that the repository is `owner/name`. Check that the token has read-only Contents, Pull requests and Metadata on that repository, that an owner has approved it if needed, and that it has not expired. |
| Connected, but the volumes and catalog are empty | The workspace may not run Cairnhold v0.7.0 or later, so it has no console views yet. Ask its maintainer. |
| A notice lists problems | These are files the workspace engine could not read. The rest of the page is still correct. Tell the workspace maintainer. |
| "Refresh failed" | Usually a network blip or GitHub's rate limit. Choose **Retry**, or wait a minute. |
