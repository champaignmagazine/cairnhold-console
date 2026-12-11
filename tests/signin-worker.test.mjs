// Tests for deploy/cloudflare-worker/ (relay.mjs and the worker.mjs entry point), the sign-in relay as a Cloudflare Worker.
// A fake GitHub answers in memory; no network. Mirrors tests/test_signin_relay.py so the two relays
// keep the same contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkedForm, makeRelay, RateLimit, Refused, DEVICE_GRANT } from '../deploy/cloudflare-worker/relay.mjs';
import worker from '../deploy/cloudflare-worker/worker.mjs';
import { signinClient } from '../signin.js';

const CLIENT = 'Iv23liTestClient01';
const DEVICE = '3584d83530557fdd1f46af8289938c8ef79f9dc5';
const REFRESH = 'ghr_' + 'a'.repeat(40);
const ORIGIN = 'https://console.example.org';
const ENV = { CLIENT_IDS: `${CLIENT}, Iv23liOtherClient`, ALLOW_ORIGINS: `${ORIGIN}/ , https://other.example` };
const enc = s => new TextEncoder().encode(s);
const form = obj => Object.entries(obj).map(([k, v]) => `${k}=${v}`).join('&');
const ids = new Set([CLIENT]);

function fakeGitHub(replies = {}) {
  const seen = [];
  const fetch = async (url, init) => {
    seen.push({ url, body: init.body, accept: init.headers.Accept, method: init.method });
    const path = new URL(url).pathname;
    const answer = replies[path] ?? {
      '/login/device/code': { device_code: DEVICE, user_code: 'ABCD-1234', interval: 5, expires_in: 900,
        verification_uri: 'https://github.com/login/device' },
      '/login/oauth/access_token': { access_token: 'ghu_token_value', expires_in: 28800, refresh_token: REFRESH },
    }[path];
    if (answer instanceof Error) throw answer;
    return new Response(typeof answer === 'string' ? answer : JSON.stringify(answer), { status: 200 });
  };
  return { fetch, seen };
}

function post(path, body, { origin = ORIGIN, method = 'POST', ip = '203.0.113.7' } = {}) {
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': ip };
  if (origin) headers.Origin = origin;
  if (method === 'POST') headers['Content-Length'] = String(enc(body).length);
  return new Request(`https://relay.example.workers.dev${path}`, { method, headers, body: method === 'POST' ? body : undefined });
}

test('checkedForm: code route takes only the client ID', () => {
  assert.deepEqual(checkedForm('/signin/code', enc(form({ client_id: CLIENT })), ids), { client_id: CLIENT });
  assert.throws(() => checkedForm('/signin/code', enc(form({ client_id: CLIENT, scope: 'repo' })), ids), Refused);
});

test('checkedForm: unknown app is refused with 403', () => {
  assert.throws(() => checkedForm('/signin/code', enc(form({ client_id: 'Iv23someoneElse' })), ids), e => e.status === 403);
});

test('checkedForm: token route allows the device and refresh grants only', () => {
  const ok = checkedForm('/signin/token', enc(form({ client_id: CLIENT, grant_type: DEVICE_GRANT.replace(/:/g, '%3A'), device_code: DEVICE })), ids);
  assert.equal(ok.device_code, DEVICE);
  assert.equal(ok.grant_type, DEVICE_GRANT);
  assert.equal(checkedForm('/signin/token', enc(form({ client_id: CLIENT, grant_type: 'refresh_token', refresh_token: REFRESH })), ids).refresh_token, REFRESH);
  for (const bad of [
    form({ client_id: CLIENT, grant_type: 'authorization_code', code: 'x'.repeat(20) }),
    form({ client_id: CLIENT, grant_type: 'refresh_token', refresh_token: REFRESH, client_secret: 's' }),
    form({ client_id: CLIENT, grant_type: 'refresh_token', refresh_token: 'bad token' }),
    form({ client_id: CLIENT, client_id2: CLIENT }),
    `client_id=${CLIENT}&client_id=${CLIENT}`,
    'client_id', '', 'x'.repeat(2000),
  ]) assert.throws(() => checkedForm('/signin/token', enc(bad), ids), Refused, bad.slice(0, 60));
  assert.throws(() => checkedForm('/signin/token', new Uint8Array([0xff, 0xfe]), ids), Refused);
});

test('checkedForm: other routes are not forwarded', () => {
  assert.throws(() => checkedForm('/login/oauth/authorize', enc(form({ client_id: CLIENT })), ids), e => e.status === 404);
});

test('RateLimit: per address per minute', () => {
  const limit = new RateLimit(3);
  assert.deepEqual([0, 1000, 2000, 3000].map(t => limit.allow('a', t)), [true, true, true, false]);
  assert.equal(limit.allow('b', 3000), true);
  assert.equal(limit.allow('a', 61000), true);
});

test('relay forwards the code request to GitHub unchanged and adds CORS for an allowed origin', async () => {
  const gh = fakeGitHub();
  const handle = makeRelay(ENV, { fetch: gh.fetch });
  const res = await handle(post('/signin/code', form({ client_id: CLIENT })));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.equal((await res.json()).user_code, 'ABCD-1234');
  assert.deepEqual(gh.seen, [{ url: 'https://github.com/login/device/code', body: `client_id=${CLIENT}`, accept: 'application/json', method: 'POST' }]);
});

test('relay answers a CORS preflight only for allowed origins', async () => {
  const handle = makeRelay(ENV, { fetch: fakeGitHub().fetch });
  const ok = await handle(post('/signin/token', '', { method: 'OPTIONS' }));
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('Access-Control-Allow-Methods'), 'POST');
  const other = await handle(post('/signin/token', '', { method: 'OPTIONS', origin: 'https://evil.example' }));
  assert.equal(other.status, 403);
  assert.equal(other.headers.get('Access-Control-Allow-Origin'), null);
});

test('relay refuses: other origins, other paths, GET, unknown apps, big bodies, no settings', async () => {
  const gh = fakeGitHub();
  const handle = makeRelay(ENV, { fetch: gh.fetch });
  const code = form({ client_id: CLIENT });
  assert.equal((await handle(post('/signin/code', code, { origin: 'https://evil.example' }))).status, 403);
  assert.equal((await handle(post('/login/device/code', code))).status, 404);
  assert.equal((await handle(post('/signin/code', '', { method: 'GET' }))).status, 405);
  assert.equal((await handle(post('/signin/code', form({ client_id: 'Iv23someoneElse' })))).status, 403);
  assert.equal((await handle(post('/signin/code', 'x'.repeat(2000)))).status, 413);
  assert.equal(gh.seen.length, 0, 'nothing refused reaches GitHub');
  const unset = makeRelay({}, { fetch: gh.fetch });
  const r = await unset(post('/signin/code', code));
  assert.equal(r.status, 503);
  assert.equal((await r.json()).error, 'relay_not_configured');
});

test('relay rate-limits per address', async () => {
  const handle = makeRelay({ ...ENV, PER_MINUTE: '2' }, { fetch: fakeGitHub().fetch });
  const code = form({ client_id: CLIENT });
  const statuses = [];
  for (let i = 0; i < 3; i++) statuses.push((await handle(post('/signin/code', code))).status);
  assert.deepEqual(statuses, [200, 200, 429]);
  assert.equal((await handle(post('/signin/code', code, { ip: '198.51.100.9' }))).status, 200);
});

test('relay uses the Workers rate limiting binding when there is one', async () => {
  const keys = [];
  const env = { ...ENV, RATE_LIMITER: { limit: async ({ key }) => { keys.push(key); return { success: false }; } } };
  const res = await makeRelay(env, { fetch: fakeGitHub().fetch })(post('/signin/code', form({ client_id: CLIENT })));
  assert.equal(res.status, 429);
  assert.deepEqual(keys, ['203.0.113.7']);
});

test('relay reports GitHub failures without passing on odd replies', async () => {
  const down = makeRelay(ENV, { fetch: fakeGitHub({ '/login/device/code': new TypeError('network') }).fetch });
  const r1 = await down(post('/signin/code', form({ client_id: CLIENT })));
  assert.equal(r1.status, 502);
  assert.equal((await r1.json()).error, 'github_unreachable');
  const html = makeRelay(ENV, { fetch: fakeGitHub({ '/login/device/code': '<html>login</html>' }).fetch });
  assert.equal((await (await html(post('/signin/code', form({ client_id: CLIENT })))).json()).error, 'bad_upstream_reply');
});

test('the default export works as a Worker entry point', async () => {
  const realFetch = globalThis.fetch;
  const gh = fakeGitHub();
  globalThis.fetch = gh.fetch;
  try {
    const res = await worker.fetch(post('/signin/code', form({ client_id: CLIENT })), ENV);
    assert.equal(res.status, 200);
    assert.equal(gh.seen[0].url, 'https://github.com/login/device/code');
  } finally { globalThis.fetch = realFetch; }
});

test('end to end: the page sign-in client signs in and refreshes through the Worker', async () => {
  const gh = fakeGitHub();
  const handle = makeRelay(ENV, { fetch: gh.fetch });
  // The page's fetch goes to the Worker, as a browser on ORIGIN would.
  const pageFetch = async (url, init) => handle(new Request(url, {
    method: init.method, body: init.body.toString(),
    headers: { Origin: ORIGIN, 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': String(enc(init.body.toString()).length) },
  }));
  let clock = 0;
  const client = signinClient({ clientId: CLIENT, relay: 'https://relay.example.workers.dev/signin' },
    { fetch: pageFetch, sleep: async ms => { clock += ms; }, now: () => clock });
  const started = await client.start();
  assert.equal(started.userCode, 'ABCD-1234');
  const token = await client.wait(started);
  assert.equal(token.token, 'ghu_token_value');
  assert.equal(token.refreshToken, REFRESH);
  const again = await client.refresh(token.refreshToken);
  assert.equal(again.token, 'ghu_token_value');
  assert.deepEqual(gh.seen.map(s => new URL(s.url).pathname), ['/login/device/code', '/login/oauth/access_token', '/login/oauth/access_token']);
  assert.match(gh.seen[1].body, /grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code/);
});
