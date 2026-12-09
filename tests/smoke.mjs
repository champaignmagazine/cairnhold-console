// Browser smoke test at desktop and phone widths. Needs Node 18+, Python 3 and Playwright with Chromium:
//   npm install --no-save playwright && npx playwright install chromium && node tests/smoke.mjs
// Serves this folder with tools/serve.py (production headers) and mocks GitHub's API, so it needs no token.
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';

const PORT = 8123, BASE = `http://127.0.0.1:${PORT}`;
const server = spawn('python3', ['tools/serve.py', '--port', String(PORT)], { stdio: 'ignore' });
// A second server with "Sign in with GitHub" on. Its relay is mocked in the browser, so nothing reaches github.com.
const SIGNIN_PORT = 8124, SIGNIN_BASE = `http://127.0.0.1:${SIGNIN_PORT}`;
const signinServer = spawn('python3', ['tools/serve.py', '--port', String(SIGNIN_PORT), '--signin', '--client-id', 'Iv23liSMOKETEST'], { stdio: 'ignore' });
let failures = 0;
const check = (ok, what) => { console.log(`${ok ? '  ok  ' : '  FAIL'}  ${what}`); if (!ok) failures++; };

const recent = [3, 2, 1].map(seq => ({ seq, received_time: `2026-12-0${seq}T12:00:00Z`, type: 'review.requested',
  author: 'member', title: `Mock entry ${seq}`, url: `https://github.com/o/r/pull/${seq}` }));
const INDEX = JSON.stringify({ schema: 1, view: 'index', built_at_seq: 3, as_of: '2026-12-03T12:00:00Z', commit: 'c0',
  workspace: 'mock', collections: [], records: [], links: [], recent, progress: [] });
const INDEX_OLD = JSON.stringify({ schema: 1, view: 'index', built_at_seq: 1, as_of: '2026-12-01T12:00:00Z', commit: 'c-old',
  workspace: 'mock', collections: [], records: [], links: [], recent: recent.slice(2), progress: [] });
const OLD_COMMIT = JSON.stringify([{ sha: 'old1234aaaa', commit: { committer: { date: '2026-12-01T12:30:00Z' } } }]);
const visitKey = 'cairnhold.console.lastVisit.github:o/r';
const cors = extra => ({ 'access-control-allow-origin': '*', 'content-type': 'application/json',
  'access-control-expose-headers': 'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After', ...extra });

try {
  await sleep(800);
  const browser = await chromium.launch();
  for (const [name, viewport] of [['desktop', { width: 1366, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    console.log(name);
    // 1. Demo mode: no token, no request outside the site, no script errors.
    const page = await browser.newPage({ viewport });
    const errors = [], outside = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error' && !/local\.json/.test(m.location().url) && !/404/.test(m.text())) errors.push(m.text()); });
    page.on('request', r => { if (!r.url().startsWith(BASE)) outside.push(r.url()); });
    await page.goto(`${BASE}/`);
    await page.click('#demo-button');
    await page.waitForSelector('#connected:not([hidden])');
    const body = (await page.textContent('body')).replace(/\s+/g, ' ');
    check(await page.isVisible('#demo-banner'), 'demo banner shown');
    check(await page.isVisible('.wordmark .logo-mark'), 'logo shown in the top bar');
    check(await page.evaluate(async () => (await Promise.all(['link[rel=icon]', 'link[rel=apple-touch-icon]']
      .map(async sel => (await fetch(document.querySelector(sel).href)).ok))).every(Boolean)), 'favicon and home-screen icon load');
    check(body.includes('1 of 3 chapters approved'), 'volume progress from demo data');
    check(body.includes('Draft · PR #8 · not approved'), 'draft marked not approved');
    check(body.includes('2 drafts'), 'catalog counts 2 drafts');
    check(body.includes('3 new entries in the sample since the last visit'), 'recent activity marks entries past the last visit');
    check(await page.locator('#activity .new-badge').count() === 3, 'three "New" badges');
    check(body.includes('demo-atlas'), 'members listed');
    await page.click('#mark-seen');
    check(/Nothing new/.test(await page.textContent('#activity-summary')), 'mark all as seen clears the marks');
    check(await page.evaluate(() => Object.keys(localStorage).length === 0), 'demo stores nothing in the browser');
    const sidebar = await page.textContent('#source-info');
    check(/This sample includes 2 simulated pull requests/.test(sidebar) && !/Local mode/.test(sidebar), `demo sidebar note: "${sidebar}"`);
    check(await page.textContent('#jump-queue') === 'Waiting on the approver: 2', 'activity links to what waits on the approver');
    await page.click('#jump-queue');
    check(await page.evaluate(() => document.activeElement?.id === 'queue-heading' && document.getElementById('queue-section').open),
      'the link opens the approval queue and moves focus there');
    await page.click('#view-tabs [data-view="drafts"]');
    await page.fill('#search', 'museum');
    check(/· 1 draft$/.test(await page.textContent('#results-count')), `singular draft count: "${await page.textContent('#results-count')}"`);
    await page.fill('#search', '');
    await page.click('#view-tabs [data-view="all"]');

    // Shareable links: the address follows the view and opens it again in a fresh tab.
    await page.fill('#search', 'EV-2026');
    await page.locator('#records .record').last().click();
    const title = await page.textContent('#detail-title');
    const shared = page.url();
    check(/q=EV-2026/.test(shared) && /record=/.test(shared), `link carries search and record: ${shared.split('#')[1]}`);
    const opened = await browser.newPage({ viewport });
    await opened.goto(shared);
    await opened.waitForSelector('#connected:not([hidden])');
    check(await opened.inputValue('#search') === 'EV-2026', 'opened link restores the search');
    check(await opened.textContent('#detail-title') === title, `opened link selects the record "${title}"`);
    await opened.click('#view-tabs [data-view="drafts"]');
    await opened.locator('#records .record').first().click();
    check(/tab=drafts/.test(opened.url()) && /pr=\d+/.test(opened.url()), 'draft link names its pull request');
    await opened.goto(`${BASE}/?demo#record=NO-SUCH-1`);
    await opened.waitForSelector('#connected:not([hidden])');
    check(/NO-SUCH-1 is not in this workspace/.test(await opened.textContent('#notice')), 'missing linked record is reported');
    await opened.close();
    check(outside.length === 0, `no request outside the site (${outside.length})`);
    check(errors.length === 0, `no script errors ${errors.join(' ; ')}`);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    check(scroll, 'no horizontal overflow');
    await page.close();

    // Dark mode: follows the system setting, and the button's choice wins and is remembered.
    const themed = await browser.newContext({ viewport, colorScheme: 'dark' });
    const night = await themed.newPage();
    await night.goto(`${BASE}/?demo`);
    await night.waitForSelector('#connected:not([hidden])');
    const bg = () => night.evaluate(() => getComputedStyle(document.body).backgroundColor);
    check(await bg() === 'rgb(17, 24, 20)', `dark system setting gives the dark theme (${await bg()})`);
    await night.click('#theme-toggle');
    await night.click('#theme-toggle');
    check(await night.textContent('#theme-toggle') === 'Theme: light' && await bg() === 'rgb(247, 246, 240)', 'the button can force light');
    await night.reload();
    await night.waitForSelector('#connected:not([hidden])');
    check(await night.evaluate(() => document.documentElement.dataset.theme) === 'light' && await bg() === 'rgb(247, 246, 240)', 'the choice survives a reload');
    check(await night.evaluate(() => JSON.stringify(Object.entries(localStorage))) === '[["cairnhold.console.theme","light"]]', 'only the theme name is stored');
    await night.click('#theme-toggle');
    check(await night.textContent('#theme-toggle') === 'Theme: system' && await bg() === 'rgb(17, 24, 20)', 'back to following the system');
    check(await night.evaluate(() => localStorage.length) === 0, 'following the system stores nothing');
    await themed.close();

    // 2. GitHub mode with a mocked API: a rate-limited 403 keeps the connection and says when it resets.
    const gh = await browser.newPage({ viewport });
    await gh.route('https://api.github.com/**', route => route.fulfill({ status: 403, body: '{}',
      headers: cors({ 'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 600) }) }));
    await gh.goto(`${BASE}/?repo=o/r`);
    check(await gh.isHidden('#signin-button'), 'no sign-in button unless the host turns sign-in on');
    await gh.fill('#token', 'test-token');
    await gh.click('#connect-button');
    await gh.waitForTimeout(1200);
    const status = await gh.textContent('#connection-status');
    check(/rate limit reached until/.test(status), `rate limit reported: "${status}"`);
    check(await gh.isHidden('#connect'), 'connect form stays hidden on a rate limit');
    await gh.close();

    // 3. GitHub mode, normal answers: status shows the last successful refresh, and visits are remembered.
    const context = await browser.newContext({ viewport });
    await context.route('https://api.github.com/**', route => {
      const u = new URL(route.request().url());
      const old = u.searchParams.get('ref') === 'old1234aaaa';
      const body = u.pathname.endsWith('/commits/main') ? 'abc1234' : u.pathname.endsWith('/pulls') ? '[]'
        : u.pathname.endsWith('/commits') ? OLD_COMMIT
        : u.pathname.endsWith('views/index.json') ? (old ? INDEX_OLD : INDEX) : '{}';
      return route.fulfill({ status: 200, body, headers: cors({ 'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '4999' }) });
    });
    const open = async () => {
      const tab = await context.newPage();
      await tab.goto(`${BASE}/?repo=o/r`);
      await tab.fill('#token', 'test-token');
      await tab.click('#connect-button');
      await tab.waitForSelector('#connected:not([hidden])');
      return tab;
    };
    const ok = await open();
    check(/last successful refresh/.test(await ok.textContent('#connection-status')), 'last successful refresh shown');
    check(/requests left this hour: 4999/.test(await ok.textContent('#version-info')), 'footer shows requests left');
    check(/First visit/.test(await ok.textContent('#activity-summary')), 'first visit: nothing marked new');
    await ok.click('#copy-link').catch(() => {});
    check(!/test-token/.test(ok.url()) && !/test-token/.test(await ok.textContent('#copy-status')), 'token never in the address or the copied link');
    const stored = await ok.evaluate(key => localStorage.getItem(key), visitKey);
    check(JSON.parse(stored ?? '{}').seq === 3 && !/test-token|Mock entry/.test(stored), `visit stores only position and time: ${stored}`);

    // View as of: one read of main before the chosen time, clearly marked, shareable, and back to live in one click.
    await ok.click('[data-days-ago="7"]');
    await ok.waitForSelector('#history-banner:not([hidden])');
    check(/Historical view/.test(await ok.textContent('#history-text')) && /old1234/.test(await ok.textContent('#history-text')), 'history banner names the commit');
    check(/^History · as of/.test(await ok.textContent('#connection-status')), 'status says history');
    check(await ok.locator('#activity li').count() === 1, 'history shows the log as it was (1 entry)');
    check(/asof=/.test(ok.url()), 'the history view is in the link');
    const storedAfter = await ok.evaluate(key => JSON.parse(localStorage.getItem(key)).seq, visitKey);
    check(storedAfter === 3, `history does not move the last-visit mark back (${storedAfter})`);
    const historyLink = ok.url();
    await ok.click('#history-live');
    await ok.waitForFunction(() => document.getElementById('history-banner').hidden && /last successful refresh/.test(document.getElementById('connection-status').textContent));
    check(!/asof=/.test(ok.url()) && await ok.locator('#activity li').count() === 3, 'back to the live view');
    const past = await context.newPage();
    await past.goto(historyLink);
    await past.fill('#token', 'test-token');
    await past.click('#connect-button');
    await past.waitForSelector('#history-banner:not([hidden])');
    check(true, 'a shared history link opens the history view');
    await past.close();
    await ok.evaluate(key => localStorage.setItem(key, JSON.stringify({ seq: 1, at: '2026-12-01T13:00:00Z' })), visitKey);
    await ok.close();
    const again = await open();
    check(/^2 new entries since your last visit/.test(await again.textContent('#activity-summary')), 'second visit marks 2 new');
    await again.click('#forget-visits');
    const left = await again.evaluate(() => Object.entries(localStorage));
    check(left.length === 1 && left[0][0] === 'cairnhold.console.visitsOff', `forget removes visits and turns marks off: ${JSON.stringify(left)}`);
    await again.close();
    const off = await open();
    check(/Visit marks are off/.test(await off.textContent('#activity-summary')), 'marks stay off on the next visit');
    await off.close();
    await context.close();

    // 4. Sign in with GitHub (device flow) on a host that turns it on; relay and API mocked.
    const signinContext = await browser.newContext({ viewport });
    const relaySent = [];
    let polls = 0;
    await signinContext.route(`${SIGNIN_BASE}/signin/**`, route => {
      const form = Object.fromEntries(new URLSearchParams(route.request().postData() ?? ''));
      relaySent.push({ path: new URL(route.request().url()).pathname, form });
      const body = form.grant_type ? (polls++ === 0 ? { error: 'authorization_pending' }
        : { access_token: 'ghu_smoke', refresh_token: 'ghr_smoke', expires_in: 28800, token_type: 'bearer' })
        : { device_code: 'dcSMOKE12345', user_code: 'WDJB-MJHT', verification_uri: 'https://github.com/login/device', interval: 1, expires_in: 900 };
      return route.fulfill({ status: 200, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
    });
    const apiAuth = [];
    await signinContext.route('https://api.github.com/**', route => {
      apiAuth.push(route.request().headers().authorization);
      const u = new URL(route.request().url());
      const body = u.pathname.endsWith('/commits/main') ? 'abc1234' : u.pathname.endsWith('/pulls') ? '[]'
        : u.pathname.endsWith('views/index.json') ? INDEX : '{}';
      return route.fulfill({ status: 200, body, headers: cors({ 'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '4999' }) });
    });
    const sign = await signinContext.newPage();
    const signErrors = [];
    sign.on('pageerror', e => signErrors.push(String(e)));
    await sign.goto(`${SIGNIN_BASE}/?repo=o/r#q=Mock`);
    await sign.waitForSelector('#signin-button:visible');
    check(true, 'sign-in button shown when the host serves signin.json');
    await sign.click('#signin-button');
    await sign.waitForSelector('#signin-progress:not([hidden])');
    check(await sign.textContent('#signin-code') === 'WDJB-MJHT', 'the one-time code is shown');
    check(relaySent[0]?.path === '/signin/code' && JSON.stringify(relaySent[0].form) === '{"client_id":"Iv23liSMOKETEST"}',
      `only the client ID is sent to start: ${JSON.stringify(relaySent[0])}`);
    await sign.waitForSelector('#connected:not([hidden])', { timeout: 20000 });
    const kept = await sign.evaluate(() => JSON.parse(sessionStorage.getItem('cairnhold.explorer.connection')));
    check(kept?.via === 'signin' && kept.token === 'ghu_smoke' && kept.expiresAt > Date.now(), 'signed in: token kept for this tab only, with its expiry');
    check(apiAuth.length > 0 && apiAuth.every(a => a === 'Bearer ghu_smoke'), 'GitHub is read with the signed-in token');
    check(/q=Mock/.test(sign.url()) && !/ghu_|ghr_/.test(sign.url()), 'the link survives sign-in and holds no token');
    check(await sign.evaluate(() => !/ghu_|ghr_/.test(JSON.stringify(Object.entries(localStorage)))), 'nothing about the token in lasting storage');
    await sign.click('#disconnect');
    check(await sign.evaluate(() => sessionStorage.getItem('cairnhold.explorer.connection')) === null, 'disconnect forgets the token');
    check(signErrors.length === 0, `no script errors in sign-in ${signErrors.join(' ; ')}`);
    await signinContext.close();
  }
  await browser.close();
} finally {
  server.kill();
  signinServer.kill();
}
console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
process.exit(failures ? 1 : 0);
