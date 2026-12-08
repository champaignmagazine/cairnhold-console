# Contributing

Thank you for helping. Bug reports, suggestions for improvement, feature ideas and code are all welcome, from people and from AI-assisted contributors alike.

## Ways to help

- **Report a bug.** Open an issue with the *Bug report* form. Say what you did, what you expected and what happened, plus your browser and version. Please leave out tokens, private repository names and screenshots of private content.
- **Suggest an improvement or a feature.** Open an issue with the *Feature request* form. Describe the problem you want solved before the solution you have in mind. That helps us find the simplest fix.
- **Ask a question.** Open a blank issue.
- **Contribute code or docs.** Small fixes can go straight to a pull request. For anything larger, open an issue first so we can agree on the approach before you spend time on it.

## Pull requests

1. Fork the repository and create a branch.
2. Make your change. Keep to the rules in the [Developer guide](docs/DEVELOPER-GUIDE.md#rules-any-change-must-keep):
   - text only, never `innerHTML`;
   - drafts always marked;
   - no project data in the repository;
   - no new origins in the CSP;
   - read-only;
   - only CORS-allowed request headers.
3. Run the page locally against a workspace you can read. Check the browser console for errors, and check both a phone width and a desktop width.
4. Open a pull request. Explain what changed and why, and how you checked it. Link the issue if there is one.

Every pull request is reviewed. The project editor approves and merges it. Changes to `data.js` belong in the Cairnhold tool repository, so please open an issue here instead.

## Licence of contributions

By contributing, you agree that your contribution is licensed under the [Apache License 2.0](LICENSE), as section 5 of that licence describes. You also confirm that you have the right to submit it.

- **Your own work.** Submit only code and text you wrote, or are entitled to license under Apache 2.0.
- **Third-party material.** The console has no dependencies, and we would like to keep it that way. If a change needs third-party code, fonts, icons or images, say so in the pull request, with the source and the licence. Only licences compatible with Apache 2.0 can be accepted, such as MIT, BSD or Apache 2.0. We will add the attribution to `NOTICE`. Never paste code from Stack Overflow, blogs or other projects without checking its licence.
- **AI-assisted contributions are welcome.** Please say which tools you used. You are responsible for checking that the output does not reproduce someone else's code, and that your tool's terms allow you to contribute it.
- **No assets from CDNs.** Fonts, icons and scripts are never loaded from other sites. That is a privacy rule as well as a licensing one.

## Conduct

Everyone taking part is expected to follow our [Code of Conduct](CODE_OF_CONDUCT.md), the Contributor Covenant 3.0. In short: be kind and specific, assume good faith, and criticise work, not people.
