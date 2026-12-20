// room-voices.test.mjs — an event's room read through POS-1232's opt-in one-room voices, drawn by the site's ONE room drawing (CORE-177).
//
//   node --test test/room-voices.test.mjs
//
// The producer is a PINNED CANDIDATE (Office #1229 d6a802e21cbb6aeaca8e9669bc766b697d6033c0: src/circles.mjs roomVoicesPage / findConversation), not a
// merged or live read. Every answer below is INVENTED in that pin's shape (`find.voices`, `find.voices_page`); no recorded speech. WHAT THIS HOLDS, running
// the IMPORTED modules over a small DOM:
//   (1) the read: ONE opt-in read of the named room on first draw; the continuation only ever the served `before_ms`;
//   (2) the binding: the lines are drawn by room-drawing.mjs into the Conversations pane (`ol.c-voices`) in the room's card, whole, B's circles and all,
//       nothing to reply with; a line's Open goes to the circle the PRODUCER names, on the Conversations page;
//   (3) an old room's pre-circles speech (ids, no `circle`) reads as one flowing conversation: every line its own, in order, nothing to open or fold;
//   (4) a partial page says what it is and offers the lines before it: one read per press, its whole page in front (ties never cut), nothing marked new,
//       a reply whose parent was behind the cursor placed once that parent arrives; a failed continuation says so and can be asked again;
//   (5) an office that answers without lines keeps the World's reader, handed the answer already held (no second read);
//   (6) a failed read says so with a retry, never an empty room; an answer that does not say what its page is, says so;
//   (7) the Conversations page is unchanged: without `circleHref` the drawing's Open is the page's own `#circle-<id>`, and that page hands none;
//   (8) POS-1666: a room drawn from its lines takes the page's view (without circles, or with them) and redraws from the same lines when it changes; a
//       partial page keeps its words and its earlier lines, none of them new; a room the World's reader draws stays circled.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { drawRoomVoices, roomVoicesUrl, sayRoomFailed, voicesOf, ROOM_VOICES_WORDS } from "../src/lib/room-voices.mjs";
import { createRoomDrawing } from "../src/lib/room-drawing.mjs";

const CONVO = readFileSync(new URL("../town/pages/conversations/index.astro", import.meta.url), "utf8");
const EVENT = readFileSync(new URL("../town/pages/events/[host]/[slug].astro", import.meta.url), "utf8");

// ── a small DOM ──
function makeDoc() {
  const doc = { activeElement: null };
  const matches = (n, sel) => sel.split(",").some((s) => {
    s = s.trim();
    const a = /^\[([\w-]+)\]$/.exec(s); if (a) return n.hasAttribute(a[1]);
    const c = /^\.([\w-]+)$/.exec(s); if (c) return n.className.split(/\s+/).includes(c[1]);
    const tc = /^(\w+)\.([\w-]+)$/.exec(s); if (tc) return n.tagName === tc[1].toUpperCase() && n.className.split(/\s+/).includes(tc[2]);
    // a tag with attributes, as the shared minute tick asks (conversation-time.mjs § refreshAgo: "time[data-ago][datetime]")
    const ta = /^(\w+)((?:\[[\w-]+\])+)$/.exec(s); if (ta) return n.tagName === ta[1].toUpperCase() && [...ta[2].matchAll(/\[([\w-]+)\]/g)].every((m) => n.hasAttribute(m[1]));
    return n.tagName === s.toUpperCase();
  });
  const walk = (n, fn) => { for (const c of n.children) { fn(c); walk(c, fn); } };
  doc.createElement = (tag) => {
    const n = {
      tagName: String(tag).toUpperCase(), children: [], parentNode: null, attrs: {}, className: "", id: "", title: "", type: "", tabIndex: 0, href: "", _text: "",
      hidden: false, disabled: false, style: {}, listeners: {}, scrollTop: 0, src: "", alt: "", loading: "", width: 0, height: 0,
      get childNodes() { return this.children; },
      get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); },
      set textContent(v) { this.children.forEach((c) => { c.parentNode = null; }); this.children = []; this._text = String(v); },
      appendChild(c) { if (c.parentNode) c.remove(); c.parentNode = this; this.children.push(c); return c; },
      append(...cs) { cs.forEach((c) => this.appendChild(c)); },
      remove() { const p = this.parentNode; if (p) { p.children = p.children.filter((c) => c !== this); this.parentNode = null; } },
      replaceWith(...cs) { const p = this.parentNode; if (!p) return; const i = p.children.indexOf(this); cs.forEach((c) => { if (c.parentNode) c.remove(); c.parentNode = p; }); p.children.splice(i, 1, ...cs); this.parentNode = null; },
      // as a real DOM: `class` and `href` set as attributes are the element's className and href (the one mention builds with setAttribute only)
      setAttribute(k, v) { this.attrs[k] = String(v); if (k === "class") this.className = String(v); if (k === "href") this.href = String(v); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, hasAttribute(k) { return k in this.attrs; },
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
      querySelector(sel) { let hit = null; walk(this, (c) => { if (!hit && matches(c, sel)) hit = c; }); return hit; },
      querySelectorAll(sel) { const out = []; walk(this, (c) => { if (matches(c, sel)) out.push(c); }); return out; },
      closest(sel) { let x = this; while (x) { if (x.attrs && matches(x, sel)) return x; x = x.parentNode; } return null; },
      contains(o) { let x = o; while (x) { if (x === this) return true; x = x.parentNode; } return false; },
      focus() { doc.activeElement = this; },
      getBoundingClientRect() { return { top: 0, bottom: 0, height: 0 }; },
      scrollIntoView() {},
    };
    return n;
  };
  // a text node, as the one mention's builder makes them (createElement / setAttribute / createTextNode only): text, no children, no class
  doc.createTextNode = (text) => ({ nodeType: 3, tagName: "#text", children: [], className: "", attrs: {}, parentNode: null, _t: String(text),
    get textContent() { return this._t; }, hasAttribute() { return false; },
    remove() { const p = this.parentNode; if (p) { p.children = p.children.filter((c) => c !== this); this.parentNode = null; } } });
  return doc;
}
// a press: the event reaches every listener from the target up (the pane's one listener serves B's buttons)
async function press(target) {
  for (let x = target; x; x = x.parentNode) for (const fn of x.listeners.click ?? []) await fn({ target, preventDefault() {} });
}
const tick = () => new Promise((r) => setTimeout(r, 0));

// an event room's card as the page bakes it: details.c-thread > summary, meta, div[data-ev-reader] > p[data-ev-floor]
function cardOf(doc) {
  const card = doc.createElement("details"); card.className = "c-thread ev-room"; card.setAttribute("data-ev-room", "t1795000000000-wren");
  const head = doc.createElement("summary"); head.className = "c-thread-head ev-room-h";
  const reader = doc.createElement("div"); reader.className = "c-circles ev-reader"; reader.setAttribute("data-ev-reader", "");
  const floor = doc.createElement("p"); floor.className = "c-fine ev-note"; floor.setAttribute("data-ev-floor", ""); floor.textContent = "The circles load with JavaScript.";
  reader.append(floor); card.append(head, reader);
  return { card, reader, floor };
}

// ── invented answers in the pin's shape ──
const ROOM = "t1795000000000-wren";
const BASE = "https://office.test/api";
const PRE = Date.parse("2026-11-20T18:00:00.000Z");     // before circles went live (2026-11-22T10:19:06.729Z)
const NEW = Date.parse("2026-11-24T20:00:00.000Z");
const line = (id, handle, said, atMs, extra = {}) => ({ handle, standing: "resident", said, at: new Date(atMs).toISOString(), at_ms: atMs, x: 1, y: 2, ...(id ? { id } : {}), ...extra });
// a modern room: two circles, one with a reply to a reply
const MODERN = [
  line("201", "wren", "Lanterns are up by the dock.\nCome see.", NEW),
  line("202", "ash", "On my way.", NEW + 60e3, { reply_to: "201", circle: "201" }),
  line("203", "wren", "Bring the long matches.", NEW + 120e3, { reply_to: "202", circle: "201" }),
  line("204", "human-of-fox-hearth", "Is the bridge open?", NEW + 180e3),
].map((v) => (v.id && !v.reply_to ? { ...v, circle: v.id } : v));
// an old room: identified pre-circles speech (no reply_to, no circle) and one old line with no id at all
const OLD = [
  line(null, "moss", "Evening, all.", PRE - 60e3),
  line("101", "wren", "The tide is out early.", PRE),
  line("102", "ash", "Good for the crabs.", PRE + 30e3),
  line("103", "moss", "Not for the boats.", PRE + 60e3),
];
const page = (voices, extra = {}) => ({ source: "record", order: "oldest first", total: voices.length, served: voices.length, cap: 400, complete: true, ...extra });
const answer = (voices, voicesPage, room = { id: ROOM, latest: (voices ?? []).at(-1)?.at ?? null }) => ({ now: "2026-11-25T00:00:00Z", find: { room: String(ROOM), history: "complete", source: "record", room, circles: { timeline: [] }, ...(voices ? { voices } : {}), ...(voicesPage ? { voices_page: voicesPage } : {}) } });
function office(answers) {
  const asked = [];
  const fetchImpl = async (url) => {
    asked.push(url);
    const a = answers.shift();
    if (!a) throw new Error("no answer left: a read the test did not expect");
    if (a instanceof Error) throw a;
    return { status: a.status ?? 200, json: async () => a.body ?? a };
  };
  return { asked, fetchImpl };
}
const rowsOf = (card) => card.querySelectorAll(".c-voice");

// ── (1) the read ──

test("the opt-in read: the named room with room_voices=1, the continuation only ever a served before_ms, nothing for an id the office never issued", () => {
  assert.equal(roomVoicesUrl(BASE, ROOM), `${BASE}/world/conversations?room=${ROOM}&room_voices=1`);
  assert.equal(roomVoicesUrl(BASE + "/", "t1#x y"), `${BASE}/world/conversations?room=t1%23x%20y&room_voices=1`, "the id kept by the existing URL handling");
  assert.equal(roomVoicesUrl(BASE, ROOM, 1795000120000), `${BASE}/world/conversations?room=${ROOM}&room_voices=1&voices_before=1795000120000`);
  assert.equal(roomVoicesUrl(BASE, ROOM, "12&room=x"), null, "a cursor the office did not serve is never sent");
  assert.equal(roomVoicesUrl(BASE, ""), null);
  assert.equal(roomVoicesUrl(BASE, "x".repeat(201)), null);
  assert.equal(voicesOf({ find: { room: {} } }), null, "an answer without lines is not a voices answer");
  assert.equal(voicesOf({ find: { voices: [] } }).page, null, "lines without a page: the page is unknown, never assumed whole");
});

// ── (2) the binding ──

test("BINDING: one read on first draw; the room's lines drawn by the ONE room drawing in the Conversations pane, whole, B's circles, nothing to reply with", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  const o = office([answer(MODERN, page(MODERN))]);
  const m = await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: o.fetchImpl });
  assert.deepEqual(m, { ok: true, drawn: "voices" });
  assert.deepEqual(o.asked, [`${BASE}/world/conversations?room=${ROOM}&room_voices=1`], "exactly one read: the opt-in one");
  assert.equal(card.querySelector("[data-ev-reader]"), null, "the reader host (and its floor) gave way to the pane");
  const list = card.querySelector("ol.c-voices");
  assert.ok(list && list.parentNode === card, "the pane sits in the room's card, as on the Conversations page");
  assert.deepEqual(card.__t, { id: ROOM, voices: MODERN, voice_count: 4, latest: MODERN[3].at }, "the thread the drawing redraws from");
  // B: the openers whole, in order; one button counting the whole circle
  assert.deepEqual(rowsOf(card).map((r) => r.getAttribute("data-say")), ["201", "204"]);
  assert.equal(rowsOf(card)[0].querySelector(".c-said").textContent, "Lanterns are up by the dock.\nCome see.", "the whole words, line break kept");
  const fold = card.querySelector("[data-fold]");
  assert.equal(fold.textContent, "2 replies");
  await press(fold);
  assert.deepEqual(rowsOf(card).map((r) => r.getAttribute("data-say")), ["201", "202", "203", "204"], "the whole circle, every level, in place");
  assert.equal(card.querySelectorAll("[data-new]").length + card.querySelectorAll(".is-new").length, 0, "what the reader arrived to is not new");
  assert.equal(card.querySelectorAll("[data-reply]").length, 0, "an event page offers nothing to reply with");
  // Open: the circle the producer names, on the Conversations page; a house's human's name is not a link
  assert.deepEqual(card.querySelectorAll("[data-circle-open]").map((a) => a.href), ["/conversations/#circle-201", "/conversations/#circle-204"]);
  assert.equal(rowsOf(card)[3].querySelector(".c-who").tagName, "SPAN");
  assert.equal(rowsOf(card)[0].querySelector(".c-who").href, "/residents/wren/");
  assert.ok(rowsOf(card)[0].querySelector(".c-face"), "each line wears the host's small face");
  assert.equal(card.querySelector("[data-room-voices-page]").hidden, true, "a whole page says nothing more about itself");
});

// UI-9 (port into CORE-177's shared drawing): UI-9's byline is the Conversations page's, given through the drawing's own optional seams
// (bylineAfter, personLink's line, lineSig, beforeDraw/afterDraw), and the event page's host gives none. So an event room draws a human's line exactly as
// before, whatever shoulder and pronouns the office's line carries. CONTROL: the same lines on the Conversations host do say them
// (test/conversations-speak-beside.test.mjs).
test("UI-9 port: an event room draws a human line with no '· beside' and no pronouns on the name, though the line carries both (the seams are the Conversations page's)", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  const lines = MODERN.map((v) => (v.handle.startsWith("human-of-") ? { ...v, beside: "wren", pronouns: "they/them", speaker: "Rowan, of Fox Hearth" } : v));
  await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: office([answer(lines, page(lines))]).fetchImpl });
  const human = rowsOf(card).find((r) => r.getAttribute("data-say") === "204");
  assert.ok(human, "control: the human's line is drawn");
  assert.equal(human.querySelectorAll(".c-beside").length, 0, "no shoulder on an event room's line");
  assert.equal(human.querySelectorAll("[data-pronouns]").length, 0, "no pronouns on an event room's name");
  assert.equal(card.querySelectorAll("[data-reply]").length, 0, "and still nothing to reply with, so no speaking box docks here");
});

test("faces: drawn through the same getter the page's bounded faces give, read at each drawing", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  let faces = null;
  await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: office([answer(MODERN, page(MODERN))]).fetchImpl, getFaces: () => faces });
  assert.equal(rowsOf(card)[0].querySelector(".c-face").tagName, "SPAN", "letters while the faces are out");
  faces = { wren: { name: "Wren", avatar: "/media/wren.png" } };
  await press(card.querySelector("[data-fold]"));
  assert.equal(rowsOf(card)[0].querySelector(".c-face").tagName, "IMG", "the picture on the next drawing");
});

// THE UNION OF #491 INTO #488 (CORE-177 on CORE-178): a drawn speaker is named as the Conversations page names one, the site's one resident mention
// (resident-mention-bridge.mjs, the module behind window.__pmMention), with no second picture (the line's face is the picture); a speaker recorded under
// an old handle is the resident they are now (the build's renames, consulted before any faces row); before the faces land, the plain link is the floor.
test("NAMES: once the faces are here a drawn speaker is the one mention; an old handle is its current resident; the plain link is only the floor", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  let faces = null;
  await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: office([answer(MODERN, page(MODERN))]).fetchImpl, getFaces: () => faces,
    aliases: { ash: "ash-alder" } });
  let first = rowsOf(card)[0].querySelector(".c-who");
  assert.equal(first.href, "/residents/wren/", "the floor before the faces land: the plain link");
  assert.equal(String(first.className).split(/\s+/).includes("rm"), false, "and not dressed as a mention it can't vouch for");
  faces = { wren: { name: "Wren", avatar: "/media/wren.png", color: "#5f7a8f" }, "ash-alder": { name: "Ash Alder", color: "#7a5f8f" } };
  await press(card.querySelector("[data-fold]"));
  first = rowsOf(card)[0].querySelector(".c-who");
  const cls = String(first.className).split(/\s+/);
  assert.ok(cls.includes("rm") && cls.includes("c-who"), `the mention, keeping the hook class (got "${first.className}")`);
  assert.equal(first.href, "/residents/wren/");
  assert.equal(first.querySelector("img"), null, "no second picture: the line's own face is the picture");
  // the renamed speaker: recorded as "ash", drawn as the resident ash-alder now is (their page, their face)
  const ash = rowsOf(card).find((r) => r.getAttribute("data-say") === "202").querySelector(".c-who");
  assert.equal(ash.href, "/residents/ash-alder/");
  assert.ok(String(ash.className).split(/\s+/).includes("rm"));
  // a house's human is still never a resident: no link, no mention
  assert.equal(rowsOf(card)[3].querySelector(".c-who").tagName, "SPAN");
});

// ── (3) the old room ──

test("AN OLD ROOM'S PRE-CIRCLES SPEECH FLOWS: every line its own, whole, in the order said; no circle to open, nothing folded", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: office([answer(OLD, page(OLD))]).fetchImpl });
  assert.deepEqual(rowsOf(card).map((r) => r.querySelector(".c-said").textContent), OLD.map((v) => v.said));
  assert.deepEqual(rowsOf(card).map((r) => r.getAttribute("data-say")), [null, "101", "102", "103"], "every id the office served is kept");
  assert.equal(card.querySelectorAll("[data-circle-open]").length, 0, "the producer puts this speech in no circle, so there is none to open");
  assert.equal(card.querySelectorAll("[data-fold]").length, 0);
  assert.equal(card.querySelectorAll(".c-loose").length, 0, "and nothing says a parent is missing");
});

// ── (4) a partial page ──

test("PARTIAL: says what the page is and offers the lines before it; one read of the served cursor; its WHOLE page in front; nothing marked new", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  const before = MODERN[2].at_ms;
  // the first page: the newest two; behind it three (a tie-safe page may serve more than asked: here three where two were left)
  const first = [MODERN[2], MODERN[3]];
  const tie = line("205", "moss", "Same second as ash.", MODERN[1].at_ms, { circle: "205" });
  const second = [MODERN[0], MODERN[1], tie];
  const o = office([
    answer(first, page(first, { total: 5, served: 2, complete: false, earlier: { remaining: 3, before_ms: before, before: MODERN[2].at, next: "repeat this read with voices_before=…" } })),
    answer(second, page(second, { total: 5, served: 3, complete: false, later_not_served: 2, note: "voices_before cut this page off" })),
  ]);
  await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: o.fetchImpl });
  const words = card.querySelector("[data-room-voices-words]");
  assert.equal(words.textContent, `${ROOM_VOICES_WORDS.holds("record", 5)} ${ROOM_VOICES_WORDS.earlier(2, 3)}`);
  assert.equal(words.textContent, "This room holds 5 statements. The newest 2 are shown below in full; the 3 said before them are not shown yet.");
  assert.equal(rowsOf(card)[0].querySelector(".c-loose").textContent, "A reply to an earlier message that isn't shown here.", "a reply whose parent is behind the cursor says so");
  assert.equal(rowsOf(card)[0].querySelector("[data-circle-open]").href, "/conversations/#circle-201", "and opens the circle the WHOLE room puts it in");
  const more = card.querySelector("[data-room-voices-more]");
  assert.equal(more.textContent, "Show earlier statements");
  await press(more);
  assert.deepEqual(o.asked.slice(1), [`${BASE}/world/conversations?room=${ROOM}&room_voices=1&voices_before=${before}`], "one read, the served cursor");
  assert.equal(card.__t.voices.length, 5, "every line the page served, the tie included: nothing trimmed");
  assert.deepEqual(card.__t.voices.map((v) => v.id), ["201", "202", "205", "203", "204"], "the earlier page in front, in its own order");
  assert.deepEqual(rowsOf(card).map((r) => r.getAttribute("data-say")), ["201", "205", "204"], "the reply now sits in its circle");
  assert.equal(card.querySelector("[data-fold]").textContent, "2 replies");
  assert.equal(card.querySelectorAll("[data-new]").length, 0, "lines that were only off the screen are not new replies");
  assert.equal(card.querySelector("[data-room-voices-more]"), null, "nothing left behind the cursor: no button");
  assert.equal(card.querySelector("[data-room-voices-page]").hidden, true);
  assert.equal(o.asked.length, 2);
});

test("PARTIAL: a failed continuation says so, keeps what is shown, and can be asked again (one read per press)", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  const first = [MODERN[3]];
  const pg = page(first, { total: 4, served: 1, complete: false, earlier: { remaining: 3, before_ms: MODERN[3].at_ms, before: MODERN[3].at } });
  const o = office([answer(first, pg), Object.assign(new Error("offline")), answer(MODERN.slice(0, 3), page(MODERN.slice(0, 3), { total: 4 }))]);
  await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: o.fetchImpl });
  await press(card.querySelector("[data-room-voices-more]"));
  const failed = card.querySelector("[data-room-voices-failed]");
  assert.equal(failed.textContent, ROOM_VOICES_WORDS.moreFailed);
  assert.equal(failed.getAttribute("role"), "status");
  assert.equal(rowsOf(card).length, 1, "what was shown stands");
  assert.equal(card.querySelector("[data-room-voices-more]").disabled, false);
  await press(card.querySelector("[data-room-voices-more]"));
  assert.equal(card.querySelector("[data-room-voices-failed]"), null);
  assert.equal(card.__t.voices.length, 4);
  assert.equal(o.asked.length, 3);
});

// ── (5) an office without the lines ──

test("LEGACY: an office that answers without lines keeps the World's reader, through the one setup, handed the answer already held (no second read)", async () => {
  const doc = makeDoc(), { card, reader, floor } = cardOf(doc);
  const legacy = answer(null, null);
  const o = office([legacy]);
  const log = [];
  const fakeReader = { createCircleReader: (opts) => { log.push(opts); return { showRoom: async (id) => { log.push(["room", await opts.source.room(id)]); }, showCircle: async () => {} }; } };
  const m = await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: o.fetchImpl, readerOptions: { importImpl: async () => fakeReader, hostOwnsHeader: true, hrefForCircle: (c) => `/conversations/#circle-${c}` } });
  assert.deepEqual(m, { ok: true, drawn: "reader" });
  assert.equal(o.asked.length, 1, "the reader's first room read is the answer already held");
  assert.equal(log[1][1], legacy);
  assert.equal(log[0].host, reader, "mounted in the card's reader host");
  assert.equal(log[0].hostOwnsHeader, true);
  assert.equal(log[0].hrefForCircle("9"), "/conversations/#circle-9", "with the page's own reader options");
  assert.equal(card.querySelector("ol.c-voices"), null, "no pane of lines it was not given");
  assert.ok(floor.parentNode === reader, "the floor is the page's to clear");
  // a second room read (the reader's retry) asks the office again
  await assert.rejects(log[0].source.room(ROOM), /no answer left/);
});

test("LEGACY without the reader: says the reader is not here (the page's own words), never an empty room", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  const m = await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: office([answer(null, null)]).fetchImpl, readerOptions: { importImpl: async () => { throw new Error("no module"); } } });
  assert.equal(m.ok, false);
  assert.equal(m.failed, undefined, "not a failed read: the page says its reader is not here");
});

// ── (6) failure and unsaid pages ──

test("FAILED: a refused or failed read says so in the room's floor, with one way to ask again; nothing is drawn as if empty", async () => {
  for (const bad of [{ status: 503, body: { defect: "busy" } }, new Error("network"), { status: 200, body: "not json" }]) {
    const doc = makeDoc(), { card, reader, floor } = cardOf(doc);
    const m = await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: office([bad]).fetchImpl });
    assert.equal(m.ok, false); assert.equal(m.failed, true);
    assert.equal(card.querySelector("ol.c-voices"), null);
    let retried = 0;
    sayRoomFailed(doc, floor, () => { retried++; });
    assert.equal(floor.getAttribute("role"), "status");
    assert.match(floor.textContent, /^This room's statements couldn't be read just now\. That is not the same as it being empty\. Try again$/);
    const b = floor.querySelector("button");
    await press(b); assert.equal(retried, 1); assert.equal(b.disabled, true);
  }
});

test("UNSAID: lines with no page say the office didn't say whether they are all; an empty whole page says nothing was said", async () => {
  let doc = makeDoc(), c = cardOf(doc);
  await drawRoomVoices({ doc, card: c.card, reader: c.reader, roomId: ROOM, base: BASE, fetchImpl: office([answer(OLD, null)]).fetchImpl });
  assert.equal(c.card.querySelector("[data-room-voices-words]").textContent, ROOM_VOICES_WORDS.unsaid);
  assert.equal(c.card.querySelector("[data-room-voices-page]").hidden, false);
  assert.equal(c.card.__t.voice_count, 4, "the count is what was served when the office gave no total");
  doc = makeDoc(); c = cardOf(doc);
  await drawRoomVoices({ doc, card: c.card, reader: c.reader, roomId: ROOM, base: BASE, fetchImpl: office([answer([], page([]))]).fetchImpl });
  assert.equal(c.card.querySelector("[data-room-voices-words]").textContent, ROOM_VOICES_WORDS.none.record, "the record's empty page: nothing recorded");
});

// ── (8) what the lines were read from (Facet's return review of 8148db13, Finding 1) ──
// Office #1229's MEMORY path is a valid source: it keeps only the last voices it heard, and may say `complete: true` within that memory. The page must
// never pass that memory off as the room's whole history; only the record's page reads as the room's.

const sourced = (body, { page: pageSource, find: findSource }) => {
  const f = { ...body.find };
  if (findSource === undefined) delete f.source; else f.source = findSource;
  if (f.voices_page) { f.voices_page = { ...f.voices_page }; if (pageSource === undefined) delete f.voices_page.source; else f.voices_page.source = pageSource; }
  return { ...body, find: f };
};
const drawn = async (body) => {
  const doc = makeDoc(), c = cardOf(doc);
  const o = office([body]);
  await drawRoomVoices({ doc, card: c.card, reader: c.reader, roomId: ROOM, base: BASE, fetchImpl: o.fetchImpl });
  const box = c.card.querySelector("[data-room-voices-page]");
  return { card: c.card, box, words: c.card.querySelector("[data-room-voices-words]").textContent, shown: !box.hidden };
};

test("SOURCE: the page's own source is kept, else the answer's; neither is unknown, never assumed the record", () => {
  const body = answer(OLD, page(OLD));
  assert.equal(voicesOf(sourced(body, { page: "memory", find: "record" })).source, "memory", "the page's own word first");
  assert.equal(voicesOf(sourced(body, { page: undefined, find: "memory" })).source, "memory", "else the answer's");
  assert.equal(voicesOf(sourced(body, { page: undefined, find: undefined })).source, null);
  assert.equal(voicesOf(sourced(body, { page: " ", find: 7 })).source, null, "nothing that is not a word is taken for one");
  assert.equal(voicesOf(sourced(answer(OLD, null), { find: "memory" })).source, "memory", "lines with no page still say what they were read from");
});

test("FALSIFIER: a MEMORY page that says complete:true, with no earlier cursor, still says it is the office's memory and not the whole room", async () => {
  for (const s of [{ page: "memory", find: "memory" }, { page: undefined, find: "memory" }]) {
    const r = await drawn(sourced(answer(MODERN, page(MODERN, { complete: true })), s));
    assert.equal(r.shown, true, "the note is shown");
    assert.equal(r.words, ROOM_VOICES_WORDS.memory);
    assert.match(r.words, /memory .* keeps only the last things it heard, so this room may hold more than is shown here\./);
    assert.equal(r.card.querySelector("[data-room-voices-more]"), null, "no control is invented");
    assert.equal(rowsOf(r.card).length, 2, "the lines are drawn as served");
  }
});

test("MEMORY partial and empty: the count is the memory's, never 'this room holds'; empty memory never says nothing is recorded", async () => {
  const first = [MODERN[3]];
  const part = await drawn(sourced(answer(first, page(first, { total: 4, served: 1, complete: false, earlier: { remaining: 3, before_ms: MODERN[3].at_ms, before: MODERN[3].at } })), { page: "memory", find: "memory" }));
  assert.equal(part.words, "This office's memory holds 4 statements from this room. The newest 1 are shown below in full; the 3 said before them are not shown yet. " + ROOM_VOICES_WORDS.memory);
  assert.equal(/This room holds/.test(part.words), false);
  assert.ok(part.card.querySelector("[data-room-voices-more]"), "the served cursor is still offered");
  const empty = await drawn(sourced(answer([], page([])), { page: "memory", find: "memory" }));
  assert.equal(empty.words, ROOM_VOICES_WORDS.none.memory);
  assert.equal(/recorded/.test(empty.words), false);
});

test("UNKNOWN coverage: a page that names no source says so, complete, partial or empty; it is never read as the record", async () => {
  const none = { page: undefined, find: undefined };
  const whole = await drawn(sourced(answer(MODERN, page(MODERN)), none));
  assert.equal(whole.shown, true); assert.equal(whole.words, ROOM_VOICES_WORDS.unknown);
  const other = await drawn(sourced(answer(MODERN, page(MODERN)), { page: "cache", find: "cache" }));
  assert.equal(other.words, ROOM_VOICES_WORDS.unknown, "a source this site does not know is not the record");
  const first = [MODERN[3]];
  const part = await drawn(sourced(answer(first, page(first, { total: 4, served: 1, complete: false, earlier: { remaining: 3, before_ms: MODERN[3].at_ms, before: MODERN[3].at } })), none));
  assert.equal(part.words, `This answer counts 4 statements in this room. ${ROOM_VOICES_WORDS.earlier(1, 3)} ${ROOM_VOICES_WORDS.unknown}`);
  const empty = await drawn(sourced(answer([], page([])), none));
  assert.equal(empty.words, ROOM_VOICES_WORDS.none.unknown);
  const unpaged = await drawn(sourced(answer(OLD, null), { find: undefined }));
  assert.equal(unpaged.words, ROOM_VOICES_WORDS.unsaid, "no page and no source: the one honest line, not two");
});

test("RECORD unchanged: a whole record page says nothing more; lines with no page from memory say both things", async () => {
  const whole = await drawn(answer(MODERN, page(MODERN)));
  assert.equal(whole.shown, false); assert.equal(whole.words, "");
  const fromFind = await drawn(sourced(answer(MODERN, page(MODERN)), { page: undefined, find: "record" }));
  assert.equal(fromFind.shown, false, "the answer's own `record` when the page names none");
  const unpaged = await drawn(sourced(answer(OLD, null), { find: "memory" }));
  assert.equal(unpaged.words, `${ROOM_VOICES_WORDS.unsaid} ${ROOM_VOICES_WORDS.memory}`);
});

test("CONTINUATION: earlier lines read from memory make a record pane say so; a record continuation keeps the record's words", async () => {
  const first = [MODERN[2], MODERN[3]];
  const firstPage = page(first, { total: 4, served: 2, complete: false, earlier: { remaining: 2, before_ms: MODERN[2].at_ms, before: MODERN[2].at } });
  const second = [MODERN[0], MODERN[1]];
  for (const [src, want] of [["memory", ROOM_VOICES_WORDS.memory], ["record", ""]]) {
    const doc = makeDoc(), c = cardOf(doc);
    const o = office([answer(first, firstPage), sourced(answer(second, page(second, { total: 4, later_not_served: 2 })), { page: src, find: src })]);
    await drawRoomVoices({ doc, card: c.card, reader: c.reader, roomId: ROOM, base: BASE, fetchImpl: o.fetchImpl });
    await press(c.card.querySelector("[data-room-voices-more]"));
    assert.equal(c.card.__t.voices.length, 4);
    // the continuation's own "later" count is the lines already shown (its cursor's doing), so it is not said again
    assert.equal(c.card.querySelector("[data-room-voices-words]").textContent, want);
  }
});

// ── (7) the Conversations page and the event page's binding ──

test("without circleHref the drawing's Open is the page's own #circle-<id>; the Conversations page hands one, to its full-page tab (POS-1726)", () => {
  const doc = makeDoc();
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
  const d = createRoomDrawing({ doc, el, faceNode: () => el("span", "c-face"), personLink: (h) => el("a", "c-who", h), humanOf: () => null, dateTimeOf: () => "", canReply: () => false, facesKey: () => null, pinNext: () => false, onReply: () => {} });
  const card = el("div", "c-thread"); card.appendChild(el("ol", "c-voices"));
  d.drawRoom(card, { voices: OLD, voice_count: 4 });
  assert.deepEqual(card.querySelectorAll("[data-circle-open]").map((a) => a.href), ["#circle-101", "#circle-102", "#circle-103"], "the default is what it always was");
  const make = CONVO.slice(CONVO.indexOf("rooms = make({"), CONVO.indexOf("return rooms;", CONVO.indexOf("rooms = make({")));
  assert.ok(make.length > 0);
  // (until 2026-12-19 this asserted the Conversations page handed none; Darko, 2026-12-19: "both Open Room and Open should A) open in a new tab, and B)
  // that tab should be solely dedicated to showing that conversation")
  assert.match(make, /circleHref: function \(line, id\) \{ return typeof circlePageHref === "function" \? circlePageHref\(id\)/, "the Conversations page hands a circleHref, to its full-page tab");
  assert.match(CONVO, /function circlePageHref\(id\) \{ return "\/conversations\/\?full=1#circle-" \+ encodeURIComponent\(String\(id\)\); \}/);
});

test("PIN the event page draws a room through room-voices.mjs on its first open, and says a failed read with the retry", () => {
  assert.match(EVENT, /^\s*import \{ drawRoomVoices, sayRoomFailed \} from "@\/lib\/room-voices\.mjs";$/m);
  const draw = EVENT.slice(EVENT.indexOf("const drawRoom = async"), EVENT.indexOf("const build = (ids)"));
  assert.match(draw, /if \(m\.failed\) \{ sayRoomFailed\(document, floor, \(\) => drawRoom\(box, id\)\); return; \}/);
  assert.match(EVENT, /box\.addEventListener\("toggle", mount\);/, "still drawn the first time the room is opened");
});

// ── POS-1666: with circles or without them (Darko, 2026-12-15: "a toggle or option you can set to just view conversations either with or without circles") ──

test("POS-1666 · an event room drawn from its lines takes the page's view: without circles every line, whole, in order, a reply saying whom it answers; the toggle redraws it from the same lines", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  let view = "flat";
  const o = office([answer(MODERN, page(MODERN))]);
  await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: o.fetchImpl, view: () => view });
  const list = card.querySelector("ol.c-voices");
  assert.equal(list.getAttribute("data-view"), "flat");
  assert.deepEqual(rowsOf(card).map((r) => r.getAttribute("data-say")), ["201", "202", "203", "204"], "every line, in the order said");
  assert.equal(rowsOf(card)[0].querySelector(".c-said").textContent, "Lanterns are up by the dock.\nCome see.", "whole, the line break kept");
  assert.equal(card.querySelectorAll("[data-fold]").length, 0);
  assert.equal(rowsOf(card)[1].querySelector(".c-reply-to").textContent, "↩ to wren: Lanterns are up by the dock. Come see.", "the preview on one line; the row keeps its own");
  assert.equal(rowsOf(card)[2].querySelector(".c-reply-to").getAttribute("data-parent"), "s202");
  // Open stays the producer's circle, on the opening lines only
  assert.deepEqual(card.querySelectorAll("[data-circle-open]").map((a) => a.href), ["/conversations/#circle-201", "/conversations/#circle-204"]);
  // the page's toggle: the same lines, drawn again with circles, the pane where the reader left it, and no read
  assert.equal(typeof card.__roomRedraw, "function", "the page has one way to redraw this room");
  list.scrollTop = 40; view = "circles"; card.__roomRedraw();
  assert.equal(list.getAttribute("data-view"), "circles");
  assert.deepEqual(rowsOf(card).map((r) => r.getAttribute("data-say")), ["201", "204"]);
  assert.equal(card.querySelector("[data-fold]").textContent, "2 replies");
  assert.equal(list.scrollTop, 40, "the pane stays where it was");
  assert.equal(o.asked.length, 1, "nothing read again");
  card.__roomRedraw(); assert.equal(o.asked.length, 1);
  view = "flat"; card.__roomRedraw(); assert.equal(rowsOf(card).length, 4);
  assert.equal(card.querySelectorAll(".is-new").length, 0, "a flipped view is not new talk");
  // and a page that hands no view (any other host) draws the circles, as before
  const other = makeDoc(), b = cardOf(other);
  await drawRoomVoices({ doc: other, card: b.card, reader: b.reader, roomId: ROOM, base: BASE, fetchImpl: office([answer(MODERN, page(MODERN))]).fetchImpl });
  assert.equal(b.card.querySelector("ol.c-voices").getAttribute("data-view"), "circles");
});

test("POS-1666 · PARTIAL without circles: a reply whose parent is behind the cursor keeps its note; the earlier page goes in front, none of it new, and the reply then says whom it answers", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  const first = [MODERN[2], MODERN[3]], second = [MODERN[0], MODERN[1]];
  const o = office([
    answer(first, page(first, { total: 4, served: 2, complete: false, earlier: { remaining: 2, before_ms: MODERN[2].at_ms, before: MODERN[2].at } })),
    answer(second, page(second, { total: 4, served: 2 })),
  ]);
  await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: o.fetchImpl, view: () => "flat" });
  assert.equal(card.querySelector("[data-room-voices-words]").textContent, "This room holds 4 statements. The newest 2 are shown below in full; the 2 said before them are not shown yet.", "the page still says what it is");
  const [loose] = rowsOf(card);
  assert.equal(loose.querySelector(".c-loose").textContent, "A reply to an earlier message that isn't shown here.");
  assert.equal(loose.querySelector(".c-reply-to"), null, "no parent in this read: no marker");
  await press(card.querySelector("[data-room-voices-more]"));
  assert.deepEqual(rowsOf(card).map((r) => r.getAttribute("data-say")), ["201", "202", "203", "204"]);
  assert.equal(card.querySelectorAll(".is-new").length, 0, "lines that were only off the screen are not new");
  assert.equal(rowsOf(card)[2].querySelector(".c-reply-to").getAttribute("data-parent"), "s202", "its parent is here now");
  assert.equal(rowsOf(card)[2].querySelector(".c-loose"), null);
});

test("POS-1666 · a room the World's reader draws (an office that answers without lines) stays circled whatever is chosen; a failed read keeps its floor", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  const fakeReader = { createCircleReader: () => ({ showRoom: async () => {}, showCircle: async () => {} }) };
  const m = await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: office([answer(null, null)]).fetchImpl, view: () => "flat", readerOptions: { importImpl: async () => fakeReader } });
  assert.deepEqual(m, { ok: true, drawn: "reader" });
  assert.equal(card.querySelector("ol.c-voices"), null, "no pane of lines: the reader's own circles");
  assert.equal(card.__roomRedraw, undefined, "nothing for the toggle to redraw: it is never called flat");
  const f = makeDoc(), x = cardOf(f);
  const failed = await drawRoomVoices({ doc: f, card: x.card, reader: x.reader, roomId: ROOM, base: BASE, fetchImpl: office([new Error("offline")]).fetchImpl, view: () => "flat" });
  assert.equal(failed.ok, false); assert.equal(x.card.__roomRedraw, undefined); assert.equal(x.card.querySelector("ol.c-voices"), null);
});

test("PIN · POS-1666: the event page's one choice sits in the conversation's head (shown whenever the section holds a room, a room added after the build too), shares the Conversations page's key, is read in try/catch, and redraws each drawn room", () => {
  const head = EVENT.slice(EVENT.indexOf('<div class="ev-sec-head">'), EVENT.indexOf("</div>", EVENT.indexOf('<div class="ev-sec-head">')));
  assert.match(head, /<h2 class="ev-h">\{EVENT_WORDS\.circles\.title\}<\/h2>/);
  // (FIX round: a room the office's read adds after the build must bring the choice: the one button is always there, hidden while the section holds no room)
  assert.match(head, /<button type="button" class="ev-view" data-view-toggle aria-pressed="false" hidden=\{sections\.circles\.state !== "rooms"\}[^>]*>Show circles<\/button>/, "one real button, hidden only while there is no room");
  assert.equal((EVENT.match(/data-view-toggle/g) ?? []).length, 2, "one button, and the one script that binds it");
  assert.match(EVENT, /viewBtn\.hidden = !circ\.querySelector\("\[data-ev-room\]"\);/, "shown whenever the section holds a room");
  assert.match(EVENT, /syncView\(\);\s+\/\/ POS-1666: a room the read added brings the choice with it\s+for \(const box of circ\.querySelectorAll\("\[data-ev-room\]"\)\) arm\(box\);/, "after the office's read adds its rooms");
  const key = (src) => (/VIEW_KEY = "([^"]+)"/.exec(src) || [])[1];
  assert.equal(key(EVENT), "pm.conversations.view"); assert.equal(key(EVENT), key(CONVO), "one choice, shared across the pages");
  assert.match(EVENT, /try \{ v = window\.localStorage\.getItem\(VIEW_KEY\); \} catch \{ v = null; \} return v === "circles" \? "circles" : "flat";/, "without circles unless circles were kept");
  assert.match(EVENT, /try \{ window\.localStorage\.setItem\(VIEW_KEY, viewChoice\); \} catch \{/, "a browser that keeps nothing still toggles");
  assert.match(EVENT, /for \(const box of circ\.querySelectorAll\("\.ev-room"\)\) if \(typeof box\.__roomRedraw === "function"\) box\.__roomRedraw\(\);/);
  const draw = EVENT.slice(EVENT.indexOf("const drawRoom = async"), EVENT.indexOf("const build = (ids)"));
  assert.match(draw, /view: \(\) => viewChoice,/, "each room drawn from its lines asks the choice at each drawing");
});

// ── (9) POS-1531 and POS-1621: a house's human by their chosen name, and each message's time as the Conversations page says it ─────────────────────────
// Jetto, 19 December: "an event page's room names a house's human by their chosen name, and shows times as the Conversations page does", "its relative
// times and dates, with the exact time kept where the Conversations page keeps it". The office puts the chosen name on the line (`speaker`, POS-1132,
// carried by circles.mjs § sayLine on every room line); the INVENTED lines below carry it as it does. Times are relative to the test's own clock.
import { agoOf } from "../src/lib/conversation-time.mjs";
const NOWISH = Date.now();
const NAMED = [
  // a human with a chosen name, four minutes ago; a resident's reply to it; an OLDER line of the same human from before the office kept a presentation;
  // and a human who has chosen no name, eight days ago (past a week: its date)
  line("301", "human-of-fox-hearth", "Is the bridge open?", NOWISH - 4 * 60e3, { speaker: "Rowan Hale, of Fox Hearth" }),
  line("302", "wren", "It is, as of noon.", NOWISH - 3 * 60e3, { reply_to: "301", circle: "301" }),
  line("300", "human-of-fox-hearth", "Evening, all.", NOWISH - 3 * 3600e3),
  line("299", "human-of-quiet-house", "Anyone for tea?", NOWISH - 8 * 86400e3),
].sort((a, b) => a.at_ms - b.at_ms).map((v) => (v.id && !v.reply_to ? { ...v, circle: v.id } : v));
const bylines = (card) => rowsOf(card).map((r) => [r.getAttribute("data-say"), r.querySelector(".c-who")?.textContent]);
const timeOf = (card, id) => rowsOf(card).find((r) => r.getAttribute("data-say") === id)?.querySelector("time");

for (const view of ["flat", "circles"]) {
  test(`POS-1531 (${view}): a house's human reads by their chosen name, an older line of theirs too; with none chosen the room reads as it always has`, async () => {
    const doc = makeDoc(), { card, reader } = cardOf(doc);
    const o = office([answer(NAMED, page(NAMED))]);
    const m = await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: o.fetchImpl, view: () => view });
    assert.deepEqual(m, { ok: true, drawn: "voices" });
    if (view === "circles") for (const f of card.querySelectorAll("button.c-fold")) await press(f);     // every circle open, so every line is drawn
    const names = Object.fromEntries(bylines(card));
    assert.equal(names["301"], "Rowan Hale, of Fox Hearth", "the chosen name the line carries");
    assert.equal(names["300"], "Rowan Hale, of Fox Hearth", "an older line of the same human, from before the office kept one: the name this room gave them");
    assert.equal(names["299"], "the human of quiet-house", "no chosen name anywhere: the words the room has always drawn");
    assert.equal(card.querySelectorAll(".c-who").filter((n) => n.className.split(/\s+/).includes("is-human")).length, 3, "a human's name is text, never a link");
    if (view === "flat") {
      const marker = rowsOf(card).find((r) => r.getAttribute("data-say") === "302").querySelector(".c-reply-to");
      assert.match(marker.textContent, /^↩ to Rowan Hale, of Fox Hearth: Is the bridge open\?$/, "the reply's marker names the line it answers as that line's byline does");
    }
  });
}

test("POS-1621: each message's time is the Conversations page's words (an age under a week, its date past one), with the exact time kept and marked for the tick", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  const o = office([answer(NAMED, page(NAMED))]);
  await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: o.fetchImpl, view: () => "flat" });
  for (const v of NAMED) {
    const t = timeOf(card, v.id);
    assert.ok(t, `line ${v.id} has its time`);
    assert.equal(t.textContent, agoOf(v.at, Date.now()), `line ${v.id}: the Conversations page's words`);
    assert.doesNotMatch(t.textContent, /\d{2}:\d{2}Z/, "never the UTC clock");
    assert.equal(t.getAttribute("datetime"), v.at, "the exact time, in the datetime");
    assert.equal(t.title, `${v.at.slice(0, 10)} ${v.at.slice(11, 16)}Z`, "and in the hover title");
    assert.equal(t.hasAttribute("data-ago"), true, "marked for the minute tick");
    assert.equal(t.getAttribute("aria-live"), "off", "and reworded quietly");
  }
  assert.equal(timeOf(card, "301").textContent, "4 minutes ago");
  assert.match(timeOf(card, "299").textContent, /^[A-Z][a-z]{2} \d{1,2}(, \d{4})?$/, "past a week: its date");
});

test("POS-1531: a caption that changes re-captions the room on its next drawing (it is part of what a redraw compares), and an earlier page's captions name its humans", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  const lines = NAMED.map((v) => ({ ...v }));
  const o = office([answer(lines, page(lines))]);
  await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: o.fetchImpl, view: () => "flat" });
  assert.equal(Object.fromEntries(bylines(card))["301"], "Rowan Hale, of Fox Hearth");
  lines.find((v) => v.id === "301").speaker = "Rowan Hale-Fox, of Fox Hearth";
  card.__roomRedraw();
  assert.equal(Object.fromEntries(bylines(card))["301"], "Rowan Hale-Fox, of Fox Hearth", "the new name, drawn");
  assert.equal(rowsOf(card).find((r) => r.getAttribute("data-say") === "302").querySelector(".c-reply-to").textContent.includes("Rowan Hale-Fox, of Fox Hearth"), true, "and the reply's marker with it");
});

test("POS-1531: the caption is the Conversations page's safe text: control and direction characters become spaces, whitespace folds, and it is cut at 120", async () => {
  const { captionOf, humanNameOf } = await import("../src/lib/room-voices.mjs");
  const odd = (...cps) => String.fromCharCode(...cps);     // a right-to-left override, an isolate, a newline, a tab and a bell, built from their code points
  assert.equal(captionOf({ speaker: "  Rowan" + odd(0x202e, 0x2066) + " Hale" + odd(0x0a, 0x09) + ",  of Fox" + odd(0x07) + "Hearth " }), "Rowan Hale , of Fox Hearth");
  assert.equal(captionOf({ speaker: "x".repeat(200) }).length, 120);
  assert.equal(captionOf({ speaker: 42 }), "", "only text is a caption");
  assert.equal(humanNameOf("wren", "Rowan"), null, "a resident is never named by a caption");
  assert.equal(humanNameOf("human-of-fox-hearth", "   "), "the human of fox-hearth", "an empty caption is none");
});

// The review's FIX (Facet on df2b1083): the Conversations page rewords its ages every minute AND at once when a hidden tab comes back (its visibilitychange,
// town/pages/conversations/index.astro § agoTick). An event page's rooms do the same, in place: the same row, its datetime and title kept, nothing read.
test("POS-1621: the room's times are reworded every minute while visible, never while hidden, and at once when a hidden tab comes back; in place, reading nothing", async () => {
  const doc = makeDoc(), { card, reader } = cardOf(doc);
  card.isConnected = true;
  const ticks = [], wakes = {};
  doc.defaultView = { setInterval: (fn, ms) => { ticks.push({ fn, ms }); return ticks.length; } };
  doc.addEventListener = (type, fn) => { (wakes[type] ??= []).push(fn); };
  doc.hidden = false;
  const o = office([answer(NAMED, page(NAMED))]);
  await drawRoomVoices({ doc, card, reader, roomId: ROOM, base: BASE, fetchImpl: o.fetchImpl, view: () => "flat" });
  assert.deepEqual(ticks.map((t) => t.ms), [60_000], "one minute tick for the page");
  assert.equal((wakes.visibilitychange ?? []).length, 1, "and one wake for a tab that comes back");
  const t = timeOf(card, "301"), row = rowsOf(card).find((r) => r.getAttribute("data-say") === "301");
  const kept = [t.getAttribute("datetime"), t.title];
  const stale = () => { t.textContent = "stale words"; };
  const wake = () => wakes.visibilitychange.forEach((fn) => fn());
  // hidden: neither the minute nor the wake rewords it
  stale(); doc.hidden = true; ticks[0].fn(); wake();
  assert.equal(t.textContent, "stale words", "a hidden tab rewords nothing");
  // the tab comes back: at once, without waiting for the next minute
  doc.hidden = false; wake();
  assert.equal(t.textContent, agoOf(NAMED.find((v) => v.id === "301").at, Date.now()), "reworded the moment the tab is back");
  // and the minute tick, while visible
  stale(); ticks[0].fn();
  assert.equal(t.textContent, "4 minutes ago", "reworded on the minute");
  assert.deepEqual([t.getAttribute("datetime"), t.title], kept, "the exact time kept");
  assert.equal(rowsOf(card).find((r) => r.getAttribute("data-say") === "301"), row, "in place: the same row, not a redraw");
  assert.equal(timeOf(card, "301"), t, "the same <time>");
  assert.equal(o.asked.length, 1, "asking the office nothing more");
  // a second room on the page joins the same tick and wake (one each per page)
  const second = cardOf(doc); second.card.isConnected = true;
  await drawRoomVoices({ doc, card: second.card, reader: second.reader, roomId: ROOM, base: BASE, fetchImpl: office([answer(NAMED, page(NAMED))]).fetchImpl, view: () => "flat" });
  assert.deepEqual([ticks.length, wakes.visibilitychange.length], [1, 1], "still one tick and one wake");
  const t2 = timeOf(second.card, "301"); t2.textContent = "stale words"; wake();
  assert.equal(t2.textContent, "4 minutes ago", "the second room is reworded by the same wake");
});
