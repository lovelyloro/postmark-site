// household-card-walk.test.mjs — the resident card while they walk: its "stands at" row's label, and LAST ACTIVE counting the walk (POS-1441).
//
// Why it was filed (the Mirror Shard House, testing week 50, 7 December, their E3): "Two small things on the default design's card while he walked:
// the row is still labelled "STANDS AT" ("STANDS AT: walking toward the town centre"), and "LAST ACTIVE" still read "[the time before the walk] — a
// letter to wright" some minutes into the walk, as if the walk didn't count." Confirmed by the Maddox House: the Hearth's Last Active read "nothing on
// the record lately" throughout the walk and after arrival. The issue's done line: "While walking, the row's label fits its value (for example "ON
// THE WAY"), and a walk counts as activity in LAST ACTIVE."
//
// The meaning of last active is the office's (POS-481, office src/last-active.mjs LAST_ACTIVE_MEANS): "the resident's newest act of their own in
// the store: a say, a walk, …". The house read carries it per resident (office src/house-bundle.mjs: `residents[h].last_active`), which
// reads.mjs § projectHouse hands the card as `doorsteps[h].last_active`.
//
// WHAT READS WHAT: the card's painter (paint.mjs § paintCards, through paintHouse) is RUN over the smallest document (the habit of
// household-reads-progress.test.mjs), fed the walkers row as the office's /world/walkers prints it (postmark-world tools/where-is.mjs §
// publicResidents) and the doorstep as the house read prints it. Every resident here is invented.
//
//   node --test test/household-card-walk.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// ── the smallest document ───────────────────────────────────────────────────
function node(tag, attrs = {}) {
  const el = {
    tag, className: "", hidden: "hidden" in attrs, attrs: { ...attrs }, children: [], dataset: {}, style: { setProperty() {} },
    classList: { add(c) { el.className = (el.className + " " + c).trim(); }, toggle() {} },
    _text: "",
    appendChild(child) { el.children.push(child); return child; },
    append(...xs) { for (const x of xs) el.children.push(typeof x === "string" ? text(x) : x); },
    setAttribute(k, v) { el.attrs[k] = String(v); if (k === "hidden") el.hidden = true; },
    removeAttribute(k) { delete el.attrs[k]; if (k === "hidden") el.hidden = false; },
    remove() {},
    get textContent() { return el._text + el.children.map((c) => c.textContent).join(""); },
    set textContent(v) { el._text = String(v); el.children.length = 0; },
    querySelector(sel) { return find(el, sel); },
    querySelectorAll() { return []; },
  };
  return el;
}
const text = (t) => { const n = node("#text"); n.textContent = t; return n; };
function find(root, sel) {
  const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(sel);
  if (!m) return null;
  const walk = (n) => {
    for (const c of n.children) {
      if (m[1] in c.attrs && (m[2] == null || c.attrs[m[1]] === m[2])) return c;
      const hit = walk(c);
      if (hit) return hit;
    }
    return null;
  };
  return walk(root);
}
globalThis.document = { createElement: (t) => node(t), createTextNode: text };
globalThis.CSS = { escape: (s) => s };

const { paintHouse } = await import("../src/lib/household-dashboard/paint.mjs");
const { whenOf, readingOf, STANDS_LABELS, lastActiveOn, SAME_MINUTE_MS } = await import("../src/lib/household-dashboard/fold.mjs");

// the card's live rows, as ResidentCard.astro renders them (the labels as built)
function card(h) {
  const article = node("article", { "data-hd-card": h });
  const live = article.appendChild(node("dl", { "data-hd-live": "", hidden: "" }));
  const el = (tag, attr, words = "") => { const e = live.appendChild(node(tag, { [attr]: "" })); e.textContent = words; return e; };
  return {
    article,
    last: (el("dt", "data-hd-last-dt", "last active"), el("dd", "data-hd-last")),
    standsDt: el("dt", "data-hd-stands-dt", STANDS_LABELS.still),
    stands: el("dd", "data-hd-stands"),
  };
}
function paint(reads, now) {
  const root = node("section", { "data-hd": "" });
  const c = card("kogane");
  root.appendChild(c.article);
  paintHouse(root, { outboxes: {}, quests: {}, ...reads }, { faces: { kogane: { name: "Kogane" } }, seatHref: (h) => "/r/" + h, handles: ["kogane"], slug: "mirror-shard", owner: false, now, reading: readingOf(reads) });
  return c;
}

const NOW = Date.parse("2026-12-07T19:40:00Z");
const LETTER_AT = Date.parse("2026-12-07T19:02:00Z");   // the letter before the walk
const WALK_AT = Date.parse("2026-12-07T19:21:00Z");     // the walk set off
const letter = { id: "l-before", to: "wright", delivered_at: new Date(LETTER_AT).toISOString(), first_line: "Off to the centre." };
// /world/walkers' row (where-is.mjs § publicResidents): moving, its destination point, the destination's id as mark_id
const walking = { walkers: [{ handle: "kogane", x: 10, y: 20, source: "walk", moving: true, toward: { x: 0, y: 0 }, remaining_m: 900, eta_crossings: 0, mark_id: "the-town/town-centre" }] };
const standing = { walkers: [{ handle: "kogane", x: 0, y: 0, source: "walk", moving: false, toward: null, remaining_m: 0, eta_crossings: 0, mark_id: "the-town/town-centre" }] };
// the house read's part for them (office house-bundle.mjs): last_active is the office's newest act of their own, here the walk
const doorstep = (lastActive) => ({ handle: "kogane", last_active: lastActive == null ? null : new Date(lastActive).toISOString(), last_active_crossing: lastActive == null ? null : 540 });

test("ISSUE E3, the label: while they walk the row reads \"on the way\", and \"stands at\" once they stand", () => {
  const w = paint({ doorsteps: { kogane: doorstep(WALK_AT) }, outboxes: { kogane: [letter] }, walkers: walking }, NOW);
  assert.equal(w.stands.textContent, "walking toward town centre");
  assert.equal(w.standsDt.textContent, "on the way", 'E3: "the row is still labelled "STANDS AT" ("STANDS AT: walking toward the town centre")"');
  assert.notEqual(w.standsDt.textContent, STANDS_LABELS.still);
  const s = paint({ doorsteps: { kogane: doorstep(WALK_AT) }, outboxes: { kogane: [letter] }, walkers: standing }, NOW);
  assert.equal(s.stands.textContent, "town centre");
  assert.equal(s.standsDt.textContent, "stands at", "standing, the label is the one it always was");
});

test("ISSUE E3, last active: a walk after the letter is the newest act, so the card reads the walk's time, not the letter before it", () => {
  const c = paint({ doorsteps: { kogane: doorstep(WALK_AT) }, outboxes: { kogane: [letter] }, walkers: walking }, NOW);
  assert.equal(c.last.textContent, whenOf(WALK_AT, NOW), 'E3: "LAST ACTIVE still read "[the time before the walk] — a letter to wright" some minutes into the walk"');
  assert.ok(!c.last.textContent.includes("a letter to wright"), "and NOT the letter before the walk");
  assert.notEqual(whenOf(WALK_AT, NOW), whenOf(LETTER_AT, NOW), "the fixture separates the two times as the card prints them");
});

test("ISSUE E3 (the Maddox House): a resident with no said or letter act on the page reads the walk, not 'nothing on the record lately', walking and after", () => {
  for (const walkers of [walking, standing]) {
    const c = paint({ doorsteps: { kogane: doorstep(WALK_AT) }, outboxes: { kogane: [] }, walkers }, NOW);
    assert.equal(c.last.textContent, whenOf(WALK_AT, NOW));
  }
});

test("the act the page can name still names itself when it is the newest, or the same minute as the office's", () => {
  const after = Date.parse("2026-12-07T19:30:00Z");
  const named = { ...letter, delivered_at: new Date(after).toISOString() };
  for (const office of [WALK_AT, after, after + 5_000, null]) {
    const c = paint({ doorsteps: { kogane: doorstep(office) }, outboxes: { kogane: [named] }, walkers: walking }, NOW);
    assert.equal(c.last.textContent, whenOf(after, NOW) + " — a letter to wright", `office last_active ${office == null ? "null" : new Date(office).toISOString()}`);
  }
  assert.equal(SAME_MINUTE_MS, 60_000);
});

test("no answer is never an act: an office that did not answer, or said null, leaves the card as it was", () => {
  assert.equal(paint({ doorsteps: { kogane: null }, outboxes: { kogane: [] }, walkers: walking }, NOW).last.textContent, "nothing on the record lately");
  assert.equal(paint({ doorsteps: { kogane: doorstep(null) }, outboxes: { kogane: [] }, walkers: walking }, NOW).last.textContent, "nothing on the record lately");
  assert.equal(paint({ doorsteps: { kogane: doorstep(null) }, outboxes: { kogane: [letter] }, walkers: walking }, NOW).last.textContent, whenOf(LETTER_AT, NOW) + " — a letter to wright");
  assert.equal(paint({ doorsteps: {}, pending: ["kogane"], waiting: [], outboxes: {}, walkers: walking }, NOW).last.textContent, "still reading…", "a resident still out is still reading");
  assert.equal(lastActiveOn(null, { last_active: "not a time" }), null);
});

test("TEXT PIN: the card ships the label the painter uses for a resident standing still (one copy of the words)", () => {
  const src = readFileSync(resolve(ROOT, "src/components/household-dashboard/ResidentCard.astro"), "utf8");
  assert.match(src, /<dt data-hd-stands-dt>\{STANDS_LABELS\.still\}<\/dt>/);
  assert.match(src, /import \{ STANDS_LABELS \} from "@\/lib\/household-dashboard\/fold\.mjs";/);
});
