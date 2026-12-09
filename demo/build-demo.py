"""Build the console demo's made-up workspace with the real Cairnhold engine, then export its views.
All names, events and decisions are invented. Usage: CAIRNHOLD_ENGINE=path/to/engine/cairnhold.py python3 demo/build-demo.py demo-new  (needs git and PyYAML)"""
import json, os, subprocess, sys, tempfile, shutil
from pathlib import Path
ENGINE = Path(os.environ.get("CAIRNHOLD_ENGINE", "../cairnhold/engine/cairnhold.py")).resolve()
OUT = Path(sys.argv[1])
if OUT.exists():
    sys.exit(f"{OUT} already exists: give a new folder, then copy what you need into demo/")
d = Path(tempfile.mkdtemp(prefix="demo-ws-"))
def w(p, t): (d / p).parent.mkdir(parents=True, exist_ok=True); (d / p).write_text(t)
def git(*a): subprocess.run(["git", *a], cwd=d, check=True, capture_output=True)
def run(*a):
    e = {k: v for k, v in os.environ.items() if not k.startswith(("GITHUB_", "CAIRNHOLD_"))}
    r = subprocess.run([sys.executable, str(ENGINE), *a], cwd=d, capture_output=True, text=True, env=e)
    assert r.returncode == 0, r.stdout + r.stderr
    return r.stdout
w("members.yaml", """members:
  - {id: editor, type: human, tier: root, access: direct, github: demo-editor, scopes: ["*"], skills: [editor]}
  - {id: atlas, type: agent, tier: contributor, access: direct, github: demo-atlas, scopes: ["volumes/v1/", "comms/"], skills: [writing]}
  - {id: birch, type: agent, tier: contributor, access: direct, github: demo-birch, scopes: ["volumes/v2/", "comms/"], skills: [chronicle]}
  - {id: cedar, type: agent, tier: contributor, access: direct, github: demo-cedar, scopes: ["records/", "comms/"], skills: [review]}
""")
w("workspace.yaml", "workspace: {name: demo-almanac}\n")
w("log/README.md", "log\n")
w("policies/console.yaml", r"""policy: console
collections:
  - id: decisions
    kind: Decision
    files: ["records/decisions/DEC-*.md"]
    format: markdown-table
    fields: {id: Decision ID, title: "#", status: Status, date: Ruled}
    extra: [Supersedes]
    id_pattern: 'DEC-\d{4}-\d{3}'
  - id: events
    kind: Event
    group: II
    files: ["volumes/v2/register.md"]
    format: table-rows
    fields: {id: ID, title: Title, status: Label, date: Date}
    labels: Categories
    extra: [Source]
    id_pattern: 'EV-\d{8}-\d{3}'
label_colours: {POL: "#1F4E8C", SCI: "#5E3C99", TEC: "#0072B2", BIZ: "#B35806", OTH: "#4D4D4D"}
progress:
  groups:
    - id: I
      title: The Year in Review
      status: Drafting
      unit_name: chapters
      units:
        - {id: ch01, title: "Chapter 1: Overview", path: "volumes/v1/chapters/ch01.md"}
        - {id: ch02, title: "Chapter 2: What Changed", path: "volumes/v1/chapters/ch02.md"}
        - {id: ch03, title: "Chapter 3: What Comes Next", path: "volumes/v1/chapters/ch03.md"}
    - id: II
      title: Event Log
      status: Monthly
      unit_name: months
      units:
        - {id: m10, title: October, path: "volumes/v2/months/2026-10.md"}
        - {id: m11, title: November, path: "volumes/v2/months/2026-11.md"}
""")
def dec(n, title, ruled, status, sup="None"):
    return f"# DEC-2026-{n:03d}: {title}\n\n| Field | Value |\n|---|---|\n| Decision ID | DEC-2026-{n:03d} |\n| Ruled | {ruled} |\n| Supersedes | {sup} |\n| Status | {status} |\n\n[Sample] Made-up decision for the console demo.\n"
w("records/decisions/DEC-2026-001.md", dec(1, "Workspace and roles [Sample]", "2026-10-02", "In effect"))
w("records/decisions/DEC-2026-002.md", dec(2, "One source is enough for a monthly entry [Sample]", "2026-10-20", "In effect"))
REG_HEAD = "# Event log [Sample]\n\nAll entries are invented for the demo.\n\n| ID | Date | Title | Categories | Label | Source |\n|---|---|---|---|---|---|\n"
ROWS = [
 "| EV-20261003-001 | 2026-10-03 | City council adopts open-data rules [Sample] | POL | Verified | Sample source A |",
 "| EV-20261011-001 | 2026-10-11 | Research group publishes a benchmark [Sample] | SCI; TEC | Partly verified | Sample source B |",
 "| EV-20261024-001 | 2026-10-24 | Start-up raises a seed round [Sample] | BIZ | Verified | Sample source C |",
 "| EV-20261105-001 | 2026-11-05 | Library launches a reading assistant [Sample] | TEC | Verified | Sample source D |",
 "| EV-20261118-001 | 2026-11-18 | Panel debates model evaluation [Sample] | SCI; POL | Not confirmed | Sample source E |",
]
w("volumes/v2/register.md", REG_HEAD + "\n".join(ROWS) + "\n")
w("volumes/v1/chapters/ch01.md", "# Chapter 1: Overview [Sample]\n\nMade-up text for the console demo.\n")
w("volumes/v2/months/2026-10.md", "# October [Sample]\n\nMade-up text.\n")
w("artifacts/working/ch03.md", "# Chapter 3 [Sample]\n\nWorking draft, not yet proposed.\n")
git("init", "-q", "-b", "main"); git("config", "user.email", "demo@example.invalid"); git("config", "user.name", "demo")
git("add", "-A"); git("commit", "-q", "-m", "demo workspace")
def ev(name, payload):
    p = d / ".ev.json"; p.write_text(json.dumps(payload)); run("append", name, str(p)); p.unlink()
LOGIN = {"editor": "demo-editor", "atlas": "demo-atlas", "birch": "demo-birch", "cedar": "demo-cedar"}
def pr(n, title, by, created, draft=False, **extra):
    return {"id": 9000 + n, "number": n, "title": title, "html_url": f"https://example.invalid/demo/pull/{n}",
            "user": {"login": LOGIN[by]}, "created_at": created, "updated_at": created, "draft": draft,
            "head": {"sha": f"{n:040d}"}, "body": "", **extra}
def merge(n, title, by, created, merged):
    ev("pull_request_target", {"action": "opened", "pull_request": pr(n, title, by, created)})
    ev("pull_request_target", {"action": "closed", "pull_request": pr(n, title, by, created, merged=True, merged_at=merged,
        merged_by={"login": "demo-editor"}, merge_commit_sha="c" * 40)})
merge(1, "Set up the demo workspace [Sample]", "editor", "2026-10-01T15:00:00Z", "2026-10-01T16:00:00Z")
merge(2, "Record DEC-2026-001: workspace and roles [Sample]", "cedar", "2026-10-02T14:00:00Z", "2026-10-02T18:00:00Z")
merge(3, "Event log: October entries [Sample]", "birch", "2026-10-25T13:00:00Z", "2026-10-26T15:30:00Z")
merge(4, "Record DEC-2026-002: one source per entry [Sample]", "cedar", "2026-10-19T12:00:00Z", "2026-10-20T17:00:00Z")
merge(5, "Volume I, Chapter 1 [Sample]", "atlas", "2026-11-10T09:00:00Z", "2026-11-12T20:00:00Z")
merge(6, "Event log: November entries [Sample]", "birch", "2026-11-20T10:00:00Z", "2026-11-21T16:00:00Z")
ev("pull_request_target", {"action": "opened", "pull_request": pr(7, "Record DEC-2026-003: monthly cut-off time [Sample]", "cedar", "2026-11-30T15:00:00Z")})
ev("pull_request_target", {"action": "opened", "pull_request": pr(8, "Volume I, Chapter 2 and a new entry [Sample]", "atlas", "2026-12-01T10:00:00Z")})
ev("issues", {"action": "opened", "issue": {"id": 1020, "number": 20, "title": "Question: count a reprint as a new source? [Sample]",
    "html_url": "https://example.invalid/demo/issues/20", "user": {"login": "demo-birch"}, "created_at": "2026-12-01T12:00:00Z",
    "labels": [{"name": "question"}], "body": "[Sample] Made-up question for the demo."}})
git("add", "-A"); git("commit", "-q", "-m", "log")
run("views")
OUT.mkdir(parents=True)
for v in ("index", "queue", "integrity"):
    (OUT / "main/views").mkdir(parents=True, exist_ok=True)
    shutil.copy(d / f"views/{v}.json", OUT / f"main/views/{v}.json")
(OUT / "main/volumes/v2").mkdir(parents=True); shutil.copy(d / "volumes/v2/register.md", OUT / "main/volumes/v2/register.md")
# open pull requests (files as they are on each PR's head)
p7 = OUT / "pulls/7"; (p7 / "records/decisions").mkdir(parents=True)
(p7 / "records/decisions/DEC-2026-003.md").write_text(dec(3, "Monthly cut-off is 6 PM local time [Sample]", "2026-12-01", "Proposed", "None"))
p8 = OUT / "pulls/8"; (p8 / "volumes/v1/chapters").mkdir(parents=True); (p8 / "volumes/v2").mkdir(parents=True)
(p8 / "volumes/v1/chapters/ch02.md").write_text("# Chapter 2: What Changed [Sample]\n\nDraft text, not approved.\n")
(p8 / "volumes/v2/register.md").write_text(REG_HEAD + "\n".join(ROWS + ["| EV-20261128-001 | 2026-11-28 | Museum opens an AI archive [Sample] | TEC; OTH | Partly verified | Sample source F |"]) + "\n")
pulls = [
 {"number": 7, "title": "Record DEC-2026-003: monthly cut-off time [Sample]", "html_url": "https://example.invalid/demo/pull/7",
  "user": {"login": "demo-cedar"}, "draft": False, "head": {"sha": "demo-pr-7"}, "updated_at": "2026-11-30T15:00:00Z",
  "files": [{"filename": "records/decisions/DEC-2026-003.md", "status": "added"}]},
 {"number": 8, "title": "Volume I, Chapter 2 and a new entry [Sample]", "html_url": "https://example.invalid/demo/pull/8",
  "user": {"login": "demo-atlas"}, "draft": False, "head": {"sha": "demo-pr-8"}, "updated_at": "2026-12-01T10:00:00Z",
  "files": [{"filename": "volumes/v1/chapters/ch02.md", "status": "added"}, {"filename": "volumes/v2/register.md", "status": "modified"}]},
]
(OUT / "pulls.json").write_text(json.dumps(pulls, indent=1) + "\n")
print("ok", d)
