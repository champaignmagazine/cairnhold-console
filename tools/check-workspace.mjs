#!/usr/bin/env node
// Check that a GitHub repository is ready for the Cairnhold Console, and that a token can read it.
// Usage:  node tools/check-workspace.mjs OWNER/REPOSITORY
//         It asks for the token without showing it. Or set GITHUB_TOKEN (or GH_TOKEN) beforehand from a
//         credential manager or a hidden prompt; see docs/DEPLOY.md, "Utilities".
// Needs Node 18 or later. No dependencies: it uses the console's own data layer (../data.js),
// so it reads exactly what the page reads. It only reads; it never writes to GitHub.
// The token is never a command-line argument. Do not type it into an inline assignment such as
// `GITHUB_TOKEN=... node ...` either: the shell saves that line in its history.
import readline from "node:readline";
import { githubSource, loadSnapshot, CONSOLE_DATA_VERSION } from "../data.js";

async function askHidden(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  process.stdout.write(question);
  rl._writeToOutput = () => {};   // do not echo what is typed
  const answer = await new Promise((resolve) => rl.question("", resolve));
  rl.close();
  process.stdout.write("\n");
  return answer.trim();
}

const full = process.argv[2] || "";
const [owner, repo] = full.split("/");
if (!owner || !repo || full.split("/").length !== 2) {
  console.error("Usage: node tools/check-workspace.mjs OWNER/REPOSITORY   (asks for a read-only token, or reads GITHUB_TOKEN)");
  process.exit(2);
}
let token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
if (!token && process.stdin.isTTY) token = await askHidden("Read-only GitHub token (not shown; Enter for none): ");

let failures = 0;
const ok = (msg) => console.log(`  ok    ${msg}`);
const warn = (msg) => console.log(`  warn  ${msg}`);
const fail = (msg) => { failures++; console.log(`  FAIL  ${msg}`); };

console.log(`Cairnhold Console readiness check for ${full} (data layer ${CONSOLE_DATA_VERSION})`);
if (!token) warn("no token given: only a public repository can be read");

const source = githubSource({ owner, repo, token });
let snap;
try {
  snap = await loadSnapshot(source);
  ok(`token can read main (commit ${snap.sha.slice(0, 7)})`);
} catch (e) {
  fail(`cannot read the repository: ${e.message}`);
  console.log("\nCheck the repository name, the token's access (Contents, Pull requests, Metadata: read-only),\nits expiry, and whether an organization owner still has to approve it.");
  process.exit(1);
}

for (const v of ["index", "queue", "integrity"]) {
  if (snap[v]) ok(`views/${v}.json present`);
  else fail(`views/${v}.json missing or unreadable: upgrade the workspace to Cairnhold v0.7.0 or later`);
}
for (const p of snap.problems) warn(p);

const ix = snap.index;
if (ix) {
  if (ix.schema !== 1) warn(`index.json schema ${ix.schema}: this console was written for schema 1`);
  ok(`log seq ${ix.built_at_seq}, newest record ${ix.as_of}, tool ${ix.tool_version || "unknown"}`);
  const cols = ix.collections || [];
  if (!cols.length) warn("no collections declared: add policies/console.yaml to show records");
  else ok(`collections: ${cols.map((c) => `${c.id} ${c.count}`).join(", ")}`);
  if (cols.length && !cols.some((c) => c.files)) {
    warn("collections carry no parse settings: drafts from open pull requests need Cairnhold v0.8.0 or later");
  }
  const groups = snap.progress || [];
  if (!groups.length) warn("no progress groups declared: volume cards will be empty");
  else ok(`progress groups: ${groups.map((g) => `${g.id} (${g.units.length} units)`).join(", ")}`);
  if ((ix.problems || []).length) warn(`engine reported ${ix.problems.length} problem(s), e.g. ${ix.problems[0]}`);
}
if (snap.integrity) {
  const it = snap.integrity;
  if (it.chain?.ok) ok("log chain verified"); else fail("log chain does NOT verify");
  if (!it.audit?.ran) warn("history audit did not run");
  else if (it.audit.ok) ok("history audit passed"); else fail("history audit reports findings");
  if (it.automation?.paused) warn(`automation paused: ${it.automation.reason || "no reason given"}`);
}
ok(`open pull requests readable: ${snap.pulls.length}, drafts found: ${snap.drafts.length}`);

console.log(failures ? `\n${failures} check(s) failed.` : "\nReady. Open the console with ?repo=" + full);
process.exit(failures ? 1 : 0);
