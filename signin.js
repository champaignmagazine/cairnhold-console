// "Sign in with GitHub" through GitHub's device flow and a sign-in relay (docs/design/sign-in.md).
// Off unless the host serves signin.json. No secret is involved: the page sends only the GitHub App's
// public client ID and the one-time codes GitHub hands out. Tokens are returned to the caller, never kept here.

const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';

/** Reads signin.json. Returns { clientId, relay } or null (sign-in off). Anything odd turns sign-in off. */
export function parseSigninConfig(text, pageUrl) {
  let config;
  try { config = JSON.parse(text); } catch { return null; }
  if (!config || config.enabled === false) return null;
  const clientId = config.client_id;
  if (typeof clientId !== 'string' || !/^[A-Za-z0-9._-]{8,64}$/.test(clientId)) return null;
  if (typeof config.relay !== 'string') return null;
  let relay;
  try { relay = new URL(config.relay, pageUrl); } catch { return null; }
  const page = new URL(pageUrl);
  // The relay must be this site, or an https site; never plain http elsewhere, never credentials in the URL.
  if (relay.username || relay.password || relay.search || relay.hash) return null;
  if (relay.origin !== page.origin && relay.protocol !== 'https:') return null;
  return { clientId, relay: relay.href.replace(/\/+$/, '') };
}

async function post(f, url, fields) {
  let res;
  try {
    res = await f(url, { method: 'POST', body: new URLSearchParams(fields), cache: 'no-store', credentials: 'omit' });
  } catch {
    throw Object.assign(new Error('The sign-in service could not be reached.'), { code: 'relay_unreachable' });
  }
  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok || !body) {
    throw Object.assign(new Error(`The sign-in service answered ${res.status}.`), { code: body?.error || 'relay_error', status: res.status });
  }
  return body;
}

/** Turns GitHub's token reply into what the page keeps. Throws on a reply without an access token. */
export function tokenFrom(body, now = Date.now()) {
  if (typeof body?.access_token !== 'string' || !body.access_token) {
    throw Object.assign(new Error(body?.error_description || 'GitHub did not issue a token.'), { code: body?.error || 'no_token' });
  }
  const expiresIn = Number(body.expires_in);
  return {
    token: body.access_token,
    refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token : null,
    expiresAt: Number.isFinite(expiresIn) && expiresIn > 0 ? now + expiresIn * 1000 : null,
  };
}

export function signinClient({ clientId, relay }, { fetch: f = globalThis.fetch.bind(globalThis), sleep = ms => new Promise(r => setTimeout(r, ms)), now = () => Date.now() } = {}) {
  return {
    /** Step 1: a code for the reader to enter at GitHub. */
    async start() {
      const body = await post(f, `${relay}/code`, { client_id: clientId });
      if (typeof body.device_code !== 'string' || typeof body.user_code !== 'string') {
        throw Object.assign(new Error('GitHub did not issue a sign-in code.'), { code: body.error || 'no_code' });
      }
      return {
        deviceCode: body.device_code,
        userCode: body.user_code,
        verificationUri: body.verification_uri === 'https://github.com/login/device' ? body.verification_uri : 'https://github.com/login/device',
        intervalS: Math.max(5, Number(body.interval) || 5),
        expiresAt: now() + Math.max(60, Number(body.expires_in) || 900) * 1000,
      };
    },
    /** Step 2: wait until the reader approves (or declines, or the code expires). signal cancels. */
    async wait(started, { signal } = {}) {
      let interval = started.intervalS;
      while (now() < started.expiresAt) {
        await sleep(interval * 1000);
        if (signal?.aborted) throw Object.assign(new Error('Sign-in cancelled.'), { code: 'cancelled' });
        const body = await post(f, `${relay}/token`, { client_id: clientId, grant_type: DEVICE_GRANT, device_code: started.deviceCode });
        if (body.error === 'authorization_pending') continue;
        if (body.error === 'slow_down') { interval = Math.max(interval + 5, Number(body.interval) || 0); continue; }
        if (body.error === 'access_denied') throw Object.assign(new Error('Sign-in was declined on GitHub.'), { code: 'access_denied' });
        if (body.error === 'expired_token') break;
        return tokenFrom(body, now());
      }
      throw Object.assign(new Error('The sign-in code expired. Start again.'), { code: 'expired_token' });
    },
    /** Gets a fresh access token with the refresh token (device-flow tokens need no secret for this). */
    async refresh(refreshToken) {
      return tokenFrom(await post(f, `${relay}/token`, { client_id: clientId, grant_type: 'refresh_token', refresh_token: refreshToken }), now());
    },
  };
}
