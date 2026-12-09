// Cairnhold Console data layer (v0.8.2; CONSOLE_DATA_VERSION below is authoritative). No dependencies; runs in a browser or in Node 18+.
//
// The console holds no project data. It reads the workspace repository with the reader's own access:
//   - github mode: the GitHub REST API with the reader's token (read-only scopes are enough);
//   - local mode: files served by `cairnhold.py console` from a clone on the reader's machine.
// The engine is the only parser of approved material: views/index.json, queue.json and integrity.json
// on main. The only parsing done here is the draft overlay: header tables, register rows and simple YAML
// keys of files that open pull requests add or change, using the collection settings index.json carries.
// Everything returned is data. Callers must insert it as text (textContent), never as HTML.
//
// Design: annals-2026 ANNALS-CLAUDE-20261207-001 v0.3, ruled DEC-2026-036 there.

export const CONSOLE_DATA_VERSION = "0.8.2";
const MAX_PULL_PAGES = 10;   // read at most 1000 open pull requests; beyond that, coverage is reported as partial
const API = "https://api.github.com";
const VIEWS = ["index", "queue", "integrity"];

// ---------- sources ----------

/** A source reads files at a ref and lists open pull requests. */
export function githubSource({ owner, repo, token, ref = "main", fetch: f = globalThis.fetch, api = API }) {
  if (!owner || !repo) throw new Error("owner and repo are required");
  const etags = new Map();   // url -> {etag, body}
  const rate = { limit: null, remaining: null, reset: null };   // from GitHub's X-RateLimit-* headers, last response
  async function call(path, accept = "application/vnd.github+json", { conditional = false } = {}) {
    const url = api + path;
    // Only headers GitHub's documented CORS preflight allows (Authorization, If-None-Match; Accept is
    // CORS-safelisted). No X-GitHub-Api-Version: the API's default version is used, so a browser on a
    // static host is never refused at the preflight.
    const headers = { Accept: accept };
    if (token) headers.Authorization = `Bearer ${token}`;
    const cached = conditional ? etags.get(url + "|" + accept) : null;
    if (cached) headers["If-None-Match"] = cached.etag;
    const res = await f(url, { headers, cache: "no-store" });
    const hdr = k => (res.headers && res.headers.get(k)) ?? null;
    if (hdr("X-RateLimit-Remaining") != null) {
      rate.limit = Number(hdr("X-RateLimit-Limit"));
      rate.remaining = Number(hdr("X-RateLimit-Remaining"));
      rate.reset = hdr("X-RateLimit-Reset") ? new Date(Number(hdr("X-RateLimit-Reset")) * 1000).toISOString() : null;
    }
    // A rate limit is a 403 or 429 with no requests left, or with Retry-After. It is not a refused sign-in.
    if ((res.status === 403 || res.status === 429) && (hdr("X-RateLimit-Remaining") === "0" || hdr("Retry-After") != null)) {
      const after = hdr("Retry-After");
      const resetAt = after != null ? new Date(Date.now() + Number(after) * 1000).toISOString() : rate.reset;
      throw Object.assign(new Error("GitHub rate limit reached"), { status: 429, rateLimited: true, resetAt });
    }
    if (res.status === 304 && cached) return { body: cached.body, changed: false };
    if (res.status === 401 || res.status === 403 || res.status === 404) {
      const e = new Error(res.status === 404 ? "not found, or no access with this sign-in" : "not allowed with this sign-in");
      e.status = res.status;
      throw e;
    }
    if (!res.ok) throw Object.assign(new Error(`GitHub answered ${res.status}`), { status: res.status });
    const body = accept.includes("json") && !accept.includes("raw") ? await res.json() : await res.text();
    const etag = res.headers.get("ETag");
    if (conditional && etag) etags.set(url + "|" + accept, { etag, body });
    return { body, changed: true };
  }
  const enc = p => p.split("/").map(encodeURIComponent).join("/");
  return {
    mode: "github", owner, repo, ref, rate,
    async head() {
      const { body, changed } = await call(`/repos/${owner}/${repo}/commits/${encodeURIComponent(ref)}`,
        "application/vnd.github.sha", { conditional: true });
      return { sha: String(body).trim(), changed };
    },
    async commitAt(iso) {
      const { body } = await call(`/repos/${owner}/${repo}/commits?sha=${encodeURIComponent(ref)}&until=${encodeURIComponent(iso)}&per_page=1`);
      if (!body.length) throw new Error(`no commit on ${ref} before ${iso}`);
      return { sha: body[0].sha, time: body[0].commit.committer.date };
    },
    async file(path, sha) {
      try {
        const { body } = await call(`/repos/${owner}/${repo}/contents/${enc(path)}?ref=${sha}`, "application/vnd.github.raw");
        return body;
      } catch (e) {
        if (e.status === 404) return null;
        throw e;
      }
    },
    async pulls() {
      // Page through every open pull request (GitHub returns at most 100 per page), up to MAX_PULL_PAGES.
      const all = [];
      let changed = false, truncated = false;
      for (let page = 1; ; page++) {
        const r = await call(`/repos/${owner}/${repo}/pulls?state=open&per_page=100&page=${page}`, undefined, { conditional: true });
        changed = changed || r.changed;
        all.push(...r.body);
        if (r.body.length < 100) break;
        if (page >= MAX_PULL_PAGES) { truncated = true; break; }
      }
      return { pulls: all.map(p => ({ number: p.number, title: p.title, url: p.html_url, author: p.user && p.user.login,
        draft: !!p.draft, head: p.head.sha, updated: p.updated_at })), changed, truncated };
    },
    async pullFiles(number) {
      const out = [];
      for (let page = 1; page <= 30; page++) {   // GitHub lists at most 3000 files
        const { body } = await call(`/repos/${owner}/${repo}/pulls/${number}/files?per_page=100&page=${page}`);
        out.push(...body.map(x => ({ path: x.filename, status: x.status })));
        if (body.length < 100) break;
      }
      return out;
    },
  };
}

/** Local mode: `cairnhold.py console` serves the clone at /repo/ and its state at /local.json. No pull requests. */
export function localSource({ base = "", fetch: f = globalThis.fetch } = {}) {
  let last = null;
  return {
    mode: "local", ref: "local",
    async head() {
      const res = await f(`${base}/local.json`, { cache: "no-store" });
      const s = await res.json();
      const changed = s.head !== last;
      last = s.head;
      return { sha: s.head, changed };
    },
    async commitAt() { throw new Error("time travel needs github mode"); },
    async file(path) {
      const res = await f(`${base}/repo/${path.split("/").map(encodeURIComponent).join("/")}`, { cache: "no-store" });
      return res.ok ? res.text() : null;
    },
    async pulls() { return { pulls: [], changed: false, truncated: false }; },
    async pullFiles() { return []; },
  };
}

// ---------- parsing (mirrors engine/cairnhold.py: parse_markdown_header, _table_rows, _first_heading) ----------

export function splitRow(line) {
  return line.trim().split(/(?<!\\)\|/).slice(1, -1).map(c => c.trim());
}

export function parseMarkdownHeader(text) {
  const fields = {};
  let inTable = false;
  for (const line of String(text).split(/\r?\n/)) {
    const s = line.trim();
    if (s.startsWith("|")) {
      const cells = splitRow(s);
      if (cells.length < 2) continue;
      if (!inTable) { inTable = true; continue; }
      if (/^[-: ]*$/.test(cells[0])) continue;
      const key = cells[0].replace(/^[*_ ]+|[*_ ]+$/g, "").trim();
      if (key && !(key in fields)) fields[key] = cells.slice(1).join("|").trim();
    } else if (inTable) break;
  }
  return fields;
}

export function tableRows(text, keyColumn) {
  const rows = [];
  let header = null;
  for (const line of String(text).split(/\r?\n/)) {
    const s = line.trim();
    if (!s.startsWith("|")) { header = null; continue; }
    const cells = splitRow(s);
    if (!header) { header = cells; continue; }
    if (cells.every(c => /^[-: ]*$/.test(c))) continue;
    if (header.includes(keyColumn) && cells.length === header.length) {
      rows.push(Object.fromEntries(header.map((h, i) => [h, cells[i]])));
    }
  }
  return rows;
}

export function firstHeading(text) {
  for (const line of String(text).split(/\r?\n/)) if (line.startsWith("# ")) return line.slice(2).trim();
  return null;
}

/** A YAML subset, enough to read a draft's fields the way the engine (PyYAML safe_load) does:
 *  block mappings and sequences (including "- key: value" items and sequences at the key's indent),
 *  literal and folded block scalars, flow [..] and {..}, quoted strings, numbers, booleans, null.
 *  Not supported: anchors, tags, multi-document files, multi-line plain or quoted scalars. A draft that
 *  needs those still shows once its pull request merges (the engine's full parse is in index.json). */
export function parseSimpleYaml(text) {
  const lines = String(text).replace(/\t/g, "  ").split(/\r?\n/);
  let i = 0;
  const ind = l => l.length - l.trimStart().length;
  const skip = () => { while (i < lines.length && (/^\s*(#.*)?$/.test(lines[i]) || /^(---|\.\.\.)\s*$/.test(lines[i]))) i++; };
  const isItem = t => t === "-" || t.startsWith("- ");
  const KEY = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s#'"\[\]{},][^:]*?)\s*:(?:\s+(.*)|\s*)$/;
  function block(min) {
    skip();
    if (i >= lines.length || ind(lines[i]) < min) return null;
    return isItem(lines[i].trimStart()) ? seq(ind(lines[i])) : map(ind(lines[i]));
  }
  function map(n) {
    const out = {};
    for (;;) {
      skip();
      if (i >= lines.length || ind(lines[i]) !== n || isItem(lines[i].trimStart())) break;
      const m = KEY.exec(lines[i].trimStart());
      i++;
      if (m) out[scalar(m[1])] = value(m[2], n, true);
    }
    return out;
  }
  function seq(n) {
    const out = [];
    for (;;) {
      skip();
      if (i >= lines.length || ind(lines[i]) !== n || !isItem(lines[i].trimStart())) break;
      const rest = lines[i].trimStart().slice(1).trimStart();
      if (KEY.test(rest) && !/^["'\[{]/.test(rest)) { lines[i] = " ".repeat(n + 2) + rest; out.push(map(n + 2)); }
      else { i++; out.push(value(rest, n, false)); }
    }
    return out;
  }
  function value(raw, n, inMap) {
    const v = stripComment(raw || "");
    if (v === "") {
      skip();
      if (inMap && i < lines.length && ind(lines[i]) === n && isItem(lines[i].trimStart())) return seq(n);
      return block(n + 1);
    }
    if (/^[|>][+-]?\d?$/.test(v)) {
      const body = [];
      while (i < lines.length && (lines[i].trim() === "" || ind(lines[i]) > n)) body.push(lines[i++].trim());
      while (body.length && body[body.length - 1] === "") body.pop();
      return body.join(v[0] === "|" ? "\n" : " ") + (v[1] === "-" ? "" : "\n");
    }
    return flow(v);
  }
  return block(0) ?? {};
}

function stripComment(v) {
  v = v.trim();
  if (v.startsWith('"') || v.startsWith("'")) {
    const q = v[0];
    for (let k = 1; k < v.length; k++) {
      if (q === '"' && v[k] === "\\") { k++; continue; }
      if (v[k] === q) { if (q === "'" && v[k + 1] === "'") { k++; continue; } return v.slice(0, k + 1); }
    }
    return v;
  }
  return v.replace(/\s+#.*$/, "").trim();
}

function splitFlow(inner) {
  const parts = [];
  let depth = 0, q = null, cur = "";
  for (let k = 0; k < inner.length; k++) {
    const c = inner[k];
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c;
    if (c === "[" || c === "{") depth++;
    if (c === "]" || c === "}") depth--;
    if (c === "," && depth === 0) { parts.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function flow(v) {
  if (v.startsWith("[") && v.endsWith("]")) return splitFlow(v.slice(1, -1)).map(flow);
  if (v.startsWith("{") && v.endsWith("}")) {
    return Object.fromEntries(splitFlow(v.slice(1, -1)).map(p => {
      const m = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^:]+?)\s*:\s*(.*)$/.exec(p);
      return m ? [scalar(m[1]), m[2] === "" ? null : flow(m[2])] : [scalar(p), null];
    }));
  }
  return scalar(v);
}

function scalar(v) {
  v = v.trim();
  if (v.startsWith("'") && v.endsWith("'") && v.length > 1) return v.slice(1, -1).replace(/''/g, "'");
  if (v.startsWith('"') && v.endsWith('"') && v.length > 1) { try { return JSON.parse(v); } catch { return v.slice(1, -1); } }
  if (/^[-+]?(0|[1-9][\d_]*)$/.test(v)) return Number(v.replace(/_/g, ""));
  if (/^[-+]?(\d[\d_]*)?\.\d+([eE][-+]?\d+)?$/.test(v)) return Number(v.replace(/_/g, ""));
  if (/^(true|yes|on)$/i.test(v)) return true;
  if (/^(false|no|off)$/i.test(v)) return false;
  if (/^(null|~)?$/i.test(v)) return null;
  // PyYAML reads an unquoted timestamp as a datetime; the engine then prints it with str().
  const ts = /^(\d{4}-\d{2}-\d{2})[Tt ](\d{2}:\d{2}:\d{2})(\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(v);
  if (ts) {
    const frac = ts[3] ? "." + ts[3].slice(1).padEnd(6, "0").slice(0, 6) : "";
    const tz = ts[4] ? (ts[4] === "Z" ? "+00:00" : ts[4].replace(/^([+-]\d{2})(\d{2})$/, "$1:$2")) : "";
    return `${ts[1]} ${ts[2]}${frac}${tz}`;
  }
  return v;
}

function fieldValue(data, name) {
  let cur = data;
  for (const part of String(name).split(".")) {
    if (cur === null || typeof cur !== "object" || !(part in cur)) return undefined;
    cur = cur[part];
  }
  return cur;
}

/** Python Path.glob semantics for the patterns policies use: * and ? stay within a segment, ** spans. */
export function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") { re += glob[i + 2] === "/" ? "(?:.*/)?" : ".*"; i += glob[i + 2] === "/" ? 2 : 1; }
    else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp("^" + re + "$");
}
export const matches = (path, globs) => (globs || []).some(g => globToRegExp(g).test(path));

const TEXT_MAX = 600;   // engine CONSOLE_TEXT_MAX
/** Mirrors engine _short: whitespace collapsed, long text cut, lists and maps capped at 50 entries. */
export function short(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === "boolean" || (typeof v === "number" && Number.isInteger(v))) return v;
  if (Array.isArray(v)) return v.slice(0, 50).map(short);
  if (typeof v === "object") return Object.fromEntries(Object.entries(v).slice(0, 50).map(([k, x]) => [k, short(x)]));
  const t = String(v).split(/\s+/).filter(Boolean).join(" ");
  return t.length <= TEXT_MAX ? t : t.slice(0, TEXT_MAX - 1) + "\u2026";
}

/** Records of one collection from one file's text, as the engine builds them (fields as text). */
export function recordsFromFile(col, path, text) {
  const fields = col.fields || {};
  const fmt = col.format || "markdown-table";
  const idPat = col.id_pattern ? new RegExp("^(?:" + col.id_pattern + ")$") : null;
  const sources = fmt === "table-rows" ? tableRows(text, fields.id || "ID")
    : fmt === "yaml" ? [parseSimpleYaml(text)] : [parseMarkdownHeader(text)];
  const out = [];
  sources.forEach((data, i) => {
    const get = name => !name ? undefined : name === "#" ? firstHeading(text)
      : fmt === "yaml" ? fieldValue(data, name) : data[name];
    let id = get(fields.id);
    id = id == null ? null : String(id).replace(/^[`* ]+|[`* ]+$/g, "");
    if (!id || (idPat && !idPat.test(id))) return;
    const rec = { collection: col.id, kind: col.kind || col.id, id, title: short(get(fields.title)) || id,
      status: short(get(fields.status)), date: short(get(fields.date)), group: col.group ?? null, path,
      fields: Object.fromEntries((col.extra || []).map(n => [n, get(n)]).filter(([, v]) => v != null).map(([n, v]) => [n, short(v)])) };
    if (fmt === "table-rows") rec.row = i + 1;
    if (col.labels && get(col.labels) != null) rec.labels = String(get(col.labels)).split(/[,;]/).map(x => x.trim().replace(/`/g, "")).filter(Boolean);
    out.push(rec);
  });
  return out;
}

// ---------- the snapshot ----------

/**
 * Load the workspace as of now (or as of `at`, an ISO time: time travel, github mode only).
 * Returns { mode, sha, at, index, queue, integrity, drafts, pulls, progress, builtFrom, problems }.
 * drafts: records added or changed by open pull requests, each with draft: true and pr: {number,...}.
 * progress: index.progress with a "review" stage added for units an open pull request touches.
 * builtFrom: the commit the engine built the views from (index.commit). The views commit that Actions
 *        pushes comes after it, so a difference is normal; compare index.built_at_seq to tell freshness.
 */
export async function loadSnapshot(source, { at = null, sha = null } = {}) {
  const problems = [];
  let when = null;
  if (at) ({ sha, time: when } = await source.commitAt(at));
  if (!sha) sha = (await source.head()).sha;
  const views = {};
  for (const v of VIEWS) {
    const text = await source.file(`views/${v}.json`, sha);
    if (text == null) { views[v] = null; problems.push(`views/${v}.json not found at ${sha.slice(0, 7)}`); continue; }
    try { views[v] = JSON.parse(text); } catch { views[v] = null; problems.push(`views/${v}.json is not valid JSON`); }
  }
  const index = views.index;
  let drafts = [], pulls = [], pullsTruncated = false;
  if (!at && index) ({ drafts, pulls, truncated: pullsTruncated } = await draftOverlay(source, index, sha, problems));
  return {
    mode: source.mode, sha, at: when, index, queue: views.queue, integrity: views.integrity, drafts, pulls, pullsTruncated,
    progress: index ? progressWithReview(index.progress || [], pulls) : [],
    builtFrom: index ? index.commit : null, problems,
  };
}

const fileCache = new Map();   // `${path}@${sha}` -> text (commits are immutable)
async function fileAt(source, path, sha) {
  const k = `${path}@${sha}`;
  if (!fileCache.has(k)) fileCache.set(k, await source.file(path, sha));
  return fileCache.get(k);
}
const pullFileCache = new Map();   // `${number}@${head}` -> files

export async function draftOverlay(source, index, mainSha, problems = []) {
  const { pulls, truncated = false } = await source.pulls();
  if (truncated) problems.push(`Only the first ${pulls.length} open pull requests were read: drafts from the others are not shown, so draft coverage is partial.`);
  const cols = (index.collections || []).filter(c => c.files && c.files.length);
  const mainIds = new Map((index.records || []).map(r => [r.collection + "\u0000" + r.id, r]));
  const drafts = [];
  for (const pr of pulls) {
    const key = `${pr.number}@${pr.head}`;
    if (!pullFileCache.has(key)) pullFileCache.set(key, await source.pullFiles(pr.number));
    pr.files = pullFileCache.get(key);
    for (const f of pr.files) {
      if (f.status === "removed") continue;
      for (const col of cols.filter(c => matches(f.path, c.files))) {
        const text = await fileAt(source, f.path, pr.head);
        if (text == null) continue;
        let recs;
        try { recs = recordsFromFile(col, f.path, text); } catch (e) { problems.push(`PR #${pr.number} ${f.path}: ${e.message}`); continue; }
        if (col.format === "table-rows") {   // only rows the pull request adds or changes
          const before = await fileAt(source, f.path, mainSha);
          const old = new Map(before == null ? [] : recordsFromFile(col, f.path, before).map(r => [r.id, JSON.stringify({ ...r, row: 0 })]));
          recs = recs.filter(r => old.get(r.id) !== JSON.stringify({ ...r, row: 0 }));
        }
        for (const r of recs) {
          drafts.push({ ...r, draft: true, change: mainIds.has(col.id + "\u0000" + r.id) ? "changed" : "new",
            pr: { number: pr.number, title: pr.title, url: pr.url, author: pr.author, draft: pr.draft } });
        }
      }
    }
  }
  return { drafts, pulls, truncated };
}

export function progressWithReview(groups, pulls) {
  return groups.map(g => {
    const units = (g.units || []).map(u => {
      if (u.stage === "approved" || !u.path) return u;
      const prs = pulls.filter(p => (p.files || []).some(f => f.status !== "removed" && globToRegExp(u.path).test(f.path)));
      return prs.length ? { ...u, stage: "review", prs: prs.map(p => p.number) } : u;
    });
    const counts = { approved: 0, review: 0, drafting: 0, planned: 0 };
    for (const u of units) counts[u.stage] = (counts[u.stage] || 0) + 1;
    return { ...g, units, counts };
  });
}

/** Records on main plus drafts, newest drafts marked; for search and lists. */
export function allRecords(snap, { drafts = true } = {}) {
  const base = (snap.index && snap.index.records) || [];
  return drafts ? base.concat(snap.drafts) : base.slice();
}

/** Links of a record (both directions), from index.links. */
export function linksOf(snap, id) {
  const links = (snap.index && snap.index.links) || [];
  return links.filter(l => l.from === id || l.to === id)
    .map(l => (l.from === id ? { dir: "out", other: l.to, via: l.via } : { dir: "in", other: l.from, via: l.via }));
}

/** Case- and accent-insensitive search over id, title, status, labels and fields. */
export function search(records, q) {
  const norm = s => String(s ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const terms = norm(q).split(/\s+/).filter(Boolean);
  if (!terms.length) return records;
  return records.filter(r => {
    const hay = norm([r.id, r.title, r.status, r.date, r.kind, ...(r.labels || []), JSON.stringify(r.fields || {})].join(" "));
    return terms.every(t => hay.includes(t));
  });
}

/** Poll for changes. Calls onUpdate(snapshot) at start and whenever main's head or the open PRs change. */
export function startLive(source, onUpdate, { intervalMs = 60000, onError = () => {} } = {}) {
  // lastSha and loadedAt change only after a snapshot has loaded. A failed load leaves `loaded` false, so the
  // next check loads again even if GitHub then answers "not modified" for the commit and the pull requests.
  let stopped = false, timer = null, lastSha = null, loaded = false, loadedAt = null;
  async function tick() {
    if (stopped) return;
    try {
      const { sha } = await source.head();
      const { changed: prsChanged } = await source.pulls();
      const checkedAt = new Date().toISOString();
      if (!loaded || sha !== lastSha || prsChanged) {
        loaded = false;
        const snap = await loadSnapshot(source, { sha });
        lastSha = sha; loaded = true; loadedAt = checkedAt;
        onUpdate(snap, { checkedAt, loadedAt });
      } else onUpdate(null, { checkedAt, loadedAt });
    } catch (e) { e.loadedAt = loadedAt; onError(e); }
    if (!stopped) timer = setTimeout(tick, intervalMs);
  }
  tick();
  return () => { stopped = true; if (timer) clearTimeout(timer); };
}
