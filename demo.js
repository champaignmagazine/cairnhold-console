// Demo mode: a made-up workspace served with the page itself, read through the real data layer.
// All names, events and decisions in demo/ are invented. demo/main/views/*.json were built by the
// Cairnhold engine from a sample workspace; demo/pulls/ holds the files of two sample open pull requests.
// No token, and no request leaves this site.

export function demoSource({ base = './demo/', fetch: f = globalThis.fetch } = {}) {
  let listing = null;
  const enc = p => p.split('/').map(encodeURIComponent).join('/');
  async function get(path) {
    const res = await f(base + enc(path), { cache: 'no-store' });
    return res.ok ? res.text() : null;
  }
  async function pullList() {
    if (!listing) listing = JSON.parse(await get('pulls.json'));
    return listing;
  }
  return {
    mode: 'demo', owner: 'demo', repo: 'demo-almanac', ref: 'main',
    async head() { return { sha: 'demo-main', changed: false }; },
    async commitAt() { throw new Error('time travel is not available in the demo'); },
    async file(path, sha) {
      const pr = /^demo-pr-(\d+)$/.exec(sha || '');
      return get(pr ? `pulls/${pr[1]}/${path}` : `main/${path}`);
    },
    async pulls() {
      const pulls = (await pullList()).map(p => ({ number: p.number, title: p.title, url: p.html_url, author: p.user.login,
        draft: !!p.draft, head: p.head.sha, updated: p.updated_at }));
      return { pulls, changed: false, truncated: false };
    },
    async pullFiles(number) {
      const pr = (await pullList()).find(p => p.number === number);
      return (pr?.files || []).map(x => ({ path: x.filename, status: x.status }));
    },
  };
}
