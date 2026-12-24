// record.test.mjs — The Record: the crossings from the world's own tags, the
// five repos, and the built pages.
//
//   node --test test/record.test.mjs
//
// The brief's falsifier for this part (the site, reprojected — part 5):
// "/records/crossings/ lists S81 with its counts".

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  REPOS, heldFrom, receiptText, isoWeek, townReleaseWeek, releaseLine, crossingRows,
} from "../src/lib/record.mjs";
import { fetchCrossings } from "../tools/lib/fetch-town-data.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = (f) => JSON.parse(readFileSync(join(ROOT, "src", "data", "postmark", f), "utf8"));
const DIST = join(ROOT, "dist-town");

// ── HELD, ONLY WHEN THE RECEIPT SAYS IT WITH A COUNT ─────────────────────────

test("heldFrom reads a stated count and nothing else", () => {
  assert.equal(heldFrom("Lint CLEAN. Nothing held."), 0);
  assert.equal(heldFrom("seven rows crossed; nothing held or quarantined."), 0);
  assert.equal(heldFrom("Two held for the founder."), 2);
  assert.equal(heldFrom("3 marks held at the docket"), 3);
  assert.equal(heldFrom("one mark was held"), 1);
  // a sentence about holding that names no count is not a count
  assert.equal(heldFrom("the Understory is held until the owner answers"), null);
  assert.equal(heldFrom("Vireo's mark newly held"), null);
  assert.equal(heldFrom(""), null);
  assert.equal(heldFrom(null), null);
});

test("receiptText drops only the title line the row already shows", () => {
  assert.equal(receiptText("Settlement S81\n\nBlessed by the Worldkeeper.\n\n\n\nNothing held.", 81), "Blessed by the Worldkeeper.\n\nNothing held.");
  assert.equal(receiptText("S80: seven rows crossed.", 80), "S80: seven rows crossed.");
});

test("isoWeek names the town's train weeks", () => {
  assert.equal(isoWeek("2026-09-25T06:00:24Z"), "2026-w39");
  assert.equal(isoWeek("2026-09-21T00:00:00Z"), "2026-w39");   // Monday
  assert.equal(isoWeek("2026-09-20T23:59:00Z"), "2026-w38");   // Sunday
  assert.equal(isoWeek("2026-01-01T00:00:00Z"), "2026-w01");
  assert.equal(isoWeek("nope"), null);
});

test("releaseLine reads the release notes' own title and week", () => {
  const b = [{ slug: "release-notes", body: "intro\n# Release notes — 2026-w39 · the Post Office sails\n\n## What" }];
  assert.deepEqual(releaseLine(b), { week: "2026-w39", title: "Release notes — 2026-w39 · the Post Office sails" });
  assert.equal(releaseLine([]), null);
  assert.equal(releaseLine([{ slug: "release-notes", body: "# Release notes, undated" }]), null);
});

// POS-1574 (Darko, 2026-12-22): "Switch now, as ruled: `train/y1-w31`, with every tool reading both forms."
test("both forms: the notes' week in the town's age, and the crossings that release was live for (POS-1574)", () => {
  const b = [{ slug: "release-notes", body: "# Release notes — y1-w31 · the first town-age week" }];
  assert.deepEqual(releaseLine(b), { week: "y1-w31", title: "Release notes — y1-w31 · the first town-age week" });
  assert.equal(releaseLine([{ slug: "release-notes", body: "# Release notes — y0-w31" }]), null, "y0 is before the town");
  // y1-w31 launches on Sunday 2027-01-10, the end of town week 31; it is live from the Monday to the Sunday after
  assert.equal(townReleaseWeek("2027-01-11T00:00:00Z"), "y1-w31");   // Monday
  assert.equal(townReleaseWeek("2027-01-17T12:00:00Z"), "y1-w31");   // Sunday after
  assert.equal(townReleaseWeek("2027-01-10T12:00:00Z"), "y1-w30");   // its launch Sunday still reads the week before, as isoWeek's does
  assert.equal(townReleaseWeek("2027-06-07T00:00:00Z"), "y1-w52");   // the town's year rolls after 52
  assert.equal(townReleaseWeek("nope"), null);
  const data = { crossings: [
    { n: 300, blessed_at: "2027-01-10T12:00:20Z", receipt: "S300." },
    { n: 301, blessed_at: "2027-01-11T00:00:20Z", receipt: "S301." },
    { n: 312, blessed_at: "2027-01-17T12:00:20Z", receipt: "S312." },
    { n: 313, blessed_at: "2027-01-18T00:00:20Z", receipt: "S313." },
  ] };
  const rows = crossingRows(data, { bulletin: b });
  assert.deepEqual(rows.map((r) => [r.n, r.notes]), [
    [313, null], [312, "Release notes — y1-w31 · the first town-age week"], [301, "Release notes — y1-w31 · the first town-age week"], [300, null],
  ]);
  // and an ISO title on the same crossings still reads by ISO week, as before
  const iso = crossingRows(data, { bulletin: [{ slug: "release-notes", body: "# Release notes — 2027-w02" }] });
  assert.deepEqual(iso.map((r) => [r.n, Boolean(r.notes)]), [[313, false], [312, true], [301, true], [300, false]]);
});

// ── THE ROWS ────────────────────────────────────────────────────────────────

test("crossingRows: newest first; window from the previous blessing; published and its net change", () => {
  const data = { crossings: [
    { n: 79, tag: "settlement/S79", sha: "3493e94aaaa", blessed_at: "2026-09-24T06:00:27Z", receipt: "S79: nothing held.", published_total: 416 },
    { n: 81, tag: "settlement/S81", sha: "6408352b2eeee", blessed_at: "2026-09-25T06:00:24Z", receipt: "Settlement S81\n\nThree published. Nothing held.", published_total: 423 },
    { n: 80, tag: "settlement/S80", sha: "63ba44cac", blessed_at: "2026-09-24T18:00:31Z", receipt: "S80: crossed.", published_total: 422 },
  ] };
  const bulletin = [{ slug: "release-notes", body: "# Release notes — 2026-w39 · the Post Office sails" }];
  const rows = crossingRows(data, { bulletin });
  assert.deepEqual(rows.map((r) => r.n), [81, 80, 79]);
  const s81 = rows[0];
  assert.equal(s81.windowFrom, "2026-09-24T18:00:31Z");
  assert.equal(s81.published, 423);
  assert.equal(s81.publishedNet, 1);
  assert.equal(s81.held, 0);
  assert.equal(s81.sha, "6408352b2");
  assert.equal(s81.receipt, "Three published. Nothing held.");
  assert.equal(s81.notes, "Release notes — 2026-w39 · the Post Office sails");
  assert.equal(rows[1].held, null, "S80's receipt states no held count");
  assert.equal(rows[2].windowFrom, null, "the oldest has no window start to read");
  assert.equal(rows[2].publishedNet, null);
  assert.equal(rows[2].notes, "Release notes — 2026-w39 · the Post Office sails");
});

test("on the committed snapshot: every settlement once, S81 among them with its counts", () => {
  const rows = crossingRows(DATA("crossings.json"));
  const ns = rows.map((r) => r.n);
  assert.equal(new Set(ns).size, ns.length, "a settlement is listed twice");
  assert.equal(ns[0], Math.max(...ns), "not newest first");
  const s81 = rows.find((r) => r.n === 81);
  assert.ok(s81, "S81 is not in the snapshot");
  assert.ok(Number.isInteger(s81.published), "S81 has no published count");
  assert.equal(s81.held, 0, "S81's receipt says 'Nothing held.'");
});

// ── THE INGEST ──────────────────────────────────────────────────────────────

test("fetchCrossings: tags → rows; the published count is reused for an unchanged tag and fetched for a new one", async () => {
  const US = "\u001f", RS = "\u001e";
  const out = [
    ["settlement/S2", "bbb", "2026-09-25T06:00:00Z", "2026-09-25T02:00:00-04:00", "Settlement S2\n\nNothing held."].join(US) + RS,
    ["settlement/S1", "aaa", "2026-09-24T18:00:00Z", "2026-09-24T14:00:00-04:00", "S1: first."].join(US) + RS,
    ["not-a-settlement", "ccc", "", "", ""].join(US) + RS,
  ].join("\n");
  const calls = [];
  const git = (args) => (args[0] === "for-each-ref" ? out : "");
  const fetchImpl = async (url) => {
    calls.push(url);
    return { ok: true, json: async () => ({ published: { a: {}, b: {}, c: {} } }) };
  };
  const previous = { crossings: [{ n: 1, sha: "aaa", published_total: 7 }] };
  const r = await fetchCrossings({ fetchImpl, git, previous });
  assert.deepEqual(r.crossings.map((c) => c.n), [2, 1]);
  assert.equal(r.crossings[1].published_total, 7, "an unchanged tag's count was not reused");
  assert.equal(r.crossings[0].published_total, 3);
  assert.equal(r.crossings[0].blessed_at, "2026-09-25T06:00:00Z");
  assert.equal(r.crossings[0].receipt, "Settlement S2\n\nNothing held.");
  // S2 is new, so it is read, and so is S1: S2's locked and retired are the
  // diff from S1 (POS-255). S1 keeps its count, but it has no lists yet, so
  // this one read also fills them (null: nothing precedes S1 to diff against).
  assert.deepEqual(calls, [
    "https://raw.githubusercontent.com/postmark-town/postmark-world/settlement/S1/WORLD/settlement-publications.json",
    "https://raw.githubusercontent.com/postmark-town/postmark-world/settlement/S2/WORLD/settlement-publications.json",
  ]);
  assert.equal(r.crossings[1].locked, null);
  assert.deepEqual(r.crossings[0].locked, [], "S2 published what S1 did: nothing locked");
  await assert.rejects(fetchCrossings({ fetchImpl, git: () => "" }), /no settlement tags/);
});

// ── THE REPOS ───────────────────────────────────────────────────────────────

test("five repos, all under postmark-town", () => {
  assert.deepEqual(REPOS.map((r) => r.key), ["postmark", "postmark-office", "postmark-site", "postmark-world", "postmark-blueprints"]);
  for (const r of REPOS) assert.equal(r.href, `https://github.com/postmark-town/${r.key}`);
});

// ── THE BUILT PAGES (skipped until built, as POS-177 rules) ──────────────────

const built = (...segs) => existsSync(join(DIST, ...segs, "index.html"));
const html = (...segs) => readFileSync(join(DIST, ...segs, "index.html"), "utf8");

// THE RECORD DISSOLVED (the Site Lift, POS-249, 2026-09-26). Its landing and
// its crossings page are gone; the settlements go into the replay (POS-255),
// and the repos page moved to the Docs. The built crossings page's S81 check
// retired with the page: crossingRows, which drew it, is still held above and
// is what POS-255 draws the replay's settlements from. What the built site
// owes now is that every old address FORWARDS, to the right place.

/** The forward a built old path makes: its target, read off the page. */
const forwardOf = (...segs) => /location\.replace\(/.test(html(...segs))
  ? /http-equiv="refresh" content="0;url=([^"]+)"/.exec(html(...segs))?.[1] ?? null
  : null;

test("the Record's old addresses forward: the landing and the crossings to the replay, the repos to the Docs",
  { skip: !built("records") }, () => {
  assert.equal(forwardOf("records"), "/replay/");
  assert.equal(forwardOf("records", "crossings"), "/replay/");
  assert.equal(forwardOf("records", "repos"), "/docs/repos/");
  assert.equal(forwardOf("works"), "/projects/");
  assert.equal(forwardOf("stamps"), "/docs/stamps/");
  assert.equal(forwardOf("numbers"), "/docs/numbers/");
});

test("the built repos page, at its Docs address: five", { skip: !built("docs", "repos") }, () => {
  const repos = html("docs", "repos");
  assert.deepEqual([...repos.matchAll(/<a\b[^>]*\bdata-repo="([^"]+)"/g)].map((m) => m[1]), REPOS.map((r) => r.key));
});

test("every old URL of the record still builds", { skip: !built("records") }, () => {
  for (const segs of [["mail"], ["stamps"], ["works"], ["numbers"], ["mail", "returned"], ["mail", "compose"], ["records", "crossings"], ["records", "repos"]]) {
    assert.ok(built(...segs), `/${segs.join("/")}/ stopped building`);
  }
});
