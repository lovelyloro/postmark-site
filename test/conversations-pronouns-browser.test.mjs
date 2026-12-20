// conversations-pronouns-browser.test.mjs — POS-1596: the one conversation's names wear their pronouns and take two taps exactly as the main page's do,
// and a shown note is whole on screen. RENDERED on the built site, with physical input.
//
//   run-heavy node --test test/conversations-pronouns-browser.test.mjs      (a browser test is a heavy run: CRAFT/LANE-DISCIPLINE, STAR-223)
//
// THE BUG (CrimsonLace, week 52 H3, partial pass): "Pronoun tooltips and two-tap resident profile navigation should behave consistently across both
// conversation views." On the main page the names worked, but a resident's note "is clipped on the right, preventing the full 'tap again: profile'
// instruction from being read". On the one conversation "desktop hovering does not display the expected pronouns", a tap on the human's name "does
// nothing", and a tap on the resident's name "immediately opens his resident profile, without displaying his pronouns or waiting for a second tap".
// The one conversation is the World's circle reader, which draws each speaker with the identity the page hands it, in place of its own name.
//
// WHY A BUILT PAGE: the pronouns, the tap rule and the note are the page's inline script and stylesheet, the identity is resident-identity.mjs through the
// module script, and the reader is the staged World (this tree's installed pin), so this serves dist-town/ (the real cascade and the real reader).
// THE TOWN IS INVENTED, in the browser's own requests: GET /api/world/conversations (one room talking) and its circle reads, and the residents' faces.
// THE PRONOUNS COME BY THEIR REAL ROADS, never put on a name: a human's from their own line (the office's `pronouns`, POS-1132); a resident's from the
// build's roll, which the build bakes into the page as `data-resident-pronouns` (this repository's committed roll writes none, so the served page
// carries the invented residents' there, as a build whose roll has them would; nothing else of the page is changed).
// WHAT IT PROVES, on the main page's card AND on the one conversation (direct entry, and from the main page by its Open, and back), at 1440 with a mouse
// and keys and at 390 with touch:
//   · a hover finds the pronouns in the name's title (what a pointer's hover shows), and a Tab reaching the name shows them in its note;
//   · a resident's first touch tap shows the pronouns and "tap again: profile" and does NOT leave; the second follows the link to their page;
//   · a human's touch tap shows their pronouns; a human is a plain name, never a link;
//   · a tap elsewhere, and a redraw, close an open note;
//   · a reply folded in the one conversation, once opened, wears its names' pronouns too;
//   · every shown note is whole inside the window AND inside the box that would clip it (its rendered box, read from the browser's own layout).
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

// the invented residents' pronouns, carried where the build carries a roll's (see the head)
const ROLL_PRONOUNS = { pica: "she/her", "moss-tern": "he/him" };
const FACES = { pica: { name: "Pica", avatar: null, color: "#5f8fd0", household: "Tern Hollow", home: null }, "moss-tern": { name: "Moss Tern", avatar: null, color: "#c9773a", household: "Tern Hollow", home: null } };

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
function serveDist() {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent((req.url || "/").split("?")[0]);
    let file = normalize(join(DIST, p));
    if (!file.startsWith(DIST + sep) && file !== DIST) { res.writeHead(403); return res.end(); }
    try { if (statSync(file).isDirectory()) file = join(file, "index.html"); } catch { /* maybe a file */ }
    if (!existsSync(file)) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("not found"); }
    let body = readFileSync(file);
    if (p === "/conversations/" || p === "/conversations/index.html") {
      // the build's roll channel: its baked { handle: pronouns }, with the invented residents' (an HTML attribute holding JSON)
      const html = body.toString("utf8");
      const m = /data-resident-pronouns="([^"]*)"/.exec(html);
      assert.ok(m, "the built page carries the roll's pronouns where the page reads them");
      const baked = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&#34;/g, '"').replace(/&amp;/g, "&"));
      const json = JSON.stringify({ ...baked, ...ROLL_PRONOUNS }).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
      body = Buffer.from(html.replace(m[0], `data-resident-pronouns="${json}"`), "utf8");
    }
    res.writeHead(200, { "content-type": MIME[extname(file)] || (p.endsWith("/") ? MIME[".html"] : "application/octet-stream") });
    res.end(body);
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

// ── the invented town: one room; a resident opens, the house's human answers beside another resident, and the resident answers too ──
const ROOM = "t1-the-swallets";
const MIN = 60_000;
const lines = () => {
  const T0 = Date.now() - 30 * MIN;
  const line = (id, handle, said, k, over = {}) => ({ id, handle, standing: "resident", said, at: new Date(T0 + k * MIN).toISOString(), at_ms: T0 + k * MIN, circle: over.reply_to ? 61001 : id, ...over });
  return [
    line(61001, "pica", "Has anyone seen the ferry this morning?", 1),
    line(61002, "human-of-tern-hollow", "It came in an hour ago, and I stood here to see it.", 2, { reply_to: 61001, speaker: "Rowan, of Tern Hollow", town_name: "Rowan", pronouns: "they/them", house: "Tern Hollow", house_slug: "tern-hollow", beside: "moss-tern" }),
    line(61003, "moss-tern", "And it left again at noon.", 3, { reply_to: 61001 }),
    line(61004, "human-of-tern-hollow", "A second circle, opened by the house's human beside Moss Tern.", 4, { speaker: "Rowan, of Tern Hollow", town_name: "Rowan", pronouns: "they/them", house: "Tern Hollow", house_slug: "tern-hollow", beside: "moss-tern" }),
  ];
};
const thread = (ls) => ({ id: ROOM, live: true, place: "the Swallets", at: { x: 812, y: -240 }, started: ls[0].at, latest: ls.at(-1).at, voice_count: ls.length, participants: [...new Set(ls.map((l) => l.handle))], voices: ls });
function office(path) {
  const ls = lines();
  if (path === "/api/world/conversations" || path.startsWith("/api/world/conversations?closed=")) return { now: 1, earshot_m: 60, settlement_since: new Date(Date.now() - 6 * 60 * MIN).toISOString(), live: [thread(ls)], closed: [], pinned: [], earlier: { source: "memory", remaining: 0, before: null } };
  const m = /^\/api\/world\/conversations\?circle=(\d+)/.exec(path);
  if (m) {
    const id = Number(m[1]), circle = ls.map((v) => ({ ...v, depth: v.reply_to ? 1 : 0 })).filter((v) => v.circle === id);
    return { now: 1, find: { circle: id, history: "complete", source: "record", room: { id: ROOM, live: true, place: "the Swallets", at: { x: 812, y: -240 }, participants: [...new Set(ls.map((l) => l.handle))], voice_count: ls.length },
      circle_read: { circle: id, path: [id], says: circle.length, people: 3, lines: circle, next: null, complete: true, budget: { bytes: 8192, used: 1 } }, sparks: null } };
  }
  return null;
}

async function openPage(b, base, { width, height, mobile }) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable"); await S("DOM.enable"); await S("CSS.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  if (mobile) await S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  const listener = (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    const u = new URL(request.url);
    const json = (value, status = 200) => S("Fetch.fulfillRequest", { requestId, responseCode: status, responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "cache-control", value: "no-store" }],
      body: Buffer.from(JSON.stringify(value)).toString("base64") }).catch(() => {});
    if (u.origin === base && u.pathname === "/world-engine/residents-meta.json") return json({ residents: FACES });
    if (u.origin === base && u.pathname.startsWith("/api/")) { const a = request.method === "GET" ? office(u.pathname + u.search) : null; return a ? json(a) : json({ error: "bounce", code: 404 }, 404); }
    (u.origin === base ? S("Fetch.continueRequest", { requestId }) : S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" })).catch(() => {});
  };
  b.listeners.push(listener);
  const evalJs = async (expression) => {
    const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const load = async (url) => {
    const loaded = new Promise((ok) => { const l = (m) => { if (m.sessionId === sessionId && m.method === "Page.loadEventFired") { b.listeners.splice(b.listeners.indexOf(l), 1); ok(); } }; b.listeners.push(l); });
    const nav = await S("Page.navigate", { url });
    assert.equal(nav.errorText, undefined, `the page did not open: ${nav.errorText}`);
    await loaded;
  };
  /** A whole page load of `path` (by way of a blank page, so a #circle- address is entered directly, never as a jump within the page). */
  const go = async (path) => { await load("about:blank"); await load(base + path); };
  const until = async (expr, what, ms = 15_000) => {
    const end = Date.now() + ms;
    for (;;) { let v = null; try { v = await evalJs(expr); } catch { v = null; } if (v) return v; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 80)); }
  };
  /** The centre of the element `expr` finds, scrolled into view and settled, in the coordinates input lands in (the visual viewport's). */
  const point = async (expr, what) => {
    await evalJs(`(() => { const e = ${expr}; if (e) e.scrollIntoView({ block: "center", behavior: "instant" }); return !!e; })()`);
    await evalJs(`new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))))`);
    const c = await evalJs(`(() => { const e = ${expr}; if (!e || !e.getClientRects().length) return null; const r = e.getClientRects()[0]; const x = r.left + Math.min(r.width / 2, 12), y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y); const vv = window.visualViewport; return { x: x - (vv ? vv.offsetLeft : 0), y: y - (vv ? vv.offsetTop : 0), hit: !!hit && (hit === e || e.contains(hit)) }; })()`);
    assert.ok(c?.hit, `${what} is not under its own point`);
    return c;
  };
  /** A physical press: a touch tap on a phone, a mouse click at a desk. */
  const press = async (expr, what) => {
    const c = await point(expr, what);
    if (mobile) { await S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: c.x, y: c.y }] }); await S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }
    else for (const type of ["mousePressed", "mouseReleased"]) await S("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, button: "left", clickCount: 1 });
  };
  const hover = async (expr, what) => { const c = await point(expr, what); await S("Input.dispatchMouseEvent", { type: "mouseMoved", x: c.x, y: c.y }); };
  const key = async (k, code, vk, shift = false) => {
    await S("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers: shift ? 8 : 0 });
    await S("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers: shift ? 8 : 0 });
  };
  /** Tab (a real key) until the element `expr` finds has the focus; the number of presses, or a throw. */
  const tabTo = async (expr, what, max = 160) => {
    for (let i = 1; i <= max; i++) { await key("Tab", "Tab", 9); if (await evalJs(`document.activeElement === (${expr})`)) return i; }
    throw new Error(`${what}: never reached with Tab`);
  };
  /**
   * The rendered box of the element's ::after (its note), from the browser's own layout, in the page's own coordinates (getBoundingClientRect's), or
   * null when none is drawn. The protocol's boxes are placed against the element's own, measured both ways, so no viewport offset is assumed.
   */
  const noteBox = async (expr) => {
    const rect = await evalJs(`(() => { const e = ${expr}; if (!e) return null; e.setAttribute("data-probe-note", ""); const r = e.getClientRects()[0]; return { left: r.left, top: r.top }; })()`);
    if (!rect) return null;
    try {
      const quad = (q) => { const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]]; return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }; };
      const { root } = await S("DOM.getDocument", { depth: 0 });
      const { nodeId } = await S("DOM.querySelector", { nodeId: root.nodeId, selector: "[data-probe-note]" });
      if (!nodeId) return null;
      const { node } = await S("DOM.describeNode", { nodeId, depth: 1 });
      const after = (node.pseudoElements ?? []).find((x) => x.pseudoType === "after");
      if (!after) return null;
      const own = (await S("DOM.getContentQuads", { nodeId })).quads[0];
      const dx = rect.left - quad(own).left, dy = rect.top - quad(own).top;
      const b = quad((await S("DOM.getBoxModel", { backendNodeId: after.backendNodeId })).model.border);
      return { left: b.left + dx, right: b.right + dx, top: b.top + dy, bottom: b.bottom + dy };
    } finally { await evalJs(`(() => { const e = document.querySelector("[data-probe-note]"); if (e) e.removeAttribute("data-probe-note"); return true; })()`); }
  };
  return { S, go, evalJs, until, press, hover, key, tabTo, noteBox, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await S("Target.closeTarget", { targetId }).catch(() => {}); } };
}

// THE NAMES, in each view. The main page's card: the human line's name and the resident beside them. The one conversation (the reader in [data-selected]):
// the human's identity's name and the resident's mention beside them.
const CARD = `document.querySelector("[data-live] .c-thread")`;
const NAMES = {
  card: { human: `[...${CARD}.querySelectorAll("li.c-voice .c-who.is-human")][0]`, resident: `${CARD}.querySelector("li.c-voice .c-beside a")` },
  // a statement's own byline (the reader also names the speaker in its crumbs and title; the byline is the name a reader taps beside the words)
  single: { human: `document.querySelector("[data-selected] li.cr-say > .cr-head-line .is-human-identity .c-who")`, resident: `document.querySelector("[data-selected] li.cr-say > .cr-head-line .cr-beside a")` },
};
const STATE = (expr) => `(() => { const e = ${expr}; if (!e) return null; const after = getComputedStyle(e, "::after").content;
  // the box that would clip its note: the nearest ancestor that scrolls or clips, inside the window
  let left = 0, right = document.documentElement.clientWidth, top = 0, bottom = document.documentElement.clientHeight;
  for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.overflowX !== "visible" || cs.overflowY !== "visible") { const b = a.getBoundingClientRect(); left = Math.max(left, b.left); right = Math.min(right, b.right); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); } }
  const vv = window.visualViewport;
  return { tag: e.tagName, href: e.getAttribute("href"), text: e.textContent.trim(), title: e.getAttribute("title"), pronouns: e.getAttribute("data-pronouns"), open: e.hasAttribute("data-pronouns-open"),
    after, path: location.pathname, clip: { left, right, top, bottom }, vv: { x: vv ? vv.offsetLeft : 0, y: vv ? vv.offsetTop : 0 } }; })()`;
const note = (content) => (content && content !== "none" ? JSON.parse(content) : null);

/** The checks every view's two names answer, with the input of this width. */
async function namesBehave(p, view, { mobile, label, back }) {
  const N = NAMES[view], why = (who) => `at ${label}, ${view === "card" ? "the main page's card" : "the one conversation"}, the ${who}`;
  let h = await p.evalJs(STATE(N.human)), r = await p.evalJs(STATE(N.resident));
  assert.ok(h && r, `${why("names")}: not drawn`);
  // the identity and the pronouns, by their real roads
  assert.equal(h.tag, "SPAN", `${why("human")}: a human is a plain name, never a link`); assert.equal(h.href, null);
  assert.equal(h.text, "Rowan, of Tern Hollow");
  assert.equal(r.tag, "A", `${why("resident")}: a resident's name is their link`); assert.equal(r.href, "/residents/moss-tern/");
  assert.equal(h.pronouns, "they/them", `${why("human")}: carries no pronouns`);
  assert.equal(r.pronouns, "he/him", `${why("resident")}: carries no pronouns`);
  // a name inside one of the reader's own controls (its crumbs are buttons) is left as made: no tab stop and no tap rule inside a button
  if (view === "single") assert.equal(await p.evalJs(`document.querySelectorAll("[data-selected] button [tabindex], [data-selected] button [data-pronouns], [data-selected] button a").length`), 0,
    `at ${label}: a name inside the reader's own control was dressed`);
  if (!mobile) {
    // A HOVER: the pointer on the name; what a hover shows is its title
    await p.hover(N.resident, why("resident")); assert.match((await p.evalJs(STATE(N.resident))).title ?? "", /he\/him/, `${why("resident")}: a hover shows no pronouns`);
    await p.hover(N.human, why("human")); assert.match((await p.evalJs(STATE(N.human))).title ?? "", /they\/them/, `${why("human")}: a hover shows no pronouns`);
    // A KEY: Tab reaches each name, and its note shows the pronouns, whole on screen
    for (const [who, expr, words] of [["human", N.human, "they/them"], ["resident", N.resident, "he/him"]]) {
      await p.tabTo(expr, why(who));
      // the focus's (smooth) scroll brings the name into the window, and the note is fitted where it lands, as a reader's eye waits for them
      await p.until(`(() => { const e = ${expr}; const r = e.getBoundingClientRect(); return document.activeElement === e && r.top >= 0 && r.bottom <= document.documentElement.clientHeight; })()`, `${why(who)} in view after its focus`, 4000)
        .catch(async (e) => { throw new Error(`${e.message}; where it was: ${JSON.stringify(await p.evalJs(`(() => { const e = ${expr}; const r = e && e.getBoundingClientRect();
          return { focused: document.activeElement === e, name: r && [Math.round(r.top), Math.round(r.bottom)], window: document.documentElement.clientHeight, scrollY: Math.round(scrollY) }; })()`))}`); });
      await new Promise((r) => setTimeout(r, 250));
      const s = await p.evalJs(STATE(expr));
      assert.equal(note(s.after), words, `${why(who)}: a focus shows ${s.after}`);
      await wholeOnScreen(p, expr, s, why(who));
    }
    return;
  }
  // A TOUCH TAP on the resident: the pronouns and the second tap's promise, and no leaving
  await p.press(N.resident, why("resident"));
  await p.until(`(${N.resident})?.hasAttribute("data-pronouns-open")`, `${why("resident")}'s first tap to show the pronouns`);
  r = await p.evalJs(STATE(N.resident));
  assert.equal(r.path, "/conversations/", `${why("resident")}: the first tap left for ${r.path}`);
  assert.equal(note(r.after), "he/him · tap again: profile", `${why("resident")}: the note reads ${r.after}`);
  await wholeOnScreen(p, N.resident, r, why("resident"));
  // a tap elsewhere closes it
  await p.press(`document.querySelector("main h1")`, "the page's heading");
  await p.until(`!(${N.resident})?.hasAttribute("data-pronouns-open")`, `${why("resident")}'s note to close on a tap elsewhere`);
  // the human's tap shows theirs
  await p.press(N.human, why("human"));
  await p.until(`(${N.human})?.hasAttribute("data-pronouns-open")`, `${why("human")}'s tap to show the pronouns`);
  h = await p.evalJs(STATE(N.human));
  assert.equal(note(h.after), "they/them", `${why("human")}: the note reads ${h.after}`);
  await wholeOnScreen(p, N.human, h, why("human"));
  // the resident, tapped twice: the second tap follows the link to their page
  await p.press(N.resident, why("resident"));
  await p.until(`(${N.resident})?.hasAttribute("data-pronouns-open")`, `${why("resident")}'s first tap`);
  await p.press(N.resident, why("resident"));
  await p.until(`location.pathname === "/residents/moss-tern/"`, `${why("resident")}'s second tap to follow the link`);
  await back();
}

async function wholeOnScreen(p, expr, s, why) {
  const b = await p.noteBox(expr);
  assert.ok(b, `${why}: no note is drawn`);
  const c = s.clip, slack = 0.5;
  assert.ok(b.left >= c.left - slack && b.right <= c.right + slack && b.top >= c.top - slack && b.bottom <= c.bottom + slack,
    `${why}: THE NOTE IS CUT: drawn at ${[b.left, b.right, b.top, b.bottom].map((n) => n.toFixed(0)).join("/")} (left/right/top/bottom), its box ${[c.left, c.right, c.top, c.bottom].map((n) => n.toFixed(0)).join("/")}`);
}

let server = null, browser = null, base = null;
const chrome = SKIP ? null : findChrome();
async function setup() {
  if (browser) return;
  assert.ok(chrome, "built pages exist but no Chrome was found (set CHROME_BIN): this must fail, not skip");
  if (!server) { server = await serveDist(); base = `http://127.0.0.1:${server.address().port}`; }
  browser = await launch(chrome);
}
after(async () => { await browser?.close(); server?.close(); });

const facesIn = (scope) => `document.querySelectorAll(${JSON.stringify(scope + " a.rm")}).length > 0`;

for (const [label, width, height, mobile] of [["1440", 1440, 900, false], ["390", 390, 844, true]]) {
  test(`at ${label}: the main page's card and the one conversation (direct, from the card and back, a folded reply opened) give the same pronouns and two taps, the note whole on screen`, { skip: SKIP }, async () => {
    await setup();
    const p = await openPage(browser, base, { width, height, mobile });
    try {
      // THE MAIN PAGE'S CARD
      // the card, with the page's updates paused by its own button (a press): the town's talk redraws the cards every few seconds, and a redraw draws
      // a focused or open name afresh, which would race these checks
      const toCard = async () => {
        await p.go("/conversations/");
        await p.until(`!!(${NAMES.card.resident}) && ${facesIn("[data-live] .c-thread .c-beside")}`, "the card's names, with the faces landed");
        await p.press(`document.querySelector("[data-pause]")`, "Pause updates");
        await p.until(`document.querySelector("[data-pause]").getAttribute("aria-pressed") === "true"`, "the updates paused");
      };
      await toCard();
      await namesBehave(p, "card", { mobile, label, back: toCard });
      // THE ONE CONVERSATION, DIRECT: the #circle- address loaded as is
      const toSingle = async () => { await p.go("/conversations/#circle-61004"); await p.until(`!!(${NAMES.single.resident}) && !!(${NAMES.single.human}) && ${facesIn("[data-selected] .cr-beside")}`, "the one conversation's names, with the faces landed", 20_000); };
      await toSingle();
      await namesBehave(p, "single", { mobile, label, back: toSingle });
      // A REDRAW (the view's own Refresh, pressed) closes an open note and draws the names afresh, still wearing their pronouns
      if (mobile) {
        await p.press(NAMES.single.resident, "the one conversation's resident");
        await p.until(`(${NAMES.single.resident})?.hasAttribute("data-pronouns-open")`, "the note open before the redraw");
      }
      await p.evalJs(`(() => { const e = ${NAMES.single.resident}; e.setAttribute("data-probe-old", ""); return true; })()`);
      await p.press(`document.querySelector("[data-selected-refresh]")`, "the one conversation's Refresh");
      await p.until(`(() => { const e = ${NAMES.single.resident}; return !!e && !e.hasAttribute("data-probe-old"); })()`, "the names drawn afresh by the Refresh", 20_000);
      const redrawn = await p.evalJs(`[${NAMES.single.human}, ${NAMES.single.resident}].map((e) => e && [e.getAttribute("data-pronouns"), e.hasAttribute("data-pronouns-open")])`);
      assert.deepEqual(redrawn, [["they/them", false], ["he/him", false]], `at ${label}: after a redraw the names are ${JSON.stringify(redrawn)}`);
      // FROM THE CARD, BY ITS OPEN, AND BACK: the card's Open on its opening line goes to that conversation; Back returns to the card
      await toCard();
      // (POS-1726, Darko: "both Open Room and Open should A) open in a new tab": until 2026-12-19 the card's Open moved this page to #circle-61001; it now
      // opens that circle in its room's own tab, so the link is held here and its in-page address, the one-conversation view, is followed in place)
      assert.equal(await p.evalJs(`(() => { const a = [...${CARD}.querySelectorAll("a.c-act")].find((x) => /^Open /.test(x.getAttribute("aria-label") || "") && /circle-61001/.test(x.getAttribute("href"))); return !!a && a.target === "_blank" && /[?&]full=1#circle-61001$/.test(a.getAttribute("href")); })()`), true, `at ${label}: the card's Open opens the circle in a new tab`);
      await p.evalJs(`location.hash = "#circle-61001"; true`);
      await p.until(`location.hash === "#circle-61001" && !!document.querySelector("[data-selected] .cr-say")`, "the one conversation opened from the card", 20_000);
      // A FOLDED REPLY: the human's answer sits folded under the opening line; opened, its names wear their pronouns
      await p.until(`[...document.querySelectorAll("[data-selected] button")].some((b) => /^View \\d+ repl/.test(b.textContent.trim()))`, "the folded replies");
      await p.press(`[...document.querySelectorAll("[data-selected] button")].find((b) => /^View \\d+ repl/.test(b.textContent.trim()))`, "View replies");
      await p.until(`!!(${NAMES.single.human}) && !!(${NAMES.single.resident})`, "the opened reply's names", 20_000);
      const s = await p.evalJs(`[${NAMES.single.human}, ${NAMES.single.resident}].map((e) => e && e.getAttribute("data-pronouns"))`);
      assert.deepEqual(s, ["they/them", "he/him"], `at ${label}: the opened reply's names carry ${JSON.stringify(s)}`);
      await namesBehave(p, "single", { mobile, label, back: async () => { await p.go("/conversations/#circle-61001"); } });
      // AND BACK to the main page: the card's names as they were
      await p.go("/conversations/");
      await p.until(`!!(${NAMES.card.resident})`, "the card again");
      const c = await p.evalJs(`[${NAMES.card.human}, ${NAMES.card.resident}].map((e) => e && e.getAttribute("data-pronouns"))`);
      assert.deepEqual(c, ["they/them", "he/him"], `at ${label}: back on the main page, the card's names carry ${JSON.stringify(c)}`);
    } finally { await p.close(); }
  });
}
