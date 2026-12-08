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

By contributing, you agree that your contribution is licensed under the [Apache License 2.0](LICENSE), as section 5 of that licence describes.

## Conduct

Be kind and specific. Assume good faith. Criticise work, not people.
