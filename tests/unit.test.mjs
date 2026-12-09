// Unit tests for the console's pure code and the demo data. No network, no browser.
// Run: node --test tests/*.test.mjs   (Node 18 or later)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { allRecords, loadSnapshot, startLive } from '../data.js';
import { demoSource } from '../demo.js';
import {
  draftLabel, eventLabel, nextTheme, plural, filterRecords, defaults, latestSeq, parseVisit, queueAge, recentSince, recordUrl, repoParts,
  safeGitHubUrl, scopeRecords, visitKey, asOfDaysAgo, asOfFromInput, asOfTime, findByRef, linkFromState, recordRef, stateFromLink,
} from '../logic.js';

// A fetch that reads the demo files from disk, so demoSource runs as it does in the browser.
const root = new URL('../', import.meta.url);
const diskFetch = async url => {
  try {
    const body = await readFile(new URL(decodeURIComponent(url.replace(/^\.\//, '')), root), 'utf8');
    return { ok: true, status: 200, text: async () => body };
  } catch { return { ok: false, status: 404, text: async () => '' }; }
};

test('repository names: owner/name only', () => {
  assert.deepEqual(repoParts('champaignmagazine/annals-2026'), { owner: 'champaignmagazine', repo: 'annals-2026' });
  for (const bad of ['', 'a', 'a/b/c', 'https://github.com/a/b', 'a/..', '-a/b', 'a b/c', null]) assert.equal(repoParts(bad), null, String(bad));
});

test('links: only https://github.com without credentials', () => {
  assert.equal(safeGitHubUrl('https://github.com/a/b/pull/1'), 'https://github.com/a/b/pull/1');
  for (const bad of ['http://github.com/a', 'https://github.com.evil.example/a', 'javascript:alert(1)',
    'https://user:pw@github.com/a', 'https://example.invalid/demo/pull/7', 'not a url']) assert.equal(safeGitHubUrl(bad), null, bad);
});

test('draft labels always say "not approved"', () => {
  assert.equal(draftLabel(7), 'Draft · PR #7 · not approved');
  for (const n of [0, -1, 1.5, '7', undefined]) assert.equal(draftLabel(n), 'Draft · not approved');
});

test('queue ages', () => {
  assert.equal(queueAge(75600), '21 h 0 min');
  assert.equal(queueAge(90061), '1 d 1 h');
  assert.equal(queueAge(-1), '');
});

test('demo: one approved chapter, one in review, one drafting; two drafts never counted as approved', async () => {
  const snap = await loadSnapshot(demoSource({ fetch: diskFetch }));
  assert.deepEqual(snap.problems, []);
  const v1 = snap.progress.find(g => g.id === 'I');
  assert.deepEqual(Object.fromEntries(v1.units.map(u => [u.id, u.stage])), { ch01: 'approved', ch02: 'review', ch03: 'drafting' });
  assert.equal(v1.counts.approved, 1);
  const drafts = allRecords(snap).filter(r => r.draft);
  assert.deepEqual(drafts.map(r => r.id).sort(), ['DEC-2026-003', 'EV-20261128-001']);
  assert.ok(drafts.every(r => r.pr && r.pr.number));
  assert.equal(allRecords(snap, { drafts: false }).length, 7);
  assert.equal(snap.queue.waiting_on_approver.length, 2);
  assert.ok(snap.integrity.chain.ok && snap.integrity.audit.ok);
  // Draft links to the made-up example.invalid host are refused, so they render as plain text.
  assert.equal(recordUrl(drafts[0], { mode: 'demo' }, snap), null);
});

test('catalog: "On main" hides drafts; search and filters find demo records', async () => {
  const snap = await loadSnapshot(demoSource({ fetch: diskFetch }));
  assert.ok(scopeRecords(snap, { ...defaults, view: 'main' }).every(r => !r.draft));
  assert.equal(scopeRecords(snap, { ...defaults, view: 'drafts' }).length, 2);
  const found = filterRecords(scopeRecords(snap, defaults), { ...defaults, query: 'museum' });
  assert.deepEqual(found.map(r => r.id), ['EV-20261128-001']);
});

test('live refresh recovers after a failed read (fixture: one failed load, then "unchanged" answers)', async () => {
  let failOnce = true;
  const base = demoSource({ fetch: diskFetch });
  const flaky = { ...base, async file(path, sha) {
    if (failOnce && path === 'views/index.json') { failOnce = false; throw new Error('GitHub answered 502'); }
    return base.file(path, sha);
  } };
  const updates = [], errors = [];
  const stop = startLive(flaky, (s, meta) => updates.push({ loaded: !!s, ...meta }), { intervalMs: 5, onError: e => errors.push(e) });
  await new Promise(r => setTimeout(r, 60));
  stop();
  assert.equal(errors.length, 1);
  assert.ok(updates[0].loaded, 'the next check loads although nothing changed');
  assert.ok(updates[0].loadedAt);
});

test('last visit: stored per workspace, only a position and a time', () => {
  assert.equal(visitKey({ mode: 'github', owner: 'Champaign', repo: 'Annals' }), 'cairnhold.console.lastVisit.github:champaign/annals');
  assert.equal(visitKey({ mode: 'local' }), 'cairnhold.console.lastVisit.local');
  assert.equal(visitKey({ mode: 'demo' }), null);
  assert.deepEqual(parseVisit('{"seq":12,"at":"2026-12-08T10:00:00Z"}'), { seq: 12, at: '2026-12-08T10:00:00Z' });
  for (const bad of [null, '', 'x', '{"seq":-1}', '{"seq":1.5}', '{"seq":"3"}', '{"seq":3,"at":"never"}']) assert.equal(parseVisit(bad), null, String(bad));
});

test('recent activity: entries past the last visit are new', () => {
  const recent = [{ seq: 15 }, { seq: 14 }, { seq: 12 }, { seq: 'x' }, null];
  assert.deepEqual(recentSince(recent, { seq: 13 }).entries.map(e => [e.seq, e.isNew]), [[15, true], [14, true], [12, false]]);
  assert.equal(recentSince(recent, { seq: 13 }).newCount, 2);
  assert.equal(recentSince(recent, null).newCount, 0, 'first visit marks nothing');
  assert.equal(recentSince(undefined, { seq: 1 }).entries.length, 0);
  assert.equal(latestSeq({ built_at_seq: 20, recent }), 20);
  assert.equal(latestSeq({ recent: [] }), null);
  assert.equal(eventLabel('review.requested'), 'Review requested');
  assert.equal(eventLabel(undefined), 'Event');
});

test('demo: recent activity has three entries past the demo visit', async () => {
  const { index } = await loadSnapshot(demoSource({ fetch: diskFetch }));
  assert.equal(recentSince(index.recent, { seq: 12 }).newCount, 3);
  assert.equal(index.members.length, 4);
});

test('counts use the singular for one', () => {
  assert.equal(plural(1, 'draft'), '1 draft');
  assert.equal(plural(0, 'draft'), '0 drafts');
  assert.equal(plural(2, 'entry', 'entries'), '2 entries');
});

test('shareable links: view and record round-trip, defaults left out', () => {
  assert.equal(linkFromState(defaults, null), '');
  const state = { ...defaults, group: 'v1', view: 'drafts', query: 'cut-off & time', category: 'GOV', sort: 'newest', page: 2 };
  const ref = { collection: 'decisions', id: 'DEC-2026-003', pr: 7 };
  const back = stateFromLink(`#${linkFromState(state, ref)}`);
  assert.deepEqual(back, { state, ref });
  assert.deepEqual(stateFromLink('#record=EV:1').ref, { collection: 'EV', id: '1', pr: null }, 'first colon splits collection');
});

test('shareable links: unknown or bad values are dropped, never trusted', () => {
  const { state, ref } = stateFromLink('#tab=admin&sort=evil&page=-3&q=' + 'x'.repeat(181) + '&token=secret&pr=abc&record=');
  assert.deepEqual(state, defaults);
  assert.equal(ref, null);
  assert.equal(stateFromLink('#record=a&pr=0').ref.pr, null);
  assert.ok(!('token' in state));
});

test('shareable links: a record reference finds only the matching main record or draft', async () => {
  const snap = await loadSnapshot(demoSource({ fetch: diskFetch }));
  const records = allRecords(snap, { drafts: true });
  const draft = records.find(r => r.draft);
  const main = records.find(r => !r.draft);
  assert.equal(findByRef(records, recordRef(draft)), draft);
  assert.equal(findByRef(records, recordRef(main)), main);
  assert.equal(findByRef(records, { ...recordRef(draft), pr: 9999 }), null);
  assert.equal(findByRef(records, { collection: '', id: 'NOPE', pr: null }), null);
  assert.equal(recordRef({}), null);
});

test('view as of: only past UTC times are accepted, and links carry them', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  assert.equal(asOfTime('2026-12-01T06:05Z', now), '2026-12-01T06:05:00.000Z');
  for (const bad of ['2026-12-10T00:00:00Z', '2026-12-01', '2026-12-01T06:05', '1999-12-31T00:00:00Z', 'yesterday', '', null])
    assert.equal(asOfTime(bad, now), '', String(bad));
  assert.equal(asOfDaysAgo(7, now), '2026-12-02T12:00:00.000Z');
  assert.equal(asOfFromInput('not a time', now), '');
  assert.ok(asOfFromInput('2026-12-01T09:30', now).startsWith('2026-12-01T'));
  assert.equal(stateFromLink(`#${linkFromState({ ...defaults, asOf: '2026-12-01T06:05:00.000Z' }, null)}`).state.asOf, '2026-12-01T06:05:00.000Z');
  assert.equal(stateFromLink('#asof=2999-01-01T00:00:00Z').state.asOf, '');
});

test('theme button cycles system, dark, light', () => {
  assert.equal(nextTheme(''), 'dark');
  assert.equal(nextTheme('dark'), 'light');
  assert.equal(nextTheme('light'), '');
  assert.equal(nextTheme('neon'), 'dark');
});

test('text colours keep WCAG AA contrast (4.5:1) in both themes', async () => {
  const css = await readFile(new URL('style.css', root), 'utf8');
  const block = selector => {
    const start = css.indexOf(selector);
    return Object.fromEntries([...css.slice(start, css.indexOf('}', start)).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(m => [m[1], m[2]]));
  };
  const light = block(':root {');
  const dark = { ...light, ...block(':root[data-theme="dark"] {') };
  const lum = hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const pairs = [['ink', 'paper'], ['ink', 'panel'], ['muted', 'paper'], ['muted', 'panel'], ['green', 'panel'], ['rust', 'paper'],
    ['draft-ink', 'draft-bg'], ['ok-ink', 'ok-bg'], ['bad-ink', 'bad-bg'], ['status-ink', 'tint'], ['ink', 'notice-bg'], ['ink', 'field']];
  for (const [name, theme] of [['light', light], ['dark', dark]]) {
    for (const [fg, bg] of pairs) {
      assert.ok(theme[fg] && theme[bg], `${name}: --${fg} and --${bg} defined`);
      const r = ratio(theme[fg], theme[bg]);
      assert.ok(r >= 4.5, `${name}: --${fg} on --${bg} is ${r.toFixed(2)}:1`);
    }
  }
});
