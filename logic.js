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
  category: '', date: '', sort: 'index', page: 1,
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

export function queueAge(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds % 86400 / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return days ? `${days} d ${hours} h` : hours ? `${hours} h ${minutes} min` : `${minutes} min`;
}
