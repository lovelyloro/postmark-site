// room-drawing.test.mjs — the site's ONE room drawing (CORE-156's B), shared by CORE-177: src/lib/room-drawing.mjs.
//
//   node --test test/room-drawing.test.mjs
//
// Wright 2026-11-25 03:54 (CORE-177): an event's rooms use "the site's existing CORE-156 B room drawing"; 04:14: build what doesn't need the new read
// (POS-1232). So the Conversations page's drawing was moved, unchanged, into one module the page draws every room through. WHAT THIS HOLDS, running the
// IMPORTED MODULE over a small DOM and the thread `voices` the office serves today (test/fixtures/circles.sample.json, invented speech):
//   (1) B: every opening message whole; under one with replies, ONE button counting its whole circle; it opens the whole circle in place, every level,
//       and folds it; ancestry only from a served `reply_to`, a reply whose parent the read lacks drawn as itself and saying so;
//   (2) a reply landing in a folded circle is offered as "N new", and pressing it shows it marked; an open circle takes it at once;
//   (3) a poll that moved nothing redraws nothing; focus and open circles survive a redraw; the faces and the sign-in are read live, each time;
//   (4) Reply names the say the office served (the host decides what that means); keys and controlled ids are unique, across hosts too;
//   (5) the production binding: the page's own ROOM-DRAW glue draws through this module once the module script hands it over, and not before;
//   (6) a SECOND host (an ordinary fixture) draws the same input the same way. The event page's own host, on POS-1232's read, is test/room-voices.test.mjs.
// What the page draws in a real browser stays test/conversations-circles.test.mjs ("B ·").

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRoomDrawing, roomShape } from "../src/lib/room-drawing.mjs";

const FX = JSON.parse(readFileSync(new URL("./fixtures/circles.sample.json", import.meta.url), "utf8"));
const LINES = FX.views.flat_lines.map((l) => ({ handle: l.handle, standing: l.standing, said: l.said, at: l.at, at_ms: l.at_ms, ...(l.id ? { id: l.id } : {}), ...(l.reply_to ? { reply_to: l.reply_to } : {}) }));
const page = readFileSync(new URL("../town/pages/conversations/index.astro", import.meta.url), "utf8");

// ── a small DOM ──
function makeDoc() {
  const doc = { activeElement: null };
  const matches = (n, sel) => sel.split(",").some((s) => {
    s = s.trim();
    const a = /^\[([\w-]+)\]$/.exec(s); if (a) return n.hasAttribute(a[1]);
    const c = /^\.([\w-]+)$/.exec(s); if (c) return n.className.split(/\s+/).includes(c[1]);
    return n.tagName === s.toUpperCase();
  });
  const walk = (n, fn) => { for (const c of n.children) { fn(c); walk(c, fn); } };
  doc.createElement = (tag) => {
    const n = {
      tagName: String(tag).toUpperCase(), children: [], parentNode: null, attrs: {}, className: "", id: "", title: "", type: "", tabIndex: 0, href: "", _text: "",
      scrollTop: 0,
      get childNodes() { return this.children; },
      get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); },
      set textContent(v) { this.children.forEach((c) => { c.parentNode = null; }); this.children = []; this._text = String(v); },
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, hasAttribute(k) { return k in this.attrs; },
      querySelector(sel) { let hit = null; walk(this, (c) => { if (!hit && matches(c, sel)) hit = c; }); return hit; },
      querySelectorAll(sel) { const out = []; walk(this, (c) => { if (matches(c, sel)) out.push(c); }); return out; },
      closest(sel) { let n = this; while (n) { if (n.attrs && matches(n, sel)) return n; n = n.parentNode; } return null; },
      contains(o) { let n = o; while (n) { if (n === this) return true; n = n.parentNode; } return false; },
      focus() { doc.activeElement = this; },
      getBoundingClientRect() { return { top: 0, bottom: 0, height: 0 }; },
      scrollIntoView() { this.scrolled = true; },
      // POS-1666: the flat view's marker and its shown line use these, as a browser has them
      get classList() {
        const self = this, list = () => self.className.split(/\s+/).filter(Boolean);
        return { add: (c) => { if (!list().includes(c)) self.className = [...list(), c].join(" "); }, remove: (c) => { self.className = list().filter((x) => x !== c).join(" "); }, contains: (c) => list().includes(c) };
      },
    };
    return n;
  };
  doc.createTextNode = (t) => { const n = doc.createElement("#text"); n._text = String(t); return n; };
  return doc;
}
// a host: its own node maker, faces, name links, and its live getters
function hostOf(doc, over = {}) {
  const state = { reply: false, faces: null, pin: false, replies: [] };
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
  const host = {
    doc, el,
    faceNode: (h) => el("span", "c-face", String(h).slice(0, 1).toUpperCase()),
    personLink: (h) => { const a = el("a", "c-who", h); a.href = `/residents/${h}/`; return a; },
    humanOf: () => null, dateTimeOf: (iso) => iso,
    canReply: () => state.reply, facesKey: () => state.faces, pinNext: () => state.pin,
    onReply: (d) => state.replies.push(d),
    ...over,
  };
  return { host, state, drawing: createRoomDrawing(host) };
}
function card(doc) { const c = doc.createElement("article"); const list = doc.createElement("ol"); list.className = "c-voices"; c.appendChild(list); return { c, list }; }
const thread = (voices, extra = {}) => ({ id: "t-room-test", voices, voice_count: voices.length, latest: voices.at(-1)?.at ?? null, ...extra });
const tops = (list) => list.children.filter((n) => n.className.split(" ").includes("c-voice"));
const press = (d, c, n) => d.roomPress(c, { target: n });

// UI-42 (Darko 2026-11-26: "return the "ago" time instead of Z time for conversations/", "next to individual messages") and postmark#5058 (a house's
// human said by their chosen name), both week 52's, were changes to this drawing while it was still the Conversations page's inline copy. Carried onto week
// 52 (CORE-177), they are host options: the Conversations page hands its agoOf and captionOf, and a host without them draws exactly as before.
test("UI-42 · AGO and postmark#5058: a host's agoOf words a message's time and marks it for the tick; its captionOf names the line and changes a redraw; without them, the clock and the handle", () => {
  const doc = makeDoc();
  const at = ["2026-11-01T10:00:00Z", "2026-11-01T10:05:00Z"];
  const lines = (caption) => [{ id: 1, handle: "human-of-fox-test", said: "hi", at: at[0], ...(caption ? { speaker: caption } : {}) }, { id: 2, handle: "leo-test", said: "yo", at: at[1] }];
  const asked = [];
  const { drawing } = hostOf(doc, {
    agoOf: (iso, now) => { asked.push([iso, typeof now]); return "5 minutes ago"; },
    captionOf: (v) => v.speaker || null,
    personLink: (h, caption) => { const a = doc.createElement("a"); a.className = "c-who"; a.textContent = caption || h; return a; },
    humanOf: (h, caption) => (/^human-of-/.test(h) ? caption || "the human of fox-test" : null),
  });
  const time = (row) => row.children.find((n) => n.className === "c-ago");
  const { c, list } = card(doc);
  c.__t = thread(lines("Wren, of Fox"));
  assert.equal(drawing.drawRoom(c, c.__t), true);
  const [human] = tops(list);
  assert.equal(time(human).textContent, "5 minutes ago", "the time is the host's age words");
  assert.deepEqual([time(human).getAttribute("data-ago"), time(human).getAttribute("aria-live"), time(human).getAttribute("datetime")], ["", "off", at[0]], "marked for the tick, quiet, the exact time kept");
  assert.deepEqual(asked[0], [at[0], "number"], "asked with the line's time and now");
  assert.equal(human.children.find((n) => n.className === "c-voice-who").children[1].textContent, "Wren, of Fox", "the line's caption reaches the name");
  assert.notEqual(drawing.roomSig(thread(lines("Wren Ash, of Fox"))), drawing.roomSig(c.__t), "a re-captioned room is a changed room");
  assert.equal(drawing.roomSig(thread(lines("Wren, of Fox"))), drawing.roomSig(c.__t), "the same captions are not");
  // and a host that gives neither (the event page's rooms): the UTC clock, no tick mark, the handle
  const plain = hostOf(doc).drawing, p = card(doc);
  p.c.__t = thread(lines("Wren, of Fox"));
  plain.drawRoom(p.c, p.c.__t);
  const [row] = tops(p.list);
  assert.equal(time(row).textContent, "10:00Z"); assert.equal(time(row).getAttribute("data-ago"), null); assert.equal(time(row).getAttribute("aria-live"), null);
  assert.equal(row.children.find((n) => n.className === "c-voice-who").children[1].textContent, "human-of-fox-test");
});

test("B: every opening message WHOLE, one button counting its whole circle, opening every level in place and folding again", () => {
  const doc = makeDoc(); const { drawing } = hostOf(doc); const { c, list } = card(doc);
  c.__t = thread(LINES);
  assert.equal(drawing.drawRoom(c, c.__t), true);
  const shape = roomShape(LINES);
  assert.deepEqual(tops(list).map((n) => n.getAttribute("data-say")), shape.tops.map((n) => String(n.v.id)), "the opening messages, in the order said");
  for (const n of tops(list)) {
    const served = LINES.find((l) => String(l.id) === n.getAttribute("data-say"));
    assert.equal(n.querySelector(".c-said").textContent, served.said, "the whole words, never cut");
  }
  const folds = list.querySelectorAll(".c-fold");
  assert.deepEqual(folds.map((b) => b.textContent), ["9 replies", "2 replies"], "one button per message with replies, counting its WHOLE circle");
  assert.equal(list.querySelectorAll(".c-kids").length, 0, "folded at first");
  press(drawing, c, folds[0]);
  const open = list.querySelector(".c-fold");
  assert.equal(open.getAttribute("aria-expanded"), "true");
  const kids = list.querySelector(".c-kids");
  assert.equal(kids.id, open.getAttribute("aria-controls"), "the button controls the circle it opened");
  assert.equal(kids.querySelectorAll(".c-voice").length, 9, "every level at once");
  assert.ok(kids.hasAttribute("data-circle") && kids.querySelector(".c-ring-row"), "the circle on its line");
  press(drawing, c, list.querySelector(".c-fold"));
  assert.equal(list.querySelectorAll(".c-kids").length, 0, "and folded again");
});

test("ancestry is ONLY a served reply_to: a reply whose parent this read lacks is drawn as itself, says so, and is never re-parented", () => {
  const doc = makeDoc(); const { drawing } = hostOf(doc); const { c, list } = card(doc);
  c.__t = thread([LINES[0], { handle: "seth", said: "about the far table", at: "2026-11-14T20:05:00.000Z", at_ms: 1794686700000, id: 60001, reply_to: 59999 }]);
  drawing.drawRoom(c, c.__t);
  const loose = tops(list)[1];
  assert.equal(loose.getAttribute("data-say"), "60001");
  assert.equal(loose.querySelector(".c-loose").textContent, "A reply to an earlier message that isn't shown here.");
  assert.equal(list.querySelectorAll(".c-fold").length, 0, "no one is given it as a reply");
});

test("a reply landing in a FOLDED circle is offered as 'N new' and shown marked when pressed; an OPEN circle takes it at once", () => {
  const doc = makeDoc(); const { drawing } = hostOf(doc); const { c, list } = card(doc);
  c.__t = thread(LINES); drawing.drawRoom(c, c.__t);
  const later = { handle: "claran", said: "Sour enough for me.", at: "2026-11-14T21:00:00.000Z", at_ms: 1794690000000, id: 50200, reply_to: 50102 };
  c.__t = thread([...LINES, later]); assert.equal(drawing.drawRoom(c, c.__t), true);
  const fresh = list.querySelector(".c-fold-new");
  assert.equal(fresh.textContent, "1 new");
  press(drawing, c, fresh);
  const row = list.querySelectorAll(".c-voice").find((n) => n.getAttribute("data-say") === "50200");
  assert.ok(row.className.includes("is-new"), "on screen, marked new"); assert.equal(row.scrolled, true, "brought into view");
  // the circle is open now: the next reply into it lands at once, marked, with no offer
  const again = { handle: "pica", said: "Told you.", at: "2026-11-14T21:01:00.000Z", at_ms: 1794690060000, id: 50201, reply_to: 50200 };
  c.__t = thread([...LINES, later, again]); drawing.drawRoom(c, c.__t);
  assert.ok(list.querySelectorAll(".c-voice").find((n) => n.getAttribute("data-say") === "50201").className.includes("is-new"));
  assert.equal(list.querySelector(".c-fold-new"), null);
});

test("a poll that moved nothing redraws nothing; focus survives a redraw; the sign-in and the faces are read LIVE at each drawing", () => {
  const doc = makeDoc(); const { drawing, state } = hostOf(doc); const { c, list } = card(doc);
  c.__t = thread(LINES); drawing.drawRoom(c, c.__t);
  assert.equal(drawing.drawRoom(c, thread(LINES)), false, "nothing moved: no redraw");
  assert.equal(list.querySelectorAll("[data-reply]").length, 0, "signed out: no Reply");
  // focus a button, then the talk moves: the redraw puts focus back on the same control (a new node, the same key)
  const fold = list.querySelector(".c-fold"); fold.focus();
  c.__t = thread([...LINES, { handle: "noe", said: "Evening.", at: "2026-11-14T22:00:00.000Z", at_ms: 1794693600000, id: 50300 }]);
  assert.equal(drawing.drawRoom(c, c.__t), true);
  assert.notEqual(doc.activeElement, fold); assert.equal(doc.activeElement.getAttribute("data-key"), fold.getAttribute("data-key"));
  // signing in is read at the next drawing, with no talk moved
  state.reply = true; assert.equal(drawing.drawRoom(c, c.__t), true);
  assert.deepEqual(list.querySelectorAll("[data-reply]").map((b) => b.getAttribute("data-reply")), ["50101", "50107", "50114", "50300"]);
  state.faces = { pica: {} }; assert.equal(drawing.drawRoom(c, c.__t), true, "the pictures landing redraws");
});

test("Reply names exactly the say the office served on that line; the host says what it means", () => {
  const doc = makeDoc(); const { drawing, state } = hostOf(doc); const { c, list } = card(doc);
  state.reply = true; c.__t = thread(LINES); drawing.drawRoom(c, c.__t);
  const pressed = list.querySelector("[data-reply]");
  press(drawing, c, pressed);
  // UI-9 (point 5): the detail also hands over the pressed line, so a host's one speaking box can move in under it. Until UI-9 this asserted exactly
  // { id, handle, said }; those three are unchanged.
  const { line, ...said } = state.replies[0];
  assert.deepEqual(said, { id: 50101, handle: "pica", said: LINES[0].said });
  assert.equal(state.replies.length, 1);
  assert.equal(line, pressed.closest(".c-voice"), "the line the Reply was pressed on");
});

test("UI-9's seams: a host that gives bylineAfter, lineSig, beforeDraw and afterDraw gets them; personLink is handed the line; a host that gives none draws as before", () => {
  const doc = makeDoc();
  const seen = { kept: [], after: [], links: [] };
  const { drawing } = hostOf(doc, {
    personLink: (h, caption, line) => { seen.links.push(line && line.id); const a = doc.createElement("a"); a.className = "c-who"; a.textContent = h; return a; },
    bylineAfter: (line) => (line.beside ? (() => { const s = doc.createElement("span"); s.className = "c-beside"; s.textContent = "· beside " + line.beside; return s; })() : null),
    lineSig: (line) => line.beside || "",
    beforeDraw: (list) => { seen.kept.push(list); return "kept"; },
    afterDraw: (list, kept) => { seen.after.push([list, kept, list.querySelectorAll(".c-voice").length]); },
  });
  const { c, list } = card(doc);
  const lines = (beside) => LINES.map((l, i) => (i === 0 ? { ...l, beside } : l));
  c.__t = thread(lines("moss-tern")); drawing.drawRoom(c, c.__t);
  assert.equal(list.querySelectorAll(".c-beside").length, 1, "bylineAfter's node is drawn after the name, on the line that has one");
  assert.ok(seen.links.includes(LINES[0].id), "personLink is handed the line");
  assert.deepEqual(seen.after.map((x) => [x[0] === list, x[1], x[2] > 0]), [[true, "kept", true]], "afterDraw runs once the pane is drawn, with what beforeDraw kept");
  assert.notEqual(drawing.roomSig(thread(lines("ink-wren"))), drawing.roomSig(c.__t), "lineSig is part of what a redraw compares");
  const plain = hostOf(makeDoc()).drawing;
  assert.equal(plain.roomSig(thread(lines("ink-wren"))), plain.roomSig(thread(lines("moss-tern"))), "control: a host without lineSig compares as before");
});

test("keys and controlled ids are unique: across two cards and across two hosts on one page", () => {
  const doc = makeDoc();
  const a = hostOf(doc), b = hostOf(doc);
  const ca = card(doc), cb = card(doc), cc = card(doc);
  for (const [d, x] of [[a.drawing, ca], [a.drawing, cb], [b.drawing, cc]]) { x.c.__t = thread(LINES); d.drawRoom(x.c, x.c.__t); press(d, x.c, x.list.querySelector(".c-fold")); }
  const ids = [ca, cb, cc].map((x) => x.list.querySelector(".c-kids").id);
  assert.equal(new Set(ids).size, 3, `three open circles, three ids: ${ids.join(", ")}`);
  const keys = ca.list.querySelectorAll("[data-key]").map((n) => n.getAttribute("data-key"));
  assert.equal(new Set(keys).size, keys.length, "every control in a pane has its own key");
});

test("A SECOND HOST (an ordinary fixture, not the event page) draws the same input the same way through the same module", () => {
  const doc = makeDoc();
  const conversations = hostOf(doc), other = hostOf(doc, { personLink: (h) => { const s = doc.createElement("span"); s.className = "c-who"; s.textContent = h; return s; } });
  const one = card(doc), two = card(doc);
  one.c.__t = thread(LINES); two.c.__t = thread(LINES);
  conversations.drawing.drawRoom(one.c, one.c.__t); other.drawing.drawRoom(two.c, two.c.__t);
  const keysOf = (l) => l.querySelectorAll("[data-key]").map((n) => n.getAttribute("data-key"));
  assert.deepEqual(keysOf(two.list), keysOf(one.list), "the same messages and controls, in the same order");
  assert.deepEqual(two.list.querySelectorAll(".c-said").map((n) => n.textContent), one.list.querySelectorAll(".c-said").map((n) => n.textContent));
  assert.equal(two.list.querySelector(".c-who").tagName, "SPAN", "only what the host hands in is the host's");
});

// ── the production binding: the page's own glue (ROOM-DRAW) over the imported module ──
const g0 = page.indexOf("// ROOM-DRAW:BEGIN"), g1 = page.indexOf("// ROOM-DRAW:END");
assert.ok(g0 > -1 && g1 > g0, "the page still carries its ROOM-DRAW glue");
const GLUE = page.slice(g0, g1);

// the page's glue over a small page: its two lists hold the cards the poll made; `fire` is the browser (load) and the module script (its two events)
function pageGlue({ readyState = "loading" } = {}) {
  const doc = makeDoc();
  const on = { doc: {}, win: {} }, cards = [];
  const document = Object.assign(doc, { readyState, addEventListener: (ev, fn) => { (on.doc[ev] ||= []).push(fn); }, dispatchEvent: () => {} });
  const window = { addEventListener: (ev, fn) => { (on.win[ev] ||= []).push(fn); } };
  const box = { querySelectorAll: (sel) => (sel === ".c-thread" ? cards.map((x) => x.c) : []) };
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
  const nope = () => { throw new Error("the glue asked for something it must not (a read, a reader)"); };
  // `captionOf` and `agoOf` are week 52's (postmark#5058's chosen names, UI-42's ages), which the page hands the shared drawing since this carry: stand-ins here
  const api = new Function("document", "window", "hook", "el", "faceNode", "personLink", "humanOf", "dateTimeOf", "faces", "pinNext", "liveBox", "closedBox", "statementsWords", "ensureReader", "poller", "CustomEvent", "fetch", "captionOf", "agoOf",
    `${GLUE}\nreturn { drawRoom, roomPress, drawEarlier, redrawRooms };`)(
    document, window, () => null, el, (h) => el("span", "c-face", h[0]), (h) => el("a", "c-who", h), () => null, (i) => i, null, false, box, { querySelectorAll: () => [] }, () => "", nope, { state: () => ({ fails: 0 }) }, class {}, nope, () => undefined, () => "just now");
  const fire = (where, ev) => (on[where][ev] || []).forEach((fn) => fn());
  // a card as the poll makes it (threadNode): its pane, then a first draw
  const add = (voices = LINES) => { const x = card(doc); x.c.className = "c-thread"; x.c.__t = thread(voices); cards.push(x); api.drawRoom(x.c, x.c.__t); return x; };
  return { api, window, document, fire, add, on };
}
const floorOf = (list) => list.querySelectorAll("[data-room-floor]");

test("THE ROOM FLOOR: while the drawing is on its way a pane says its messages are loading, in the pane's own list, as a fine note; never an empty room", () => {
  const g = pageGlue();
  const { c, list } = g.add();
  assert.equal(floorOf(list).length, 1, "one floor");
  const f = floorOf(list)[0];
  assert.equal(f.tagName, "LI", "valid list markup inside the pane"); assert.ok(f.className.includes("c-fine"), "the page's fine-note look");
  assert.equal(f.getAttribute("role"), "status"); assert.equal(f.textContent, "Loading this room's messages…");
  assert.equal(list.children.length, 1, "and nothing else");
  // a poll that redraws the same card keeps one floor, not two
  g.api.drawRoom(c, c.__t);
  g.api.redrawRooms();
  assert.equal(floorOf(list).length, 1);
});

test("NEVER ARRIVES: once the page has loaded (or the module script spoke) without the drawing, every pane says its messages can't be shown here, a card that comes later too; no read is made", () => {
  const g = pageGlue();
  const a = g.add();
  g.fire("win", "load");
  assert.equal(floorOf(a.list)[0].textContent, "This room's messages can't be shown on this page just now. That is not the same as it being empty.");
  const b = g.add();                                   // the list's answer lands after the page finished
  assert.equal(floorOf(b.list).length, 1); assert.match(floorOf(b.list)[0].textContent, /can't be shown on this page just now/);
  // the module script's own signal does the same when it speaks without the drawing
  const h = pageGlue(); const c = h.add(); h.fire("doc", "pm:circles-ready");
  assert.match(floorOf(c.list)[0].textContent, /can't be shown/);
  // a page whose document had already finished when the card arrived: the disclosure, at once
  const done = pageGlue({ readyState: "complete" }); const d = done.add();
  assert.match(floorOf(d.list)[0].textContent, /can't be shown/);
  // and the floor never claims the office failed: that is the lists' own words
  assert.equal(/office/i.test(floorOf(d.list)[0].textContent), false);
});

test("LATE RECOVERY: a late pm:rooms-ready draws every room through the same module, replacing the floor; nothing stale, nothing doubled, drawn rooms left alone", () => {
  const g = pageGlue();
  const a = g.add(), b = g.add();
  g.fire("win", "load");                              // the drawing was late: disclosed
  g.window.__pmRoomDrawing = createRoomDrawing;        // then the module script runs after all
  g.fire("doc", "pm:rooms-ready");
  for (const x of [a, b]) {
    assert.equal(floorOf(x.list).length, 0, "the floor is gone");
    assert.equal(tops(x.list).length, 3); assert.deepEqual(x.list.querySelectorAll(".c-fold").map((n) => n.textContent), ["9 replies", "2 replies"]);
    assert.equal(/can't be shown|Loading/.test(x.list.textContent), false, "no stale words");
  }
  // a drawn room is never given a floor again: a later load or signal leaves it drawn
  const before = a.list.children.slice();
  g.fire("win", "load"); g.fire("doc", "pm:circles-ready");
  assert.deepEqual(a.list.children, before, "untouched");
  assert.equal(g.api.drawRoom(a.c, a.c.__t), false, "nothing moved: no redraw");
  // a new card after recovery is drawn at once
  const c = g.add(); assert.equal(tops(c.list).length, 3); assert.equal(floorOf(c.list).length, 0);
});

test("PRODUCTION BINDING: the page draws every room through this module once its module script hands it over", () => {
  const g = pageGlue();
  const { c, list } = g.add();
  assert.equal(g.api.drawRoom(c, c.__t), false, "before the module script runs: nothing drawn (the floor stands)");
  assert.equal(g.api.drawEarlier(c, c.__t), undefined);
  assert.equal(typeof (g.on.doc["pm:rooms-ready"] || [])[0], "function", "the page waits for the drawing to be handed over");
  g.window.__pmRoomDrawing = createRoomDrawing;          // what the module script does
  assert.equal(g.api.drawRoom(c, c.__t), true, "then every room is drawn by the shared module");
  assert.equal(tops(list).length, 3); assert.deepEqual(list.querySelectorAll(".c-fold").map((b) => b.textContent), ["9 replies", "2 replies"]);
  // the module script: imports the module and hands it over, then says so
  assert.match(page, /^    import \{ createRoomDrawing \} from "@\/lib\/room-drawing\.mjs";$/m);
  assert.match(page, /window\.__pmRoomDrawing = createRoomDrawing;\n    document\.dispatchEvent\(new CustomEvent\("pm:rooms-ready"\)\);/);
  // and no second copy of the drawing is left on the page
  for (const gone of ["function roomShape", "function voiceRow", "function foldRow", "function kidsList", "function anchorOf"]) assert.equal(page.includes(gone), false, `${gone} lives only in the module`);
});
