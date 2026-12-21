// conversations-byline-phone-browser.test.mjs — POS-1548: on a phone the Conversations byline (the speaker's name and a human's "· beside" resident)
// reads across the line's width, in nested replies too, RENDERED on the built site.
//
//   run-heavy node --test test/conversations-byline-phone-browser.test.mjs      (a browser test is a heavy run)
//
// THE REPORT (CrimsonLace, the Maddox House, week 53's N3 on Testing, 21 December 2026, desktop passed): "long names still occupy excessive vertical
// space and sometimes split within words, for example "Rowa/n" and "Madd/ox". The resident name under "beside" becomes particularly cramped in nested
// replies." Their suggestion: "Give author details more usable width on mobile, preferably above the message content, and avoid breaking names into
// individual letters or fragments." POS-1548's own ask: "On a phone, the byline uses the line's whole width … The name and "· beside …" should wrap
// as one run across the card."
//
// HOW (conversations-name-fit-browser.test.mjs's harness): this serves dist-town/, where the cascade is the real one (conversation-host.css, the
// page's own style island and resident-mention.css), with THE OFFICE AND THE ROLL INVENTED in the browser's own requests: GET /api/world/conversations
// and /world-engine/residents-meta.json. Nothing leaves the local server; no resident speaks, and every message here is invented.
// THE ROOM: N3's names, as the tester's screenshots show them on Testing: the human "Crimson Lace, of The Maddox House UAT Retest" beside the resident
// "Elijah Rowan Hale-Maddox – UAT Poet", and Elijah answering, four replies deep (each reply answers the one before: "multiple levels of nested
// replies"), opened as a reader opens them (a real press on "4 replies"), and again without circles (every reply in its place in time). A second
// room's short name ("Elm") is the control.
// WHAT IT PROVES, at 390 (a phone), on every message: names that need more than one line are given the line (the names' cell at least 85% of the
// row's width, where it was a column beside the time; a short name keeps its time beside it); no word of a name is split inside itself (each piece between spaces and hyphens is on one line: the reported "Rowa/n" and "Madd/ox");
// "· beside", the resident's face and their name run on as one line of text, so the name starts on the line "· beside" is on and, when it wraps,
// wraps back to the cell's left edge rather than inside a column of its own; the speaker's face sits beside the speaker's name; every name is whole
// (the shared shown name) and inside the row; the message keeps the row's width and its time; nothing scrolls sideways. At 1440 the same names are
// whole, inside their rows, never split inside a word, with the beside resident's face beside their name and "· beside" whole (the desk's layout is
// conversations-name-fit-browser.test.mjs's to hold).
// WITHOUT dist-town the test SKIPS and says so; WITH built pages and no browser it FAILS (built-pages cannot turn a skip into a pass).

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, launch } from "./helpers/chrome.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist-town");
const SKIP = existsSync(join(DIST, "conversations", "index.html")) ? false : "no built pages (dist-town/): nothing to render";

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
function serveDist() {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent((req.url || "/").split("?")[0]);
    let file = normalize(join(DIST, p));
    if (!file.startsWith(DIST + sep) && file !== DIST) { res.writeHead(403); return res.end(); }
    try { if (statSync(file).isDirectory()) file = join(file, "index.html"); } catch { /* maybe a file */ }
    if (!existsSync(file)) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("not found"); }
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

// THE NAMES (N3's, as Testing draws them) and an invented room
const HUMAN = { handle: "human-of-the-maddox-house-uat-retest", speaker: "Crimson Lace, of The Maddox House UAT Retest", house: "The Maddox House UAT Retest", house_slug: "the-maddox-house-uat-retest" };
const ELIJAH = { handle: "elijah-rowan-hale-maddox", name: "Elijah Rowan Hale-Maddox – UAT Poet" };
const ELM = { handle: "elm-e", name: "Elm" };
const ROLL = { [ELIJAH.handle]: { name: ELIJAH.name, avatar: null, color: "#b0679e", household: "Invented House", home: null },
  [ELM.handle]: { name: ELM.name, avatar: null, color: "#2f6b3a", household: "Invented House", home: null } };
const MIN = 60_000;
const SAID = [
  "An invented opening line for the fixture, long enough to wrap on a phone: the lamps along the quay are being lit one by one this evening.",
  "An invented first reply, answering the opening line about the lamps and the evening.",
  "An invented second reply, set in under the first, still talking about the quay.",
  "An invented third reply, deeper again, so the names have less room than the opening line's.",
  "An invented fourth reply, the deepest in the room, answering the third.",
];
const CONTROL_SAID = "An invented line of ordinary length from a resident with a short name, the control room.";
function townAnswer() {
  const T0 = Date.now() - 30 * MIN;
  let vid = 95000;
  const human = (said, k, extra = {}) => ({ id: ++vid, handle: HUMAN.handle, standing: "household/human", said, at: new Date(T0 + k * MIN).toISOString(),
    speaker: HUMAN.speaker, house: HUMAN.house, house_slug: HUMAN.house_slug, beside: ELIJAH.handle, ...extra });
  const resident = (handle, said, k, extra = {}) => ({ id: ++vid, handle, standing: "the-town/resident", said, at: new Date(T0 + k * MIN).toISOString(), ...extra });
  const room = (id, place, voices) => ({ id, live: true, place, at: { x: 0, y: 0 }, started: voices[0].at, latest: voices.at(-1).at, voice_count: voices.length,
    participants: [...new Set(voices.map((v) => v.handle))], voices });
  // each reply answers the line before it: 95001 ← 95002 ← 95003 ← 95004 ← 95005
  return { now: 1, earshot_m: 60, settlement_since: new Date(Date.now() - 6 * 60 * MIN).toISOString(), closed: [], pinned: [], earlier: { source: "memory", remaining: 0, before: null },
    live: [
      room("t-n3", "the Quay Reach, the Town Centre", [
        human(SAID[0], 1),
        resident(ELIJAH.handle, SAID[1], 2, { reply_to: 95001 }),
        human(SAID[2], 3, { reply_to: 95002 }),
        resident(ELIJAH.handle, SAID[3], 4, { reply_to: 95003 }),
        human(SAID[4], 5, { reply_to: 95004 }),
      ]),
      room("t-control", "the Lantern Green", [resident(ELM.handle, CONTROL_SAID, 6)]),
    ] };
}
const ALL_ROWS = 6;
const AUTHORED = new Set([...SAID, CONTROL_SAID]);

// `view` is the page's one choice as this browser keeps it ("circles", or "flat": without circles, the page's first view; POS-1666)
async function openPage(b, base, { width, height, mobile, view }) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("pm.conversations.view", ${JSON.stringify(view)}); } catch (e) { /* about:blank has none */ }` });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  const json = (requestId, value) => S("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "cache-control", value: "no-store" }],
    body: Buffer.from(JSON.stringify(value)).toString("base64") }).catch(() => {});
  const listener = (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    const u = new URL(request.url);
    if (u.origin === base && u.pathname === "/api/world/conversations" && request.method === "GET" && !/[?&](room|circle|before)=/.test(u.search)) return json(requestId, townAnswer());
    if (u.origin === base && u.pathname === "/world-engine/residents-meta.json") return json(requestId, { residents: ROLL });
    const local = u.origin === base && !u.pathname.startsWith("/api/");
    (local ? S("Fetch.continueRequest", { requestId }) : S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" })).catch(() => {});
  };
  b.listeners.push(listener);
  const loaded = new Promise((ok) => { const l = (m) => { if (m.sessionId === sessionId && m.method === "Page.loadEventFired") { b.listeners.splice(b.listeners.indexOf(l), 1); ok(); } }; b.listeners.push(l); });
  const nav = await S("Page.navigate", { url: base + "/conversations/" });
  assert.equal(nav.errorText, undefined, `the page did not open: ${nav.errorText}`);
  await loaded;
  const evalJs = async (expression) => {
    const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const until = async (expr, what, ms = 15_000) => {
    const end = Date.now() + ms;
    for (;;) { if (await evalJs(expr)) return; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 80)); }
  };
  if (mobile) await S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  /** A real press at the centre of the element `expr` finds, which must be the thing under it: a mouse press at a desk, a touch tap on a phone,
   *  placed in the visual viewport's own coordinates (conversations-name-fit-browser.test.mjs § click). */
  const click = async (expr, what) => {
    await evalJs(`(() => { const e = ${expr}; if (e) e.scrollIntoView({ block: "center", behavior: "instant" }); return !!e; })()`);
    await evalJs(`new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))))`);
    const c = await evalJs(`(() => { const e = ${expr}; if (!e || !e.getClientRects().length) return null;
      const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y);
      const vv = window.visualViewport; return { x: x - (vv ? vv.offsetLeft : 0), y: y - (vv ? vv.offsetTop : 0), hit: !!hit && (hit === e || e.contains(hit)) }; })()`);
    assert.ok(c?.hit, `${what} is not under its own centre`);
    if (mobile) {
      await S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: c.x, y: c.y }] });
      await S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else for (const type of ["mousePressed", "mouseReleased"]) await S("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, button: "left", clickCount: 1 });
  };
  return { evalJs, until, click, S, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await S("Target.closeTarget", { targetId }).catch(() => {}); } };
}

// every drawn message's byline, measured in CSS px: the row, the names' cell, each name's lines and the lines of each piece of it (split at spaces and
// hyphens), "· beside" and the beside resident's first line, the faces, the message and its time
const ROWS = `(() => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  const tops = (rects) => [...new Set([...rects].filter((q) => q.width > 0).map((q) => Math.round(q.top)))];
  // each piece of a name's text between spaces and hyphens, and the lines it is drawn on (more than one: the piece is split inside itself)
  const pieces = (el) => {
    const out = [], walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const re = /[^\\s\\-–]+/g; let m;
      while ((m = re.exec(t.data))) { const rg = document.createRange(); rg.setStart(t, m.index); rg.setEnd(t, m.index + m[0].length);
        out.push({ text: m[0], lines: tops(rg.getClientRects()).length }); }
    }
    return out;
  };
  // the lines a name's TEXT is drawn on, one box per line (a Range over its text: a name laid out as a grid item is one block, whose own box is one rect)
  const lineBoxes = (el) => {
    const rg = document.createRange(); rg.selectNodeContents(el);
    const byTop = new Map();
    for (const q of rg.getClientRects()) {
      if (!q.width) continue;
      const k = [...byTop.keys()].find((t) => Math.abs(t - q.top) < 3) ?? q.top, b = byTop.get(k);
      byTop.set(k, b ? { left: Math.min(b.left, q.left), right: Math.max(b.right, q.right), top: Math.min(b.top, q.top), bottom: Math.max(b.bottom, q.bottom) } : { left: q.left, right: q.right, top: q.top, bottom: q.bottom });
    }
    return [...byTop.values()].sort((a, b) => a.top - b.top);
  };
  return [...document.querySelectorAll("[data-live] .c-thread li.c-voice")].map((li) => {
    const said = li.querySelector(":scope > .c-said"), who = li.querySelector(":scope > .c-voice-who"), ago = li.querySelector(":scope > .c-ago");
    const beside = who.querySelector(".c-beside"), speaker = who.querySelector(":scope > .c-who"), face = who.querySelector(":scope > .c-face");
    const cs = getComputedStyle(li);
    const nameOf = (n) => n && { text: n.textContent.trim(), title: n.getAttribute("title"), box: box(n), lines: lineBoxes(n.querySelector(".rm-name") ?? n), pieces: pieces(n.querySelector(".rm-name") ?? n) };
    let lead = null;
    if (beside) { const rg = document.createRange(); rg.selectNodeContents(beside.firstChild); lead = { text: beside.firstChild.textContent.trim(), lines: tops(rg.getClientRects()), box: rg.getBoundingClientRect().toJSON() }; }
    return { key: li.getAttribute("data-key"), nested: !!li.closest(".c-kids"), marker: !!who.querySelector(":scope > .c-reply-to"), row: box(li),
      content: { left: box(li).left + parseFloat(cs.paddingLeft), right: box(li).right - parseFloat(cs.paddingRight) },
      who: box(who), speaker: nameOf(speaker), speakerFace: face && box(face),
      beside: beside && { lead, name: nameOf(beside.querySelector(".c-who")), face: beside.querySelector(":scope > .c-face") && box(beside.querySelector(":scope > .c-face")) },
      said: { text: said.textContent, box: box(said), scroll: said.scrollWidth, client: said.clientWidth }, ago: ago && box(ago),
      pane: (() => { const p = li.closest(".c-voices"); return { scroll: p.scrollWidth, client: p.clientWidth }; })() };
  });
})()`;
const inside = (inner, outer, slack = 0.5) => inner.left >= outer.left - slack && inner.right <= outer.right + slack;

let server = null, browser = null, base = null;
const chrome = SKIP ? null : findChrome();
async function setup() {
  if (browser) return;
  assert.ok(chrome, "built pages exist but no Chrome was found (set CHROME_BIN): this must fail, not skip");
  if (!server) { server = await serveDist(); base = `http://127.0.0.1:${server.address().port}`; }
  browser = await launch(chrome);
}
after(async () => { await browser?.close(); server?.close(); });

/** the room drawn whole: with circles, its replies opened by a real press on "4 replies"; without, every reply in its place in time */
async function drawn(p, flat) {
  await p.until(`document.querySelectorAll("[data-live] .c-thread li.c-voice").length === ${flat ? ALL_ROWS : 2} && document.querySelectorAll("[data-live] .c-beside .rm").length === ${flat ? 3 : 1}`,
    "the rooms, with the beside resident drawn as the site's mention");
  if (!flat) {
    const fold = `[...document.querySelectorAll("[data-live] .c-thread")].find((t) => t.textContent.includes("the Quay Reach"))?.querySelector("button.c-fold[aria-expanded='false']")`;
    await p.click(fold, "the room's replies button");
    await p.until(`document.querySelectorAll("[data-live] .c-kids li.c-voice").length === 4 && document.querySelectorAll("[data-live] .c-beside .rm").length === 3`, "the four nested replies");
  }
  return p.evalJs(ROWS);
}

for (const [label, width, height, mobile, view] of [["390", 390, 844, true, "circles"], ["390", 390, 844, true, "flat"], ["1440", 1440, 900, false, "circles"], ["1440", 1440, 900, false, "flat"]]) {
  const flat = view === "flat";
  test(`POS-1548 · at ${label}${flat ? ", without circles" : ""}: N3's names read across the line, in nested replies too, never split inside a word`, { skip: SKIP }, async (t) => {
    await setup();
    const p = await openPage(browser, base, { width, height, mobile, view });
    try {
      const rows = await drawn(p, flat);
      // what was measured, in the run's own record
      t.diagnostic(JSON.stringify({ view: `${label}-${view}`, rows: rows.map((r) => ({ nested: r.nested, row: Math.round(r.row.width), who: Math.round(r.who.width),
        speaker: r.speaker && `${r.speaker.text}: ${r.speaker.lines.length} line(s)${r.speaker.pieces.some((q) => q.lines > 1) ? " SPLIT " + r.speaker.pieces.filter((q) => q.lines > 1).map((q) => q.text).join(",") : ""}`,
        beside: r.beside && `${r.beside.name.text}: ${r.beside.name.lines.length} line(s)${r.beside.name.pieces.some((q) => q.lines > 1) ? " SPLIT " + r.beside.name.pieces.filter((q) => q.lines > 1).map((q) => q.text).join(",") : ""}`,
        said: Math.round(r.said.box.width) })) }));
      assert.equal(rows.length, ALL_ROWS);
      assert.equal(rows.filter((r) => r.nested).length, flat ? 0 : 4, flat ? "without circles nothing is set in" : "four nested replies, one under another");
      const whyOf = (r) => `at ${label}${flat ? " (flat)" : ""}, ${r.nested ? "a nested reply" : "a message"} by ${JSON.stringify(r.speaker?.text)}${r.beside ? " beside " + JSON.stringify(r.beside.name.text) : ""}`;
      // N3 FIRST, on every row (what decides the report): no word of a name split inside itself ("Rowa/n", "Madd/ox"); on a phone, names that need
      // more than one line given the line, not a column beside the time (a short name that fits keeps its time beside it, as the control's "Elm"
      // does); and "· beside …" one run of text: the name starts on the line "· beside" is on and wraps back to the edge the caption's text starts at
      // (beside the speaker's face), not inside a column of its own after "· beside" and its face
      for (const r of rows) {
        const why = whyOf(r);
        for (const n of [r.speaker, r.beside?.name].filter(Boolean)) {
          const split = n.pieces.filter((q) => q.lines > 1).map((q) => q.text);
          assert.deepEqual(split, [], `${why}: ${JSON.stringify(n.text)} is split inside ${split.map((s) => JSON.stringify(s)).join(", ")}`);
        }
        if (!mobile) continue;
        const line = r.content.right - r.content.left;
        if ([r.speaker, r.beside?.name].filter(Boolean).some((n) => n.lines.length > 1))
          assert.ok(r.who.width >= 0.85 * line, `${why}: THE NAMES ARE HELD IN A COLUMN ${r.who.width.toFixed(0)} px wide of a ${line.toFixed(0)} px line`);
        if (r.beside) {
          const first = r.beside.name.lines[0], lead = r.beside.lead.box, edge = r.speaker.lines[0].left;
          assert.ok(Math.abs(first.top - lead.top) <= 4 || first.top < lead.bottom, `${why}: the beside name does not start on the line "· beside" is on`);
          for (const l of r.beside.name.lines.slice(1)) assert.ok(l.left <= edge + 2, `${why}: the beside name wraps inside a column of its own (a line at ${l.left.toFixed(0)}, the caption's edge at ${edge.toFixed(0)})`);
        }
      }
      // and everything else on the line is kept
      for (const r of rows) {
        const why = whyOf(r);
        // the message: whole, its row's width on a phone, its time, nothing sideways
        assert.ok(AUTHORED.has(r.said.text), `${why}: the message drawn is not the whole authored one`);
        assert.ok(r.said.scroll <= r.said.client + 1 && inside(r.said.box, r.row), `${why}: the message runs out of its box or row`);
        if (mobile) assert.ok(r.said.box.width >= 0.9 * r.row.width, `${why}: the message is squeezed to ${r.said.box.width.toFixed(0)} of ${r.row.width.toFixed(0)} px`);
        assert.ok(r.ago && inside(r.ago, r.row), `${why}: the time is missing or outside the row`);
        assert.ok(r.pane.scroll <= r.pane.client + 1, `${why}: the pane scrolls sideways`);
        // every name whole, inside the row, its face beside it
        // the face beside its name: on a phone beside the name's FIRST letters (N3: a face set beside the middle of a tall wrapped name is the cramped
        // column); at a desk beside the name's box, as conversations-name-fit-browser.test.mjs holds it
        const faceBeside = (face, name) => {
          const at = mobile ? name?.lines[0] : name?.box;
          return !!(face && at && face.bottom > at.top + 1 && face.top < at.bottom - 1 && face.right <= at.left + 1);
        };
        assert.ok(r.speaker && inside(r.speaker.box, r.row), `${why}: the speaker's name runs out of the row`);
        const at = (b) => b ? `[${b.left.toFixed(0)}–${b.right.toFixed(0)} × ${b.top.toFixed(0)}–${b.bottom.toFixed(0)}]` : "none";
        // (at a desk the speaker's face is conversations-name-fit-browser.test.mjs's: a resident's long name on a reply WITHOUT circles is set under its
        // face there, on the frozen base and with this repair alike, which this phone repair leaves as it is)
        if (mobile) assert.ok(faceBeside(r.speakerFace, r.speaker), `${why}: the speaker's face ${at(r.speakerFace)} is not beside the first letters of the name (its box ${at(r.speaker?.box)}, first line ${at(r.speaker?.lines[0])})`);
        const isHuman = r.speaker.text === HUMAN.speaker;
        assert.ok(isHuman || [ELIJAH.name, ELM.name].includes(r.speaker.text), `${why}: a name is not drawn whole`);
        if (isHuman) {
          assert.ok(r.beside, `${why}: the human's line has no "· beside"`);
          assert.equal(r.beside.lead.text, "· beside"); assert.equal(r.beside.lead.lines.length, 1, `${why}: "· beside" is broken across lines`);
          assert.equal(r.beside.name.text, ELIJAH.name, `${why}: the beside resident is not named whole`);
          assert.ok(inside(r.beside.name.box, r.row), `${why}: the beside name runs out of the row`);
          assert.ok(faceBeside(r.beside.face, r.beside.name), `${why}: the beside resident's face is not beside their name`);
        }
      }
    } finally { await p.close(); }
  });
}
