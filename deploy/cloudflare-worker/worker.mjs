// Entry point of the Cairnhold Console sign-in relay as a Cloudflare Worker. The logic, settings and
// contract are in relay.mjs; setup in README.md. Only the default handler is exported here, because
// Workers treats every export of the entry module as a handler.
import { makeRelay } from './relay.mjs';

// One handler per Worker instance, so the in-memory rate limit is shared between requests that reach
// the same instance. Nothing is logged by this code; Cloudflare's own request logs, if turned on,
// record URLs and statuses, and these routes carry no codes in the URL.
let cached = null;
export default {
  async fetch(request, env) {
    if (!cached || cached.env !== env) cached = { env, handle: makeRelay(env, { fetch: (u, i) => fetch(u, i) }) };
    return cached.handle(request);
  },
};
