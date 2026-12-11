// Sign-in relay for the Cairnhold Console as a Cloudflare Worker: the same contract as
// tools/signin_relay.py (docs/design/sign-in.md, section 6), for hosts that can't run Python,
// such as the public GitHub Pages copy of the console.
//
// What it does:   POST /signin/code   -> https://github.com/login/device/code
//                 POST /signin/token  -> https://github.com/login/oauth/access_token
//                                        (device-code grant, or refresh of a device-flow token)
// What it never does: hold a secret, store or log a token or code, forward anything else, or answer
//                     origins and GitHub Apps it was not told about.
//
// Settings (plain variables, not secrets; nothing here is secret):
//   CLIENT_IDS     GitHub App client IDs this relay may sign in for, comma-separated
//   ALLOW_ORIGINS  page origins allowed to use it, comma-separated, e.g. https://example.github.io
//   PER_MINUTE     optional, requests per minute per address (default 30)
// Optional binding: RATE_LIMITER (Workers rate limiting binding). Without it, a best-effort
// in-memory count per Worker instance is used.
//
// No dependencies, no storage bindings. Setup: deploy/cloudflare-worker/README.md.
// This file holds the logic; worker.mjs is the entry point (Workers treats every export of the
// entry module as a handler, so the entry module exports only the default handler).

export const GITHUB = 'https://github.com';
export const ROUTES = { '/signin/code': '/login/device/code', '/signin/token': '/login/oauth/access_token' };
export const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';
const MAX_BODY = 1024;
const TIMEOUT_MS = 10000;
const CLIENT_ID = /^[A-Za-z0-9._-]{8,64}$/;
const DEVICE_CODE = /^[A-Za-z0-9]{8,100}$/;
const REFRESH_TOKEN = /^[A-Za-z0-9_]{20,200}$/;
const FORM_PART = /^[A-Za-z0-9._~%+-]*=[A-Za-z0-9._~%+-]*$/;

export class Refused extends Error {
  constructor(status, error) { super(error); this.status = status; this.error = error; }
}

const list = value => String(value || '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);

/** Returns the exact form to send to GitHub for this route, or throws Refused. Pure: easy to test. */
export function checkedForm(route, body, clientIds) {
  if (!(route in ROUTES)) throw new Refused(404, 'not_found');
  if (body.length > MAX_BODY) throw new Refused(413, 'too_large');
  let text;
  try { text = new TextDecoder('ascii', { fatal: true }).decode(body); } catch { throw new Refused(400, 'bad_form'); }
  // Same strictness as Python's parse_qs(strict_parsing=True, max_num_fields=4): every part is name=value,
  // at most four parts, no repeated names, ASCII only.
  const parts = text.split('&');
  if (!text || parts.length > 4 || parts.some(p => !FORM_PART.test(p)) || [...text].some(c => c.charCodeAt(0) > 127)) {
    throw new Refused(400, 'bad_form');
  }
  const form = {};
  for (const part of parts) {
    const i = part.indexOf('=');
    let name, value;
    try {
      name = decodeURIComponent(part.slice(0, i).replace(/\+/g, ' '));
      value = decodeURIComponent(part.slice(i + 1).replace(/\+/g, ' '));
    } catch { throw new Refused(400, 'bad_form'); }
    if (Object.hasOwn(form, name)) throw new Refused(400, 'bad_form');
    form[name] = value;
  }
  const clientId = form.client_id || '';
  if (!CLIENT_ID.test(clientId) || !clientIds.has(clientId)) throw new Refused(403, 'unknown_client');
  const keys = Object.keys(form).sort().join(',');
  if (route === '/signin/code') {
    if (keys !== 'client_id') throw new Refused(400, 'bad_form');
    return { client_id: clientId };
  }
  if (form.grant_type === DEVICE_GRANT && keys === 'client_id,device_code,grant_type' && DEVICE_CODE.test(form.device_code)) {
    return { client_id: clientId, grant_type: DEVICE_GRANT, device_code: form.device_code };
  }
  if (form.grant_type === 'refresh_token' && keys === 'client_id,grant_type,refresh_token' && REFRESH_TOKEN.test(form.refresh_token)) {
    return { client_id: clientId, grant_type: 'refresh_token', refresh_token: form.refresh_token };
  }
  throw new Refused(400, 'bad_form');
}

/** Posts the form to GitHub. Returns [status, JSON text]. Only ever calls the two fixed URLs. */
export async function forward(route, form, { fetch: f = globalThis.fetch, github = GITHUB } = {}) {
  let res, text;
  try {
    res = await f(github + ROUTES[route], {
      method: 'POST',
      body: new URLSearchParams(form).toString(),
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'cairnhold-console-signin-relay' },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    text = (await res.text()).slice(0, 64 * 1024);
  } catch {
    return [502, '{"error":"github_unreachable"}'];
  }
  try { JSON.parse(text); } catch { return [502, '{"error":"bad_upstream_reply"}']; }
  return [res.status, text];
}

/** At most perMinute requests per address, counted in this Worker instance's memory only. */
export class RateLimit {
  constructor(perMinute = 30) { this.perMinute = perMinute; this.hits = new Map(); }
  allow(addr, now = Date.now()) {
    const recent = (this.hits.get(addr) || []).filter(t => now - t < 60000);
    if (recent.length >= this.perMinute) { this.hits.set(addr, recent); return false; }
    recent.push(now);
    this.hits.set(addr, recent);
    if (this.hits.size > 10000) {
      for (const [a, ts] of this.hits) if (!ts.length || now - ts[ts.length - 1] >= 60000) this.hits.delete(a);
    }
    return true;
  }
}

function reply(status, body, cors, preflight = false) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (cors) {
    headers['Access-Control-Allow-Origin'] = cors;
    headers.Vary = 'Origin';
    if (preflight) {
      headers['Access-Control-Allow-Methods'] = 'POST';
      headers['Access-Control-Allow-Headers'] = 'Content-Type';
      headers['Access-Control-Max-Age'] = '600';
    }
  }
  return new Response(status === 204 ? null : body, { status, headers });
}

/** Builds the request handler. Pass fetch and github to test it without a network. */
export function makeRelay(env, { fetch: f, github = GITHUB, limit } = {}) {
  const clientIds = new Set(list(env.CLIENT_IDS));
  const allowOrigins = new Set(list(env.ALLOW_ORIGINS));
  const perMinute = Number(env.PER_MINUTE) > 0 ? Number(env.PER_MINUTE) : 30;
  const memoryLimit = limit || new RateLimit(perMinute);
  return async function handle(request) {
    const url = new URL(request.url);
    const route = url.pathname;
    if (!(route in ROUTES)) return reply(404, '{"error":"not_found"}', null);
    if (!clientIds.size || !allowOrigins.size) return reply(503, '{"error":"relay_not_configured"}', null);
    const origin = request.headers.get('Origin');
    const cors = origin && allowOrigins.has(origin.replace(/\/+$/, '')) ? origin : null;
    if (origin && !cors) return reply(403, '{"error":"origin_not_allowed"}', null);
    if (request.method === 'OPTIONS') return reply(204, '', cors, true);
    if (request.method !== 'POST') return reply(405, '{"error":"method_not_allowed"}', cors);
    const addr = request.headers.get('CF-Connecting-IP') || 'unknown';
    const allowed = env.RATE_LIMITER ? (await env.RATE_LIMITER.limit({ key: addr })).success : memoryLimit.allow(addr);
    if (!allowed) return reply(429, '{"error":"slow_down_relay"}', cors);
    const length = Number(request.headers.get('Content-Length') || 0);
    if (!Number.isInteger(length) || length < 0 || length > MAX_BODY) return reply(413, '{"error":"too_large"}', cors);
    const body = new Uint8Array(await request.arrayBuffer());
    let form;
    try {
      form = checkedForm(route, body, clientIds);
    } catch (e) {
      if (e instanceof Refused) return reply(e.status, JSON.stringify({ error: e.error }), cors);
      throw e;
    }
    const [status, text] = await forward(route, form, { fetch: f, github });
    return reply(status, text, cors);
  };
}
