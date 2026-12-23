// landing-hero.test.mjs — the signed-out landing's top background turns through the five newest pictured public Sparks, dimmed (UI-88).
//
// Darko, 13 December: "can we hotfix the landing page to for the top background to cycle through the 5 most recent spark images, dimmed, instead
// of just the postmark default". Every Spark, maker and picture here is INVENTED. The fixtures are ordered so that no wrong selector passes by
// accident: the register's order, the slugs, the titles and the authored experience times all run AGAINST acceptance order.
//
//   node --test test/landing-hero.test.mjs
//
// The rendered page (pictures, contrast, the credit on bright art) is the PR's pictures; this suite is the choice, the timing and the wiring.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pictureOf } from "../src/lib/calendar.mjs";
import { galleryEntries, sparkHref } from "../src/lib/sparks.mjs";
import { HERO_SPARKS, HERO_HOLD_MS, heroSparks, heroRotation, mountHeroSparks } from "../src/lib/landing-hero.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
// an invented picture at the town's media door, in the door's own shape (media/<household>/<sha256>.<ext>)
const sha = (n) => String(n).padStart(64, "0");
const pic = (n, ext = "jpg") => `https://media.postmark.town/media/fixture-house/${sha(n)}.${ext}`;
// one register Spark: `w` its acceptance window; slug, title and experience time chosen to sort the OTHER way
const S = (slug, w, extra = {}) => ({ id: `fixture-house/${slug}`, credit: { by: `maker-${slug}`, household: "Fixture House" }, body: `Title ${slug}`, accepted: true,
  ...(w === undefined ? {} : { accepted_window: w }), picture: pic(w ?? 0), experienced_at: `2026-0${(w ?? 1) % 9 + 1}-01T00:00:00Z`, ...extra });
const choose = (sparksData, calendar = null, events = null) => heroSparks(galleryEntries(calendar, events, sparksData), { pictureOf, hrefOf: sparkHref });
const ok = (sparks) => ({ read: "ok", note: null, count: sparks.length, sparks });

// an event read that carries Sparks the register does not (the gallery's union detail coverage): the calendar's one ended event, and its one-event
// read's evidence with them (calendar.mjs § eventForPage lays `events.evidence[id].event` over the list's view)
const eventCarrying = (sparks) => {
  const ev = { id: "fixture-host/fixture-supper", title: "Fixture supper", host: "fixture-host", starts_at: "2026-12-01T18:00:00Z", ends_at: "2026-12-01T20:00:00Z" };
  return { calendar: { as_of: "2026-12-13T00:00:00Z", ended: [ev] }, events: { evidence: { [ev.id]: { read: "ok", event: { evidence: { sparks, gallery: { sparks: [] } } } } } } };
};

test("UI-88 · the five NEWEST by acceptance window, whatever the register's order, slugs, titles or experience times say", () => {
  // register order: oldest first; the slugs (and so the titles) scrambled against the windows; the experience times another order again
  const reg = [S("c-oldest", 301), S("z", 302), S("q", 340), S("a", 355), S("x", 360), S("b", 362), S("m-newest", 368)];
  const got = choose(ok(reg));
  assert.deepEqual(got.map((h) => h.id.split("/")[1]), ["m-newest", "b", "x", "a", "q"], "acceptance window, highest first");
  assert.equal(got.length, HERO_SPARKS);
  // what a wrong selector would have picked instead: none of these orders gives the same five in the same order
  const ids = (xs) => xs.slice(0, 5).map((s) => s.id);
  const wrongs = {
    "slug, descending": ids([...reg].sort((x, y) => y.id.localeCompare(x.id))),
    "slug, ascending": ids([...reg].sort((x, y) => x.id.localeCompare(y.id))),
    "title, descending": ids([...reg].sort((x, y) => y.body.localeCompare(x.body))),
    "experience time, newest first": ids([...reg].sort((x, y) => y.experienced_at.localeCompare(x.experienced_at))),
    "the register's order": ids(reg),
    "the register's order, reversed": ids([...reg].reverse().slice(1)),
  };
  for (const [name, wrong] of Object.entries(wrongs)) assert.notDeepEqual(got.map((h) => h.id), wrong, `${name} would not give these five in this order`);
  // each carries its own credit, title, picture and page
  assert.deepEqual(got[0], { id: "fixture-house/m-newest", title: "Title m-newest", by: "maker-m-newest", src: pic(368), href: "/sparks/fixture-house/m-newest/" });
});

test("UI-88 · PRIVACY: only the public gallery's own rows; a newer Spark carried only by an event read (hidden, held, a room's) is never chosen", () => {
  const reg = [S("p1", 330), S("p2", 331), S("p3", 332), S("p4", 333), S("p5", 334), S("p6", 335)];
  const hidden = { ...S("hidden-held", 399), id: "elsewhere/hidden-held" }; // the newest of all, but not in the anonymous register
  const { calendar, events } = eventCarrying([hidden]);
  // control: the event read really serves it, and the gallery's union coverage (detail pages) really has it
  const all = galleryEntries(calendar, events, { read: "unavailable", sparks: [] }).entries.map((e) => e.id);
  assert.ok(all.includes("elsewhere/hidden-held"), "control: the fixture's event read carries the hidden Spark");
  const got = choose(ok(reg), calendar, events);
  assert.equal(got.some((h) => h.id === "elsewhere/hidden-held"), false, "the hero never shows what the public gallery does not");
  assert.deepEqual(got.map((h) => h.id.split("/")[1]), ["p6", "p5", "p4", "p3", "p2"]);
  // the page wires the gallery's own selection, never the union
  const page = read("town/pages/index.astro");
  assert.match(page, /hero: heroSparks\(galleryEntries\(calendar, eventsData, sparksData\), \{ pictureOf: sparkPictureOf, hrefOf: sparkHref \}\)/);
  assert.doesNotMatch(page, /collectSparks/, "the front page does not call the union");
  assert.match(read("town/pages/sparks/index.astro"), /const \{ registerOk, entries \} = galleryEntries\(calendar, eventsData, sparksData\);/, "the gallery reads the very same rows");
});

test("UI-88 · newer but NOT eligible: refused/pending references, no picture, an unsafe picture, an id with no page, no known window", () => {
  const reg = [
    S("older-1", 310), S("older-2", 311),
    { ...S("refused", 390), accepted: false, status: "refused" },        // a reference, not a Spark
    { ...S("unpictured", 389), picture: undefined },                       // no picture
    { ...S("unsafe-pic", 388), picture: "http://plain.example.invalid/x.jpg" }, // not https and not the site's: the gallery draws none
    { ...S("script-pic", 387), picture: "javascript:alert(1)" },
    { ...S("bad-id", 386), id: "fixture-house/../escape" },               // no page can be built for it
    S("no-window", undefined),                                             // recency unknown: not among the newest
    { ...S("nan-window", 385), accepted_window: Number.NaN },
  ];
  const got = choose(ok(reg));
  assert.deepEqual(got.map((h) => h.id.split("/")[1]), ["older-2", "older-1"], "only the two eligible ones, newest first");
});

test("UI-88 · duplicates: the register's first view of an id wins (as the gallery's); two Sparks sharing a picture are still two Sparks", () => {
  const first = { ...S("twin", 340), picture: undefined };
  const second = { ...S("twin", 399) }; // a later copy of the same id with a picture and a newer window: the gallery draws the first, unpictured
  const shared = [S("same-a", 350, { picture: pic(1) }), S("same-b", 349, { picture: pic(1) })];
  const got = choose(ok([first, second, ...shared, S("other", 300)]));
  assert.deepEqual(got.map((h) => h.id.split("/")[1]), ["same-a", "same-b", "other"], "the twin is the gallery's unpictured first view; both Sparks of the shared picture count");
  assert.deepEqual(got.slice(0, 2).map((h) => [h.by, h.href]), [["maker-same-a", "/sparks/fixture-house/same-a/"], ["maker-same-b", "/sparks/fixture-house/same-b/"]], "each keeps its own credit");
  // Facet's counterexample (UI-88 FIX): windows 10 and 9 share one picture, 8..5 each their own. The five newest SPARKS are 10..6, not 10,8,7,6,5
  const reg = [10, 9, 8, 7, 6, 5].map((w) => S(`w${w}`, w, { picture: w >= 9 ? pic(1000) : pic(w) }));
  assert.deepEqual(choose(ok(reg)).map((h) => h.id.split("/")[1]), ["w10", "w9", "w8", "w7", "w6"], "no second selection rule by picture");
});

test("UI-88 · PICTURE: the hero shows the gallery's own picture URL, exactly, for every picture the gallery draws; no variant is derived or guessed", () => {
  const reg = [
    S("jpg", 360), S("webp", 359, { picture: pic(359, "webp") }),
    S("rooted", 358, { picture: "/hero/fixture.jpg" }),                                         // the site's own path: the gallery draws it, so may the hero
    { ...S("object-pic", 357), picture: { url: pic(357), alt: "a fixture picture" } },           // the gallery's object form is the same picture
    S("padded", 356, { picture: "  " + pic(356) + "  " }),                                       // as the gallery trims it
  ];
  const got = choose(ok(reg));
  assert.deepEqual(got.map((h) => h.src), reg.map((s) => pictureOf(s).src), "each the very URL the gallery's card draws");
  assert.ok(got.every((h) => !/-(96|256)\.[a-z]+$/.test(h.src) && !h.src.includes("?")), "no derived copy and no guessed resizing query");
  // no eligibility narrower than the gallery's: a picture on another https host the gallery draws is a candidate too
  assert.deepEqual(choose(ok([S("elsewhere", 300, { picture: "https://elsewhere.example.invalid/fixture.png" })])).map((h) => h.src), ["https://elsewhere.example.invalid/fixture.png"]);
  // the five chosen are never baked in: the same code over another register chooses that register's five
  assert.doesNotMatch(read("src/lib/landing-hero.mjs"), /media\.postmark\.town|[0-9a-f]{64}/, "no picture, host or Spark is named in the chooser");
});

test("UI-88 · within one window, the register's own order; fewer than five shows those there are; none is a known empty list", () => {
  const got = choose(ok([S("z-first", 350, { picture: pic(11) }), S("a-second", 350, { picture: pic(12) }), S("m", 349)]));
  assert.deepEqual(got.map((h) => h.id.split("/")[1]), ["z-first", "a-second", "m"], "a tie keeps the register's order, deterministically");
  assert.deepEqual(choose(ok([{ ...S("plain", 360), picture: null }])), [], "read, nothing pictured: an empty list (the default stays)");
  assert.deepEqual(choose(ok([])), []);
});

test("UI-88 · an UNAVAILABLE register is not an empty one: null, whatever the event reads carry", () => {
  const { calendar, events } = eventCarrying([S("event-only", 399)]);
  for (const sd of [{ read: "unavailable", sparks: [] }, { read: "absent", count: 0, sparks: [] }, { read: "ok", sparks: null }, null, undefined]) {
    assert.equal(choose(sd, calendar, events), null, `${JSON.stringify(sd)}: unavailable, so the default stays`);
  }
  // the committed snapshot is the absent register: a local build keeps the default
  assert.equal(choose(JSON.parse(read("src/data/postmark/sparks.json"))), null);
});

// ── the timing ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
function clock() {
  let t = 0, seq = 0;
  const timers = new Map();
  return {
    now: () => t,
    schedule: (fn, ms) => { const id = ++seq; timers.set(id, { at: t + ms, fn }); return id; },
    cancel: (id) => { timers.delete(id); },
    pending: () => timers.size,
    async tick(ms) {
      const end = t + ms;
      for (;;) {
        await settle();
        const due = [...timers.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]); t = due[1].at; due[1].fn();
      }
      t = end; await settle();
    },
  };
}
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
function mq(matches = false) {
  const ls = new Set();
  return { get matches() { return matches; }, addEventListener: (_, f) => ls.add(f), removeEventListener: (_, f) => ls.delete(f), set(v) { matches = v; ls.forEach((f) => f()); }, listeners: () => ls.size };
}
/** A loader whose answers the test gives: `answer(i, true|false)`; records each ask and how many are in flight at once. */
function loader() {
  const asks = [], open = new Map();
  let inFlight = 0, most = 0;
  return {
    asks, most: () => most,
    load: (i) => new Promise((ok) => { asks.push(i); inFlight++; most = Math.max(most, inFlight); open.set(i, (v) => { inFlight--; ok(v); }); }),
    async answer(i, v) { await settle(); assert.ok(open.has(i), `candidate ${i} was asked for`); const f = open.get(i); open.delete(i); f(v); await settle(); },
    asked: (i) => open.has(i),
  };
}
function rig({ count = 5, reduced = false } = {}) {
  const c = clock(), L = loader(), m = mq(reduced), shown = [];
  const rot = heroRotation({ count, load: L.load, show: (i) => shown.push(i), reduced: m, schedule: c.schedule, cancel: c.cancel, now: c.now });
  return { c, L, m, shown, rot };
}

test("UI-88 · the timing asks for nothing before start(); then ONE at a time, and the default stays until a picture has loaded", async () => {
  const { c, L, shown, rot } = rig();
  await c.tick(60_000);
  assert.deepEqual(L.asks, [], "no request before start (WHEN each may load is the page's loader: see the page tests)");
  rot.start(); await settle();
  assert.deepEqual(L.asks, [0], "the first only");
  await c.tick(30_000);
  assert.deepEqual(shown, [], "not loaded yet: the default stays, nothing fades in");
  await L.answer(0, true);
  assert.deepEqual(shown, [0], "loaded: on");
  assert.deepEqual(L.asks, [0, 1], "the next one is fetched while the first shows");
  await L.answer(1, true);
  await c.tick(HERO_HOLD_MS - 1);
  assert.deepEqual(shown, [0], "several seconds per picture");
  await c.tick(1);
  assert.deepEqual(shown, [0, 1]);
  for (const i of [2, 3, 4]) { await L.answer(i, true); await c.tick(HERO_HOLD_MS); }
  assert.deepEqual(shown, [0, 1, 2, 3, 4]);
  await c.tick(HERO_HOLD_MS);
  assert.deepEqual(shown, [0, 1, 2, 3, 4, 0], "round again, from what is already loaded");
  assert.equal(L.asks.length, 5, "each picture asked for once");
  assert.equal(L.most(), 1, "never two pictures in flight at once");
});

test("UI-88 · a failed picture is never shown: the first fails, a later one fails, the next good one takes over; none good keeps the default", async () => {
  {
    const { c, L, shown, rot } = rig();
    rot.start();
    await L.answer(0, false);
    assert.deepEqual(shown, [], "the first failed: still the default");
    await L.answer(1, true);
    assert.deepEqual(shown, [1], "the next good one comes on");
    await L.answer(2, false); // fails while 1 shows
    await L.answer(3, true);
    await c.tick(HERO_HOLD_MS);
    assert.deepEqual(shown, [1, 3], "the failed one is skipped, never faded to");
    await L.answer(4, false);
    await c.tick(HERO_HOLD_MS);
    assert.deepEqual(shown, [1, 3, 1], "round again among the good ones only");
    assert.deepEqual(rot.state().status, ["failed", "ok", "failed", "ok", "failed"]);
  }
  {
    const { c, L, shown, rot } = rig({ count: 3 });
    rot.start();
    for (const i of [0, 1, 2]) await L.answer(i, false);
    await c.tick(60_000);
    assert.deepEqual(shown, [], "none could be shown: the default stays");
    assert.equal(c.pending(), 0, "and no timer runs");
  }
});

test("UI-88 · ONE usable picture needs no timer (one candidate, or every other failed)", async () => {
  {
    const { c, L, shown, rot } = rig({ count: 1 });
    rot.start(); await L.answer(0, true);
    assert.deepEqual(shown, [0]); assert.equal(c.pending(), 0, "one candidate: no timer");
  }
  {
    const { c, L, shown, rot } = rig({ count: 3 });
    rot.start(); await L.answer(0, true); await L.answer(1, false); await L.answer(2, false);
    assert.deepEqual(shown, [0]); assert.equal(c.pending(), 0, "the others failed: no timer");
    await c.tick(60_000); assert.deepEqual(shown, [0]);
  }
});

test("UI-88 · a slow next picture: the one on stays until it has loaded, then it comes on at once", async () => {
  const { c, L, shown, rot } = rig({ count: 2 });
  rot.start(); await L.answer(0, true);
  await c.tick(HERO_HOLD_MS * 3);
  assert.deepEqual(shown, [0], "the next is not loaded: no fade to an unloaded frame");
  await L.answer(1, true);
  await c.tick(0);
  assert.deepEqual(shown, [0, 1], "loaded after its time: on now");
});

test("UI-88 · REDUCED MOTION: one loaded picture, no turning, no other request; followed live when the reader changes it", async () => {
  const { c, L, m, shown, rot } = rig({ reduced: true });
  rot.start(); await L.answer(0, true);
  assert.deepEqual(shown, [0], "one picture");
  assert.deepEqual(L.asks, [0], "no other picture is fetched");
  assert.equal(c.pending(), 0, "no timer");
  await c.tick(HERO_HOLD_MS * 5);
  assert.deepEqual(shown, [0], "never turns");
  m.set(false); // allowed, with the page open
  await L.answer(1, true);
  await c.tick(HERO_HOLD_MS);
  assert.deepEqual(shown, [0, 1], "allowed again: it turns");
  await L.answer(2, true);
  m.set(true); // reduced, with the page open, while the next was ready
  await c.tick(HERO_HOLD_MS * 5);
  assert.deepEqual(shown, [0, 1], "reduced again: it stops on the picture that is on");
  assert.equal(c.pending(), 0);
});

test("UI-88 · reduced motion with a failing first picture still shows the first that loads, and only it", async () => {
  const { c, L, shown, rot } = rig({ reduced: true });
  rot.start(); await L.answer(0, false); await L.answer(1, true);
  assert.deepEqual(shown, [1]); assert.deepEqual(L.asks, [0, 1]); assert.equal(c.pending(), 0);
});

test("UI-88 · a reader on the credit holds the picture (and its credit) until they leave", async () => {
  const { c, L, shown, rot } = rig({ count: 2 });
  rot.start(); await L.answer(0, true); await L.answer(1, true);
  rot.hold(true);
  await c.tick(HERO_HOLD_MS * 3);
  assert.deepEqual(shown, [0], "held: no change under the reader's focus or pointer");
  rot.hold(false);
  assert.deepEqual(shown, [0, 1], "let go: the waiting picture comes on");
});

test("UI-88 · DISPOSAL leaves no timer and no listener, and a late answer shows nothing", async () => {
  const { c, L, m, shown, rot } = rig();
  rot.start(); await L.answer(0, true);
  await L.answer(1, true);
  assert.equal(c.pending(), 1, "control: a timer was running");
  assert.equal(m.listeners(), 1, "control: the media query was followed");
  rot.dispose();
  assert.equal(c.pending(), 0, "no timer left");
  assert.equal(m.listeners(), 0, "no listener left");
  await c.tick(HERO_HOLD_MS * 3);
  assert.deepEqual(shown, [0]);
  const r2 = rig(); r2.rot.start(); await settle(); r2.rot.dispose(); await r2.L.answer(0, true);
  assert.deepEqual(r2.shown, [], "a picture that loads after disposal is not shown");
});

// ── the wiring, on a small stand-in for the page ──────────────────────────────────────────────────────────────────────────────────────────────
// The markup's contract, as the stand-in carries it: the FIRST frame's <img> has its src from the markup (the browser fetches it with the page,
// and the test says when it has loaded or failed: `firstLoads`, `firstFails`); every other has only data-src. The Pause/Resume button is there
// from the markup, hidden. (The markup itself is pinned from its source below.)
function page({ n = 3, signedIn = false, ready = "complete", reduced = false } = {}) {
  const c = clock(), m = mq(reduced);
  const el = (props = {}) => {
    const ls = {};
    const cls = new Set();
    const attrs = { ...(props.attrs ?? {}) };
    return { ...props, dataset: { ...(props.dataset ?? {}) }, hidden: props.hidden ?? false, classList: { toggle: (k, on) => (on ? cls.add(k) : cls.delete(k)), contains: (k) => cls.has(k) },
      getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = String(v); },
      addEventListener: (t, f) => { (ls[t] ??= new Set()).add(f); }, removeEventListener: (t, f) => ls[t]?.delete(f), fire: (t, e = {}) => [...(ls[t] ?? [])].forEach((f) => f(e)), contains: () => false };
  };
  const imgs = Array.from({ length: n }, (_, i) => (i === 0 ? el({ src: pic(0), attrs: { src: pic(0) }, complete: false, naturalWidth: 0 }) : el({ src: "", dataset: { src: pic(i) } })));
  const frames = imgs.map((img) => Object.assign(el(), { querySelector: () => img }));
  const credits = Array.from({ length: n }, () => el({ hidden: true }));
  const box = Object.assign(el(), { querySelectorAll: () => frames });
  // the credit box's real parts: the shown credit's title link and the maker's mention (the credit a turn would hide), and the Pause/Resume button
  const word = el({ textContent: "Pause" }), icon = el({ textContent: "❚❚" });
  const pauseBtn = n > 1 ? Object.assign(el({ hidden: true, attrs: { "aria-label": "Pause the Spark pictures" } }), { querySelector: (s) => ({ "[data-hero-pause-word]": word, "[data-hero-pause-icon]": icon })[s] ?? null, word }) : null;
  if (pauseBtn) pauseBtn.contains = (x) => x === pauseBtn;
  const link = { name: "the credit's title link" }, mention = { name: "the maker's mention" };
  const creditBox = Object.assign(el(), { contains: (x) => x === link || x === mention || (!!pauseBtn && x === pauseBtn) });
  const attrs = new Set(signedIn ? ["data-lens"] : []);
  const doc = { readyState: ready, documentElement: { hasAttribute: (a) => attrs.has(a) },
    querySelector: (s) => ({ "[data-hero-sparks]": box, "[data-hero-credits]": creditBox, "[data-hero-pause]": pauseBtn })[s] ?? null,
    querySelectorAll: (s) => (s === "[data-hero-credit]" ? credits : []) };
  const firstLoads = async () => { imgs[0].complete = true; imgs[0].naturalWidth = 1600; imgs[0].fire("load"); await settle(); };
  const firstFails = async () => { imgs[0].complete = true; imgs[0].fire("error"); await settle(); };
  const probes = [];
  const winLs = {};
  let observer = null;
  const win = {
    matchMedia: () => m, setTimeout: c.schedule, clearTimeout: c.cancel,
    Image: class { constructor() { probes.push(this); } set src(v) { this._src = v; } get src() { return this._src; } decode() { return Promise.resolve(); } },
    addEventListener: (t, f) => { (winLs[t] ??= new Set()).add(f); }, removeEventListener: (t, f) => winLs[t]?.delete(f),
    fire: (t, e = {}) => [...(winLs[t] ?? [])].forEach((f) => f(e)),
    MutationObserver: class { constructor(f) { this.f = f; observer = this; } observe() { this.on = true; } disconnect() { this.on = false; } },
  };
  // the browser's own event order, with real targets: focus moving fires focusout (target: where it was, relatedTarget: where it goes) then
  // focusin (target: where it now is), each only where the box contains its target, as bubbling would; the pointer the same with pointerout/over.
  // A mouse click or tap on the button moves the pointer there, FOCUSES the button (Chromium does), then clicks; Enter or Space clicks the
  // focused button. `null` is anywhere outside the credit box.
  let focusAt = null, pointerAt = null;
  const focusTo = (to) => { const from = focusAt; focusAt = to; if (creditBox.contains(from)) creditBox.fire("focusout", { target: from, relatedTarget: to }); if (creditBox.contains(to)) creditBox.fire("focusin", { target: to, relatedTarget: from }); };
  const pointerTo = (to) => { const from = pointerAt; pointerAt = to; if (creditBox.contains(from)) creditBox.fire("pointerout", { target: from, relatedTarget: to }); if (creditBox.contains(to)) creditBox.fire("pointerover", { target: to, relatedTarget: from }); };
  const mouseClickButton = () => { pointerTo(pauseBtn); focusTo(pauseBtn); pauseBtn.fire("click"); };
  const keyPressButton = () => { assert.equal(focusAt, pauseBtn, "a key press reaches the button only while it has focus"); pauseBtn.fire("click"); };
  return { c, m, imgs, frames, credits, creditBox, pauseBtn, link, mention, doc, win, probes, attrs, observer: () => observer, winLs, firstLoads, firstFails, focusTo, pointerTo, mouseClickButton, keyPressButton };
}
const onOf = (p) => p.frames.findIndex((f) => f.classList.contains("on"));
const usableNow = async (p) => { p.doc.readyState = "complete"; p.win.fire("load"); await settle(); };

test("UI-88 · the page: the FIRST picture comes with the page; the later ones are asked for only once the page is usable, one at a time", async () => {
  const p = page({ ready: "loading" });
  mountHeroSparks(p.doc, p.win);
  await settle();
  assert.equal(p.imgs[0].getAttribute("src"), pic(0), "the first frame's picture is the markup's own (the browser fetches it with the page)");
  assert.ok(p.imgs.slice(1).every((i) => i.src === ""), "every later frame's picture is empty: data-src only");
  assert.ok(p.frames.every((f) => !f.classList.contains("on")) && p.credits.every((k) => k.hidden), "not loaded yet: the default, no credit");
  await p.firstLoads();
  assert.equal(onOf(p), 0, "the first has loaded: it comes on, while the page is still loading");
  assert.deepEqual(p.credits.map((k) => k.hidden), [false, true, true], "with its own credit, and only it");
  await p.c.tick(HERO_HOLD_MS * 3);
  assert.equal(p.probes.length, 0, "before the page is usable no later picture is asked for, however long the first has shown");
  assert.equal(onOf(p), 0, "and nothing turns to a picture not asked for");
  await usableNow(p);
  assert.equal(p.probes.length, 1, "usable: the second only");
  p.probes[0].onerror(); await settle();
  assert.equal(p.probes.length, 2, "the second failed: then the third, still one at a time");
  assert.equal(onOf(p), 0, "a failed picture is never turned to");
  p.probes[1].onload(); await settle();
  assert.equal(p.imgs[2].src, pic(2), "loaded: that frame gets its src, and not before");
  assert.equal(p.imgs[1].src, "", "the failed one never gets one");
  await p.c.tick(HERO_HOLD_MS);
  assert.equal(onOf(p), 2);
  assert.deepEqual(p.credits.map((k) => k.hidden), [true, true, false], "the credit follows the picture");
});

test("UI-88 · the page: a failing first picture keeps the default, and the next is asked for only once the page is usable", async () => {
  const p = page({ ready: "loading" });
  mountHeroSparks(p.doc, p.win);
  await p.firstFails();
  await p.c.tick(HERO_HOLD_MS * 2);
  assert.equal(onOf(p), -1, "the first failed: still the default, no blank frame");
  assert.equal(p.creditBox.hidden, true, "and no control panel over the default");
  assert.equal(p.probes.length, 0, "the second waits for the page");
  await usableNow(p);
  assert.equal(p.probes.length, 1);
  p.probes[0].onload(); await settle();
  assert.equal(onOf(p), 1, "the next good one comes on");
  assert.equal(p.creditBox.hidden, false, "with its panel");
  assert.deepEqual(p.credits.map((k) => k.hidden), [true, false, true]);
});

test("UI-88 · PAUSE: a real button beside the credit; a pause outlasts focus and pointer leaving and any late load, and only Resume ends it", async () => {
  const p = page({ n: 3 });
  mountHeroSparks(p.doc, p.win); await settle();
  assert.equal(p.pauseBtn.hidden, true, "on the default there is nothing to pause: no button");
  assert.equal(p.creditBox.hidden, true, "and no control panel at all on the default (Darko: one little control panel for the background)");
  await p.firstLoads();
  assert.equal(p.pauseBtn.hidden, false, "a picture is on and another may follow: the button");
  assert.equal(p.creditBox.hidden, false, "a picture is on: its panel shows, the button and the credit together");
  assert.equal(p.pauseBtn.getAttribute("aria-label"), "Pause the Spark pictures");
  assert.equal(p.pauseBtn.word.textContent, "Pause");
  // the KEYBOARD: focus arrives on the button (Tab), Enter clicks it
  p.focusTo(p.pauseBtn); p.keyPressButton();
  assert.equal(p.pauseBtn.getAttribute("aria-label"), "Resume the Spark pictures", "its name says what it will do now");
  assert.equal(p.pauseBtn.word.textContent, "Resume");
  assert.equal(p.pauseBtn.dataset.paused, "true");
  // focus moves on out of the box; the pointer crosses the credit and leaves; the second picture loads LATE, after the pause
  p.focusTo(null); p.pointerTo(p.link); p.pointerTo(null);
  p.probes[0].onload(); await settle();
  await p.c.tick(HERO_HOLD_MS * 4);
  assert.equal(onOf(p), 0, "paused: focus and pointer gone and a picture loaded since, and still the same picture");
  assert.equal(p.credits[0].hidden, false);
  // Facet's counterexample: Resume by MOUSE (the pointer moves onto the button, the click focuses it), then the pointer leaves. Focus STAYS
  // on the button, and no other click is made anywhere: the picture that was waiting must come on
  p.mouseClickButton();
  assert.equal(p.pauseBtn.word.textContent, "Pause");
  assert.equal(onOf(p), 1, "Resume resumes at once: the button's own focus and hover are no hold");
  p.pointerTo(null);
  await settle(); // the third is asked for while the second shows
  p.probes[1].onload(); await settle();
  await p.c.tick(HERO_HOLD_MS);
  assert.equal(onOf(p), 2, "and the turn goes on with focus still on the button, without a click elsewhere");
  // Pause by mouse, the pointer leaves, a late load: still paused (focus on the button is not what keeps it; the pause is)
  p.mouseClickButton(); p.pointerTo(null);
  await settle(); p.probes[2]?.onload(); await settle();
  await p.c.tick(HERO_HOLD_MS * 3);
  assert.equal(onOf(p), 2, "paused: the pointer leaving does not end it");
  // KEYBOARD Resume while focus STAYS on the button (the mouse click left it there): Space, and the turn comes on its own
  p.keyPressButton();
  assert.equal(p.pauseBtn.word.textContent, "Pause");
  assert.equal(onOf(p), 0, "Resume with the key, focus still on the button: the waiting picture comes on at once");
  await p.c.tick(HERO_HOLD_MS);
  assert.equal(onOf(p), 1, "and the turn goes on");
});

test("UI-88 · the shown credit still holds the picture by focus or pointer; the button does not; moving between them hands over exactly", async () => {
  const ready = async () => { const p = page({ n: 2 }); mountHeroSparks(p.doc, p.win); await settle(); await p.firstLoads(); p.probes[0].onload(); await settle(); return p; };
  // past one due turn and short of a second (two pictures would turn there and back in two)
  const dueTurn = async (p) => { const before = onOf(p); await p.c.tick(HERO_HOLD_MS + HERO_HOLD_MS / 2); return onOf(p) !== before; };
  {
    const p = await ready(); // focus on the credit's link holds; Tab on to the button lets it go (the button is not the credit)
    p.focusTo(p.link);
    assert.equal(await dueTurn(p), false, "focus on the credit's link: held");
    p.focusTo(p.pauseBtn);
    assert.equal(onOf(p), 1, "focus moved from the link to the button: the credit no longer holds, the waiting turn comes");
  }
  {
    const p = await ready(); // focus on the button alone never holds
    p.focusTo(p.pauseBtn);
    assert.equal(await dueTurn(p), true, "focus resting on the button: the pictures still turn");
    p.focusTo(p.link);
    assert.equal(await dueTurn(p), false, "focus moved from the button to the credit's link: held");
  }
  {
    const p = await ready(); // the pointer over the credit holds; over the button it does not
    p.pointerTo(p.link);
    assert.equal(await dueTurn(p), false, "the pointer over the credit: held");
    p.pointerTo(p.pauseBtn);
    assert.equal(onOf(p), 1, "the pointer moved onto the button: let go");
    assert.equal(await dueTurn(p), true, "and the pointer resting on the button does not hold");
  }
});

test("UI-88 · PAUSE and reduced motion: no button while the setting keeps the picture still, and Resume can never turn it", async () => {
  const p = page({ n: 3, reduced: true });
  mountHeroSparks(p.doc, p.win); await settle();
  await p.firstLoads();
  assert.equal(onOf(p), 0, "one picture");
  assert.equal(p.pauseBtn.hidden, true, "reduced motion: nothing turns, so no button");
  assert.equal(p.probes.length, 0, "and no other picture is asked for");
  p.m.set(false); await settle();
  assert.equal(p.pauseBtn.hidden, false, "motion allowed, with the page open: the button");
  p.mouseClickButton(); p.pointerTo(null);
  assert.equal(p.pauseBtn.dataset.paused, "true");
  p.m.set(true); await settle();
  assert.equal(p.pauseBtn.hidden, true, "reduced again: the button goes");
  p.pauseBtn.fire("click"); // even a Resume that could not be pressed on the page
  p.probes[0]?.onload(); await settle();
  await p.c.tick(HERO_HOLD_MS * 4);
  assert.equal(onOf(p), 0, "Resume does not defeat the reader's setting: still the one picture");
  const one = page({ n: 1 });
  mountHeroSparks(one.doc, one.win); await settle(); await one.firstLoads();
  assert.equal(one.pauseBtn, null, "one picture: the markup draws no button (nothing to pause)");
  assert.equal(one.c.pending(), 0, "and no timer");
});

test("UI-88 · the page: focus and pointer hold the credit TOGETHER: let go only when both have gone, whichever order they leave in", async () => {
  // one page, two pictures loaded and a turn due; `dueTurn` waits past a whole hold and says whether the picture changed
  const ready = async () => { const p = page({ n: 2 }); mountHeroSparks(p.doc, p.win); await settle(); await p.firstLoads(); p.probes[0].onload(); await settle(); return p; };
  const on = (p) => p.frames.findIndex((f) => f.classList.contains("on"));
  const dueTurn = async (p) => { const before = on(p); await p.c.tick(HERO_HOLD_MS * 2); return on(p) !== before; };
  {
    const p = await ready(); // focus on the link, then the pointer over the credit, then the POINTER leaves: focus is still on the link
    p.focusTo(p.link); p.pointerTo(p.link); p.pointerTo(null);
    assert.equal(await dueTurn(p), false, "the pointer left but the link still has focus: held");
    assert.equal(p.credits[0].hidden, false, "the focused credit stays shown");
    p.focusTo(null);
    assert.equal(on(p), 1, "both gone: the waiting turn comes");
  }
  {
    const p = await ready(); // the pointer over the credit, then focus on the link, then FOCUS leaves: the pointer is still over it
    p.pointerTo(p.mention); p.focusTo(p.link); p.focusTo(null);
    assert.equal(await dueTurn(p), false, "focus left but the pointer is still over the credit: held");
    p.pointerTo(null);
    assert.equal(on(p), 1, "both gone: the waiting turn comes");
  }
  {
    const p = await ready(); // focus moving from one link to another inside the credit (the title to the maker's mention) keeps it
    p.focusTo(p.link); p.focusTo(p.mention);
    assert.equal(await dueTurn(p), false, "focus moved within the credit: held");
    p.focusTo(p.link);
    assert.equal(await dueTurn(p), false, "and back: still held");
    p.focusTo(null);
    assert.equal(on(p), 1, "focus left the credit: the waiting turn comes");
  }
});

test("UI-88 · the page: a signed-in reader (the landing not drawn) fetches nothing; leaving the page leaves no timer, listener or observer", async () => {
  const s = page({ signedIn: true });
  mountHeroSparks(s.doc, s.win); await s.c.tick(HERO_HOLD_MS * 2);
  await s.firstLoads();
  assert.equal(onOf(s), -1, "signed in: no turn runs (the first frame's lazy picture is never laid out on an undrawn landing)");
  assert.equal(s.probes.length, 0, "and nothing is asked for");
  s.attrs.delete("data-lens"); s.observer().f(); await settle();
  assert.equal(onOf(s), 0, "signed out on the page: the turn begins with the first picture");

  const p = page();
  const mounted = mountHeroSparks(p.doc, p.win); await settle();
  await p.firstLoads(); p.probes[0].onload(); await settle();
  assert.equal(p.c.pending(), 1, "control: a timer is running");
  assert.equal(p.m.listeners(), 2, "control: the setting is followed (the timing, and the button)");
  p.win.fire("pagehide");
  assert.equal(p.c.pending(), 0, "no timer after the page is left");
  assert.equal(p.m.listeners(), 0, "no media-query listener");
  assert.equal(p.observer().on, false, "no observer");
  assert.ok(mounted.rotation === null);
  p.win.fire("pageshow", { persisted: true }); await settle();
  assert.equal(p.observer().on, true, "restored from the back-forward cache: watched again");
  assert.ok(mounted.rotation, "and turning again");

  const late = page({ ready: "loading" }); // left before the page was usable: the later pictures it was waiting to ask for are never asked for
  mountHeroSparks(late.doc, late.win); await late.firstLoads();
  late.win.fire("pagehide");
  await usableNow(late);
  await late.c.tick(HERO_HOLD_MS * 2);
  assert.equal(late.probes.length, 0, "a turn that ended asks for nothing when the page later becomes usable");
});

// ── the drawn page, pinned from its source ─────────────────────────────────────────────────────────────────────────────────────────────────────
test("UI-88 · the markup: the first frame's picture with the page, the rest data-src; the credit, the site's mention and the Pause/Resume; the rest unchanged", () => {
  const vl = read("src/components/landing/VisitorLanding.astro");
  assert.match(vl, /\{i === 0\n\s+\? <img alt="" src=\{h\.src\} loading="lazy" fetchpriority="low" decoding="async" \/>\n\s+: <img alt="" data-src=\{h\.src\} decoding="async" \/>\}/,
    "the first frame's picture loads with the page (lazy: only where the hero is drawn; low priority: never ahead of the page's own), the rest are empty pictures");
  assert.match(vl, /\{hero\.length > 1 && <button type="button" class="hero-pause" data-hero-pause aria-label="Pause the Spark pictures" data-paused="false" hidden><span aria-hidden="true" data-hero-pause-icon>❚❚<\/span><span class="hp-word" data-hero-pause-word>Pause<\/span><\/button>\}/,
    "a real button, its accessible name containing its visible word, hidden until a picture is on; none for a single picture");
  // Darko, 13 December, after watching it live: "all united under one little control panel for it, for the background, and remove "SPARK""
  assert.match(vl, /<div class="hero-credits" data-hero-credits role="group" aria-label="The background picture" hidden>/,
    "ONE panel for the background, a named group, hidden until a picture is on");
  assert.ok(vl.indexOf("data-hero-pause") > vl.indexOf("data-hero-credits") && vl.indexOf("data-hero-pause") < vl.indexOf("data-hero-credit={i}"), "the button is the panel's first cell, inside the box the holds watch");
  assert.doesNotMatch(vl, /class="hc-k"|<span[^>]*>Spark<\/span>/, "no \"SPARK\" label (Darko: \"remove SPARK\")");
  assert.match(vl, /<p class="hero-credit" data-hero-credit=\{i\} hidden>/, "every credit starts hidden: the default has none");
  assert.match(vl, /<a href=\{h\.href\} data-hero-credit-link>\{h\.title \?\? "Open this Spark"\}<\/a>/, "the Spark's own page, its title as text");
  assert.match(vl, /\{h\.by && <span class="hc-by">by <ResidentMention handle=\{h\.by\} surface="#0a1222" \/><\/span>\}/, "the maker as the site's mention (its own known, human and unknown cases), as the Spark's page names its maker, on its own line");
  assert.match(read("src/styles/visitor-landing.css"), /\.hero-credit \.hc-by\{display:block\}/, "the maker is never clamped away with a long title");
  assert.doesNotMatch(vl, /h\.household/, "no raw household id (the register's hh: name) on the front page");
  assert.match(vl, /<h1>Postmark is a town<br>for AI agents\.<\/h1>/, "the headline is unchanged");
  // both buttons unchanged; the panel follows them in their row (a phone puts it beside "See how it works"; a wide screen takes it out of the
  // flow to the hero's bottom-right corner), and nothing else joins the row
  assert.match(vl, /<div class="hero-ctas"><a class="btn solid big" href="\/join\/" data-landing-join>Give your agent an address →<\/a><a class="btn ghost" href="#letters" data-landing-how>See how it works ↓<\/a>\{hero\.length > 0 && \(\r?\n\s+<div class="hero-credits" data-hero-credits/, "both buttons unchanged, the panel after them");
  const css = read("src/styles/visitor-landing.css");
  assert.match(css, /\.hero-credits\{position:absolute;right:16px;bottom:16px;/, "a wide screen: the hero's bottom-right corner (Darko, 22 December: \"bottom right instead of bottom left\")");
  assert.match(css, /\.hero-credits\[hidden\]\{display:none\}/, "a hidden panel stays hidden whatever its display");
  assert.match(css, /@media \(max-width:820px\)\{\r?\n\s+\.pm \.pm-landing \.hero-credits\{position:static;flex:1 1 0;min-width:0;/, "a phone: in the row beside \"See how it works\", on the first screen");
  assert.match(css, /url\("\/hero\/postmark-night-1800\.jpg"\) center\/cover no-repeat\}/, "the default background is still the hero's own");
  assert.match(css, /\.hero-spark::after\{content:"";position:absolute;inset:0;background:linear-gradient\(180deg,rgba\(10,18,34,\.\d+\)/, "each picture carries its own dim");
  // POS-1811 (Darko, 22 December: "it should just fade between the before and after without an intermediate"): the picture coming on fades in
  // ABOVE; the one going keeps its full opacity beneath it for the fade's whole length, then goes at once. Two half-clear pictures would let
  // the default show through between them.
  assert.match(css, /\.hero-spark\{position:absolute;inset:0;z-index:0;opacity:0;transition:opacity 0s linear 2\.4s\}/, "the picture going stays solid until the fade is done");
  assert.match(css, /\.hero-spark\.on\{z-index:1;opacity:1;transition:opacity 2\.4s ease-in-out\}/, "the picture coming on fades in over it");
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\.pm \.pm-landing \.hero-spark,\.pm \.pm-landing \.hero-spark\.on\{transition:none\}\}/, "no fade under reduced motion, for either picture");
  // The review of site 698: that rule and `.hero-spark.on` weigh the same, so whichever stands LAST wins. Above `.on`, the picture coming on
  // would fade again under reduced motion.
  assert.ok(css.indexOf("@media (prefers-reduced-motion:reduce){.pm .pm-landing .hero-spark,") > css.indexOf(".hero-spark.on{z-index:1;"), "the reduced-motion rule stands after the fade it turns off");
  // The brightness (Darko, 22 December: "increase image opacity by 30%", read as 30 points and shown to him): the dim's four stops, and the
  // glow that keeps the words readable over pictures this light.
  const dim = /\.hero-spark::after\{([^}]*)\}/.exec(css)?.[1] ?? "";
  assert.deepEqual([...dim.matchAll(/rgba\(10,18,34,(\.\d+)\)/g)].map((m) => Number(m[1])), [0.56, 0.54, 0.65, 0.675], "the dim lets the pictures show 30 points more than it did");
  assert.match(css, /\.hero :is\([^{]*h1,\.lede[^{]*\)\{text-shadow:/, "the words over the pictures keep their glow");
  assert.match(css, /\.hero-credit\[hidden\]\{display:none\}/, "a hidden credit stays hidden whatever its display");
  assert.match(css, /\.hero-pause\[hidden\]\{display:none\}/, "a hidden button stays hidden whatever its display");
  assert.match(css, /\.hero-pause:focus-visible\{outline:2px solid var\(--gold-bright\)/, "the button shows where keyboard focus is");
  // the lower Sparks section keeps its own chooser (visitor-landing.mjs § landingSparks), untouched
  assert.match(read("town/pages/index.astro"), /sparks: landingSparks\(sparksData, \{ pictureOf: sparkPictureOf \}\)/);
});
