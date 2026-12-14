#!/usr/bin/env node
// dev-follow.mjs — dev.postmark.town follows the open train only (POS-1396).
//
// THE LAW (postmark-internal docs/SHIPPING.md § 2.6, Darko, 2026-11-23): "The frozen release
// runs on UAT, and dev stays flexible ... Dev keeps following the open train." Two trains are
// on origin from the Friday freeze until the frozen one ships: the open train, taking new work,
// and the frozen release, which is tested on UAT and takes fixes and take-mains. deploy.yml sent
// a push to ANY train/** branch to dev, so a fix or a take-main on the frozen train put the
// frozen release on dev until the open train's next push (POS-1396).
//
// THE OPEN TRAIN is the newest train/<year>-w<week>[suffix] among origin's branches: the next
// train opens from the frozen tip on the night of the freeze (SHIPPING § 2.1), so the frozen
// release's train is always an older one. This is the office's rule, parsed the same way
// (postmark-office .github/scripts/dev-follow-lib.mjs: parseTrain, newestTrain, isOpenTrain,
// POS-1256). A branch not named like a week's train (train/birthday-dev, train/site-lift) is
// never the open train, so a push to it skips dev too; a PR's own preview is pr-preview.yml's.
//
// WHAT RUNS IT: deploy.yml's open-train job, on a push to train/**. It reads origin's train
// heads (git ls-remote) into a file and asks this script; the town-seam and deploy jobs run
// only on its `dev=true`. A dispatched snapshot run is a person's deliberate act (SHIPPING
// § 2.6's fallback dispatches dev from the frozen release's train) and never asks.
//
//   node tools/dev-follow.mjs --branch <pushed branch> --heads <git ls-remote --heads output>
//
// Prints one line saying what dev does and why. Under Actions it also writes dev=true|false,
// open=<train> and reason=<line> to $GITHUB_OUTPUT, the line to $GITHUB_STEP_SUMMARY, and a
// notice annotation when dev is skipped.
// Exit 0 = decided (either way). Exit 1 = the heads could not be read, or listed no branch at
// all: a failed read never reads as "no open train", so the job goes red and nothing deploys.
// Exit 2 = usage.

import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TRAIN = /^train\/(\d{4})-w(\d{1,2})([a-z]?)$/;

/** { year, week, suffix } for a week's train name, or null for any other branch. */
export function parseTrain(name) {
  const m = TRAIN.exec(String(name ?? ""));
  return m ? { year: Number(m[1]), week: Number(m[2]), suffix: m[3] } : null;
}

const trainOrder = (a, b) => a.year - b.year || a.week - b.week || (a.suffix < b.suffix ? -1 : a.suffix > b.suffix ? 1 : 0);

/** The newest week's train among branch names, or null when none is named like one. */
export function newestTrain(names) {
  let best = null;
  let bestName = null;
  for (const name of names ?? []) {
    const t = parseTrain(name);
    if (t && (!best || trainOrder(t, best) > 0)) { best = t; bestName = name; }
  }
  return bestName;
}

export const isOpenTrain = (branch, names) => newestTrain(names) === branch;

const bare = (ref) => String(ref ?? "").replace(/^refs\/heads\//, "");

/** Branch names from `git ls-remote --heads` output ("<sha>\trefs/heads/<name>" per line). */
export function parseHeads(text) {
  const names = [];
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const m = /^[0-9a-f]{7,64}\s+refs\/heads\/(\S+)\s*$/.exec(line);
    if (m) names.push(m[1]);
  }
  return names;
}

/**
 * Whether a push to `branch` deploys dev, given origin's branch names.
 * @returns {{dev: boolean, open: string|null, reason: string}}
 */
export function decideDevFollow({ branch, trains }) {
  const pushed = bare(branch);
  const open = newestTrain(trains);
  if (open && pushed === open) return { dev: true, open, reason: `dev follows the open train: ${open} is open, and this push was to it` };
  const which = open ? `${open} is open` : "no train/<year>-w<week> branch is on origin";
  return { dev: false, open, reason: `dev follows the open train only: ${which}, this push was ${pushed}` };
}

function main(argv, env) {
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 && i + 1 < argv.length ? argv[i + 1] : null;
  };
  const branch = arg("--branch");
  const headsFile = arg("--heads");
  if (!branch || !headsFile) {
    console.error("usage: node tools/dev-follow.mjs --branch <pushed branch> --heads <git ls-remote --heads output file>");
    return 2;
  }
  let text;
  try {
    text = readFileSync(headsFile, "utf8");
  } catch (err) {
    console.error(`dev not deployed: the heads file ${headsFile} could not be read (${err.code ?? err.message})`);
    return 1;
  }
  const names = parseHeads(text);
  if (names.length === 0) {
    console.error(`dev not deployed: ${headsFile} lists no branch at all, so origin's trains were not read`);
    return 1;
  }
  const { dev, open, reason } = decideDevFollow({ branch, trains: names });
  console.log(reason);
  if (env.GITHUB_ACTIONS === "true" && !dev) console.log(`::notice title=Dev not deployed::${reason}`);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `dev=${dev}\nopen=${open ?? ""}\nreason=${reason}\n`);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `## Dev follows the open train\n\n${reason}\n`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2), process.env);
}
