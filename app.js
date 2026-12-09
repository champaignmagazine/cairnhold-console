import { allRecords, CONSOLE_DATA_VERSION, githubSource, linksOf, loadSnapshot, localSource, startLive } from './data.js';
import {
  defaults, draftLabel, eventLabel, facets, filterOptions, filterRecords, latestSeq, overlappingDrafts,
  nextTheme, pageSize, parseVisit, plural, queueAge, recentSince, recordKey, recordUrl, repoParts, safeGitHubUrl, scopeRecords, stages,
  visitKey, visitPrefix, asOfDaysAgo, asOfFromInput, findByRef, linkFromState, recordRef, stateFromLink,
} from './logic.js';
import { demoSource } from './demo.js';
import { parseSigninConfig, signinClient } from './signin.js';

const $ = id => document.getElementById(id);
const CONSOLE_VERSION = '0.1.0';
const storageKey = 'cairnhold.explorer.connection';
let source = null;
let snapshot = null;
let stop = null;
let generation = 0;
let state = { ...defaults };
let selected = null;
// A record the reader picked (or a link named) is kept in the link; the catalog's default first row is not.
let pinned = false;
// A shared link's view, applied once the workspace has loaded.
let pendingLink = null;
// "Sign in with GitHub": null unless the host serves signin.json (docs/design/sign-in.md).
let signin = null;
let signinAbort = null;
let refreshTimer = null;
// The reader's previous visit to this workspace, read once per connection: entries past it are marked new.
let lastVisit = null;
let showAllActivity = false;
const demoLastVisit = { seq: 12, at: null };
const activityShown = 8;

function el(tag, className = '', text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
}

function button(text, action, className = 'control') {
  const node = el('button', className, text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function link(url, text, className = '') {
  const safe = safeGitHubUrl(url);
  if (!safe) return el('span', className, text);
  const a = el('a', className, text);
  a.href = safe;
  a.rel = 'noopener noreferrer';
  a.target = '_blank';
  return a;
}

function notice(id, message) {
  $(id).textContent = message;
  $(id).hidden = !message;
}

function setConnection(text) {
  $('connection-status').textContent = text;
  $('disconnect').hidden = !['github', 'demo'].includes(source?.mode);
  $('disconnect').textContent = source?.mode === 'demo' ? 'Leave demo' : 'Disconnect';
  $('demo-banner').hidden = source?.mode !== 'demo';
}

function resetWorkspace() {
  snapshot = null;
  selected = null;
  state = { ...defaults };
  $('search').value = '';
  $('connected').hidden = true;
  $('search-box').hidden = true;
  $('site-title').replaceChildren(el('span', '', 'Workspace '), el('em', '', 'console'));
  lastVisit = null;
  showAllActivity = false;
  pinned = false;
  $('copy-status').textContent = '';
  $('history-banner').hidden = true;
  $('as-of-input').value = '';
  for (const id of ['progress', 'volume-nav', 'queue', 'members', 'activity', 'integrity', 'source-info', 'records', 'detail', 'active-filters']) {
    $(id).replaceChildren();
  }
  for (const name of Object.keys(facets)) $(name).replaceChildren();
  $('workspace-time').textContent = '';
  $('activity-summary').textContent = '';
  $('activity-more').hidden = true;
  $('catalog-scope').textContent = '';
  $('results-count').textContent = '';
  $('sort').value = defaults.sort;
}

function savedConnection() {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey)) ?? {};
  } catch {
    return {};
  }
}

function saveConnection(connection) {
  try {
    if (connection) sessionStorage.setItem(storageKey, JSON.stringify(connection));
    else sessionStorage.removeItem(storageKey);
  } catch {
    // The current tab can still connect without storage.
  }
}

function connect(nextSource) {
  stop?.();
  const current = ++generation;
  source = nextSource;
  resetWorkspace();
  lastVisit = source.mode === 'demo' ? demoLastVisit : readVisit();
  pendingLink = location.hash.length > 1 ? stateFromLink(location.hash) : null;
  $('connect').hidden = true;
  $('retry').hidden = true;
  notice('notice', '');
  setConnection('Connecting');
  const at = source.mode === 'github' ? pendingLink?.state.asOf : '';
  if (at) {
    loadHistory(at, current);
    return;
  }
  stop = startLive(source, (update, { checkedAt, loadedAt }) => {
    if (current !== generation) return;
    if (update) {
      snapshot = update;
      render();
    }
    if (!update && !$('retry').hidden) showSnapshotProblems();
    $('retry').hidden = true;
    if (source.mode === 'demo') { setConnection('Demo · made-up sample data'); showFooter(); return; }
    setConnection(`${source.mode === 'local' ? 'Local clone' : 'GitHub'} · checked ${clock(checkedAt)} · last successful refresh ${clock(loadedAt)}`);
    showFooter();
  }, { onError: error => handleError(error, current) });
}

const clock = iso => new Date(iso).toLocaleTimeString();
const dateTime = iso => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

// "View as of": one read of main at the last commit before `at`. No drafts and no live updates.
async function loadHistory(at, current) {
  setConnection('Loading the workspace as it was');
  try {
    const update = await loadSnapshot(source, { at });
    if (current !== generation) return;
    snapshot = update;
    render();
    const when = update.at ? dateTime(update.at) : dateTime(at);
    setConnection(`History · as of ${when}`);
    $('history-text').textContent = `Historical view: the workspace as it stood at ${when}${update.sha ? ` (commit ${update.sha.slice(0, 7)})` : ''}, the last change before ${dateTime(at)}. Approved work on main only: no drafts, and it does not update.`;
    $('history-banner').hidden = false;
  } catch (error) {
    if (current !== generation) return;
    if (/^no commit/.test(error.message ?? '')) {
      setConnection('History · nothing that early');
      $('history-text').textContent = `The workspace has no changes on main before ${dateTime(at)}. Pick a later time.`;
      $('history-banner').hidden = false;
      $('connected').hidden = true;
      return;
    }
    handleError(error, current);
  }
  showFooter();
}

function viewAsOf(at) {
  if (!at) {
    notice('notice', 'Pick a date and time in the past.');
    return;
  }
  state = { ...state, asOf: at };
  writeLink(pinned ? findSelected() : null);
  connect(source);
}

function backToLive() {
  state = { ...state, asOf: '' };
  writeLink(pinned ? findSelected() : null);
  connect(source);
}

function findSelected() {
  return snapshot ? allRecords(snapshot, { drafts: true }).find(record => recordKey(record) === selected) ?? null : null;
}

function handleError(error, current) {
  if (current !== generation) return;
  showFooter();
  if (error.rateLimited) {
    // Not a refused sign-in: keep the token and the data shown, and let the next check try again.
    const until = error.resetAt ? ` until ${clock(error.resetAt)}` : '';
    setConnection(`GitHub rate limit reached${until} · last successful refresh ${error.loadedAt ? clock(error.loadedAt) : 'none yet'}`);
    notice('notice', `GitHub's request limit for this token is used up${until}. The page keeps the last data and refreshes by itself after that.`);
    return;
  }
  if (source.mode === 'github' && [401, 403, 404].includes(error.status)) {
    const full = `${source.owner}/${source.repo}`;
    const signedIn = savedConnection().via === 'signin';
    disconnect();
    $('repo').value = full;
    notice('connect-error', signedIn
      ? 'GitHub refused the sign-in token: it may have expired, or the app may not be installed on this repository. Sign in again or paste a token.'
      : 'GitHub denied this request. Check the repository, token access, and rate limit.');
    return;
  }
  $('retry').hidden = false;
  setConnection(`Refresh failed · last successful refresh ${error.loadedAt ? clock(error.loadedAt) : 'none yet'}`);
  notice('notice', snapshot ? 'The last successful read is displayed. Retry to refresh it.' : 'Could not load the workspace. Retry to connect.');
}

function disconnect() {
  clearTimeout(refreshTimer);
  refreshTimer = null;
  signinAbort?.abort();
  ++generation;
  stop?.();
  stop = null;
  source = null;
  saveConnection(null);
  resetWorkspace();
  notice('notice', '');
  $('retry').hidden = true;
  $('token').value = '';
  $('connect').hidden = false;
  setConnection('Disconnected');
}

const visitsOffKey = 'cairnhold.console.visitsOff';

function visitsOff() {
  try {
    return localStorage.getItem(visitsOffKey) === '1';
  } catch {
    return false;
  }
}

function readVisit() {
  if (visitsOff()) return null;
  const key = visitKey(source);
  try {
    return key ? parseVisit(localStorage.getItem(key)) : null;
  } catch {
    return null;
  }
}

function writeVisit(seq) {
  const key = visitKey(source);
  if (!key || seq == null || visitsOff()) return;
  try {
    localStorage.setItem(key, JSON.stringify({ seq, at: new Date().toISOString() }));
  } catch {
    // Without storage the page still works; it just cannot remember the visit.
  }
}

// Turns visit marks off: deletes every stored visit and stops storing them until turned back on.
function toggleVisits() {
  try {
    if (visitsOff()) {
      localStorage.removeItem(visitsOffKey);
      if (snapshot?.index) writeVisit(latestSeq(snapshot.index));
    } else {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(visitPrefix)) localStorage.removeItem(key);
      }
      localStorage.setItem(visitsOffKey, '1');
    }
  } catch {
    // No storage: nothing was stored either.
  }
  lastVisit = null;
  if (snapshot?.index) renderActivity();
}

function when(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function renderActivity() {
  const { index } = snapshot;
  const { entries, newCount } = recentSince(index.recent, lastVisit);
  const list = $('activity');
  list.replaceChildren();
  const demo = source.mode === 'demo';
  $('mark-seen').hidden = !newCount;
  const off = !demo && visitsOff();
  $('forget-visits').hidden = demo;
  $('forget-visits').textContent = off ? 'Remember my visits' : 'Forget my visits';
  let summary;
  if (!entries.length) summary = 'No log entries yet.';
  else if (off) summary = 'Visit marks are off in this browser, so nothing is marked new.';
  else if (!lastVisit) summary = 'First visit to this workspace from this browser. Changes from now on will be marked new next time.';
  else {
    const since = demo ? 'in the sample since the last visit' : `since your last visit${lastVisit.at ? ` (${when(lastVisit.at)})` : ''}`;
    summary = newCount ? `${newCount} new ${newCount === 1 ? 'entry' : 'entries'} ${since}.` : `Nothing new ${since}.`;
  }
  $('activity-summary').textContent = summary;
  const waiting = snapshot.queue?.waiting_on_approver?.length ?? 0;
  $('jump-queue').hidden = !snapshot.queue;
  $('jump-queue').textContent = `Waiting on the approver: ${waiting}`;
  const shown = showAllActivity ? entries : entries.slice(0, Math.max(activityShown, newCount));
  for (const entry of shown) {
    const row = el('li', entry.isNew ? 'is-new' : '');
    row.append(el('span', 'activity-when', when(entry.received_time)));
    const what = el('span', 'activity-what');
    if (entry.isNew) what.append(el('span', 'new-badge', 'New'));
    what.append(entry.url ? link(entry.url, entry.title || eventLabel(entry.type)) : el('span', '', entry.title || eventLabel(entry.type)));
    what.append(el('span', 'activity-meta', [eventLabel(entry.type), entry.author, `log #${entry.seq}`].filter(Boolean).join(' · ')));
    row.append(what);
    list.append(row);
  }
  list.hidden = !entries.length;
  $('activity-more').hidden = entries.length <= shown.length && !showAllActivity;
  $('activity-more').textContent = showAllActivity ? 'Show fewer' : `Show all ${entries.length} recent entries`;
}

function renderMembers() {
  const members = Array.isArray(snapshot.index.members) ? snapshot.index.members : [];
  $('members').replaceChildren();
  if (!members.length) {
    $('members').append(el('p', '', 'No members listed.'));
    return;
  }
  const list = el('ul', 'queue-list member-list');
  for (const member of members) {
    const row = el('li', '', member.id ?? member.github ?? 'member');
    const details = [member.type, member.tier, member.github && `@${member.github}`].filter(Boolean).join(' · ');
    if (details) row.append(el('small', '', details));
    if (Array.isArray(member.scopes) && member.scopes.length) row.append(el('small', '', `Scopes: ${member.scopes.join(', ')}`));
    list.append(row);
  }
  $('members').append(list);
}

// Keeps the address bar in step with the view, without adding browser history entries.
function writeLink(record) {
  const url = new URL(location.href);
  url.hash = linkFromState(state, recordRef(record));
  if (url.href !== location.href) history.replaceState(history.state, '', url);
}

// The link to share: this page, the repository (never the token) and the view.
function shareableLink() {
  const url = new URL(location.href);
  if (source?.mode === 'github') {
    url.search = '';
    url.searchParams.set('repo', `${source.owner}/${source.repo}`);
  }
  return url.href;
}

async function copyLink() {
  const href = shareableLink();
  try {
    await navigator.clipboard.writeText(href);
    $('copy-status').textContent = 'Link copied. It opens this view for anyone who can read the repository.';
  } catch {
    $('copy-status').textContent = `Copy this link: ${href}`;
  }
}

function applyLink() {
  const { state: linked, ref } = pendingLink;
  pendingLink = null;
  state = { ...linked };
  $('search').value = state.query;
  if (state.group && !snapshot.progress.some(group => group.id === state.group)) state.group = '';
  if (!ref) return;
  const record = findByRef(allRecords(snapshot, { drafts: true }), ref);
  if (!record) {
    const what = `${ref.id}${ref.pr ? ` (draft in PR #${ref.pr})` : ''}`;
    notice('notice', `The linked record ${what} is not in this workspace now. A draft may have been merged or closed.`);
    return;
  }
  const available = filterRecords(scopeRecords(snapshot, state), state);
  const index = available.findIndex(item => recordKey(item) === recordKey(record));
  if (index < 0) {
    state = { ...defaults, view: record.draft ? 'all' : state.view };
    $('search').value = '';
  }
  const pool = filterRecords(scopeRecords(snapshot, state), state);
  state.page = Math.max(1, Math.floor(pool.findIndex(item => recordKey(item) === recordKey(record)) / pageSize) + 1);
  selected = recordKey(record);
  pinned = true;
}

const themeKey = 'cairnhold.console.theme';

function showTheme() {
  const theme = document.documentElement.dataset.theme || '';
  $('theme-toggle').textContent = `Theme: ${theme || 'system'}`;
  $('theme-toggle').setAttribute('aria-label', `Theme: ${theme || 'follows the system setting'}. Change theme`);
}

function switchTheme() {
  const theme = nextTheme(document.documentElement.dataset.theme || '');
  if (theme) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  try {
    if (theme) localStorage.setItem(themeKey, theme);
    else localStorage.removeItem(themeKey);
  } catch {
    // Without storage the choice lasts until the page is reloaded.
  }
  showTheme();
}

function showFooter() {
  const parts = [`Cairnhold Console ${CONSOLE_VERSION}`, `data layer ${CONSOLE_DATA_VERSION}`];
  const rate = source?.rate;
  if (rate && rate.remaining != null) parts.push(`GitHub requests left this hour: ${rate.remaining} of ${rate.limit}`);
  $('version-info').textContent = parts.join(' · ');
}

async function start() {
  showFooter();
  // Refuse to run inside a frame. GitHub Pages cannot send frame-ancestors or X-Frame-Options, so a hostile
  // page could frame this one and trick a reader into pasting a token. Nothing is connected or shown.
  if (window.top !== window.self) {
    $('connect').hidden = true;
    notice('notice', 'This console will not run inside another page. Open it directly in its own tab.');
    setConnection('Not connected: page is framed');
    return;
  }
  try {
    const response = await fetch('/local.json', { cache: 'no-store' });
    if (response.ok && (await response.json()).mode === 'local') {
      connect(localSource());
      return;
    }
  } catch {
    // Static hosting uses the GitHub connection panel.
  }
  if (new URLSearchParams(location.search).has('demo')) {
    connect(demoSource());
    return;
  }
  signin = await loadSignin();
  $('signin-block').hidden = !signin;
  const saved = savedConnection();
  const requested = new URLSearchParams(location.search).get('repo');
  const full = requested ?? saved.repository ?? '';
  $('repo').value = full;
  const parts = repoParts(full);
  if (parts && full === saved.repository && typeof saved.token === 'string' && saved.token) {
    // A signed-in token that has run out is refreshed first; if that fails the reader signs in again.
    if (saved.via === 'signin' && saved.expiresAt && saved.expiresAt <= Date.now()) {
      if (await refreshSignin(saved, parts, { reconnect: false })) return;
    } else {
      connect(githubSource({ ...parts, token: saved.token }));
      scheduleRefresh(saved, parts);
      return;
    }
  }
  $('connect').hidden = false;
  setConnection('GitHub connection required');
}

function submitConnection() {
  const repository = $('repo').value.trim();
  const parts = repoParts(repository);
  const token = $('token').value.trim();
  if (!parts || !token) {
    notice('connect-error', 'Enter the GitHub repository as owner/name and provide its read-only token.');
    return;
  }
  notice('connect-error', '');
  $('token').value = '';
  useConnection({ repository, token, via: 'token' }, parts);
}

// Saves the connection for this tab and opens the workspace.
function useConnection(connection, parts) {
  const { repository, token } = connection;
  saveConnection(connection);
  // A new document keeps the data layer's in-memory caches scoped to one connection.
  const next = new URL(location.href);
  next.search = '';
  // The #fragment is kept, so a shared link still opens its view after signing in.
  next.searchParams.set('repo', repository);
  // Reload only when the address changes: replacing an address that differs only after '#' would not reload,
  // so a shared link opened before signing in would never connect.
  if (savedConnection().repository === repository && next.href !== location.href) location.replace(next);
  else {
    connect(githubSource({ ...parts, token }));
    scheduleRefresh(connection, parts);
  }
}

async function loadSignin() {
  try {
    const response = await fetch('./signin.json', { cache: 'no-store' });
    return response.ok ? parseSigninConfig(await response.text(), location.href) : null;
  } catch {
    return null;
  }
}

function showSigninProgress(started) {
  $('signin-progress').hidden = !started;
  $('signin-button').disabled = !!started;
  if (!started) return;
  $('signin-code').textContent = started.userCode;
  $('signin-status').textContent = 'Waiting for you to approve on GitHub…';
}

async function startSignin() {
  const repository = $('repo').value.trim();
  const parts = repoParts(repository);
  if (!parts) {
    notice('connect-error', 'Enter the GitHub repository as owner/name first.');
    return;
  }
  notice('connect-error', '');
  signinAbort?.abort();
  const abort = signinAbort = new AbortController();
  const client = signinClient(signin);
  try {
    const started = await client.start();
    showSigninProgress(started);
    const tokens = await client.wait(started, { signal: abort.signal });
    if (abort.signal.aborted) return;
    showSigninProgress(null);
    useConnection({ repository, ...tokens, via: 'signin' }, parts);
  } catch (error) {
    showSigninProgress(null);
    if (error.code !== 'cancelled') notice('connect-error', `${error.message} You can also paste a token instead.`);
  }
}

// Refreshes a signed-in token a few minutes before it runs out, without a secret (device-flow tokens allow this).
function scheduleRefresh(connection, parts) {
  clearTimeout(refreshTimer);
  refreshTimer = null;
  if (!signin || connection.via !== 'signin' || !connection.refreshToken || !connection.expiresAt) return;
  const due = Math.max(0, connection.expiresAt - Date.now() - 5 * 60 * 1000);
  refreshTimer = setTimeout(() => refreshSignin(savedConnection(), parts, { reconnect: true }), Math.min(due, 2 ** 31 - 1));
}

async function refreshSignin(connection, parts, { reconnect }) {
  try {
    const tokens = await signinClient(signin).refresh(connection.refreshToken);
    const next = { ...connection, ...tokens };
    saveConnection(next);
    if (reconnect) writeLink(pinned ? findSelected() : null);
    connect(githubSource({ ...parts, token: next.token }));
    scheduleRefresh(next, parts);
    return true;
  } catch {
    if (reconnect) notice('notice', 'Your GitHub sign-in could not be renewed. It stops working when it expires; sign in again or paste a token.');
    else {
      saveConnection(null);
      $('connect').hidden = false;
      setConnection('GitHub connection required');
      notice('connect-error', 'Your GitHub sign-in has expired. Sign in again or paste a token.');
    }
    return false;
  }
}

function labelChip(label) {
  const value = snapshot.index?.label_colours?.[label];
  const chip = el('span', 'tag-button category', label);
  if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) chip.style.setProperty('--category-color', value);
  return chip;
}

function draftBadge(number) {
  return el('span', 'status draft-status', draftLabel(number));
}

function prBadge(number) {
  const pull = snapshot.pulls.find(candidate => candidate.number === number);
  return link(pull?.url, draftLabel(number), 'status draft-status');
}

function applyState(patch) {
  state = { ...state, page: 1, ...patch };
  renderCatalog();
}

function chooseVolume(group) {
  applyState({ group, collection: '', status: '', category: '', date: '' });
  renderVolumeNavigation();
  $('catalog-heading').focus();
}

function renderVolumeNavigation() {
  const nav = $('volume-nav');
  const entries = [{ id: '', title: 'All volumes' }, ...snapshot.progress];
  nav.replaceChildren(...entries.map(group => {
    const node = button('', () => chooseVolume(group.id), 'volume-link');
    node.append(el('span', 'volume-symbol', group.id || '•'), el('span', '', group.title || group.id));
    node.setAttribute('aria-pressed', String(state.group === group.id));
    return node;
  }));
}

function progressBar(group) {
  const bar = el('div', 'progress-track');
  const total = group.units.length;
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', stages.map(([key, label]) => `${group.counts[key] ?? 0} ${label.toLowerCase()}`).join(', '));
  for (const [stage] of stages) {
    const count = group.counts[stage] ?? 0;
    if (!count) continue;
    const segment = el('span', `progress-segment stage-${stage}`);
    segment.style.flexGrow = String(count / total);
    bar.append(segment);
  }
  return bar;
}

function renderProgress() {
  const grid = $('progress');
  const expanded = new Set([...grid.querySelectorAll('details[open]')].map(details => details.dataset.group));
  grid.replaceChildren(...snapshot.progress.map(group => {
    const card = el('article', 'progress-card');
    const volume = el('p', 'eyebrow', `Volume ${group.id}`);
    const heading = el('h3', '', group.title || group.id);
    const total = group.units.length;
    const description = el('p', 'progress-summary', total
      ? `${group.counts.approved ?? 0} of ${total} ${group.unit_name || 'units'} approved`
      : group.status || 'No units declared');
    card.append(volume, heading, description);

    if (total) {
      const legend = el('ul', 'progress-legend');
      for (const [stage, label] of stages) {
        const count = group.counts[stage] ?? 0;
        if (!count) continue;
        const item = el('li', `stage-${stage}`);
        item.append(el('span', 'progress-swatch'), el('span', '', `${count} ${label.toLowerCase()}`));
        legend.append(item);
      }
      const detail = el('details', 'progress-details');
      detail.dataset.group = group.id;
      detail.open = expanded.has(group.id);
      const units = el('ul', 'progress-units');
      for (const unit of group.units) {
        const item = el('li', '');
        item.append(el('span', 'unit-title', unit.title || unit.id),
          el('span', 'unit-stage', stages.find(([name]) => name === unit.stage)?.[1] ?? unit.stage));
        item.append(...overlappingDrafts(unit, snapshot.pulls).map(prBadge));
        units.append(item);
      }
      detail.append(el('summary', '', 'View stages'), units);
      card.append(progressBar(group), legend, detail);
    }
    card.append(button('Browse volume', () => chooseVolume(group.id), 'browse-button'));
    return card;
  }));
  if (!snapshot.progress.length) grid.append(el('p', '', 'No volume progress is available.'));
}

function renderQueue() {
  const queue = snapshot.queue;
  $('queue').replaceChildren();
  if (!queue) {
    $('queue').append(el('p', '', 'Queue unavailable.'));
    return;
  }
  for (const [label, key] of [
    ['Waiting on the approver', 'waiting_on_approver'],
    ['Questions', 'questions'],
    ['Returned to author', 'returned_to_author'],
  ]) {
    const items = queue[key] ?? [];
    $('queue').append(el('h3', '', `${label} (${items.length})`));
    if (!items.length) continue;
    const list = el('ul', 'queue-list');
    for (const item of items) {
      const row = el('li');
      const age = queueAge(item.waiting_s);
      const openPull = snapshot.pulls.some(pr => pr.number === item.number)
        || /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/[1-9]\d*(?:[/?#]|$)/.test(item.url ?? '');
      row.append(link(item.url, `#${item.number} ${item.title ?? ''}`));
      if (openPull) row.append(draftBadge(item.number));
      if (age || item.why) row.append(el('small', '', item.why || `Waiting ${age}`));
      list.append(row);
    }
    $('queue').append(list);
  }
  if (queue.as_of) $('queue').append(el('p', 'queue-time', `Queue ages as of ${queue.as_of}`));
}

function renderIntegrity() {
  const integrity = snapshot.integrity;
  $('integrity').replaceChildren();
  if (!integrity) {
    $('integrity').append(el('p', '', 'Integrity report unavailable.'));
    return;
  }
  const lines = el('ul', 'queue-list');
  const entries = [
    [integrity.chain?.ok === true ? 'Log chain verified' : 'Log chain needs review', integrity.chain?.findings],
    [integrity.audit?.ran ? (integrity.audit.ok ? 'History audit passed' : 'History audit needs review') : 'History audit pending', integrity.audit?.findings],
    [integrity.automation?.paused ? 'Automation paused' : 'Automation running', [integrity.automation?.reason].filter(Boolean)],
  ];
  for (const [label, findings] of entries) {
    const row = el('li', '', label);
    if (findings?.length) {
      const list = el('ul', 'queue-list');
      list.append(...findings.map(item => el('li', '', fieldText(item))));
      row.append(list);
    }
    lines.append(row);
  }
  $('integrity').append(lines);
}

function titleFor(record) {
  return record.title || record.id;
}

function fieldText(value) {
  if (Array.isArray(value)) return value.map(fieldText).join(', ');
  return value && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '');
}

function rowFor(record) {
  const row = button('', () => showRecord(record, true), 'record');
  const marker = el('span', 'record-icon', record.kind?.slice(0, 1) || 'R');
  marker.setAttribute('aria-hidden', 'true');
  const body = el('span', '');
  body.append(el('span', 'record-title', titleFor(record)),
    el('span', 'record-meta', [record.kind, record.id, record.date].filter(Boolean).join(' · ')));
  row.append(marker, body);
  if (record.draft) row.append(draftBadge(record.pr?.number));
  else if (record.status) row.append(el('span', 'status', record.status));
  row.setAttribute('aria-pressed', String(selected === recordKey(record)));
  return row;
}

function fillFilters(pool) {
  for (const [name, label] of Object.entries(facets)) {
    const options = filterOptions(pool, name);
    if (state[name] && !options.includes(state[name])) state[name] = '';
    const entries = [el('option', '', label), ...options.map(option => el('option', '', option))];
    entries[0].value = '';
    $(name).replaceChildren(...entries);
    $(name).value = state[name];
  }
  const active = Object.keys(facets).filter(name => state[name]);
  $('filter-count').textContent = active.length;
  $('filter-count').hidden = !active.length;
  $('active-filters').hidden = !(active.length || state.query);
  const chips = active.map(name => {
    const chip = button(`${state[name]} ×`, () => {
      applyState({ [name]: '' });
      $('filter-toggle').focus();
    }, 'tag-button');
    chip.setAttribute('aria-label', `Remove filter ${state[name]}`);
    return chip;
  });
  if (active.length || state.query) {
    chips.push(button('Clear search and filters', () => {
      $('search').value = '';
      applyState({ query: '', collection: '', status: '', category: '', date: '' });
      $('search').focus();
    }, 'reset'));
  }
  $('active-filters').replaceChildren(...chips);
}

function renderCatalog() {
  const pool = scopeRecords(snapshot, state);
  fillFilters(pool);
  const records = filterRecords(pool, state);
  const group = snapshot.progress.find(item => item.id === state.group);
  $('catalog-scope').textContent = group ? `Volume ${group.id}` : 'Workspace index';
  $('catalog-heading').textContent = group?.title || 'Catalog';
  const drafts = records.filter(record => record.draft).length;
  $('results-count').textContent = `${records.length - drafts} on main · ${plural(drafts, 'draft')}`;
  for (const tab of $('view-tabs').querySelectorAll('button')) {
    tab.setAttribute('aria-pressed', String(tab.dataset.view === state.view));
  }
  const pages = Math.max(1, Math.ceil(records.length / pageSize));
  state.page = Math.min(state.page, pages);
  const start = (state.page - 1) * pageSize;
  const visible = records.slice(start, start + pageSize);
  const kept = records.find(record => recordKey(record) === selected);
  if (!kept) pinned = false;
  const picked = kept ?? visible[0];
  selected = picked ? recordKey(picked) : null;
  writeLink(pinned ? picked : null);
  $('records').replaceChildren(...visible.map(rowFor));
  if (!visible.length) {
    $('records').append(el('p', 'empty', 'No records match this view.'));
  }
  $('pagination').hidden = pages <= 1;
  $('previous').disabled = state.page === 1;
  $('next').disabled = state.page >= pages;
  $('page-number').textContent = `Page ${state.page} of ${pages}`;
  renderDetail(picked);
}

function showRecord(record, focus = false) {
  const available = filterRecords(scopeRecords(snapshot, state), state);
  let index = available.findIndex(item => recordKey(item) === recordKey(record));
  if (index < 0) {
    $('search').value = '';
    state = { ...defaults };
    index = scopeRecords(snapshot, state).findIndex(item => recordKey(item) === recordKey(record));
    renderVolumeNavigation();
  }
  selected = recordKey(record);
  pinned = true;
  state.page = Math.max(1, Math.floor(index / pageSize) + 1);
  renderCatalog();
  if (focus) $('detail-title')?.focus();
}

function renderDetail(record) {
  const top = el('div', 'detail-top');
  const title = el('h2', 'detail-title', record ? titleFor(record) : 'Select a record');
  title.id = 'detail-title';
  title.tabIndex = -1;
  $('detail').replaceChildren(top);
  if (!record) {
    top.append(title);
    return;
  }
  top.append(el('p', 'eyebrow', record.kind), title, el('p', 'detail-meta', record.id));
  if (record.draft) top.append(draftBadge(record.pr?.number));
  const url = recordUrl(record, source, snapshot);
  if (url) {
    const links = el('div', 'detail-linkbar');
    links.append(link(url, record.draft ? 'Open draft PR' : 'Open GitHub record'));
    top.append(links);
  }
  const labels = record.labels ?? [];
  if (labels.length) {
    const container = el('div', 'record-labels');
    container.append(...labels.map(labelChip));
    top.append(container);
  }

  const facts = el('dl');
  const rows = [
    ['Status as filed', record.status], ['Date', record.date], ['File', record.path],
    ...(record.draft ? [['Draft author', record.pr?.author], ['Draft change', record.change]] : []),
    ...Object.entries(record.fields ?? {}),
  ];
  for (const [label, value] of rows) {
    if (value == null || value === '') continue;
    facts.append(el('dt', '', label), el('dd', '', fieldText(value)));
  }
  if (facts.childElementCount) {
    const section = el('section', 'detail-section');
    section.append(el('h3', '', 'Record fields'), facts);
    $('detail').append(section);
  }
  // Display index links with the merged records they describe.
  if (!record.draft) {
    const links = linksOf(snapshot, record.id);
    const merged = allRecords(snapshot, { drafts: false });
    if (links.length) {
      const related = el('section', 'detail-section');
      related.append(el('h3', '', 'Connections'));
      for (const edge of links) {
        const target = merged.find(candidate => candidate.id === edge.other);
        if (target) related.append(button(`${titleFor(target)} · ${edge.via}`, () => showRecord(target, true), 'connection'));
        else related.append(el('p', '', `${edge.other} · ${edge.via}`));
      }
      $('detail').append(related);
    }
  }
}

function showSnapshotProblems() {
  const problems = [...(snapshot?.problems ?? []), ...(snapshot?.index?.problems ?? [])].map(fieldText);
  notice('notice', problems.join(' · '));
}

function render() {
  const { index } = snapshot;
  showSnapshotProblems();
  $('retry').hidden = true;
  $('connected').hidden = !index;
  $('search-box').hidden = !index;
  if (!index) return;
  $('site-title').replaceChildren(el('span', '', (index.workspace || 'Workspace') + ' '), el('em', '', 'explorer'));
  $('workspace-time').textContent = index.as_of ? `Log as of ${index.as_of}` : '';
  $('source-info').replaceChildren(el('p', '', { local: 'Local clone', demo: 'Demo workspace (made-up data)' }[source.mode] ?? 'GitHub workspace'));
  if (source.mode === 'github') {
    $('source-info').append(link(`https://github.com/${source.owner}/${source.repo}`, `${source.owner}/${source.repo}`));
  } else if (source.mode === 'demo') {
    $('source-info').append(el('p', 'queue-time', `This sample includes ${plural(snapshot.pulls.length, 'simulated pull request')}.`));
  } else {
    $('source-info').append(el('p', 'queue-time', 'Local mode reads the checkout. Open PR drafts are available in GitHub mode.'));
  }
  if (snapshot.sha) $('source-info').append(el('small', '', `Read at commit ${snapshot.sha.slice(0, 7)}`));
  if (pendingLink) applyLink();
  if (state.group && !snapshot.progress.some(group => group.id === state.group)) state.group = '';
  $('as-of-control').hidden = source.mode !== 'github';
  renderVolumeNavigation();
  renderProgress();
  renderActivity();
  renderQueue();
  renderMembers();
  renderIntegrity();
  renderCatalog();
  // Remember how far this reader has seen. The marks on screen keep using the visit read at connect.
  if (source.mode !== 'demo' && !snapshot.at) writeVisit(latestSeq(index));
}

$('theme-toggle').addEventListener('click', switchTheme);
showTheme();
$('connect-button').addEventListener('click', submitConnection);
$('signin-button').addEventListener('click', startSignin);
$('signin-cancel').addEventListener('click', () => { signinAbort?.abort(); showSigninProgress(null); });
$('signin-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('signin-code').textContent);
    $('signin-status').textContent = 'Code copied. Paste it on GitHub, then approve.';
  } catch {
    // Copy is a convenience; the code is on screen.
  }
});
$('demo-button').addEventListener('click', () => location.assign('?demo'));
for (const id of ['repo', 'token']) {
  $(id).addEventListener('keydown', event => {
    if (event.key === 'Enter') submitConnection();
  });
}
$('disconnect').addEventListener('click', () => {
  const leavingDemo = source?.mode === 'demo';
  disconnect();
  if (leavingDemo) location.assign(location.pathname);
  else location.reload();
});
$('retry').addEventListener('click', () => source && connect(source));
// From "what changed" straight to what needs a decision: open the approval queue and move focus to it.
$('jump-queue').addEventListener('click', () => {
  $('queue-section').open = true;
  $('queue-heading').scrollIntoView({ block: 'start' });
  $('queue-heading').focus();
});
$('copy-link').addEventListener('click', copyLink);
$('as-of-go').addEventListener('click', () => viewAsOf(asOfFromInput($('as-of-input').value)));
$('as-of-control').addEventListener('click', event => {
  const days = Number(event.target.closest('button')?.dataset.daysAgo);
  if (days) viewAsOf(asOfDaysAgo(days));
});
$('history-live').addEventListener('click', backToLive);
window.addEventListener('hashchange', () => {
  // A link pasted into this tab's address bar: open its view.
  if (!snapshot?.index) return;
  pendingLink = stateFromLink(location.hash);
  render();
});
$('mark-seen').addEventListener('click', () => {
  const seq = latestSeq(snapshot?.index);
  if (seq == null) return;
  lastVisit = { seq, at: new Date().toISOString() };
  if (source.mode !== 'demo' && !snapshot.at) writeVisit(seq);
  renderActivity();
  $('activity-heading').focus();
});
$('forget-visits').addEventListener('click', toggleVisits);
$('activity-more').addEventListener('click', () => {
  showAllActivity = !showAllActivity;
  renderActivity();
});
$('view-tabs').addEventListener('click', event => {
  const view = event.target.closest('button')?.dataset.view;
  if (view) applyState({ view, collection: '', status: '', category: '', date: '' });
});
$('search').addEventListener('input', () => applyState({ query: $('search').value }));
$('filter-toggle').addEventListener('click', () => {
  $('filter-panel').hidden = !$('filter-panel').hidden;
  $('filter-toggle').setAttribute('aria-expanded', String(!$('filter-panel').hidden));
});
for (const name of [...Object.keys(facets), 'sort']) {
  $(name).addEventListener('change', () => applyState({ [name]: $(name).value }));
}
$('previous').addEventListener('click', () => {
  applyState({ page: state.page - 1 });
  $('catalog-heading').focus();
});
$('next').addEventListener('click', () => {
  applyState({ page: state.page + 1 });
  $('catalog-heading').focus();
});
document.addEventListener('keydown', event => {
  if (event.key === '/' && !$('search-box').hidden && !event.metaKey && !event.ctrlKey && !event.altKey
      && !event.target.closest('input, select, textarea, [contenteditable]')) {
    event.preventDefault();
    $('search').focus();
  }
});
start();
