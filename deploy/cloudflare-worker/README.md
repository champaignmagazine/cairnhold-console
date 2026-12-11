# Sign-in relay as a Cloudflare Worker

This folder runs the console's sign-in relay on Cloudflare Workers, so a console served from a static host such as **GitHub Pages** can offer **Sign in with GitHub**. It does the same job, under the same contract, as `tools/signin_relay.py`: two fixed routes, the device flow only, no secret, nothing stored. The design is in [../../docs/design/sign-in.md](../../docs/design/sign-in.md); the whole setup, from registering the GitHub App to testing, is in [../../docs/SIGN-IN.md](../../docs/SIGN-IN.md) (option C).

| File | What it is |
|---|---|
| `relay.mjs` | The relay: checks each request and forwards it to `github.com/login/...`. No dependencies. |
| `worker.mjs` | The Worker entry point (a few lines around `relay.mjs`). |
| `wrangler.toml` | Settings to deploy it: name, your GitHub App's client ID, your console's origin. |

Tests: `node --test tests/signin-worker.test.mjs` (part of `npm test`) runs it against a fake GitHub, including a full sign-in and renewal through the page's own `signin.js`.

## Cost and limits

The Workers **Free** plan allows 100,000 requests a day (Cloudflare's pricing page, checked 2026-12-11). One sign-in takes one code request plus a token request every 5 seconds until the reader approves, then one renewal every 8 hours: a few dozen requests per reader per day at most. No storage, Durable Objects or KV are used.

## Deploy

You need a Cloudflare account (free), Node.js 20 or later, and the GitHub App's **client ID** from [SIGN-IN.md](../../docs/SIGN-IN.md) steps 1 to 3.

1. Copy this folder somewhere outside the repository, or work in a clone.
2. In `wrangler.toml`, set:
   - `CLIENT_IDS` to the client ID (it starts with `Iv`; public, not a secret);
   - `ALLOW_ORIGINS` to the console's origin, with no path. For the public copy that is `https://champaignmagazine.github.io`.
3. Sign in and deploy:

   ```sh
   npx wrangler login
   npx wrangler deploy
   ```

   Wrangler prints the address, for example `https://cairnhold-signin-relay.<your-subdomain>.workers.dev`. The relay answers at `/signin/code` and `/signin/token` under it.
4. Check it from a terminal. A wrong origin must be refused, and the right one must reach GitHub:

   ```sh
   R=https://cairnhold-signin-relay.<your-subdomain>.workers.dev
   curl -s -X POST -H 'Origin: https://evil.example' -d client_id=Iv23... $R/signin/code      # {"error":"origin_not_allowed"}
   curl -s -X POST -H 'Origin: https://champaignmagazine.github.io' -d client_id=Iv23... $R/signin/code
   # {"device_code":"...","user_code":"ABCD-1234",...}  (a real code; it simply expires unused)
   ```

5. Point the console at it. This is a change to the page, made by pull request:
   - add the relay's origin to `connect-src` in the Content-Security-Policy in `index.html`, for example `connect-src 'self' https://api.github.com https://cairnhold-signin-relay.<your-subdomain>.workers.dev`;
   - add `signin.json` next to `index.html`: `{ "client_id": "Iv23...", "relay": "https://cairnhold-signin-relay.<your-subdomain>.workers.dev/signin" }`.

   Until both are merged, the page shows token paste only, exactly as before.

**Optional: a shared rate limit.** By default each Worker instance counts requests per address in memory (30 a minute), which a determined caller spread across instances can exceed. Uncomment the `[[ratelimits]]` block in `wrangler.toml` to use Cloudflare's rate limiting binding, which counts across instances.

**Optional: your own domain.** Add a route or custom domain in the Cloudflare dashboard (for example `signin.example.org`) and use that address in steps 4 and 5 instead.

## What it logs and stores

Nothing, in its own code. Cloudflare can keep request logs for the account (Workers Logs, off unless turned on), which record the URL, status and time. The URLs carry no codes or tokens: those travel only in request and response bodies, which are not logged. Leave **Workers Logs** and **Logpush** off for this Worker, or check that they don't capture bodies.

## Turning it off

`npx wrangler delete`, or disable the Worker's route in the dashboard. The console then shows "The sign-in service could not be reached" and offers token paste. To hide the button too, remove `signin.json`.
