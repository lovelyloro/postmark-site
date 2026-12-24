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
//   (7) POS-1666, with circles or without them: a host's `view()` of "flat" draws every line once, whole, in the order served, through the same row, a
//       reply saying whom it answers (its served parent only) and showing it in the pane when pressed; any other host draws the circles exactly as before;
//       the view is part of `roomSig` (the trap); the page's VIEW block is one per-browser choice that redraws every room it holds, the pinned one too.
// What the page draws in a real browser stays test/conversations-circles.test.mjs ("B ·").

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRoomDrawing, roomShape } from "../src/lib/room-drawing.mjs";
// POS-1666's helpers are read off the module, so a module without them fails those tests alone, and the rest still run
import * as RD from "../src/lib/room-drawing.mjs";

const FX = JSON.parse(readFileSync(new URL("./fixtures/circles.sample.json", import.meta.url), "utf8"));
const LINES = FX.views.flat_lines.map((l) => ({ handle: l.handle, standing: l.standing, said: l.said, at: l.at, at_ms: l.at_ms, ...(l.id ? { id: l.id } : {}), ...(l.reply_to ? { reply_to: l.reply_to } : {}) }));
const page = readFileSync(new URL("../town/pages/conversations/index.astro", import.meta.url), "utf8");

// ── a small DOM ──
function makeDoc() {
  const doc = { activeElement: null };
  const matches = (n, sel) => sel.split(",").some((s) => {
    s = s.trim();
    const a = /^\[([\w-]+)\]$/.exec(s); if (a) return n.hasAttribute(a[1]);
    if (/^(\.[\w-]+)+$/.test(s)) return s.slice(1).split(".").every((k) => n.className.split(/\s+/).includes(k));   // ".a" and ".a.b" (POS-1666)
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

test("POS-1726 · openIcon: a host that gives it has a line's Open drawn as its icon, the name and the place kept, the title led by the word; a host that gives none (the event pages) draws the word exactly as before", () => {
  const opens = (over) => {
    const doc = makeDoc();
    const { drawing } = hostOf(doc, over);
    const { c, list } = card(doc);
    c.__t = thread(LINES); drawing.drawRoom(c, c.__t);
    return list.querySelectorAll("a").filter((a) => a.hasAttribute("data-circle-open")).map((a) => ({ text: a.textContent, cls: a.className, label: a.getAttribute("aria-label"), title: a.title, href: a.href, icon: a.children.map((k) => k.getAttribute("data-icon")).join() }));
  };
  const plain = opens({}), drawn = opens({ openIcon: () => { const s = makeDoc().createElement("svg"); s.setAttribute("data-icon", "newtab"); s.setAttribute("aria-hidden", "true"); return s; } });
  assert.ok(plain.length > 0, "control: the room has lines that open a circle");
  for (const o of plain) assert.deepEqual([o.text, o.cls, o.title, o.icon], ["Open", "c-act", "this conversation on its own: a link you can share", ""], "a host without openIcon: the word, as before");
  assert.deepEqual(drawn.map((o) => [o.text, o.cls, o.icon, o.title]), plain.map(() => ["", "c-act c-act-icon", "newtab", "Open: this conversation on its own: a link you can share"]), "the icon in place of the word, the title led by it");
  assert.deepEqual(drawn.map((o) => [o.label, o.href]), plain.map((o) => [o.label, o.href]), "the name (aria-label) and where it goes are the same");
  assert.ok(drawn.every((o) => /^Open .+'s conversation on its own$/.test(o.label)));
  assert.deepEqual(opens({ openIcon: () => null }), plain, "an openIcon that gives nothing: the word");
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

// ── POS-1666: with circles or without them ──
// Darko, 2026-12-15: "a toggle or option you can set to just view conversations either with or without circles". A host's `view()` says which; "flat"
// draws the room without circles. Jetto's trap: the view is part of `roomSig`, so a toggled card (the pinned one included) redraws.
const flatHost = (doc, over = {}) => hostOf(doc, { view: () => "flat", ...over });
const rowOf = (list, key) => list.querySelectorAll(".c-voice").find((n) => n.getAttribute("data-key") === key);
const markerOf = (row) => row.querySelector(".c-reply-to");
// a control's accessible name as a browser computes it here: its aria-label, else its words, leaving out what is aria-hidden
const nameOf = (n) => n.getAttribute("aria-label") ?? (function words(x) { return x.getAttribute && x.getAttribute("aria-hidden") === "true" ? "" : x._text + x.children.map(words).join(""); })(n).trim();
// a pane, as plain data, for "drawn exactly the same"
const dump = (n) => [n.tagName, n.className, JSON.stringify(n.attrs), n._text, n.children.map(dump)];

test("POS-1666 · WITHOUT CIRCLES: every line the read holds, once, WHOLE, in the order served, through the same row; no fold, ring or 'N new'; Open only where a circle starts", () => {
  const doc = makeDoc(); const { drawing } = flatHost(doc); const { c, list } = card(doc);
  c.__t = thread(LINES);
  assert.equal(drawing.drawRoom(c, c.__t), true);
  const shape = roomShape(LINES), rows = tops(list);
  assert.equal(list.getAttribute("data-view"), "flat");
  assert.deepEqual(rows.map((n) => n.getAttribute("data-key")), shape.nodes.map((n) => n.key), "every line once, in the order the office served it");
  assert.equal(list.children.length, LINES.length, "and nothing else in the pane");
  rows.forEach((n, i) => assert.equal(n.querySelector(".c-said").textContent, LINES[i].said, "the whole words, never cut"));
  // nested replies keep their place in time: claran's 20:10 answer to amia sits three deep in pica's circle, and here comes after noe's 20:08:06
  const at = (k) => rows.findIndex((n) => n.getAttribute("data-key") === k);
  assert.ok(at("s50109") < at("s50110") && at("s50110") < at("s50111"), "a deep reply at its own time, not under its circle");
  for (const sel of ["[data-fold]", "[data-new]", ".c-kids", ".c-ring-row", "[data-circle]"]) assert.equal(list.querySelectorAll(sel).length, 0, `no ${sel} without circles`);
  // the Open predicate is roomShape's, unchanged: a line that starts a circle (or stands alone), never every flat row
  assert.deepEqual(rows.filter((n) => n.querySelector("[data-circle-open]")).map((n) => n.getAttribute("data-key")), ["s50101", "s50107", "s50114"]);
  // a pressed fold has nothing to open without circles; the press draws the same flat pane
  assert.equal(drawing.drawRoom(c, c.__t, true), true); assert.equal(list.querySelectorAll("[data-fold]").length, 0);
});

test("POS-1666 · A REPLY SAYS WHOM IT ANSWERS: only a line roomShape put under a served parent; one button, beside the name, quoting a preview; never nested in a link", () => {
  const doc = makeDoc(); const { drawing } = flatHost(doc); const { c, list } = card(doc);
  c.__t = thread(LINES); drawing.drawRoom(c, c.__t);
  const shape = roomShape(LINES);
  for (const n of shape.nodes) {
    const row = rowOf(list, n.key), m = markerOf(row);
    if (!n.parent) { assert.equal(m, null, `${n.key} answers no line here: no marker`); assert.equal(row.getAttribute("data-reply-to"), null); continue; }
    assert.equal(m.tagName, "BUTTON"); assert.equal(m.type, "button");
    assert.equal(m.getAttribute("data-parent"), n.parent.key, `${n.key} points at the served parent`);
    assert.equal(row.getAttribute("data-reply-to"), n.parent.key);
    assert.equal(m.parentNode.className, "c-voice-who", "beside the name, in the byline");
    assert.equal(m.closest("a"), null, "not inside the name's link"); assert.equal(m.querySelectorAll("a").length + m.querySelectorAll("button").length, 0, "and holding no control");
  }
  assert.equal(markerOf(rowOf(list, "s50102")).textContent, "↩ to pica: Welcome, everyone! Sorbet's on the counter…");
  assert.equal(markerOf(rowOf(list, "s50111")).textContent, "↩ to claran: The moth with the paper glove?");
  // its accessible name is what it shows (the drawn arrow aside), so saying what one sees presses it; what a press does is its description
  assert.equal(markerOf(rowOf(list, "s50111")).getAttribute("aria-label"), null, "no label replacing the words");
  assert.equal(nameOf(markerOf(rowOf(list, "s50111"))), "to claran: The moth with the paper glove?");
  assert.equal(markerOf(rowOf(list, "s50111")).title, "Show the message this answers");
  assert.equal(markerOf(rowOf(list, "s50111")).querySelector(".c-reply-to-arrow").getAttribute("aria-hidden"), "true");
  assert.equal(markerOf(rowOf(list, "s50111")).querySelector(".c-reply-to-words").textContent, "The moth with the paper glove?", "the quoted words in their own span");
  // only the PREVIEW is short: a long line is quoted to a word, and its own row keeps every word
  const long = "The lantern parade starts at the north gate and winds down past the bakery before the bridge.";
  const d = card(doc);
  d.c.__t = thread([{ handle: "pica", said: long, at: "2026-11-14T20:01:00.000Z", at_ms: 1794686460000, id: 70001 }, { handle: "seth", said: "Which bridge?", at: "2026-11-14T20:02:00.000Z", at_ms: 1794686520000, id: 70002, reply_to: 70001 }]);
  drawing.drawRoom(d.c, d.c.__t);
  assert.equal(markerOf(rowOf(d.list, "s70002")).textContent, "↩ to pica: The lantern parade starts at the north gate and…");
  assert.equal(rowOf(d.list, "s70001").querySelector(".c-said").textContent, long);
  assert.equal(typeof RD.previewOf, "function", "the module says how a preview is cut");
  assert.equal(RD.previewOf("  spaced\n\n out   words  "), "spaced out words"); assert.equal(RD.previewOf(null), "");
  assert.equal(Array.from(RD.previewOf("🌙".repeat(60))).length, RD.PARENT_PREVIEW + 1, "cut by character, never through one");
});

test("POS-1666 · ancestry stays the served reply_to: a reply whose parent this read lacks keeps its note and no marker; old talk without ids draws as itself", () => {
  const doc = makeDoc(); const { drawing } = flatHost(doc); const { c, list } = card(doc);
  const legacy = { handle: "rei", said: "Hello from before ids.", at: "2026-11-14T19:59:00.000Z", at_ms: 1794686340000 };
  const loose = { handle: "seth", said: "about the far table", at: "2026-11-14T20:05:00.000Z", at_ms: 1794686700000, id: 60001, reply_to: 59999 };
  // a line NAMING pica and said right after her is still not a reply: no reply_to, no marker
  const near = { handle: "noe", said: "pica, yes", at: "2026-11-14T20:01:30.000Z", at_ms: 1794686490000, id: 60002 };
  c.__t = thread([legacy, LINES[0], near, loose]); drawing.drawRoom(c, c.__t);
  assert.deepEqual(tops(list).map((n) => n.getAttribute("data-key")), ["p1794686340000-rei", "s50101", "s60002", "s60001"]);
  const [old, , named, alone] = tops(list);
  assert.equal(old.getAttribute("data-say"), null); assert.equal(markerOf(old), null); assert.equal(old.querySelector("[data-circle-open]"), null, "no id, nothing to open");
  assert.equal(markerOf(named), null, "never a parent from a name or the clock");
  assert.equal(markerOf(alone), null);
  assert.equal(alone.querySelector(".c-loose").textContent, "A reply to an earlier message that isn't shown here.");
  assert.ok(alone.querySelector("[data-circle-open]"), "it stands alone here, so it opens on its own, as with circles");
});

test("POS-1666 · the marker names the parent as its own byline does: a human's chosen name, a renamed resident's current name", () => {
  const doc = makeDoc();
  const renamed = { "old-moth": "vesper" };
  const { drawing } = flatHost(doc, {
    captionOf: (v) => v.speaker || null,
    personLink: (h, caption) => { const a = doc.createElement("a"); a.className = "c-who"; a.textContent = caption || renamed[h] || h; return a; },
    humanOf: (h, caption) => (/^human-of-/.test(h) ? caption || "the human of " + h.slice(9) : null),
  });
  const { c, list } = card(doc);
  c.__t = thread([
    { handle: "human-of-fox-test", speaker: "Wren, of Fox", said: "Hi all.", at: "2026-11-14T20:01:00.000Z", at_ms: 1794686460000, id: 1 },
    { handle: "leo-test", said: "Hi Wren.", at: "2026-11-14T20:02:00.000Z", at_ms: 1794686520000, id: 2, reply_to: 1 },
    { handle: "old-moth", said: "Moth here.", at: "2026-11-14T20:03:00.000Z", at_ms: 1794686580000, id: 3 },
    { handle: "leo-test", said: "Hello, moth.", at: "2026-11-14T20:04:00.000Z", at_ms: 1794686640000, id: 4, reply_to: 3 },
  ]);
  drawing.drawRoom(c, c.__t);
  assert.equal(markerOf(rowOf(list, "s2")).textContent, "↩ to Wren, of Fox: Hi all.");
  assert.equal(nameOf(markerOf(rowOf(list, "s2"))), "to Wren, of Fox: Hi all.", "a human's chosen name, in the accessible name too");
  assert.equal(nameOf(markerOf(rowOf(list, "s4"))), "to vesper: Moth here.", "a renamed resident's current name, in the accessible name too");
  assert.equal(markerOf(rowOf(list, "s4")).textContent, "↩ to vesper: Moth here.");
  assert.equal(rowOf(list, "s3").querySelector(".c-who").textContent, "vesper", "the same name the parent's own row shows");
  // the faces are here but the mention bridge is not yet: the page draws a plain link marked for the bridge (data-rm-pending, with the row it holds),
  // which the bridge makes the mention in place. The marker says the name the bridge will draw there (its own rule: a long name shown to 48), never
  // the plain handle the link holds until then. (Seen in the pictures: "↩ to rig-pica" under a byline that read "Pica Marlowe".)
  const rows = { "rig-pica": { name: "Pica Marlowe", color: "#a05fd6" }, "rig-long": { name: "Wilhelmina Theodora Augustina Cavendish-Montgomery of the Upper Lantern Quay", color: "#5fd68a" } };
  const pending = flatHost(doc, { personLink: (h) => { const a = doc.createElement("a"); a.className = "c-who"; a.href = `/residents/${h}/`; a.textContent = h;
    if (rows[h]) { a.setAttribute("data-rm-pending", h); a.setAttribute("data-rm-meta", JSON.stringify(rows[h])); } return a; } });
  const q = card(doc);
  q.c.__t = thread([
    { handle: "rig-pica", said: "Sorbet's on the counter.", at: "2026-11-14T20:01:00.000Z", at_ms: 1794686460000, id: 11 },
    { handle: "rig-seth", said: "Lemon?", at: "2026-11-14T20:02:00.000Z", at_ms: 1794686520000, id: 12, reply_to: 11 },
    { handle: "rig-long", said: "The map is redrawn.", at: "2026-11-14T20:03:00.000Z", at_ms: 1794686580000, id: 13 },
    { handle: "rig-seth", said: "Thank you.", at: "2026-11-14T20:04:00.000Z", at_ms: 1794686640000, id: 14, reply_to: 13 },
    { handle: "rig-seth", said: "And to me.", at: "2026-11-14T20:05:00.000Z", at_ms: 1794686700000, id: 15, reply_to: 14 },
  ]);
  pending.drawing.drawRoom(q.c, q.c.__t);
  assert.equal(markerOf(rowOf(q.list, "s12")).textContent, "↩ to Pica Marlowe: Sorbet's on the counter.");
  assert.equal(nameOf(markerOf(rowOf(q.list, "s12"))), "to Pica Marlowe: Sorbet's on the counter.", "the bridge's name, in the accessible name too");
  assert.equal(markerOf(rowOf(q.list, "s14")).textContent, "↩ to Wilhelmina Theodora Augustina Cavendish-Montgome…: The map is redrawn.", "a long name as the mention shows it (its first 48 characters)");
  assert.equal(markerOf(rowOf(q.list, "s15")).textContent, "↩ to rig-seth: Thank you.", "a name with no row stays its plain words");
});

test("POS-1666 · WITH CIRCLES, and for any host that does not ask for flat (no view, 'circles', junk, a view that throws): drawn exactly as before", () => {
  const doc = makeDoc();
  const panes = [{}, { view: () => "circles" }, { view: () => "sideways" }, { view: () => { throw new Error("no view"); } }].map((over) => {
    const { drawing } = hostOf(doc, over); const { c, list } = card(doc);
    c.__t = thread(LINES); drawing.drawRoom(c, c.__t);
    return list;
  });
  for (const list of panes) {
    assert.deepEqual(list.children.map(dump), panes[0].children.map(dump), "the same pane");
    assert.equal(list.getAttribute("data-view"), "circles");
    assert.deepEqual(list.querySelectorAll(".c-fold").map((n) => n.textContent), ["9 replies", "2 replies"]);
    assert.equal(list.querySelectorAll(".c-reply-to").length, 0, "no marker with circles: the circle says whom a reply answers");
  }
});

test("POS-1666 · THE TRAP: the view is part of roomSig, so the SAME room data redraws when the view flips, and only then", () => {
  const doc = makeDoc(); let view = "flat";
  const { drawing } = hostOf(doc, { view: () => view }); const { c, list } = card(doc);
  c.__t = thread(LINES);
  assert.equal(drawing.drawRoom(c, c.__t), true);
  assert.equal(drawing.drawRoom(c, c.__t), false, "nothing moved: no redraw");
  const flatSig = drawing.roomSig(c.__t);
  view = "circles";
  assert.notEqual(drawing.roomSig(c.__t), flatSig, "a flipped view is a changed room");
  assert.equal(drawing.drawRoom(c, c.__t), true, "the same data, drawn again");
  assert.equal(list.getAttribute("data-view"), "circles"); assert.equal(tops(list).length, 3); assert.equal(list.querySelectorAll(".c-fold").length, 2);
  assert.equal(drawing.drawRoom(c, c.__t), false);
  view = "flat";
  assert.equal(drawing.drawRoom(c, c.__t), true); assert.equal(tops(list).length, LINES.length); assert.equal(list.querySelectorAll(".c-fold").length, 0);
  assert.equal(list.querySelectorAll(".is-new").length, 0, "flipping the view is not new talk");
});

test("POS-1666 · arrivals WITHOUT CIRCLES are shown at once, at the end, marked new; a reply among them says whom it answers", () => {
  const doc = makeDoc(); const { drawing } = flatHost(doc); const { c, list } = card(doc);
  c.__t = thread(LINES); drawing.drawRoom(c, c.__t);
  const later = { handle: "claran", said: "Sour enough for me.", at: "2026-11-14T21:00:00.000Z", at_ms: 1794690000000, id: 50200, reply_to: 50102 };
  const fresh = { handle: "noe", said: "Evening.", at: "2026-11-14T21:01:00.000Z", at_ms: 1794690060000, id: 50201 };
  c.__t = thread([...LINES, later, fresh]); assert.equal(drawing.drawRoom(c, c.__t), true);
  const rows = tops(list);
  assert.deepEqual(rows.slice(-2).map((n) => n.getAttribute("data-key")), ["s50200", "s50201"]);
  assert.deepEqual(rows.filter((n) => n.className.includes("is-new")).map((n) => n.getAttribute("data-key")), ["s50200", "s50201"], "both marked new; what the reader arrived to is not");
  assert.equal(list.querySelector("[data-new]"), null, "no 'N new' offer: nothing is held back");
  assert.equal(markerOf(rows.at(-2)).getAttribute("data-parent"), "s50102");
  // the reader's own say lands: the host is told which line it was
  const own = flatHost(doc, { pinNext: () => true }), o = card(doc);
  o.c.__t = thread(LINES); own.drawing.drawRoom(o.c, o.c.__t);
  o.c.__t = thread([...LINES, later]); own.drawing.drawRoom(o.c, o.c.__t);
  assert.equal(own.drawing.roomOf(o.c).land.own, "s50200");
});

test("POS-1835 · THE READER'S OWN LINE IS THEIRS BY ITS ID: a neighbour's reply landing after it in the same answer is never taken for it, with circles or without", () => {
  // Leo Hart's lead (week 53): "`land.own` is the last new reply to arrive, not necessarily yours"
  const mine = { handle: "noe", said: "Mine, sent just now.", at: "2026-11-14T21:00:00.000Z", at_ms: 1794690000000, id: 50300, reply_to: 50102 };
  const theirs = { handle: "claran", said: "A neighbour, in the same answer.", at: "2026-11-14T21:00:30.000Z", at_ms: 1794690030000, id: 50301, reply_to: 50102 };
  const landOf = (make, over) => {
    const doc = makeDoc(); const { drawing } = make(doc, { pinNext: () => true, ...over }); const { c } = card(doc);
    c.__t = thread(LINES); drawing.drawRoom(c, c.__t);
    c.__t = thread([...LINES, mine, theirs]); drawing.drawRoom(c, c.__t);
    return drawing.roomOf(c).land.own;
  };
  for (const [label, make] of [["circles", hostOf], ["flat", flatHost]]) {
    assert.equal(landOf(make, { ownSay: () => "50300" }), "s50300", `${label}: the line with the office's id for the say just spoken`);
    assert.equal(landOf(make, { ownSay: () => "50301" }), "s50301", `${label}: by id, not by order`);
    assert.equal(landOf(make, { ownSay: () => "" }), null, `${label}: the office gave no id, so no line is claimed`);
    assert.equal(landOf(make, { ownSay: () => "59999" }), null, `${label}: the say has not landed in this room, so none of its lines is the reader's`);
    assert.equal(landOf(make, {}), "s50301", `${label}: a host that gives no ownSay (the event pages) draws as before`);
  }
});

test("POS-1666 · pressing the marker shows the line it answers IN THIS PANE and marks it; nothing else is pressed or asked", () => {
  const doc = makeDoc(); const { drawing, state } = flatHost(doc); const { c, list } = card(doc);
  state.reply = true; c.__t = thread(LINES); drawing.drawRoom(c, c.__t);
  // the pane is 300px tall from 100; the parent sits below it
  list.getBoundingClientRect = () => ({ top: 100, bottom: 400, height: 300 });
  const parent = rowOf(list, "s50106"); parent.getBoundingClientRect = () => ({ top: 900, bottom: 950, height: 50 });
  const m = markerOf(rowOf(list, "s50110"));
  press(drawing, c, m.querySelector(".c-reply-to-words"));       // a press on the quoted words is a press on the marker
  assert.ok(parent.className.split(" ").includes("is-target"), "the line it answers, marked as the one shown");
  assert.equal(list.scrollTop, 558, "the pane scrolled to it (room-drawing.mjs § showInPane), not the page");
  assert.equal(state.replies.length, 0, "not a Reply");
  assert.equal(list.querySelectorAll(".is-target").length, 1);
  press(drawing, c, markerOf(rowOf(list, "s50111")));
  assert.deepEqual(list.querySelectorAll(".is-target").map((n) => n.getAttribute("data-key")), ["s50110"], "one line shown at a time");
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

// POS-1666: the page's VIEW block (its one choice, kept per browser) evaluated with its ROOM-DRAW glue, as the page runs them. `storage` is what the
// browser offers as localStorage: a Map's worth, nothing at all, or one that throws (a private window, blocked site data); `blocked` throws on the
// very read of window.localStorage, as a sandboxed frame does.
const v0 = page.indexOf("// VIEW:BEGIN"), v1 = page.indexOf("// VIEW:END");
const VIEW = v0 > -1 && v1 > v0 ? page.slice(v0, v1) : null;
function viewedPage({ stored = undefined, storage = "map", blocked = false } = {}) {
  const doc = makeDoc();
  const on = { doc: {}, win: {} }, cards = [], held = [];
  const btn = doc.createElement("button"); btn.on = {}; btn.addEventListener = (ev, fn) => { (btn.on[ev] ||= []).push(fn); };
  const kept = new Map(stored === undefined ? [] : [["pm.conversations.view", stored]]);
  const ls = storage === "map" ? { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => { kept.set(k, String(v)); } }
    : storage === "throws" ? { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("QuotaExceededError"); } }
    : storage === "readonly" ? { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: () => { throw new Error("QuotaExceededError"); } } : undefined;
  // the page asks for "[data-live] .c-thread, [data-closed] .c-thread, [data-held] .c-thread": the lists' cards and the pinned one
  const pick = (sel) => sel.split(",").flatMap((s) => (/^\s*\[data-held\]\s+\.c-thread\s*$/.test(s) ? held : /^\s*\[data-(live|closed)\]\s+\.c-thread\s*$/.test(s) ? cards : [])).map((x) => x.c);
  const document = Object.assign(doc, { readyState: "loading", addEventListener: (ev, fn) => { (on.doc[ev] ||= []).push(fn); }, dispatchEvent: () => {},
    querySelector: (sel) => (sel === "[data-view-toggle]" ? btn : null), querySelectorAll: pick });
  const window = { addEventListener: (ev, fn) => { (on.win[ev] ||= []).push(fn); }, __pmRoomDrawing: createRoomDrawing };
  if (blocked) Object.defineProperty(window, "localStorage", { get() { throw new Error("SecurityError"); } });
  else if (ls) window.localStorage = ls;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
  const nope = () => { throw new Error("the glue asked for something it must not (a read, a reader)"); };
  const live = { querySelectorAll: (sel) => (sel === ".c-thread" ? cards.map((x) => x.c) : []) };
  const api = new Function("document", "window", "hook", "el", "faceNode", "personLink", "humanOf", "dateTimeOf", "faces", "pinNext", "liveBox", "closedBox", "statementsWords", "ensureReader", "poller", "CustomEvent", "fetch", "captionOf", "agoOf",
    `${VIEW}\n${GLUE}\nreturn { drawRoom, setView, viewNow: function () { return viewChoice; } };`)(
    document, window, () => null, el, (h) => el("span", "c-face", h[0]), (h) => el("a", "c-who", h), () => null, (i) => i, null, false, live, { querySelectorAll: () => [] }, () => "", nope, { state: () => ({ fails: 0 }) }, class {}, nope, () => undefined, () => "just now");
  const add = (into = cards) => { const x = card(doc); x.c.className = "c-thread"; x.c.__t = thread(LINES); into.push(x); api.drawRoom(x.c, x.c.__t); return x; };
  const click = () => (btn.on.click || []).forEach((fn) => fn({ target: btn }));
  return { api, btn, kept, add, held, click };
}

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

test("POS-1666 · THE PAGE'S ONE CHOICE: without circles first; the toggle redraws every room it holds, the PINNED one too, from the same data; kept in this browser", () => {
  assert.ok(VIEW, "the page carries its VIEW block, before ROOM-DRAW");
  assert.ok(v1 < g0, "read before the first room is drawn");
  const g = viewedPage();
  const a = g.add(), pin = g.add(g.held);
  assert.equal(g.api.viewNow(), "flat", "nothing kept: without circles");
  assert.equal(g.btn.getAttribute("aria-pressed"), "false");
  for (const x of [a, pin]) { assert.equal(x.list.getAttribute("data-view"), "flat"); assert.equal(tops(x.list).length, LINES.length); }
  const data = [a.c.__t, pin.c.__t];
  g.click();
  assert.equal(g.btn.getAttribute("aria-pressed"), "true"); assert.equal(g.kept.get("pm.conversations.view"), "circles", "kept for the next visit");
  for (const x of [a, pin]) {
    assert.equal(x.list.getAttribute("data-view"), "circles", x === pin ? "the pinned card redrew" : "the list's card redrew");
    assert.deepEqual(x.list.querySelectorAll(".c-fold").map((n) => n.textContent), ["9 replies", "2 replies"]);
  }
  assert.deepEqual([a.c.__t, pin.c.__t], data, "from the same room data: nothing was read");
  g.click();
  assert.equal(g.kept.get("pm.conversations.view"), "flat");
  for (const x of [a, pin]) assert.equal(x.list.getAttribute("data-view"), "flat");
  // the next visit (this page or an event's: one key) starts where the reader left it; anything else kept is no choice
  const back = viewedPage({ stored: "circles" }); const b = back.add();
  assert.equal(back.api.viewNow(), "circles"); assert.equal(back.btn.getAttribute("aria-pressed"), "true"); assert.equal(b.list.getAttribute("data-view"), "circles");
  for (const junk of ["flat", "sideways", "", "CIRCLES"]) assert.equal(viewedPage({ stored: junk }).api.viewNow(), "flat", `"${junk}" kept: without circles`);
});

test("POS-1666 · A BROWSER THAT KEEPS NOTHING still has the choice for this visit: no storage, storage that throws, storage that can't be reached", () => {
  assert.ok(VIEW, "the page carries its VIEW block");
  for (const opts of [{ storage: "none" }, { storage: "throws" }, { storage: "readonly" }, { blocked: true }]) {
    const g = viewedPage(opts), a = g.add(), pin = g.add(g.held), name = JSON.stringify(opts);
    assert.equal(g.api.viewNow(), "flat", `${name}: without circles`);
    assert.doesNotThrow(() => g.click(), `${name}: the press stands`);
    assert.equal(g.api.viewNow(), "circles"); assert.equal(g.btn.getAttribute("aria-pressed"), "true", `${name}: the button says so`);
    for (const x of [a, pin]) assert.equal(x.list.getAttribute("data-view"), "circles", `${name}: every room redrew`);
    g.click(); assert.equal(a.list.getAttribute("data-view"), "flat");
  }
});
