// dev-follow.test.mjs — dev.postmark.town follows the open train only (POS-1396).
//
// LAW (postmark-internal docs/SHIPPING.md § 2.6, Darko, 2026-11-23): "The frozen release runs on
// UAT, and dev stays flexible ... Dev keeps following the open train."
// The issue's done line (POS-1396, 2026-12-13): "a push to the frozen site train leaves
// dev.postmark.town alone and its run says why; a push to the open train still deploys dev".
//
// What these read: the pure decision (tools/dev-follow.mjs), its CLI as the workflow runs it (a
// real `git ls-remote --heads`-shaped file, $GITHUB_OUTPUT in a temp dir), deploy.yml's two
// concurrency locks (their expressions lifted out and run), and deploy.yml's text for the wiring no behavioural
// test here reaches (labelled as pins). Nothing reaches GitHub or the
// box. The train names are invented shapes, not a read of origin.

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { decideDevFollow, isOpenTrain, newestTrain, parseHeads, parseTrain } from "../tools/dev-follow.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "tools", "dev-follow.mjs");
const WORKFLOW = readFileSync(join(ROOT, ".github", "workflows", "deploy.yml"), "utf8").replace(/\r\n/g, "\n");

// The shape origin has between a freeze and its ship: the frozen release, the open train two weeks
// ahead of it, a gap where no train was cut, older trains, and trains not named for a week.
const TRAINS = [
  "train/2026-w35", "train/2026-w35b", "train/2026-w49", "train/2026-w50", "train/2026-w52", "train/2026-w53",
  "train/birthday-dev", "train/pos653-pot-preview", "train/site-lift", "train/site-reprojected",
];
const SKIP_LINE = (open, branch) => `dev follows the open train only: ${open} is open, this push was ${branch}`;

// ── the open train (the office's rule: postmark-office .github/scripts/dev-follow-lib.mjs) ──────
test("the open train is the newest week's train: week by number, year first, a suffix after its bare week", () => {
  assert.equal(newestTrain(TRAINS), "train/2026-w53");
  assert.equal(newestTrain(["train/2026-w9", "train/2026-w10"]), "train/2026-w10", "numbers, not strings: w10 is after w9");
  assert.equal(newestTrain(["train/2026-w53", "train/2027-w1"]), "train/2027-w1", "the year comes first");
  assert.equal(newestTrain(["train/2026-w35", "train/2026-w35b"]), "train/2026-w35b", "a suffix follows its bare week");
  assert.equal(newestTrain(["train/2026-w35c", "train/2026-w35b"]), "train/2026-w35c", "and suffixes order among themselves");
  assert.equal(newestTrain(["main", "train/site-lift", "release/2026-w53", "hotfix/x"]), null, "only names like a week's train count");
  assert.equal(newestTrain([]), null);
});

test("a branch not named like a week's train is never a train, however it sorts", () => {
  for (const name of ["train/birthday-dev", "train/pos653-pot-preview", "train/site-lift", "train/site-reprojected", "train/2026-w53/x", "train/2026-w153", "train/26-w53"]) {
    assert.equal(parseTrain(name), null, name);
  }
  // { …, form } since POS-1574 (until 2026-12-22 this asserted { year, week, suffix }): form names which of the two
  assert.deepEqual(parseTrain("train/2026-w53"), { year: 2026, week: 53, suffix: "", form: "iso" });
  assert.equal(isOpenTrain("train/2026-w53", TRAINS), true);
  assert.equal(isOpenTrain("train/2026-w52", TRAINS), false);
});

// POS-1574 (Darko, 2026-12-22): "Switch now, as ruled: `train/y1-w31`, with every tool reading both forms."
test("both forms: the open train is the town-age one, numerically within a form, never by text (POS-1574)", () => {
  const live = ["train/2026-w53", "train/2026-w54", "train/y1-w31", "train/site-lift"];
  assert.equal(newestTrain(live), "train/y1-w31");
  assert.equal(newestTrain([...live].reverse()), "train/y1-w31", "order of the listing does not matter");
  assert.equal(newestTrain(["train/y1-w31", "train/y1-w9", "train/2027-w5"]), "train/y1-w31", "w31 after w9, and any town name after any ISO year");
  assert.equal(newestTrain(["train/y1-w52", "train/y2-w1"]), "train/y2-w1", "the town's year comes first");
  assert.equal(newestTrain(["train/y1-w31", "train/y1-w31b"]), "train/y1-w31b", "a dev letter follows its bare week, in the new form too");
  assert.equal(newestTrain(["train/2026-w54", "train/y0-w31", "train/y1-w100", "train/y1-w31.2", "refs/heads/train/y1-w31"]), "train/2026-w54", "not train names: y0, a three-digit week, a .k, a full ref");
  assert.deepEqual(parseTrain("train/y1-w31"), { year: 1, week: 31, suffix: "", form: "town" });
  assert.equal(decideDevFollow({ branch: "train/y1-w31", trains: live }).dev, true);
  const frozen = decideDevFollow({ branch: "train/2026-w54", trains: live });
  assert.equal(frozen.dev, false, "the frozen w54: dev does not follow it once y1-w31 exists");
  assert.equal(frozen.reason, SKIP_LINE("train/y1-w31", "train/2026-w54"));
});

// ── the decision ────────────────────────────────────────────────────────────
test("a push to the open train deploys dev", () => {
  const d = decideDevFollow({ branch: "train/2026-w53", trains: TRAINS });
  assert.equal(d.dev, true);
  assert.equal(d.open, "train/2026-w53");
  assert.equal(decideDevFollow({ branch: "refs/heads/train/2026-w53", trains: TRAINS }).dev, true, "a full ref names the same branch");
  assert.equal(decideDevFollow({ branch: "train/2026-w53", trains: ["train/2026-w53"] }).dev, true, "a lone train is the open one");
});

test("a push to the frozen release's train leaves dev alone, and says why in one line", () => {
  // LAW § 2.6: "Dev keeps following the open train."
  const d = decideDevFollow({ branch: "train/2026-w52", trains: TRAINS });
  assert.equal(d.dev, false, "the frozen release runs on UAT, not dev");
  assert.equal(d.reason, SKIP_LINE("train/2026-w53", "train/2026-w52"));
  assert.equal(decideDevFollow({ branch: "train/2026-w49", trains: TRAINS }).dev, false, "an older train too");
});

test("a push to a train not named for a week leaves dev alone", () => {
  for (const branch of ["train/birthday-dev", "train/pos653-pot-preview", "train/site-lift", "train/site-reprojected"]) {
    const d = decideDevFollow({ branch, trains: TRAINS });
    assert.equal(d.dev, false, branch);
    assert.equal(d.reason, SKIP_LINE("train/2026-w53", branch));
  }
});

test("with no week's train on origin, nothing is open and dev is left alone", () => {
  const d = decideDevFollow({ branch: "train/site-lift", trains: ["train/site-lift", "train/birthday-dev"] });
  assert.equal(d.dev, false);
  assert.equal(d.open, null);
  assert.equal(d.reason, "dev follows the open train only: no train/<year>-w<week> branch is on origin, this push was train/site-lift");
});

test("the decision reads origin's trains as they are now: once a newer train is cut, the old open train is frozen", () => {
  assert.equal(decideDevFollow({ branch: "train/2026-w53", trains: [...TRAINS, "train/2026-w54"] }).dev, false);
});

// ── reading git ls-remote ───────────────────────────────────────────────────
const sha = (n) => String(n).padStart(40, "a");
const heads = (names, eol = "\n") => names.map((n, i) => `${sha(i)}\trefs/heads/${n}`).join(eol) + eol;

test("parseHeads reads ls-remote's lines, LF or CRLF, and nothing else", () => {
  assert.deepEqual(parseHeads(heads(TRAINS)), TRAINS);
  assert.deepEqual(parseHeads(heads(TRAINS, "\r\n")), TRAINS, "CRLF");
  assert.deepEqual(parseHeads(`warning: something\n${sha(1)}\trefs/tags/release/2026-w52\nnot a line\n`), [], "no tags, no prose");
  assert.deepEqual(parseHeads(""), []);
});

// ── the CLI, as deploy.yml runs it ──────────────────────────────────────────
function runCli(args, { headsText = null, actions = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "dev-follow-"));
  try {
    const headsPath = join(dir, "train-heads.txt");
    if (headsText !== null) writeFileSync(headsPath, headsText);
    const out = join(dir, "output");
    const summary = join(dir, "summary");
    writeFileSync(out, "");
    writeFileSync(summary, "");
    const env = { ...process.env, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: summary, GITHUB_ACTIONS: actions ? "true" : "" };
    const r = spawnSync(process.execPath, [CLI, ...args.map((a) => (a === "<heads>" ? headsPath : a))], { env, encoding: "utf8" });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr, output: readFileSync(out, "utf8"), summary: readFileSync(summary, "utf8") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("CLI: a push to the open train writes dev=true", () => {
  const r = runCli(["--branch", "train/2026-w53", "--heads", "<heads>"], { headsText: heads(TRAINS) });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.output, /^dev=true$/m);
  assert.match(r.output, /^open=train\/2026-w53$/m);
  assert.doesNotMatch(r.stdout, /::notice/, "no notice when dev deploys");
});

test("CLI, both forms on origin: a push to train/y1-w31 writes dev=true, and one to train/2026-w54 dev=false (POS-1574)", () => {
  const live = [...TRAINS, "train/2026-w54", "train/y1-w31"];
  const open = runCli(["--branch", "train/y1-w31", "--heads", "<heads>"], { headsText: heads(live) });
  assert.equal(open.status, 0, open.stderr);
  assert.match(open.output, /^dev=true$/m);
  assert.match(open.output, /^open=train\/y1-w31$/m);
  const frozen = runCli(["--branch", "train/2026-w54", "--heads", "<heads>"], { headsText: heads(live) });
  assert.match(frozen.output, /^dev=false$/m);
  assert.match(frozen.output, /^open=train\/y1-w31$/m);
});

test("CLI: a push to the frozen train writes dev=false, and the log, the notice and the summary say why", () => {
  const r = runCli(["--branch", "train/2026-w52", "--heads", "<heads>"], { headsText: heads(TRAINS, "\r\n") });
  const line = SKIP_LINE("train/2026-w53", "train/2026-w52");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.output, /^dev=false$/m);
  assert.ok(r.output.includes(`reason=${line}\n`), r.output);
  assert.ok(r.stdout.split("\n").includes(line), r.stdout);
  assert.ok(r.stdout.includes(`::notice title=Dev not deployed::${line}`), r.stdout);
  assert.ok(r.summary.includes(line), r.summary);
});

test("CLI: a heads file that lists nothing, or can't be read, fails and writes no dev=", () => {
  const empty = runCli(["--branch", "train/2026-w53", "--heads", "<heads>"], { headsText: "" });
  assert.equal(empty.status, 1, "an empty read is a failed read, never 'no open train'");
  assert.equal(empty.output, "");
  const missing = runCli(["--branch", "train/2026-w53", "--heads", "<heads>"]);
  assert.equal(missing.status, 1);
  assert.equal(missing.output, "");
  const usage = runCli(["--branch", "train/2026-w53"]);
  assert.equal(usage.status, 2);
  assert.equal(usage.output, "");
});

// ── deploy.yml's wiring (TEXT PINS: no test here runs Actions; these hold the lines that call the
// decision and obey it, and CI's first push to each train is the behavioural check) ──────────────
const job = (name) => {
  const start = WORKFLOW.indexOf(`\n  ${name}:\n`);
  assert.ok(start >= 0, `deploy.yml has a ${name} job`);
  const next = WORKFLOW.slice(start + 1).search(/\n  [a-z][\w-]*:\n/);
  const body = next < 0 ? WORKFLOW.slice(start) : WORKFLOW.slice(start, start + 1 + next);
  assert.ok(body.length > 50, `${name}'s slice is not empty`);
  return body;
};
const GATE = "(needs.open-train.result == 'skipped' || needs.open-train.outputs.dev == 'true')";

test("pin: the open-train job runs on train pushes, reads origin's trains, and asks the script", () => {
  const body = job("open-train");
  assert.ok(body.includes("if: github.event_name == 'push' && startsWith(github.ref, 'refs/heads/train/')"), "train pushes only");
  assert.ok(body.includes("dev: ${{ steps.decide.outputs.dev }}"), "the job hands on the decision");
  assert.ok(body.includes("git ls-remote --heads origin 'refs/heads/train/*' > \"$RUNNER_TEMP/train-heads.txt\""), "origin's trains, read now");
  assert.ok(body.includes("node tools/dev-follow.mjs --branch \"$BRANCH\" --heads \"$RUNNER_TEMP/train-heads.txt\""), "the script decides");
  assert.ok(body.includes("set -euo pipefail"), "a failed ls-remote fails the job");
});

// THE TWO LOCKS, LIFTED AND RUN: the workflow's own `concurrency:` (the run's lock) and the deploy
// job's (the dev webroot's writer lock) are sliced out of deploy.yml, and each `${{ }}` is evaluated
// as JavaScript for every event shape (GitHub's &&, || and string == read the same way for these
// operands). Only the identifiers below may appear, or the test refuses to guess. What GitHub does
// with the groups is GitHub's: "another job or workflow using the same concurrency group in the
// repository" waits; that a job skipped by its `if` takes no group is not in the docs, and is
// left to the first live frozen-train push during an open-train deploy.
const OLD_FILE_DEV_GROUP = "deploy-dev"; // the run-level dev group of deploy.yml before POS-1396, which train/2026-w52 keeps until it ships
const IDENTS = ["startsWith", "format", "github.ref", "github.event_name", "github.run_id", "inputs.channel", "true", "false"];

function evalValue(raw, ctx) {
  const m = /^(.*?)\$\{\{ (.*) \}\}(.*)$/.exec(raw);
  if (!m) return raw === "true" ? true : raw === "false" ? false : raw;
  const [, before, expr, after] = m;
  for (const id of new Set(expr.replace(/'[^']*'/g, "''").match(/[A-Za-z_][\w.]*/g))) {
    assert.ok(IDENTS.includes(id), `an identifier this test can't evaluate: ${id}`);
  }
  const startsWith = (s, p) => String(s ?? "").toLowerCase().startsWith(String(p).toLowerCase());
  const format = (f, ...a) => f.replace(/\{(\d+)\}/g, (_, i) => String(a[Number(i)] ?? ""));
  const v = new Function("github", "inputs", "startsWith", "format", `return (${expr.replace(/==/g, "===")});`)(
    { ref: ctx.ref, event_name: ctx.event, run_id: ctx.runId ?? 1 }, { channel: ctx.channel }, startsWith, format);
  return before === "" && after === "" ? v : `${before}${v}${after}`;
}

function lock(text, indent, ctx, where) {
  const block = new RegExp(`\\n${indent}concurrency:\\n${indent}  group: (.*)\\n${indent}  cancel-in-progress: (.*)\\n`).exec(text);
  assert.ok(block, `${where} has a concurrency block (group, then cancel-in-progress)`);
  return { group: evalValue(block[1], ctx), cancel: evalValue(block[2], ctx) };
}
const runLock = (ctx) => lock(WORKFLOW.slice(0, WORKFLOW.indexOf("\njobs:\n") + 1), "", ctx, "the workflow");
const writerLock = (ctx) => lock(job("deploy"), "    ", ctx, "the deploy job");

const PUSH = (train) => ({ ref: `refs/heads/train/${train}`, event: "push" });
const DISPATCH = (train, channel) => ({ ref: `refs/heads/train/${train}`, event: "workflow_dispatch", channel });
const DEV_RUNS = [PUSH("2026-w52"), PUSH("2026-w53"), PUSH("2026-w54"), PUSH("birthday-dev"), DISPATCH("2026-w52", "snapshot"), DISPATCH("2026-w53", "snapshot")];
const PROD_RUNS = [{ ref: "refs/heads/main", event: "push" }, { ref: "refs/tags/release/2026-w52", event: "push" }, DISPATCH("2026-w53", "release")];

test("concurrency, the run's lock: a push to one train never cancels another train's run, and prod is unchanged", () => {
  const w52 = runLock(PUSH("2026-w52"));
  const w53 = runLock(PUSH("2026-w53"));
  assert.notEqual(w52.group, w53.group, "a frozen-train push must not cancel the open train's running deploy");
  assert.equal(w53.group, "deploy-dev-refs/heads/train/2026-w53");
  assert.equal(runLock(PUSH("2026-w53")).group, w53.group, "a newer push to the same train still supersedes the older (waiting) run");
  assert.equal(runLock(DISPATCH("2026-w52", "snapshot")).group, "deploy-dev-dispatch-refs/heads/train/2026-w52");
  for (const ctx of DEV_RUNS) assert.equal(runLock(ctx).cancel, false, `a dev run waits rather than cancelling a running one: ${JSON.stringify(ctx)}`);
  for (const ctx of PROD_RUNS) assert.deepEqual(runLock(ctx), { group: "deploy-prod", cancel: true }, `prod unchanged: ${JSON.stringify(ctx)}`);
});

test("concurrency, the writer's lock: every dev deploy takes deploy-dev, the old file's lock, and never cancels a running one", () => {
  for (const ctx of DEV_RUNS) {
    const w = writerLock(ctx);
    assert.equal(w.group, OLD_FILE_DEV_GROUP, `one writer for dev's webroot, shared with train/2026-w52's old runs: ${JSON.stringify(ctx)}`);
    assert.equal(w.cancel, false, "a running rsync is never cut off mid-copy");
  }
  for (const ctx of PROD_RUNS) {
    const a = writerLock({ ...ctx, runId: 101 }).group;
    const b = writerLock({ ...ctx, runId: 102 }).group;
    assert.notEqual(a, OLD_FILE_DEV_GROUP, "prod's deploy never waits on dev's writer");
    assert.notEqual(a, b, "prod's writer group is its run's own, so prod waits on nothing new");
  }
});

test("concurrency: no run waits on itself (its own group is never its deploy job's), and no run's own group is deploy-dev", () => {
  for (const ctx of [...DEV_RUNS, ...PROD_RUNS]) {
    const run = runLock(ctx).group;
    assert.notEqual(run, writerLock(ctx).group, `the run's group and its deploy job's differ: ${JSON.stringify(ctx)}`);
    assert.notEqual(run, OLD_FILE_DEV_GROUP, `a new-file run never holds the writer lock for its whole run: ${JSON.stringify(ctx)}`);
  }
});

test("pin: town-seam and deploy both need open-train and run only on its yes (or when it was skipped)", () => {
  for (const name of ["town-seam", "deploy"]) {
    const body = job(name);
    assert.match(body, /\n    needs: \[[^\]]*\bopen-train\b[^\]]*\]\n/, `${name} needs open-train`);
    const ifLine = body.split("\n").find((l) => l.startsWith("    if: "));
    assert.ok(ifLine, `${name} has a job-level if`);
    assert.ok(ifLine.includes(GATE), `${name}'s if obeys open-train: ${ifLine}`);
    assert.ok(ifLine.includes("!cancelled()"), `${name} still runs when open-train was skipped`);
  }
});
