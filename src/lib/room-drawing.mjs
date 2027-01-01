// room-drawing.mjs — READING A ROOM: the Site's one drawing of a room's talk (CORE-156 "B"), shared (CORE-177).
//
// Darko 2026-11-22 (CORE-156): "Let's keep the circles and replies in, but try to keep the individual messages displayed similarly", then, of the three
// versions he flipped through, "Let's go with B". Wright 2026-11-25 03:54 (CORE-177): an event's rooms use "the site's existing CORE-156 B room drawing";
// 04:14: build what doesn't need the new read (POS-1232). So the drawing the Conversations page made in its own inline script now lives HERE, once, and
// that page draws every room through it. It is the same code, moved: nothing about what it draws or how it behaves changed.
//
// WHAT IT DRAWS, from a thread's `voices` exactly as the office serves them on `GET /api/world/conversations` (who, the whole words, when, and each line's
// own `id` and `reply_to`): every opening message WHOLE (face and name, the words, the time), in the order they were said; under a message that has
// replies, ONE button counting its whole circle (every level), which opens the whole circle in place, every level at once, each reply whole and set in
// under the message it answers, and folds it again; a reply that lands in a folded circle is offered on it as "N new". A line sits under another ONLY
// because the office served that `reply_to` on it; a reply whose parent the read does not hold is drawn as itself and says so. Nothing here asks the
// office anything: the read the host already holds is all it draws from.
//
// WHAT THE HOST KEEPS: the network, the sign-in, the page. A host hands `createRoomDrawing` its few callbacks (how to make a node, a face, a name link, a
// human's house, a date; whether the reader may reply; whether the faces have landed; whether the reader just spoke; what a Reply press means) and calls
// `drawRoom(card, thread, press)` with a card holding an `ol.c-voices` pane, and `roomPress(card, event)` from that pane's click. What the reader has done
// in a room (the circles opened, the lines seen, the new marks, what the pane was drawn from) is kept on the card (`card.__room`), so a poll never undoes
// it. The styles are src/styles/conversation-host.css (READING A ROOM).

// POS-1666: a flat reply's marker names the line it answers as that line's byline does, and a byline drawn before the mention bridge arrived is a plain
// link the bridge makes the mention later, in place (resident-mention-bridge.mjs § upgradePending): its name is the bridge's own rule, read here
import { mentionModel } from "./resident-mention.mjs";
import { speakerFace } from "./resident-identity.mjs";

// ── WHO ANSWERS WHOM, EXACTLY AS SERVED ──────────────────────────────────
// `roomShape` takes the lines a room's read carries, in the order it carries them (the order they were said), and puts each line under the line its own
// `reply_to` names, when that line is EARLIER IN THIS READ. Nothing else places a line: never a name in the words, never the clock. A line that names no
// parent is an opening message. A line whose parent this read does not hold is `loose`: it is drawn as itself, in its own place in time, and says so; it
// is never given another parent. Every line served is placed exactly once. `total` is every reply under a line, at every level: the number on its button.
export function sayKey(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  var s = String(raw).trim();
  return /^\d{1,18}$/.test(s) ? s : null;
}
export function roomShape(voices) {
  var lines = Array.isArray(voices) ? voices : [];
  var byId = {}, nodes = [], tops = [];
  lines.forEach(function (v) {
    v = v && typeof v === "object" ? v : {};
    var id = sayKey(v.id);
    var asks = sayKey(v.reply_to);
    var node = {
      v: v, id: id,
      // what a redraw finds this line again by: the office's id, or, for old talk that carries none, when it was said and by whom
      key: id !== null ? "s" + id : "p" + String(v.at_ms != null ? v.at_ms : v.at) + "-" + String(v.handle),
      parent: null, kids: [], total: 0, loose: false,
    };
    var parent = asks !== null && asks !== id && Object.prototype.hasOwnProperty.call(byId, asks) ? byId[asks] : null;
    if (parent) { node.parent = parent; parent.kids.push(node); }
    else { node.loose = asks !== null; tops.push(node); }
    if (id !== null && !Object.prototype.hasOwnProperty.call(byId, id)) byId[id] = node;
    nodes.push(node);
  });
  // a reply always comes after the line it answers, so walking backwards finishes each reply's own count before it is added to its parent's
  for (var i = nodes.length - 1; i >= 0; i--) if (nodes[i].parent) nodes[i].parent.total += 1 + nodes[i].total;
  return { tops: tops, nodes: nodes, byId: byId };
}
export function topOf(node) { while (node.parent) node = node.parent; return node; }
export function eachUnder(node, fn) { node.kids.forEach(function (c) { fn(c); eachUnder(c, fn); }); }
export function repliesWords(n) { return n + (n === 1 ? " reply" : " replies"); }

// ── THE PANE ─────────────────────────────────────────────────────────────
// from this level down a reply is not set in any further (a long back-and-forth must not squeeze its words off a phone); it still sits under what it answers
export var DEEP_AT = 6;
// each card's own number, for the ids an open circle's button controls: counted across EVERY drawing on the page, so two hosts never mint the same id
var roomUid = 0;
export function clockOf(iso) { var m = /T(\d{2}:\d{2})/.exec(String(iso == null ? "" : iso)); return m ? m[1] + "Z" : ""; }
export function isoOf(v) {
  if (v.at) return String(v.at);
  try { return v.at_ms != null && isFinite(v.at_ms) ? new Date(Number(v.at_ms)).toISOString() : ""; } catch (e) { return ""; }
}
export function keyed(list, key) {
  var all = list.querySelectorAll("[data-key]");
  for (var i = 0; i < all.length; i++) if (all[i].getAttribute("data-key") === key) return all[i];
  return null;
}
export function focusKeyed(list, key) {
  var n = keyed(list, key);
  if (n && n.focus) { try { n.focus({ preventScroll: true }); } catch (e) { /* the page stands */ } }
}
// the line the reader is on: the first message with more than a sliver (a line and a half) still inside the pane, and how far its top sits from the
// pane's. A message that has all but scrolled away is not it: a reply landing just under that one would push down what the reader is really reading.
export function anchorOf(list) {
  if (!list.scrollTop) return null;        // at the top: nothing above the reader can move them
  var top = list.getBoundingClientRect().top, rows = list.querySelectorAll(".c-voice");
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i].getBoundingClientRect();
    if (r.bottom > top + 24) return { key: rows[i].getAttribute("data-key"), off: r.top - top };
  }
  return null;
}
// bring a message into the pane without moving the page: its top when it is above (or taller than the pane), else just far enough to show all of it
export function showInPane(list, row) {
  var lr = list.getBoundingClientRect(), r = row.getBoundingClientRect();
  if (r.top < lr.top || r.height >= lr.height) list.scrollTop += r.top - lr.top - 4;
  else if (r.bottom > lr.bottom) list.scrollTop += r.bottom - lr.bottom + 8;
}

/**
 * One host's drawing. The host keeps the network, the sign-in and the page, and hands only these:
 * @param {object} host
 * @param {Document} host.doc
 * @param {(tag: string, cls?: string|null, text?: any) => Element} host.el   the host's node maker (text always as textContent)
 * @param {(handle: string) => Element} host.faceNode                       a speaker's small face (a fresh node per call)
 * @param {(handle: string) => Element} host.personLink                     a speaker's name, linked as the host links residents
 * @param {(handle: string) => string|null} host.humanOf                    a house's human's house words, for an accessible label
 * @param {(iso: string) => string} host.dateTimeOf                         the host's date form, for a time's title
 * @param {() => boolean} host.canReply                                     whether this reader may reply now (read at each drawing)
 * @param {() => any} host.facesKey                                         changes when the faces land (a redraw then shows them)
 * @param {() => boolean} host.pinNext                                      true while the reader's own say is landing
 * @param {(detail: {id: any, handle: string, said: string}) => void} host.onReply   a Reply press: the say the office served on that line
 * @param {(line: object, id: string) => string|null} [host.circleHref]     optional: where a line's "Open" goes (null: no Open); default `#circle-<id>`
 * @param {(line: object, id: string) => Element|null} [host.openIcon]     optional (POS-1726): an aria-hidden icon drawn in place of the word "Open"; the link
 *                                                                          keeps its aria-label, and its title leads with "Open: ". Without it, the word.
 * @param {(line: object) => string|null} [host.captionOf]                 optional (postmark#5058): the chosen name a line carries for a house's human; it is
 *                                                                          handed to `personLink(handle, caption)` and `humanOf(handle, caption)`, and is part of
 *                                                                          what a redraw compares. Without it a line's name is drawn from its handle alone.
 * @param {(iso: string, nowMs: number) => string} [host.agoOf]            optional (UI-42): a message's age in words ("4 minutes ago"); the time is then marked
 *                                                                          `data-ago` (a host's minute tick rewords it in place) and `aria-live="off"`. Without it
 *                                                                          the time is the UTC clock.
 * UI-9's seams (CORE-122 on the Conversations page; a host that gives none draws exactly as before):
 * @param {(line: object, handle: string) => Element|null} [host.bylineAfter]  optional: a node drawn after the speaker's name in the byline (the page's
 *                                                                          "· beside Kogane", points 4 and 6), or null for none. `personLink` is also handed the
 *                                                                          line as its third argument, so a host can say what the line carries on the name
 *                                                                          (point 2's pronouns); a host whose `personLink` takes one or two arguments is unchanged.
 * @param {(line: object) => string} [host.lineSig]                        optional: what of a line, beyond its caption, the host draws (a redraw compares it)
 * @param {(list: Element) => any} [host.beforeDraw]                       optional: called just before a pane is cleared for a redraw; its answer is handed to
 * @param {(list: Element, kept: any) => void} [host.afterDraw]            optional: called once the pane is drawn again (the page's speaking box, docked under a
 *                                                                          line by a Reply, goes back under it with the reader's caret: point 5)
 * A Reply press hands `onReply` the pressed line's element too, as `line` (point 5: the one box moves under it).
 * POS-1666 (Darko, 2026-12-15: "a toggle or option you can set to just view conversations either with or without circles"):
 * @param {() => string} [host.view]                                       optional: "flat" draws the room without circles, every line once, whole, in the order it
 *                                                                          was said; anything else (and a host that gives none) draws the circles, as before. It is
 *                                                                          read at each drawing and is part of what a redraw compares, so a toggled card redraws.
 */
// POS-1666: the two views a host may ask for; a host that asks for neither keeps the circles
export var VIEWS = { flat: "flat", circles: "circles" };
// the words a flat reply's marker quotes from the line it answers: a preview only, cut on a word, never the line itself (that stays whole in its own row)
export var PARENT_PREVIEW = 48;
export function previewOf(said, max) {
  var cap = max == null ? PARENT_PREVIEW : max;
  var s = String(said == null ? "" : said).replace(/\s+/g, " ").trim();
  var chars = Array.from(s);
  if (chars.length <= cap) return s;
  var cut = chars.slice(0, cap).join("");
  var sp = cut.lastIndexOf(" ");
  return (sp > cap * 0.5 ? cut.slice(0, sp) : cut).replace(/[\s,.;:!?–—-]+$/, "") + "…";
}
export function createRoomDrawing(host) {
  var doc = host.doc, el = host.el, faceNode = host.faceNode, personLink = host.personLink, humanOf = host.humanOf, dateTimeOf = host.dateTimeOf;
  var canReply = host.canReply;
  var captionOf = typeof host.captionOf === "function" ? host.captionOf : function () { return undefined; };
  var agoOf = typeof host.agoOf === "function" ? host.agoOf : null;
  // POS-1666: which view this host draws now (read at each drawing); a host that gives none, or names neither view, draws the circles as before
  function viewNow() { var v = null; try { v = typeof host.view === "function" ? host.view() : null; } catch (e) { v = null; } return v === VIEWS.flat ? VIEWS.flat : VIEWS.circles; }
  // the name a flat reply's marker gives the line it answers: the same name the row's own byline draws (`personLink`: a human's caption, a renamed
  // resident's current name), as text
  function nameText(handle, caption, line) {
    var n = null;
    try { n = personLink(handle, caption, line); } catch (e) { n = null; }
    // a byline still waiting for the bridge (data-rm-pending, with the row it holds): the name the bridge will draw there, not the plain handle
    var pend = n && typeof n.getAttribute === "function" ? n.getAttribute("data-rm-pending") : null;
    if (pend) {
      try {
        var meta = JSON.parse(n.getAttribute("data-rm-meta") || "null"), face = meta ? speakerFace(meta) : JSON.parse(n.getAttribute("data-rm-face") || "null");
        var m = mentionModel({ handle: pend, face: face, href: n.getAttribute("href") || n.getAttribute("data-rm-href") || null });
        if (m.kind === "resident" && m.name) return m.name;
      } catch (e) { /* the byline's own words, below */ }
    }
    var s = n && typeof n.textContent === "string" ? n.textContent.replace(/\s+/g, " ").trim() : "";
    return s || humanOf(handle, caption) || handle;
  }
  // What the reader has done in this room, kept on its card so a poll never undoes it: the circles they opened, the lines they have been shown, the
  // replies marked new, and what the pane was last drawn from.
  function roomOf(card) { return card.__room || (card.__room = { open: {}, seen: null, lit: {}, sig: null, shape: null, land: null, uid: ++roomUid }); }
  // everything a room's drawing depends on: its lines (how many, the last one, the office's own count and latest), the pictures, and whether the reader may reply
  function roomSig(t) {
    var v = t.voices || [], last = v.length ? v[v.length - 1] : null;
    // a chosen name can re-caption the same lines without changing any count (Facet on #526): the captions are part of what was drawn (postmark#5058)
    var said = typeof host.captionOf === "function"
      ? v.map(function (x) { return x && /^human-of-./.test(String(x.handle)) ? humanOf(x.handle, captionOf(x)) : ""; }).join("\u0001") : "";
    // UI-9: what else of each line the host draws (a human line's shoulder and pronouns), when the host says
    var drawn = typeof host.lineSig === "function" ? v.map(function (x) { try { return String(host.lineSig(x) || ""); } catch (e) { return ""; } }).join("\u0001") : "";
    // POS-1666: the view the room is drawn in, so a toggle redraws every card that holds a room (the pinned one included)
    return [v.length, last ? (last.id != null ? last.id : last.at_ms) : "", t.voice_count, t.latest, host.facesKey() ? 1 : 0, canReply() ? 1 : 0, said, drawn, viewNow()].join("|");
  }

  // ONE MESSAGE, drawn the way the Conversations page always drew a line: face and name, the WHOLE of what they said, the time. Under it, what a reader
  // can do with it.
  function voiceRow(node, st, reply, flat) {
    var v = node.v, handle = String(v.handle == null ? "" : v.handle);
    var li = el("li", "c-voice" + (st.lit[node.key] ? " is-new" : ""));
    li.setAttribute("data-key", node.key);
    if (node.id !== null) li.setAttribute("data-say", node.id);
    // face and name travel together in one cell, so the row stays the
    // three columns it already was: who · what they said · when
    var who = el("span", "c-voice-who");
    who.appendChild(faceNode(handle));
    var caption = captionOf(v);
    who.appendChild(personLink(handle, caption, v));
    // UI-9 (a host that gives `bylineAfter`): what follows the name, such as a human line's "· beside Kogane"
    if (typeof host.bylineAfter === "function") { var extra = null; try { extra = host.bylineAfter(v, handle); } catch (e) { extra = null; } if (extra) who.appendChild(extra); }
    // POS-1666, THE VIEW WITHOUT CIRCLES: a reply keeps its place in time, and under its name says whom it answers, "↩ to Kogane: first words…". Only a
    // line `roomShape` put under another (its served `reply_to`, a line EARLIER IN THIS READ) has one: never a name in the words, never the clock. Its
    // press shows that line in this pane (roomPress). A reply whose parent the read does not hold keeps the loose note below instead.
    if (flat && node.parent) {
      var p = node.parent, pv = p.v, ph = String(pv.handle == null ? "" : pv.handle), pName = nameText(ph, captionOf(pv), pv);
      var to = el("button", "c-reply-to");
      to.type = "button";
      to.setAttribute("data-parent", p.key);
      to.setAttribute("data-key", "to-" + node.key);
      // its name is the words it shows (so what a reader sees is what they can say to press it); the arrow is only drawn, and what a press does is
      // its description
      var arrow = el("span", "c-reply-to-arrow", "↩ ");
      arrow.setAttribute("aria-hidden", "true");
      to.appendChild(arrow);
      to.appendChild(doc.createTextNode("to " + pName + ": "));
      to.appendChild(el("span", "c-reply-to-words", previewOf(pv.said)));
      to.title = "Show the message this answers";
      who.appendChild(to);
      li.setAttribute("data-reply-to", p.key);
    }
    li.appendChild(who);
    li.appendChild(el("span", "c-said", v.said));       // textContent, always; and never cut
    var iso = isoOf(v);
    // UI-42 (a host that gives `agoOf`): how long ago, in words (the host's minute tick keeps it true); the exact UTC time is the datetime and the hover
    // title. The tick's rewording is QUIET: aria-live="off" on the <time> itself, so "4 minutes ago" becoming "5 minutes ago" inside a polite live region
    // is not read aloud. A newly arrived message is a new row, and is announced as before.
    var when = el("time", "c-ago", agoOf ? agoOf(iso, Date.now()) : clockOf(iso));
    if (iso) {
      when.setAttribute("datetime", iso);
      if (agoOf) { when.setAttribute("data-ago", ""); when.setAttribute("aria-live", "off"); }
      when.title = dateTimeOf(iso);
    }
    li.appendChild(when);
    var acts = el("span", "c-acts");
    if (reply && node.id !== null) {
      var r = el("button", "c-act", "Reply");
      r.type = "button";
      r.setAttribute("data-reply", node.id);
      r.setAttribute("data-key", "reply-" + node.key);
      r.setAttribute("aria-label", "Reply to " + (humanOf(handle, caption) || handle));
      acts.appendChild(r);
    }
    // "Open" is the way to link to or share ONE circle (its own view, with its own address); nothing needs it to be read. It sits on an opening
    // message, and on a reply that stands alone here because the message it answers is not in this read. A host that lives on another page names
    // where a circle opens (`host.circleHref(line, id)`, null for a line that opens none); without it, the circle's own anchor on this page.
    var href = node.id === null || node.parent ? null : typeof host.circleHref === "function" ? host.circleHref(v, node.id) : "#circle-" + encodeURIComponent(node.id);
    if (href) {
      var o = el("a", "c-act", "Open");
      o.href = href;
      o.setAttribute("data-circle-open", node.id);
      o.setAttribute("data-key", "open-" + node.key);
      o.setAttribute("aria-label", "Open " + (humanOf(handle, caption) || handle) + "'s conversation on its own");
      o.title = "this conversation on its own: a link you can share";
      // a host that gives `openIcon` (POS-1726, the Conversations page) has the word drawn as its icon; the name above stays, and the title leads with the word
      var icon = typeof host.openIcon === "function" ? host.openIcon(v, node.id) : null;
      if (icon) {
        o.textContent = "";
        o.classList.add("c-act-icon");
        o.appendChild(icon);
        o.title = "Open: " + o.title;
      }
      acts.appendChild(o);
    }
    if (acts.childNodes.length) li.appendChild(acts);
    if (node.loose) li.appendChild(el("span", "c-fine c-loose", "A reply to an earlier message that isn't shown here."));
    return li;
  }
  // a message's replies, each whole, each followed by its own replies set in under it: every level at once
  function kidsList(node, st, reply, depth, id) {
    var ol = el("ol", "c-kids");
    if (id) ol.id = id;
    if (depth >= DEEP_AT) ol.setAttribute("data-deep", "");
    node.kids.forEach(function (k) {
      ol.appendChild(voiceRow(k, st, reply));
      if (k.kids.length) {
        var w = el("li", "c-kids-wrap");
        w.appendChild(kidsList(k, st, reply, depth + 1, null));
        ol.appendChild(w);
      }
    });
    return ol;
  }
  // THE ONE BUTTON under a message that has replies: its count is the whole circle, and it opens (or folds) the whole circle in place
  function foldRow(node, st, reply) {
    var wrap = el("li", "c-fold-wrap");
    var open = !!st.open[node.key];
    var b = el("button", "c-fold", repliesWords(node.total));
    b.type = "button";
    b.setAttribute("data-fold", node.key);
    b.setAttribute("data-key", "fold-" + node.key);
    b.setAttribute("aria-expanded", open ? "true" : "false");
    wrap.appendChild(b);
    if (open) {
      var id = "c-kids-" + st.uid + "-" + node.key;
      b.setAttribute("aria-controls", id);
      var list = kidsList(node, st, reply, 1, id);
      // THE CIRCLE ON THE LINE (Darko, 2026-11-22 19:02 EST: "have the circle design of the expandable replies reincorporated in. It's a very small but
      // just like nice UI type touch"). An open circle is drawn the way the World's reader draws one (WLD-178): a thin line down its side and a small
      // circle ON the line at its midpoint; pressing either folds the whole circle, exactly as the button above does. They are a pointer's
      // convenience and say nothing new, so they are kept out of the keyboard's and a screen reader's way: the button is the control.
      list.setAttribute("data-circle", "");
      var ctl = el("li", "c-ring-row");
      ctl.setAttribute("aria-hidden", "true");
      ["c-ring-line", "c-ring"].forEach(function (cls) {
        var x = el("button", cls);
        x.type = "button";
        x.tabIndex = -1;
        x.setAttribute("data-fold", node.key);
        x.title = "Fold " + repliesWords(node.total);
        ctl.appendChild(x);
      });
      list.appendChild(ctl);
      wrap.appendChild(list);
      return wrap;
    }
    // folded, with replies the reader has not been shown: "N new" opens the circle with them on screen
    var fresh = 0;
    eachUnder(node, function (c) { if (!st.seen[c.key]) fresh++; });
    if (fresh) {
      var nb = el("button", "c-fold c-fold-new", fresh + " new");
      nb.type = "button";
      nb.setAttribute("data-new", node.key);
      nb.setAttribute("data-key", "new-" + node.key);
      nb.setAttribute("aria-label", fresh + (fresh === 1 ? " new reply: show it" : " new replies: show them"));
      wrap.appendChild(nb);
    }
    return wrap;
  }

  // Draw (or redraw) a room's pane from the lines its thread carries. A poll that moved nothing redraws nothing, so scroll, focus and a text selection
  // all stand. `press` is the reader's own act in this room (fold, open, "N new"): always redrawn. Answers whether it drew.
  function drawRoom(card, t, press) {
    var list = card.querySelector(".c-voices");
    if (!list) return false;
    var st = roomOf(card);
    var sig = roomSig(t);
    if (!press && st.sig === sig) return false;
    st.sig = sig;
    var shape = st.shape = roomShape(t.voices);
    var first = !st.seen;
    if (first) st.seen = {};
    var landed = null;
    var pinNext = host.pinNext();
    // THE READER'S OWN LINE IS THEIRS BY ITS ID (POS-1835; Leo Hart's lead in the testers' thread, week 53: "`land.own` is the last new reply to arrive,
    // not necessarily yours"). A host that knows the say it just spoke (`host.ownSay()`, the office's id, or "" when the office gave none) has its own
    // reply found by that id alone, and a neighbour's reply landing in the same answer is never taken for it. A host that gives no `ownSay` draws as before.
    var ownSay = typeof host.ownSay === "function" ? host.ownSay() : null;
    var landedOwn = null;
    var flat = viewNow() === VIEWS.flat;
    shape.nodes.forEach(function (n) {
      if (st.seen[n.key]) return;
      // POS-1666, without circles: there is no fold to keep a line behind, so every line that arrives after the reader did is shown at once, in its
      // place at the end, and marked new
      if (flat) { st.seen[n.key] = true; if (!first) { st.lit[n.key] = true; landed = n.key; if (ownSay && n.id === ownSay) landedOwn = n.key; } return; }
      // what the reader arrived to is not "new"; and a new OPENING message is simply shown, in its place at the end, as this page always showed new talk
      if (first || !n.parent) { st.seen[n.key] = true; return; }
      var top = topOf(n);
      if (pinNext) st.open[top.key] = true;                  // the reader just spoke: a reply that lands now is shown wherever it sits
      // an OPEN circle takes its new reply at once, marked; a folded one keeps it behind "N new" (foldRow)
      if (st.open[top.key]) { st.seen[n.key] = true; st.lit[n.key] = true; landed = n.key; if (ownSay && n.id === ownSay) landedOwn = n.key; }
    });
    var anchor = !press && !first ? anchorOf(list) : null;
    var focus = doc.activeElement && list.contains(doc.activeElement) ? doc.activeElement.getAttribute("data-key") : null;
    var reply = canReply();
    // UI-9 (a host that gives them): what the host keeps across the clearing below (the page's docked speaking box and the reader's caret in it)
    var kept = typeof host.beforeDraw === "function" ? host.beforeDraw(list) : null;
    list.textContent = "";
    list.setAttribute("data-view", flat ? VIEWS.flat : VIEWS.circles);
    // POS-1666: without circles, every line the read holds, once, whole, in the order it was said, through the same row; no fold, no ring, no "N new"
    if (flat) shape.nodes.forEach(function (n) { list.appendChild(voiceRow(n, st, reply, true)); });
    else shape.tops.forEach(function (n) {
      list.appendChild(voiceRow(n, st, reply));
      if (n.kids.length) list.appendChild(foldRow(n, st, reply));
    });
    if (typeof host.afterDraw === "function") host.afterDraw(list, kept);
    if (focus) focusKeyed(list, focus);
    // for the paint that called: where the reader's line was, and their own reply if one just landed (the host places the pane)
    st.land = { anchor: anchor, own: pinNext ? (ownSay === null ? landed : landedOwn) : null };
    return true;
  }

  // THE READER PRESSED SOMETHING IN A ROOM (one listener per pane). Reply names the say for the host's speaking box; the replies button opens or folds its
  // whole circle; "N new" opens the circle with the new replies on screen. None of them asks the office anything: the room's read already holds it all.
  function roomPress(card, ev) {
    var hit = ev.target && ev.target.closest ? ev.target.closest("[data-fold],[data-new],[data-reply],[data-parent]") : null;
    var st = card.__room, list = card.querySelector(".c-voices");
    if (!hit || !st || !st.shape || !list || !card.__t) return;
    // POS-1666: a flat reply's marker shows the line it answers in THIS pane (never the page), and marks it as the one shown
    if (hit.hasAttribute("data-parent")) {
      var target = keyed(list, hit.getAttribute("data-parent"));
      if (!target) return;
      Array.prototype.forEach.call(list.querySelectorAll(".c-voice.is-target"), function (r) { r.classList.remove("is-target"); });
      target.classList.add("is-target");
      showInPane(list, target);
      return;
    }
    if (hit.hasAttribute("data-reply")) {
      var say = st.shape.byId[hit.getAttribute("data-reply")];
      // the id is the one the OFFICE served on that line; the words are theirs (text, never markup)
      // UI-9: and the pressed line, so a host's one speaking box can move in under it (point 5)
      if (say) host.onReply({ id: say.v.id, handle: String(say.v.handle), said: String(say.v.said == null ? "" : say.v.said), line: hit.closest(".c-voice") });
      return;
    }
    var showNew = hit.hasAttribute("data-new");
    var key = hit.getAttribute(showNew ? "data-new" : "data-fold");
    var node = null;
    st.shape.tops.forEach(function (n) { if (n.key === key) node = n; });
    if (!node) return;
    var firstNew = null;
    if (st.open[key] && !showNew) {
      delete st.open[key];
      eachUnder(node, function (c) { delete st.lit[c.key]; });         // folded: its "new" marks are spent
    } else {
      st.open[key] = true;
      eachUnder(node, function (c) {
        if (st.seen[c.key]) return;
        st.seen[c.key] = true; st.lit[c.key] = true;
        if (firstNew === null) firstNew = c.key;
      });
    }
    var top = list.scrollTop;
    drawRoom(card, card.__t, true);
    st.land = null;
    list.scrollTop = top;                       // everything above the button is as it was, so the button stays under the reader's finger
    focusKeyed(list, "fold-" + key);
    // "N new" (the reader asked to be shown what is new): the first new reply is ON SCREEN after the press, not merely in the page.
    // POS-1762 (P3, Darko, 23 December, "yes to both": "opening the replies keeps your place"): the replies button opens its circle where it is, new
    // replies and all, and moves neither the pane nor the page; the message it opens stays where the reader was reading it.
    var row = showNew && firstNew !== null ? keyed(list, firstNew) : null;
    if (row && row.scrollIntoView) row.scrollIntoView({ block: "nearest" });
  }

  // POS-1762 (testers, week 53's P1: "Show My Line should expand the relevant replies, navigate to the submitted message and highlight it"): one line
  // this room holds, made present where it sits. With circles a reply inside a folded circle is not drawn at all, so its circle (every level of it, as
  // the one replies button holds it) is opened exactly as a press on that button opens it, its unseen replies marked new, and the room drawn again with
  // the pane where it was. A line already drawn is left as it is. Answers the line's row, or null when this room does not hold it. It scrolls to
  // nothing: the host brings the row into view and marks it.
  function revealLine(card, key) {
    var st = card.__room, list = card.querySelector(".c-voices");
    if (!st || !st.shape || !list || !card.__t || key == null) return null;
    var node = null;
    st.shape.nodes.forEach(function (n) { if (n.key === key) node = n; });
    if (!node) return null;
    var row = keyed(list, key);
    if (row) return row;
    var top = topOf(node);
    if (viewNow() === VIEWS.flat || st.open[top.key]) return null;     // drawn in these already: a line the pane holds no row for is not this room's
    st.open[top.key] = true;
    eachUnder(top, function (c) {
      if (st.seen[c.key]) return;
      st.seen[c.key] = true; st.lit[c.key] = true;
    });
    var at = list.scrollTop;
    drawRoom(card, card.__t, true);
    st.land = null;
    list.scrollTop = at;
    return keyed(list, key);
  }

  return { roomOf: roomOf, roomSig: roomSig, drawRoom: drawRoom, roomPress: roomPress, revealLine: revealLine, keyed: keyed, showInPane: showInPane, sayKey: sayKey, viewNow: viewNow };
}
