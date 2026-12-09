import { allRecords, matches, search } from './data.js';

export const pageSize = 16;
export const stages = [
  ['approved', 'Approved'], ['review', 'In review (draft)'], ['drafting', 'Drafting'], ['planned', 'Planned'],
];
export const facets = {
  collection: 'All collections',
  status: 'All statuses',
  category: 'All categories',
  date: 'All dates',
};
export const defaults = {
  group: '', view: 'all', query: '', collection: '', status: '',
  category: '', date: '', sort: 'index', page: 1, asOf: '',
};
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function repoParts(value) {
  if (typeof value !== 'string') return null;
  const parts = value.trim().split('/');
  const [owner, repo] = parts;
  if (parts.length === 2 && /^[a-z\d][a-z\d-]{0,38}$/i.test(owner)
      && /^[a-z\d_.-]{1,100}$/i.test(repo) && repo !== '.' && repo !== '..') {
    return { owner, repo };
  }
  return null;
}

export function safeGitHubUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.host === 'github.com' && !url.username && !url.password
      ? url.href : null;
  } catch {
    return null;
  }
}

export function recordKey(record) {
  return JSON.stringify([record.collection, record.id, record.path, record.draft ? record.pr?.number : null]);
}

export function draftLabel(number) {
  return Number.isSafeInteger(number) && number > 0 ? `Draft · PR #${number} · not approved` : 'Draft · not approved';
}

export function recordUrl(record, source, snapshot) {
  if (record.draft) return safeGitHubUrl(record.pr?.url);
  if (source?.mode !== 'github' || !snapshot.sha || typeof record.path !== 'string') return null;
  const segments = record.path.split('/');
  if (segments.some(part => !part || part === '.' || part === '..')) return null;
  const path = segments.map(encodeURIComponent).join('/');
  return safeGitHubUrl(`https://github.com/${source.owner}/${source.repo}/blob/${encodeURIComponent(snapshot.sha)}/${path}`);
}

export function scopeRecords(snapshot, state) {
  const selected = allRecords(snapshot, { drafts: state.view !== 'main' });
  return selected.filter(record => (!state.group || record.group === state.group)
    && (state.view !== 'drafts' || record.draft));
}

function facetValues(record, name) {
  if (name === 'category') return record.labels ?? [];
  if (name === 'date') return record.date ? [record.date.slice(0, 10)] : [];
  return record[name] ? [record[name]] : [];
}

export function filterOptions(records, name) {
  return [...new Set(records.flatMap(record => facetValues(record, name)))].sort(collator.compare);
}

export function filterRecords(records, state) {
  const filtered = search(records, state.query).filter(record =>
    Object.keys(facets).every(name => !state[name] || facetValues(record, name).includes(state[name])));
  if (state.sort === 'title') return filtered.sort((a, b) => collator.compare(a.title || a.id, b.title || b.id));
  if (state.sort === 'newest' || state.sort === 'oldest') {
    const direction = state.sort === 'newest' ? -1 : 1;
    return filtered.sort((a, b) => {
      if (!a.date || !b.date) return Number(!a.date) - Number(!b.date);
      return direction * collator.compare(a.date, b.date);
    });
  }
  return filtered;
}

export function overlappingDrafts(unit, pulls) {
  const derived = unit.stage === 'approved' && unit.path
    ? pulls.filter(pr => pr.files?.some(file => file.status !== 'removed' && matches(file.path, [unit.path])))
      .map(pr => pr.number) : [];
  return [...new Set([...(unit.prs ?? []), ...derived])];
}

// Theme: '' follows the system setting; the button cycles system, dark, light.
export const themes = ['', 'dark', 'light'];
export function nextTheme(current) {
  return themes[(themes.indexOf(themes.includes(current) ? current : '') + 1) % themes.length];
}

export function plural(count, one, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

export function queueAge(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds % 86400 / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return days ? `${days} d ${hours} h` : hours ? `${hours} h ${minutes} min` : `${minutes} min`;
}

// "What changed since your last visit". The browser keeps, per workspace, only the log position (seq) and time
// of the reader's last visit: no token, no record content. Demo mode never stores anything.
export const visitPrefix = 'cairnhold.console.lastVisit.';

export function visitKey(source) {
  if (source?.mode === 'github') return `${visitPrefix}github:${`${source.owner}/${source.repo}`.toLowerCase()}`;
  if (source?.mode === 'local') return `${visitPrefix}local`;
  return null;
}

export function parseVisit(text) {
  try {
    const visit = JSON.parse(text);
    return Number.isSafeInteger(visit?.seq) && visit.seq >= 0
      && (visit.at == null || (typeof visit.at === 'string' && !Number.isNaN(Date.parse(visit.at))))
      ? { seq: visit.seq, at: visit.at ?? null } : null;
  } catch {
    return null;
  }
}

export function latestSeq(index) {
  const seqs = [index?.built_at_seq, ...(index?.recent ?? []).map(entry => entry?.seq)].filter(Number.isSafeInteger);
  return seqs.length ? Math.max(...seqs) : null;
}

// Marks each recent entry as new when it is past the last visit. With no last visit, nothing is marked.
export function recentSince(recent, lastVisit) {
  const entries = (Array.isArray(recent) ? recent : []).filter(entry => Number.isSafeInteger(entry?.seq));
  const marked = entries.map(entry => ({ ...entry, isNew: lastVisit != null && entry.seq > lastVisit.seq }));
  return { entries: marked, newCount: marked.filter(entry => entry.isNew).length };
}

export function eventLabel(type) {
  const text = String(type ?? '').replace(/[._]+/g, ' ').trim();
  return text ? text[0].toUpperCase() + text.slice(1) : 'Event';
}

// Shareable links. The view lives in the URL's #fragment, which browsers never send to the page's host.
// It carries only the view (volume, tab, search, filters, sort, page) and a record's collection and ID:
// never the token, and nothing a reader without access to the repository could not already see in a link.
const views = ['all', 'main', 'drafts'];
const sorts = ['index', 'newest', 'oldest', 'title'];
const linkKeys = { group: 'volume', view: 'tab', query: 'q', collection: 'collection', status: 'status',
  category: 'category', date: 'date', sort: 'sort', page: 'page', asOf: 'asof' };
const maxText = 180;

export function recordRef(record) {
  if (!record || typeof record.id !== 'string') return null;
  return { collection: typeof record.collection === 'string' ? record.collection : '', id: record.id,
    pr: record.draft && Number.isSafeInteger(record.pr?.number) ? record.pr.number : null };
}

export function linkFromState(state, ref) {
  const params = new URLSearchParams();
  for (const [name, key] of Object.entries(linkKeys)) {
    const value = state[name];
    if (value === defaults[name] || value == null || value === '') continue;
    params.set(key, String(value));
  }
  if (ref?.id) {
    params.set('record', ref.collection ? `${ref.collection}:${ref.id}` : ref.id);
    if (ref.pr) params.set('pr', String(ref.pr));
  }
  return params.toString();
}

// Reads a #fragment back. Anything unknown, too long or malformed is dropped, never trusted.
export function stateFromLink(hash) {
  const params = new URLSearchParams(String(hash ?? '').replace(/^#/, ''));
  const state = { ...defaults };
  for (const [name, key] of Object.entries(linkKeys)) {
    const value = params.get(key);
    if (value == null || value.length > maxText) continue;
    if (name === 'view') { if (views.includes(value)) state.view = value; }
    else if (name === 'sort') { if (sorts.includes(value)) state.sort = value; }
    else if (name === 'asOf') { const at = asOfTime(value); if (at) state.asOf = at; }
    else if (name === 'page') { const page = Number(value); if (Number.isSafeInteger(page) && page > 0 && page <= 10000) state.page = page; }
    else state[name] = value;
  }
  let ref = null;
  const record = params.get('record');
  if (record && record.length <= maxText) {
    const split = record.indexOf(':');
    const pr = Number(params.get('pr'));
    ref = { collection: split > 0 ? record.slice(0, split) : '', id: split > 0 ? record.slice(split + 1) : record,
      pr: Number.isSafeInteger(pr) && pr > 0 ? pr : null };
    if (!ref.id) ref = null;
  }
  return { state, ref };
}

// "View as of": a UTC time in the past, written as ISO 8601 with a Z. Anything else is not a time to travel to.
export function asOfTime(value, now = Date.now()) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/.test(value)) return '';
  const time = Date.parse(value);
  return Number.isFinite(time) && time < now && time > Date.UTC(2000, 0, 1) ? new Date(time).toISOString() : '';
}

// A local date-time from a datetime-local input, or a number of days ago, as an asOf time.
export function asOfFromInput(local, now = Date.now()) {
  if (typeof local !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(local)) return '';
  return asOfTime(new Date(local).toISOString(), now);
}

export function asOfDaysAgo(days, now = Date.now()) {
  return asOfTime(new Date(now - days * 86400000).toISOString(), now);
}

export function findByRef(records, ref) {
  if (!ref) return null;
  return records.find(record => record.id === ref.id && (!ref.collection || record.collection === ref.collection)
    && (ref.pr ? record.draft && record.pr?.number === ref.pr : !record.draft)) ?? null;
}
