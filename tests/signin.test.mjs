// Unit tests for signin.js: config parsing and the device-flow client, with a fake relay. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSigninConfig, signinClient, tokenFrom } from '../signin.js';

const PAGE = 'https://console.example.org/index.html';

test('parseSigninConfig accepts a same-origin relay and an https relay', () => {
  assert.deepEqual(parseSigninConfig('{"client_id":"Iv23liABCDEF12","relay":"/signin"}', PAGE),
    { clientId: 'Iv23liABCDEF12', relay: 'https://console.example.org/signin' });
  assert.deepEqual(parseSigninConfig('{"client_id":"Iv23liABCDEF12","relay":"https://relay.example.net/signin/"}', 'http://127.0.0.1:8000/'),
    { clientId: 'Iv23liABCDEF12', relay: 'https://relay.example.net/signin' });
});

test('parseSigninConfig turns sign-in off for anything odd', () => {
  for (const text of [
    'not json', 'null', '{}',
    '{"enabled":false,"client_id":"Iv23liABCDEF12","relay":"/signin"}',
    '{"client_id":"short","relay":"/signin"}',
    '{"client_id":"bad id with spaces","relay":"/signin"}',
    '{"client_id":"Iv23liABCDEF12"}',
    '{"client_id":"Iv23liABCDEF12","relay":"http://elsewhere.example/signin"}',
    '{"client_id":"Iv23liABCDEF12","relay":"https://user:pw@relay.example/signin"}',
    '{"client_id":"Iv23liABCDEF12","relay":"/signin?x=1"}',
  ]) assert.equal(parseSigninConfig(text, PAGE), null, text);
});

test('tokenFrom keeps token, refresh token and expiry', () => {
  assert.deepEqual(tokenFrom({ access_token: 'ghu_a', refresh_token: 'ghr_b', expires_in: 28800 }, 1000),
    { token: 'ghu_a', refreshToken: 'ghr_b', expiresAt: 1000 + 28800000 });
  assert.deepEqual(tokenFrom({ access_token: 'ghu_a' }, 1000), { token: 'ghu_a', refreshToken: null, expiresAt: null });
  assert.throws(() => tokenFrom({ error: 'bad_verification_code', error_description: 'Bad code' }), /Bad code/);
});

// A fake relay: answers in turn from a list, records what was sent.
function fakeRelay(answers) {
  const sent = [];
  const fetch = async (url, init) => {
    sent.push({ url, form: Object.fromEntries(new URLSearchParams(init.body)), credentials: init.credentials });
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return { ok: (next.status ?? 200) < 400, status: next.status ?? 200, json: async () => next.body };
  };
  return { fetch, sent };
}
function clock() {
  let t = 0;
  return { now: () => t, sleep: async ms => { t += ms; } };
}
const CONFIG = { clientId: 'Iv23liABCDEF12', relay: 'https://console.example.org/signin' };
const CODE = { body: { device_code: 'dc0123456789', user_code: 'ABCD-1234', verification_uri: 'https://evil.example/login', interval: 1, expires_in: 900 } };

test('start asks for a code with the client ID only and pins the GitHub address', async () => {
  const relay = fakeRelay([CODE]);
  const c = clock();
  const started = await signinClient(CONFIG, { fetch: relay.fetch, ...c }).start();
  assert.deepEqual(relay.sent[0].form, { client_id: 'Iv23liABCDEF12' });
  assert.equal(relay.sent[0].url, 'https://console.example.org/signin/code');
  assert.equal(relay.sent[0].credentials, 'omit');
  assert.equal(started.userCode, 'ABCD-1234');
  assert.equal(started.verificationUri, 'https://github.com/login/device');
  assert.equal(started.intervalS, 5);
});

test('wait polls through pending and slow_down, then returns the token', async () => {
  const relay = fakeRelay([CODE, { body: { error: 'authorization_pending' } }, { body: { error: 'slow_down', interval: 10 } },
    { body: { access_token: 'ghu_x', refresh_token: 'ghr_y', expires_in: 28800 } }]);
  const c = clock();
  const client = signinClient(CONFIG, { fetch: relay.fetch, ...c });
  const token = await client.wait(await client.start());
  assert.equal(token.token, 'ghu_x');
  assert.equal(token.refreshToken, 'ghr_y');
  assert.equal(c.now(), 5000 + 5000 + 10000, 'waited 5 s, 5 s, then 10 s after slow_down');
  assert.equal(relay.sent[1].form.grant_type, 'urn:ietf:params:oauth:grant-type:device_code');
  assert.equal(relay.sent[1].form.device_code, 'dc0123456789');
});

test('wait reports a declined sign-in, an expired code and a cancel', async () => {
  let relay = fakeRelay([CODE, { body: { error: 'access_denied' } }]);
  let client = signinClient(CONFIG, { fetch: relay.fetch, ...clock() });
  await assert.rejects(client.wait(await client.start()), { code: 'access_denied' });

  relay = fakeRelay([CODE, { body: { error: 'expired_token' } }]);
  client = signinClient(CONFIG, { fetch: relay.fetch, ...clock() });
  await assert.rejects(client.wait(await client.start()), { code: 'expired_token' });

  relay = fakeRelay([{ body: { ...CODE.body, expires_in: 60 } }, ...Array(20).fill({ body: { error: 'authorization_pending' } })]);
  client = signinClient(CONFIG, { fetch: relay.fetch, ...clock() });
  await assert.rejects(client.wait(await client.start()), { code: 'expired_token' });

  const controller = new AbortController();
  controller.abort();
  relay = fakeRelay([CODE]);
  client = signinClient(CONFIG, { fetch: relay.fetch, ...clock() });
  await assert.rejects(client.wait(await client.start(), { signal: controller.signal }), { code: 'cancelled' });
  assert.equal(relay.sent.length, 1, 'no poll after cancel');
});

test('relay errors and refresh', async () => {
  let relay = fakeRelay([new TypeError('network')]);
  await assert.rejects(signinClient(CONFIG, { fetch: relay.fetch, ...clock() }).start(), { code: 'relay_unreachable' });
  relay = fakeRelay([{ status: 403, body: { error: 'origin_not_allowed' } }]);
  await assert.rejects(signinClient(CONFIG, { fetch: relay.fetch, ...clock() }).start(), { code: 'origin_not_allowed', status: 403 });

  relay = fakeRelay([{ body: { access_token: 'ghu_new', refresh_token: 'ghr_new', expires_in: 28800 } }]);
  const fresh = await signinClient(CONFIG, { fetch: relay.fetch, ...clock() }).refresh('ghr_old');
  assert.deepEqual(relay.sent[0].form, { client_id: 'Iv23liABCDEF12', grant_type: 'refresh_token', refresh_token: 'ghr_old' });
  assert.equal(fresh.token, 'ghu_new');
});
