// fund-retired.test.mjs — a RETIRED pot on the site (POS-1305; CORE-307, the site's half in CORE-310).
//
// Darko, 18 December 2026: "stamps by default return on close, stamps that stay return on retire" (CORE-307/b); "retire happens
// at a close" (CORE-307/c). The town retires a pot by a row of the stamp ledger, never by its file's status (town STAMPS.md §
// Pots), so a retired pot's file can still say open. The site must not: it offers no address, no pay button and no stake form,
// and tells a giver, before they pay, that a gift earns no holo.
//
// CAN FAIL: read the status from the file again and § 1 goes red (an open row stands); drop isRetired from fundPages and § 2 goes
// red (the page is a 404); take the section off the page, or gate it on anything else, and § 3 goes red. Every pot is invented.

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { seamFromTown } from "../tools/extract-seam.mjs";
import { RETIRED_CLOSED_SAYS, RETIRED_GIFT_SAYS, fundPages, isFunded, isRetired, livePots, retiredSays, toPot } from "../src/lib/funding.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TOWN = [process.env.POSTMARK_TOWN, ...[".postmark-checkout", "../postmark", "../../postmark"].map((p) => resolve(ROOT, p))]
  .filter(Boolean).find((p) => existsSync(join(p, "tools", "stamp-mint.mjs")));
const mint = TOWN ? await import(pathToFileURL(join(TOWN, "tools", "stamp-mint.mjs")).href) : null;
// § 1 runs the town's OWN fold, and faking it here would prove nothing. So on a town from before the retirement (CORE-306) § 1 holds
// the other half, that nothing changes there, and its title says which half ran. Set POSTMARK_TOWN to a town that has it for the whole.
const SKIP = mint ? false : "no town checkout";
const HAS = typeof mint?.foldRetiredPots === "function";

const FILE = (pot, over = {}) => ({ pot, subtype: "bounty", status: "open", title: `The ${pot}`, source: "An invented bill.", target_usd_per_epoch: 10,
  epoch_cadence: "monthly", beneficiary: "keeper", uncapped: false, close: "epoch", received_usd: 0, ...over });
const DIAL = { sigma: 0.5, rho: 0.5, rhoCeiling: 0.5, treasury: "the-town" };
const gone = (rows) => rows.filter((p) => p.pot === "gone");

if (!HAS) test("1 · THIS TOWN PREDATES THE RETIREMENT, so only the fallback is tested: the emitter reads its pots as not retired, open as their files say", { skip: SKIP }, () => {
  const lines = [mint.rulesLine("2026-06-12"), mint.giftLine({ date: "2026-09-01", handle: "ana", n: 20, slug: "a", by: "the-town" }),
    mint.potStakeLine({ date: "2026-12-05", handle: "ana", pot: "gone", n: 4, via: "api" }),
    mint.potReceiptLine({ date: "2026-12-06", pot: "gone", rail: "stripe", usd: 5, from: "dee", ref: "cs_gone" })];
  const { pots } = seamFromTown({ mint, entries: lines.map((canonical) => ({ canonical })), potFiles: [FILE("gone")], dial: DIAL, asOf: "2026-12-07" });
  assert.deepEqual(pots.map((p) => [p.pot, p.epoch, p.status, p.retired_at, p.received_usd, p.staked]), [["gone", "2026-12", "open", null, 5, 4]]);
  assert.equal(isRetired(toPot(pots[0])), false);
});

if (HAS) test("1 · the emitter reads the retirement from the ledger: a retired pot has no open row though its file says open, and a late gift still shows on a closed one", { skip: SKIP }, () => {
  const households = new Map(["ana", "dee"].map((h) => [h, { key: `k-${h}` }]));
  const dial = { ...DIAL, choicesFrom: "2027-01" };
  let lines = [mint.rulesLine("2026-06-12"),
    mint.giftLine({ date: "2026-09-01", handle: "ana", n: 20, slug: "a", by: "the-town" }), mint.giftLine({ date: "2026-09-01", handle: "dee", n: 20, slug: "d", by: "the-town" })];
  const entries = () => lines.map((canonical) => ({ canonical }));
  for (const pot of ["gone", "here"]) lines.push(
    mint.potStakeLine({ date: "2027-01-05", handle: "ana", pot, n: 4, via: "api", keep: "stay", lot: `lot-${pot}` }),
    mint.potReceiptLine({ date: "2027-01-06", pot, rail: "stripe", usd: 5, from: "dee", ref: `cs_${pot}` }));
  for (const [pot, retire] of [["gone", true], ["here", false]]) {
    const d = mint.deriveEpochClose({ entries: entries(), households, pot, potMeta: FILE(pot), epoch: "2027-01", date: "2027-02-01", dial, retire });
    assert.ok(d.ok, d.error);
    lines = [...lines, ...d.rows.map(mint.keepingLine)];
  }
  const read = (asOf, over = {}) => seamFromTown({ mint, entries: entries(), potFiles: [FILE("gone", over), FILE("here")], dial, asOf }).pots;
  const before = gone(read("2027-01-20"));
  assert.deepEqual(before.map((p) => [p.status, p.retired_at, "file_status" in p]), [["open", null, false]], "control: on a day before the retirement it is an open pot like any other");
  const rows = read("2027-02-02");
  assert.deepEqual(gone(rows).map((p) => [p.epoch, p.status, p.retired_at]), [["2027-01", "closed", "2027-01"]], "retired: only the months it closed, each naming the retirement");
  assert.deepEqual(rows.filter((p) => p.pot === "here").map((p) => [p.epoch, p.status, p.retired_at]), [["2027-01", "closed", null], ["2027-02", "open", null]], "control: the pot beside it closed the same day and is open for the next month");
  lines.push(mint.potReceiptLine({ date: "2027-02-03", pot: "gone", rail: "stripe", usd: 5, from: "dee", ref: "cs_late" }));
  const late = gone(read("2027-02-04")).find((p) => p.epoch === "2027-02");
  assert.equal(retiredSays(toPot(late)), RETIRED_GIFT_SAYS, "its file says open, and that gift was recorded");
  assert.deepEqual([late.status, late.received_usd, late.patrons.map((p) => p.patron), late.staked], ["closed", 5, ["dee"], 0], "a gift that came after is on the record, on a row that says closed");
  const shut = gone(read("2027-02-04", { status: "closed" }));
  assert.deepEqual(shut.map((p) => [p.epoch, p.retired_at]), [["2027-01", "2027-01"]], "and once the founder closes the file, its closed months still say it retired");
  assert.equal(retiredSays(toPot(shut[0])), RETIRED_CLOSED_SAYS, "and that it takes no more dollars");
});

const ROW = (over = {}) => ({ ...FILE("gone"), epoch: "2027-01", status: "closed", retired_at: "2027-01", received_usd: 5, staked: 0, stakers: [], patrons: [{ patron: "dee", usd: 5, holo: 2 }], ...over });

test("2 · a retired pot keeps its page, from its newest month, with the earlier ones as its past, and is no tab; a closed month that did not retire makes no page", () => {
  assert.equal(isRetired(toPot(ROW())), true);
  for (const [why, over] of [["not retired", { retired_at: null }], ["an emission from before the field", { retired_at: undefined }], ["a torn value", { retired_at: "yes" }], ["an open row", { status: "open" }]])
    assert.equal(isRetired(toPot(ROW(over))), false, why);
  assert.equal(toPot(ROW({ first_close: "2099-01-31" })).firstCloseLabel, null, "no close to come is named for it");
  assert.ok(toPot(ROW({ first_close: "2099-01-31", retired_at: null })).firstCloseLabel, "control");
  const filled = toPot(ROW({ closes_at_fill: true, received_usd: 10 }));
  assert.deepEqual([isFunded(filled), isRetired(filled)], [true, false], "a one-time pot that filled says funded");
  const pages = fundPages(livePots([ROW({ epoch: "2026-12" }), ROW(), { ...ROW(), pot: "here", status: "open", retired_at: null }]));
  const page = pages.find((p) => p.pot.pot === "gone");
  assert.equal(page.pot.epoch, "2027-01");
  assert.deepEqual(page.past.map((p) => p.epoch), ["2026-12"]);
  assert.deepEqual(page.tabs.map((t) => t.pot), ["here"], "a tab is an invitation, and it makes none");
  assert.deepEqual(fundPages(livePots([ROW({ retired_at: null })])), [], "control: a monthly pot that only closed a month gets no page, as before");
});

test("3 · the page tells a giver by what the pot's file says, and never calls a retired pot a draft", () => {
  for (const [file, says] of [["open", RETIRED_GIFT_SAYS], ["closed", RETIRED_CLOSED_SAYS], [undefined, RETIRED_CLOSED_SAYS]]) assert.equal(retiredSays(toPot(ROW({ file_status: file }))), says, `the file says ${file}`);
  assert.equal(RETIRED_CLOSED_SAYS, "This pot has retired and its stakes have gone home. It takes no more dollars. If you've just sent some, write to the Postmaster and say which other pot you'd like it in. If we don't hear from you in two weeks, we send it back.");
  const PAGE = readFileSync(join(ROOT, "town", "pages", "fund", "[pot].astro"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(RETIRED_GIFT_SAYS, "This pot has retired and its stakes have gone home. A gift that reaches it now can still be recorded, but it earns no thank-you stamps.", "the office's own sentences (its src/funding.mjs § retiredSays), word for word");
  assert.match(PAGE, /const retired = isRetired\(pot\);/);
  assert.match(PAGE, /\{retired && \(\n\s*<section [^>]*data-retired>[\s\S]*?<strong>\{retiredSays\(pot\)\}<\/strong>/);
  assert.match(PAGE, /\{!open && !funded && !retired && \(\n\s*<section class="f-draft" aria-label="This pot is not open">/, "the draft box is for a draft alone");
  assert.equal(PAGE.includes("its stakes have gone home"), false, "the page types no copy of the sentence");
});

test("4 · it asks for nothing and says nothing false, whatever its history: gifts in its last month, only earlier ones, or none at all", () => {
  const PAGE = readFileSync(join(ROOT, "town", "pages", "fund", "[pot].astro"), "utf8").replace(/\r\n/g, "\n");
  const lift = (name) => { const m = PAGE.match(new RegExp(`const ${name} = ([^;\\n]+);`)); assert.ok(m, name); return m[1]; };
  // the page's own readings, run over the page each history makes
  const read = new Function("pot", "past", "retired", "funded", `const target = ${lift("target")}; const roll = pot.patrons ?? [];
    return { target, uncapped: ${lift("uncapped")}, floorBar: ${lift("floorBar")}, gaveBefore: ${lift("gaveBefore")}, opens: ${PAGE.match(/<details class="f-fold" open=\{(.+?funded)\}>\n\s*<summary>\n\s*<span class="f-fold-sum">\{funded/)[1]} };`);
  const pageOf = (...rows) => { const [{ pot, past }] = fundPages(livePots(rows)); return read(pot, past, isRetired(pot), isFunded(pot)); };
  const empty = { patrons: [], received_usd: 0 }, last = { epoch: "2027-02", retired_at: "2027-02" }, before = { epoch: "2027-01", retired_at: "2027-02" };
  const nothingAsked = { target: null, uncapped: true, floorBar: false, opens: false };
  assert.deepEqual(pageOf(ROW({ ...before, ...empty }), ROW(last)), { ...nothingAsked, gaveBefore: false }, "gifts in its last month");
  assert.deepEqual(pageOf(ROW(before), ROW({ ...last, ...empty })), { ...nothingAsked, gaveBefore: true }, "only earlier ones: its last month is empty and its record is not");
  assert.deepEqual(pageOf(ROW({ ...before, ...empty }), ROW({ ...last, ...empty })), { ...nothingAsked, gaveBefore: false }, "none at all");
  assert.equal(pageOf(ROW({ ...last, close: "elastic", min_close_usd: 5, target_usd_per_epoch: null, uncapped: true })).floorBar, false, "no floor to reach");
  assert.deepEqual(pageOf(ROW({ ...empty, status: "open", retired_at: null })), { target: 10, uncapped: false, floorBar: false, gaveBefore: false, opens: true }, "control: an open pot still says what it asks, and opens an empty roll");
  // and the words each reading picks
  assert.match(PAGE, /\{roll\.length === 0 && retired \? \(\n[^\n]*\n\s*\{gaveBefore\n\s*\? <>Nothing arrived\{pot\.epochLabel && ` in \$\{pot\.epochLabel\}`\}\. Earlier months are below, under <a href="#past">Past months<\/a>\.<\/>\n\s*: <>This pot never received a gift\.<\/>\}/);
  const fine = PAGE.slice(PAGE.indexOf('id="fineprint"'), PAGE.indexOf('<footer class="f-foot'));
  assert.match(fine, /\{retired \? \(\n\s*<p><strong>How this pot ended\.<\/strong>[^\n]*\{retiredSays\(pot\)\}<\/p>\n\s*\) : \(<>\n\s*\{pot\.source && /, "the fine print says only how it ended: the pot's own words ask for stakes and gifts, so they are the other arm's");
});
