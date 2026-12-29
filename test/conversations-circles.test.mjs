// conversations-circles.test.mjs — the conversations page and the World's one circle reader, in a real browser (CORE-82).
//
//   node --test test/conversations-circles.test.mjs
//
// LAW (CORE-70, Darko 2026-11-13/14, as CORE-82 quotes it): "A circle is any say plus all its replies, recursively." "A back-and-forth with no
// fork is a strand, drawn flat." "A visitor sees the room's top circles in the order they started and picks one." "Every existing field keeps its
// name, meaning and order." And the producer contract (/var/tmp/POS-1035-envelopes.md): the browser never derives a reply link, a parent, a
// circle or a name link; it follows what the office serves and shows the receipt's `said.note` as served.
//
// HOW. The page's own markup and its two scripts (the inline poller and the module that hands it the reader) are READ OUT OF the .astro source
// and served in a minimal harness page (no build is needed, so this runs in the plain `test` job and in the built-pages job alike); the site's
// own src/lib modules are served as they are. Headless Chrome is driven over CDP (Node's global WebSocket; a throwaway profile, no sync, no
// extensions) and answers every /api/* request itself with INVENTED answers (the CORE-70 worked example, test/fixtures/circles.sample.json,
// "invented speech"); the live office is never read. THE READER is served from CORE82_WORLD_READER (a file path), else the pinned
// postmark-world package (node_modules/postmark-world/spectator/circle-reader.mjs), else it is NOT served (404): a pinned World that predates it.
// No test skips. Each behaviour is asserted for whichever world it runs in: with the reader, the one-conversation view (a #circle- link) and a long
// room's fallback; always (with the reader withheld on purpose, whether or not the real one exists) READING A ROOM, which needs no reader.
// A Chrome that cannot be found FAILS the file (a skipped render is not a passed one).
//
// READING A ROOM (CORE-156; Darko 2026-11-22, of three versions: "Let's go with B"): a card's room is drawn by the PAGE from the lines its own read
// carries (each line's `id` and `reply_to`, as the office serves them): every opening message whole, its replies behind one button that opens the whole
// circle in place. The "B ·" tests below hold it, and that none of it asks the office for anything. Until then every card mounted the World's reader.
// Each B test's guarded line has been removed in a COPY of the page and the test seen red (CORE156_PAGE; the PR lists the flips).

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { libFile } from "./helpers/lib-serve.mjs";
import { findChrome, launch } from "./helpers/chrome.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// CORE-156: the page is read with LF line ends (a Windows checkout under core.autocrlf holds CRLF, and the slices below are cut at "\n", so the file
// could not even load there); CORE156_PAGE points a run at a COPY of the page (a flip is made on a copy, never in the tree)
const PAGE_SRC = readFileSync(process.env.CORE156_PAGE || join(ROOT, "town/pages/conversations/index.astro"), "utf8").replace(/\r\n/g, "\n");
const FX = JSON.parse(readFileSync(join(ROOT, "test/fixtures/circles.sample.json"), "utf8"));
// UI-42: the page's own words for a message's age (AGO:BEGIN … AGO:END, held to src/lib/page-freshness.mjs by test/conversations-ago.test.mjs), run here so
// the browser's drawing is compared with the page's rule rather than with a second copy of it
const AGO_SRC = (() => { const i = PAGE_SRC.indexOf("// AGO:BEGIN"), j = PAGE_SRC.indexOf("// AGO:END"); assert.ok(i > -1 && j > i, "the page still carries AGO:BEGIN … AGO:END"); return PAGE_SRC.slice(i, j); })();
const agoOf = new Function(`${AGO_SRC}\nreturn agoOf;`)();

// ── the harness page, read out of the real one ──────────────────────────────────────────────────────────────────────────

const between = (s, a, b, from = 0) => { const i = s.indexOf(a, from); const j = s.indexOf(b, i + a.length); assert.ok(i > -1 && j > i, `the page still carries ${a}`); return s.slice(i + a.length, j); };
const MAIN = between(PAGE_SRC, '<main class="pm-wrap convo">', "</main>");
const INLINE = between(PAGE_SRC, "<script is:inline>", "</script>");
const MODULE = between(PAGE_SRC, "\n  <script>\n", "</script>", PAGE_SRC.indexOf("</script>", PAGE_SRC.indexOf("<script is:inline>")));
// CORE-156: the page's own stylesheet, for the tests that measure the drawing (openPage's `styled`); CORE-177: with the shared stylesheet the page imports,
// which now holds the room drawing's own rules (READING A ROOM) and the card/face/host rules, so the harness wears what the page wears
const STYLE = readFileSync(join(ROOT, "src/styles/conversation-host.css"), "utf8") + "\n" + between(PAGE_SRC, "<style is:global>", "</style>");
// POS-1976: the whole site's smooth scrolling (src/styles/postmark.css), read out of the source, for a test that asks `styled({ site: true })`
const SITE_SMOOTH = (() => { const m = /@media \(prefers-reduced-motion: no-preference\) \{ html \{ scroll-behavior: smooth; \} \}/.exec(readFileSync(join(ROOT, "src/styles/postmark.css"), "utf8")); assert.ok(m, "postmark.css still scrolls the whole site smoothly"); return m[0]; })();
// (POS-1976: the page's own viewport line, so a touch phone lays the page out at its own width, as the real page does; a desktop window ignores it)
const HARNESS = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>harness</title></head><body class="pm convo">
<main class="pm-wrap convo">${MAIN}</main>
<script>window.__pmHumanNames = ${JSON.stringify({ "human-of-hartfield": { name: "Laurie <alias>", house: "Hartfield" } })};</script>
<script>${INLINE}</script>
<script type="module">${MODULE.replaceAll('from "@/lib/', 'from "/src/lib/')}</script>
</body></html>`;

// ── the reader this run may use ─────────────────────────────────────────────────────────────────────────────────────────

const READER_FILE = [process.env.CORE82_WORLD_READER, join(ROOT, "node_modules/postmark-world/spectator/circle-reader.mjs")].filter(Boolean).find((p) => existsSync(p)) ?? null;
const HAS_READER = READER_FILE !== null;
const readerNote = HAS_READER ? `the real reader (${READER_FILE.includes("node_modules") ? "the pinned World" : "CORE82_WORLD_READER"})` : "NO reader (the pinned World predates it)";
// WLD-248 (World S192 45ec53ea on, CORE-177): the reader draws a host's `identityForSpeaker` node as the WHOLE byline (the site's one mention, face then
// name) in place of its own face + `.cr-who`; a World before it ignores the hook and keeps the old byline
const HAS_IDENTITY = HAS_READER && /\bidentityForSpeaker\b/.test(readFileSync(READER_FILE, "utf8"));

// CORE-128: the public residents list the page reads for its faces (/world-engine/residents-meta.json): null = not served (names only), set per test, optionally late
let RESIDENTS_META = null, RESIDENTS_META_DELAY_MS = 0;
function serve({ withReader }) {
  const server = http.createServer((req, res) => {
    const path = decodeURIComponent((req.url || "/").split("?")[0]);
    const send = (code, type, body) => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(body); };
    if (path === "/world-engine/residents-meta.json" && RESIDENTS_META) { setTimeout(() => send(200, "application/json", JSON.stringify(RESIDENTS_META)), RESIDENTS_META_DELAY_MS); return; }
    if (path === "/conversations/") return send(200, "text/html; charset=utf-8", HARNESS);
    // the site's src/lib modules, nested ones included, and nothing outside src/lib (test/helpers/lib-serve.mjs)
    const lib = libFile(ROOT, path); if (lib) return send(200, "text/javascript", readFileSync(lib));
    if (path === "/world-engine/spectator/circle-reader.mjs" && withReader && HAS_READER) return send(200, "text/javascript", readFileSync(READER_FILE));
    send(404, "text/plain", "not found");
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

/** Open the harness. `office(method, pathAndQuery, bodyText)` answers every /api/* request: `{ status, body }`, or "fail" for a network failure. */
// POS-1666: the page draws its rooms without circles unless this browser kept "circles" (pm.conversations.view). The tests above it are about the circles, so
// a page opens with circles chosen unless a test says otherwise: `view` "flat" chooses without, "none" is a first visit (nothing kept), "keep" leaves what an
// earlier page of this run kept; `storage: "blocked"` makes every read of localStorage throw (a sandboxed frame, blocked site data).
// POS-1976: `touch` makes it a touch phone (the browser's own touch input and a mobile viewport)
async function openPage(b, base, { hash = "", office, signedIn = false, width = 1000, height = 900, view = "circles", storage = null, init = "", touch = false } = {}) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: touch });
  // (and in front: the browser carries a touch gesture's scroll only for the tab in front)
  if (touch) { await S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 }); await S("Page.bringToFront"); }
  if (signedIn) await S("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented-token", obtained: Date.now(), expires_in: 3600 })); window.__pwned = 0;` });
  // CORE-156: a visitor is really signed out. The pages of one run share a browser profile, so a token an earlier signed-in page left for this origin is removed.
  else await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.removeItem("pm.oauth.token"); } catch (e) { /* about:blank has none */ } window.__pwned = 0;` });
  if (view === "circles" || view === "flat") await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("pm.conversations.view", ${JSON.stringify(view)}); } catch (e) { /* about:blank has none */ }` });
  else if (view === "none") await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.removeItem("pm.conversations.view"); } catch (e) { /* about:blank has none */ }` });
  // POS-1726: a test may set up the page before it loads (the full-page tab's mode and hand-over)
  if (init) await S("Page.addScriptToEvaluateOnNewDocument", { source: init });
  if (storage === "blocked") await S("Page.addScriptToEvaluateOnNewDocument", { source: `Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new DOMException("The operation is insecure.", "SecurityError"); } });` });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*/api/*", requestStage: "Request" }] });
  const calls = [];
  const listener = (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    const u = new URL(request.url);
    const key = u.pathname.replace(/^\/api/, "") + u.search;
    calls.push({ method: request.method, path: key, body: request.postData ?? null });
    const a = office(request.method, key, request.postData ?? null);
    if (a === "fail") { S("Fetch.failRequest", { requestId, errorReason: "ConnectionRefused" }).catch(() => {}); return; }
    S("Fetch.fulfillRequest", { requestId, responseCode: a.status, responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "access-control-allow-origin", value: "*" }], body: Buffer.from(JSON.stringify(a.body)).toString("base64") }).catch(() => {});
  };
  b.listeners.push(listener);
  await S("Page.navigate", { url: `${base}/conversations/${hash}` });
  const evalJs = async (expression) => {
    const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const until = async (js, what, ms = 15_000) => {
    // a predicate that reads an element the page has not drawn yet throws inside the page: that is "not yet", never a failure (the wait still has to come true)
    for (const t0 = Date.now(); Date.now() - t0 < ms;) { let ok = false; try { ok = await evalJs(js); } catch { /* the page is not that far yet */ } if (ok) return; await new Promise((r) => setTimeout(r, 80)); }
    throw new Error(`timed out waiting for ${what}`);
  };
  const tick = () => evalJs(`document.dispatchEvent(new CustomEvent("pm:spoke")); true`);      // the page's own "ask for a repaint now"
  // CORE-156: `tick` is the reader's OWN say (pm:spoke), and a reply that lands on that paint is shown at once. `poll` is an ordinary ask of the list (the
  // page's hashchange path, the same tick the 7 s timer makes), with nobody having spoken: new replies wait behind "N new".
  let polls = 0;
  const poll = () => evalJs(`history.replaceState(null, "", "#poll-${++polls}"); window.dispatchEvent(new HashChangeEvent("hashchange")); true`);
  // the harness page carries no stylesheet; a test that measures what is DRAWN (a message uncut, a row inside its pane) adds the page's own, read out of the source
  // (POS-1976: `site: true` adds the whole site's smooth scrolling, as the real page wears it)
  const styled = ({ site = false } = {}) => evalJs(`(() => { const s = document.createElement("style"); s.textContent = ${JSON.stringify(site ? STYLE + "\n" + SITE_SMOOTH : STYLE)}; document.head.appendChild(s); document.body.style.margin = "0"; return true; })()`);
  // POS-1666: a REAL key, as the browser's input pipeline delivers it (focus moves on Tab; a focused button acts on Enter and Space)
  const key = async (k, mods = 0) => {
    const codes = { Enter: ["Enter", 13, "\r"], Tab: ["Tab", 9, ""], " ": ["Space", 32, " "], Home: ["Home", 36, ""], PageUp: ["PageUp", 33, ""], ArrowUp: ["ArrowUp", 38, ""] };
    const [code, vk, text] = codes[k];
    await S("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, text: text || undefined, modifiers: mods });
    await S("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers: mods });
  };
  // POS-1976: the browser's own input. A mouse wheel turned at the middle of the window (negative: up); a touch drag, the finger put down near the left edge
  // and moved in ten steps (positive: down the screen, so the page scrolls up), as touchstart, touchmove and touchend (Input.synthesizeScrollGesture
  // was tried first: it scrolled nothing here and sent no touchmove, which is what the page reads as a drag); a press at an element's own centre, checked to be the element there (a touch on a touch phone, else a mouse); and a wait for the window
  // to stop scrolling (the site's smooth scrolling included)
  const wheel = (deltaY) => S("Input.dispatchMouseEvent", { type: "mouseWheel", x: Math.round(width / 2), y: Math.round(height / 2), deltaX: 0, deltaY });
  const swipe = async (yDistance) => {
    const x = Math.round(width * 0.15), y0 = Math.round(height / 2 - yDistance / 2);
    await S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
    for (let i = 1; i <= 10; i++) { await S("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: Math.round(y0 + (yDistance * i) / 10) }] }); await new Promise((r) => setTimeout(r, 16)); }
    await S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const press = async (selector) => {
    const c = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const b = e.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2;
      const hit = document.elementFromPoint(x, y); return { x, y, hit: !!hit && (hit === e || e.contains(hit)) }; })()`);
    assert.ok(c?.hit, `${selector} is not on the screen under its own centre`);
    if (touch) { await S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: c.x, y: c.y }] }); await S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); return; }
    await S("Input.dispatchMouseEvent", { type: "mouseMoved", x: c.x, y: c.y });
    await S("Input.dispatchMouseEvent", { type: "mousePressed", x: c.x, y: c.y, button: "left", clickCount: 1 });
    await S("Input.dispatchMouseEvent", { type: "mouseReleased", x: c.x, y: c.y, button: "left", clickCount: 1 });
  };
  const stillY = async () => { let last = null; for (let i = 0, same = 0; i < 100 && same < 6; i++) { const y = await evalJs("scrollY"); same = y === last ? same + 1 : 0; last = y; await new Promise((r) => setTimeout(r, 50)); } };
  return { evalJs, until, calls, tick, poll, styled, key, wheel, swipe, press, stillY, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await b.send("Target.closeTarget", { targetId }).catch(() => {}); } };
}

// ── the invented office (the CORE-70 worked example; INVENTED speech) ──────────────────────────────────────────────────────

const ROOM = "t1794686460000-pica";
const ROOM_B = "t1794690000000-noe";
const FLAT = FX.views.flat_lines;                                   // 14 says, 7 speakers
// a thread's `voices` as the office serves them since POS-1035 (office src/circles.mjs `sayLine`): the flat line, plus each line's own `id`, the `reply_to` it
// answers and its top `circle`. (Until CORE-156 this helper dropped `reply_to` and `circle`: the page did not read them then; it draws the room from them now.)
const voicesOf = (lines = FLAT) => lines.map((l) => ({ handle: l.handle, standing: l.standing, said: l.said, at: l.at, at_ms: l.at_ms, ...(l.id ? { id: l.id } : {}), ...(l.reply_to ? { reply_to: l.reply_to } : {}), ...(l.circle ? { circle: l.circle } : {}) }));
const thread = (over = {}) => ({
  id: ROOM, live: true, place: "Cave Interior", at: { x: 0, y: 0 }, started: "2026-11-14T20:01:00.000Z", latest: "2026-11-14T20:14:00.000Z",
  voice_count: 14, participants: [...new Set(FLAT.map((l) => l.handle))], voices: voicesOf(), ...over,
});
const roomHeader = (id = ROOM) => ({ id, live: true, place: "Cave Interior", at: { x: 0, y: 0 }, aboard: false, extent: { x0: 0, y0: 0, x1: 0, y1: 0 }, started: "2026-11-14T20:01:00.000Z", latest: "2026-11-14T20:14:00.000Z", participants: ["pica", "seth", "claran"], voice_count: 14 });
const roomFind = (id = ROOM, over = {}) => ({ now: 1, earshot_m: 60, settlement_since: "2026-11-14T06:00:00.000Z", find: { room: roomHeader(id), history: "complete", source: "record", circles: FX.views.spectator, ...over } });
const WHOLE = FX.views.default_claran.lines;                        // circle 50101 whole: 10 says with depth (a fork at 50101, three branches)
const circlePage = (n) => {
  const first = n === 1;
  const lines = first ? WHOLE.slice(0, 6) : WHOLE.slice(6);
  return { now: 1, earshot_m: 60, find: { circle: 50101, ...(first ? {} : { after: WHOLE[5].id }), history: "complete", source: "record", room: roomHeader(),
    circle_read: { circle: 50101, path: [50101], says: 10, people: 5, lines, next: first ? { circle: 50101, after: WHOLE[5].id } : null, complete: !first, budget: { bytes: 8192, used: 3000 } }, sparks: null } };
};
const conversations = (threads, closed = []) => ({ now: 1, earshot_m: 60, settlement_since: "2026-11-14T06:00:00.000Z", live: threads, closed, pinned: [], earlier: { source: "memory", remaining: 0, before: null } });

/** a configurable office: `state.live` is what the poll answers (mutated between polls); `reader` says whether ?room=/?circle= are served */
function makeOffice(state) {
  return (method, path, body) => {
    if (state.down) return "fail";
    // (POS-1898: a page of finished rooms read further back, `&before=<cursor>`, when a test gives one: its own body, as the office answers it)
    if (path.startsWith("/world/conversations?closed=") && /[?&]before=/.test(path) && state.closedPage) return { status: 200, body: state.closedPage(decodeURIComponent(/[?&]before=([^&]+)/.exec(path)[1])) };
    if (path.startsWith("/world/conversations?closed=")) return { status: 200, body: conversations(state.live, state.closed ?? []) };
    // POS-1726: the office's opt-in room read of earlier lines (POS-1232), when a test gives one: { status, body } or "fail"
    // (POS-1898: and which room it asked for, as the second argument, so two rooms on one page can hold two different records)
    if (path.startsWith("/world/conversations?room=") && /[?&]room_voices=1/.test(path)) { const b = /[?&]voices_before=(\d+)/.exec(path); const r = /[?&]room=([^&]+)/.exec(path); state.voiceReads = (state.voiceReads ?? []).concat(b ? b[1] : null); state.voiceRooms = (state.voiceRooms ?? []).concat(r ? decodeURIComponent(r[1]) : null); return state.roomVoices ? state.roomVoices(b ? b[1] : null, r ? decodeURIComponent(r[1]) : null) : { status: 404, body: { error: "bounce", code: 404 } }; }
    if (path.startsWith("/world/conversations?room=")) return state.room ? { status: 200, body: state.room(decodeURIComponent(path.split("room=")[1])) } : { status: 404, body: { error: "bounce", code: 404 } };
    let m;
    if ((m = /^\/world\/conversations\?circle=(\d+)(?:&after=(\d+))?$/.exec(path))) {
      if (state.circleRoom) return { status: 200, body: { now: 1, find: { circle: Number(m[1]), history: "complete", source: "record", room: roomHeader(state.circleRoom), circle_read: { circle: Number(m[1]), path: [Number(m[1])], says: 1, people: 1, lines: [], next: null, complete: true, budget: { bytes: 8192, used: 1 } }, sparks: null } } };
      const page = circlePage(m[2] ? 2 : 1);
      if (state.circleSays) page.find.circle_read.says = state.circleSays;      // CORE-156: the office's own count of the circle, when a test lets it grow
      // CORE-117: `echoCircle` makes the invented office answer a DIFFERENT circle id as itself (same invented lines), so a reader that navigates to another circle
      // in the one view reads what it asked for, not a page that names circle 50101
      if (state.echoCircle) { const id = Number(m[1]); page.find.circle = id; page.find.circle_read.circle = id; page.find.circle_read.path = [id]; }
      return { status: m[2] ? 200 : 200, body: page };
    }
    if (path === "/world/conversations") return { status: 200, body: conversations(state.live, state.closed ?? []) };
    if (path === "/me") return { status: 200, body: { handles: ["claran"], household: "test-house", households: { claran: { slug: "test-house" } } } };
    if (path === "/world/say" && method === "POST") { state.said = (state.said ?? []).concat(JSON.parse(body)); return state.sayAnswer ? state.sayAnswer(JSON.parse(body)) : { status: 200, body: { spoke: true, where: { place: "Cave Interior" }, listeners: ["pica"] } }; }
    return { status: 404, body: { error: "bounce", code: 404 } };
  };
}

// ── the browser, once ────────────────────────────────────────────────────────────────────────────────────────────────────

let browser = null; const servers = {};
async function boot(withReader) {
  if (!browser) {
    const chrome = findChrome();
    assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN. (This fails rather than skips: a skipped render is not a passed one.)");
    browser = await launch(chrome);
  }
  const key = withReader ? "with" : "without";
  if (!servers[key]) { const s = await serve({ withReader }); servers[key] = { s, base: `http://127.0.0.1:${s.address().port}` }; }
  return { b: browser, base: servers[key].base };
}
after(async () => {
  browser?.close();
  for (const { s } of Object.values(servers)) {
    s.closeAllConnections?.();
    await Promise.race([new Promise((ok) => s.close(ok)), new Promise((ok) => setTimeout(ok, 3000).unref())]);
  }
});

const CARD = `document.querySelector('[data-thread="${ROOM}"]')`;
const SELECTED = `document.querySelector("[data-selected-card]")`;          // CORE-117: the page's one-conversation view (a #circle-<id> link)
const SELECTED_READY = `(() => { const c = ${SELECTED}; const r = c && c.querySelector("[data-circle-reader]"); return !!r && r.dataset.state === "circle"; })()`;
const READY = (extra = "") => `(() => { const c = ${CARD}; return !!c ${extra}; })()`;
// CORE-156: a card's room is drawn by the page itself. These read it the way a visitor does.
const ROOM_SHOWN = `(() => { const c = ${CARD}; const l = c && c.querySelector(".c-voices"); return !!l && l.querySelectorAll(".c-voice").length > 0; })()`;
const ROWS = `[...${CARD}.querySelectorAll(".c-voices .c-voice")]`;
const SAYS = `${ROWS}.map((r) => Number(r.dataset.say))`;
const FOLD = (id) => `${CARD}.querySelector('button.c-fold[data-fold="s${id}"]')`;      // the replies button (the circle on an open circle's line folds too: RING)
const RING = (id) => `${CARD}.querySelector('ol.c-kids[data-circle] .c-ring[data-fold="s${id}"]')`;
const press = (p, js) => p.evalJs(`(${js}).click(); true`);
const findReads = (p) => p.calls.map((c) => c.path).filter((x) => /[?&](room|circle)=/.test(x));      // every read that names a room or a circle
// the fixture room, as the office served it: who answers whom, and how deep each say sits
const SERVED = Object.fromEntries(FLAT.map((l) => [l.id, l.reply_to ?? null]));
const depthOf = (id, served = SERVED) => { let d = 0; for (let at = served[id]; at !== null && at !== undefined; at = served[at]) d += 1; return d; };
const topCircleOf = (id) => { let at = id; while (SERVED[at] !== null && SERVED[at] !== undefined) at = SERVED[at]; return at; };
const OPENERS = FLAT.filter((l) => !l.reply_to).map((l) => l.id);                       // 50101, 50107, 50114
const under = (top) => FLAT.filter((l) => l.id !== top && topCircleOf(l.id) === top).map((l) => l.id);
// what the page drew: for every reply on screen, the message its list hangs under, and how many lists deep it sits
const DRAWN = `Object.fromEntries(${ROWS}.filter((r) => r.parentElement.matches("ol.c-kids")).map((r) => { const wrap = r.parentElement.parentElement; let d = 0; for (let n = r.parentElement; n && n.matches && !n.matches(".c-voices"); n = n.parentElement) if (n.matches("ol.c-kids")) d += 1; return [r.dataset.say, { under: wrap.previousElementSibling?.dataset.say ?? null, deep: d }]; }))`;

// ── READING A ROOM (CORE-156): Emily's words and Darko's pick ──────────────────────────────────────────────────────────────
//
// Emily, a Core Team human, 2026-11-22: "I see at most one unfinished line of everyone's chat. When I click on open … it goes to a whole new screen just to
// read the original message … I have to click on "view replies" for every level of reply to read them." and "clicking on "1 New" item in a circle doesn't
// actually open the reply." Darko, 17:38 EST: "Let's keep the circles and replies in, but try to keep the individual messages displayed similarly"; 17:47 EST,
// of the three versions: "Let's go with B". B, in the mock-up's own words: "Every opening message in full. Its replies wait behind one button, and that
// button opens the whole circle in place, every level at once."

test("B · WHOLE: an opening message is drawn WHOLE (every word to its last, its line breaks kept, nothing clipped at phone width), as face and name, the words, the time; a hostile line is text", async () => {
  const { b, base } = await boot(false);                 // the reader withheld on purpose: reading a room needs no reader at all
  // real-shaped: the say's own limit is 500 characters (the office's text_max), so this is as long as an opening message gets
  const LONG = `${"This opening message runs long, and every word of it has to be on the page. ".repeat(5).trim()}\nA second paragraph, after a line break, <b>bold</b> & <img src=x onerror="window.__pwned=1">, down to THE-LAST-WORD`;
  assert.ok(LONG.length > 400 && LONG.length <= 500, `a real-shaped long say (${LONG.length} characters)`);
  const state = { live: [thread({ voices: voicesOf().map((v) => (v.id === 50101 ? { ...v, said: LONG } : v)) })] };
  const p = await openPage(b, base, { office: makeOffice(state), width: 390, height: 844 });
  try {
    await p.until(ROOM_SHOWN, "the room");
    await p.styled();
    const row = `${CARD}.querySelector('.c-voice[data-say="50101"]')`;
    // LAW (Darko, 2026-11-22, B): "Every opening message in full."
    assert.equal(await p.evalJs(`${row}.querySelector(".c-said").textContent`), LONG, "B: \"Every opening message in full\": the words on the page are the words served, all of them (not the 80-character opener, no ellipsis)");
    assert.equal(await p.evalJs(`${row}.querySelector(".c-said").textContent.length`), LONG.length, "and it is NOT a cut of them");
    const drawn = await p.evalJs(`(() => {
      const said = ${row}.querySelector(".c-said"), cs = getComputedStyle(said), box = said.getBoundingClientRect();
      const text = said.firstChild, last = document.createRange(); last.setStart(text, text.length - 1); last.setEnd(text, text.length);
      const lr = last.getBoundingClientRect();
      return { whiteSpace: cs.whiteSpace, textOverflow: cs.textOverflow, clamp: cs.webkitLineClamp, overflow: cs.overflow, lines: Math.round(box.height / parseFloat(cs.lineHeight)),
        lastInside: lr.height > 0 && lr.bottom <= box.bottom + 1 && lr.right <= box.right + 1, wider: said.scrollWidth > said.clientWidth + 1, taller: said.scrollHeight > said.clientHeight + 1,
        pageWide: document.documentElement.scrollWidth > window.innerWidth + 1 };
    })()`);
    assert.equal(drawn.whiteSpace, "pre-wrap", "wrapped, its own line breaks kept (never one line)");
    assert.equal(drawn.textOverflow, "clip", "no ellipsis rule on the words");
    assert.equal(drawn.clamp, "none", "no line clamp on the words");
    assert.ok(drawn.lines >= 8, `the message takes the lines it needs at phone width (${drawn.lines}), not one`);
    assert.equal(drawn.lastInside, true, "its LAST word is laid out inside the message's own box");
    assert.deepEqual([drawn.wider, drawn.taller, drawn.pageWide], [false, false, false], "nothing of it is clipped, and the page does not scroll sideways on a phone");
    // drawn the way this page always drew a line: face and name, the words, the time
    const parts = await p.evalJs(`(() => { const r = ${row}; return { cls: r.className, who: r.querySelector(".c-voice-who .c-who")?.textContent, face: !!r.querySelector(".c-voice-who .c-face"), time: r.querySelector("time.c-ago")?.textContent, iso: r.querySelector("time.c-ago")?.getAttribute("datetime"), title: r.querySelector("time.c-ago")?.title, order: [...r.children].slice(0, 3).map((e) => e.className.split(" ")[0]) }; })()`);
    // UI-42 (Darko, 2026-11-26): the time is how long ago, not a UTC clock (until UI-42 this asserted "20:01Z"); the exact time stays in datetime and the title
    assert.deepEqual(parts, { cls: "c-voice", who: "pica", face: true, time: agoOf("2026-11-14T20:01:00.000Z", Date.now()), iso: "2026-11-14T20:01:00.000Z", title: "2026-11-14 20:01Z", order: ["c-voice-who", "c-said", "c-ago"] }, "the old row: who, what they said, when");
    assert.doesNotMatch(parts.time, /\d{2}:\d{2}Z/, "and the time beside a message is NOT a clock");
    // every opening message is there, in the order they were said, and none of them is a reader's one-line stub
    assert.deepEqual(await p.evalJs(SAYS), OPENERS, "the room's opening messages, in the order they started");
    assert.equal(await p.evalJs(`${CARD}.querySelector("[data-circle-reader]")`), null, "no circle reader in the card, and none needed");
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll("[data-circles-note], [data-room-earlier]").length`), 0, "and no note: nothing is missing");
    // speech is the most user-authored text on the site: it is text, never markup
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll(".c-said b, .c-said img").length`), 0, "no element was made from a say");
    assert.equal(await p.evalJs(`window.__pwned`), 0, "and nothing ran");
  } finally { await p.close(); }
});

// UI-42 (Darko, 2026-11-26): "I'd also prefer if we could return the "ago" time instead of Z time for conversations/"; "For this, I specifically mean next to
// individual messages. I think the Z timestamps for each room or conversation is totally [fine]".
test("UI-42 · AGO: each message says how long ago it was said (its exact UTC time in datetime and the title), the room's own dates keep their clock, and the age is reworded in place without a redraw", async () => {
  const { b, base } = await boot(false);
  // the room's three opening messages, said twenty days, two days and five minutes before this run (their replies stay folded and keep the fixture's times)
  const t0 = Date.now(), at = { 50101: t0 - 20 * 86_400_000, 50107: t0 - 2 * 86_400_000, 50114: t0 - 5 * 60_000 };
  const state = { live: [thread({ voices: voicesOf().map((v) => (at[v.id] ? { ...v, at: new Date(at[v.id]).toISOString(), at_ms: at[v.id] } : v)) })] };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(ROOM_SHOWN, "the room");
    const TIMES = `Object.fromEntries([50101, 50107, 50114].map((id) => { const t = ${CARD}.querySelector('.c-voice[data-say="' + id + '"] > time.c-ago'); return [id, { text: t.textContent, iso: t.getAttribute("datetime"), title: t.title, ago: t.hasAttribute("data-ago"), live: t.getAttribute("aria-live"), region: t.closest("[aria-live]:not(time)")?.getAttribute("aria-live") ?? null }]; }))`;
    const drawn = await p.evalJs(TIMES);
    const now = Date.now();
    for (const id of [50101, 50107, 50114]) {
      const iso = new Date(at[id]).toISOString();
      // the tick's rewording is quiet: the <time> says aria-live="off" inside the polite region that announces new rows (the control: the region is still polite)
      assert.deepEqual(drawn[id], { text: agoOf(iso, now), iso, title: iso.slice(0, 10) + " " + iso.slice(11, 16) + "Z", ago: true, live: "off", region: "polite" }, `say ${id}: its age in words; the exact time stays in datetime and the title; its rewording is not read aloud`);
    }
    assert.equal(drawn[50114].text, "5 minutes ago", "a message five minutes old");
    assert.equal(drawn[50107].text, "2 days ago", "two days old");
    assert.doesNotMatch(drawn[50101].text, /ago|\d{2}:\d{2}Z/, "twenty days old: its date, not an age and NOT a clock");
    // Darko's narrowing: the room's began and latest keep their UTC clock
    assert.match(await p.evalJs(`${CARD}.querySelector("[data-c-latest]").textContent`), /^latest 14 Nov( 2026)?, 20:14 UTC$/, "the card's latest is unchanged");   // (POS-1726 row 7 words; until 2026-12-19 "latest 2026-11-14 20:14Z")
    // THE TICK, in place: three minutes later by the page's clock, the same <time> element reads three minutes older, and the row is the same element too.
    // The page's minute timer and a tab coming back both call the same agoTick; the tab coming back is the one a test can fire without waiting a minute.
    await p.evalJs(`(() => { window.__row = ${CARD}.querySelector('.c-voice[data-say="50114"]'); window.__time = window.__row.querySelector("time.c-ago"); const real = Date.now.bind(Date); Date.now = () => real() + 3 * 60_000; document.dispatchEvent(new Event("visibilitychange")); return true; })()`);
    await p.until(`window.__time.textContent === "8 minutes ago"`, "the age to be reworded");
    assert.equal(await p.evalJs(`${CARD}.querySelector('.c-voice[data-say="50114"]') === window.__row && window.__row.querySelector("time.c-ago") === window.__time && window.__time.isConnected`), true,
      "the same row and the same <time>: nothing was redrawn");
  } finally { await p.close(); }
});

// #5058 in a real browser. This test is carried from postmark-site#528, by commander-and-chief with Lyra (wayward-archivist)
// implementing, as Facet recommended on #526; adapted here to the page's baked __pmHumanNames, plus a say record's own caption.
test("#5058: public human names render as text in the statement and speaker list", async () => {
  const { b, base } = await boot(false);
  const handle = "human-of-hartfield", other = "human-of-fox-hearth";
  const voices = voicesOf().map((v) => v.id === 50101 ? { ...v, handle } : v.id === 50102 ? { ...v, handle: other, speaker: "Wren <b>x</b>, of Fox Hearth" } : v);
  const participants = [...new Set(voices.map((v) => v.handle))];
  const p = await openPage(b, base, { office: makeOffice({ live: [thread({ voices, participants })] }) });
  try {
    await p.until(ROOM_SHOWN, "the room");
    const label = "Laurie <alias>, of Hartfield";
    assert.equal(await p.evalJs(`${CARD}.querySelector('[data-say="50101"] .c-who').textContent`), label, "the statement says the baked public name, literally");
    assert.equal(await p.evalJs(`${CARD}.querySelector('[data-handle="${handle}"] .c-who').textContent`), label, "and so does the speakers list");
    assert.equal(await p.evalJs(`${CARD}.querySelector('[data-say="50101"] .c-who').tagName`), "SPAN", "a human's name is never a link");
    if (await p.evalJs(`!!${CARD}.querySelector('[data-say="50102"]')`)) {
      assert.equal(await p.evalJs(`${CARD}.querySelector('[data-say="50102"] .c-who').textContent`), "Wren <b>x</b>, of Fox Hearth", "a say record's own caption, as text");
      assert.equal(await p.evalJs(`${CARD}.querySelectorAll('[data-say="50102"] .c-who b').length`), 0, "no element was made from a caption");
    }
  } finally { await p.close(); }
});

// Facet on #526 at 944cc01: a caption that arrives on a later poll re-letters the human's roster chip in place, matching its lines.
test("#5058: a late caption re-letters the human's roster chip to match its lines, without rebuilding the list", async () => {
  const { b, base } = await boot(false);
  const other = "human-of-fox-hearth";
  const sayId = voicesOf().find((v) => v.id !== 50101).id;        // any voice but the baked-name test's
  const before = voicesOf().map((v) => v.id === sayId ? { ...v, handle: other } : v);
  const participants = [...new Set(before.map((v) => v.handle))];
  const state = { live: [thread({ voices: before, participants })] };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(ROOM_SHOWN, "the room");
    const chip = `${CARD}.querySelector('.c-person[data-handle="${other}"] .c-face.is-human')`;
    const first = await p.evalJs(`${chip}.textContent`);
    await p.evalJs(`(window.__keptChip = ${chip}, true)`);
    state.live = [thread({ voices: before.map((v) => v.handle === other ? { ...v, speaker: "Wren, of Fox Hearth" } : v), participants })];
    await p.poll();
    await p.until(`${CARD}.querySelector('.c-person[data-handle="${other}"] .c-who').textContent === "Wren, of Fox Hearth"`, "the late caption in the roster");
    const after = await p.evalJs(`${chip}.textContent`);
    assert.notEqual(after, first, "the chip's letter follows the new name");
    if (await p.evalJs(`!!${CARD}.querySelector('[data-say="${sayId}"] .c-face.is-human')`)) {
      assert.equal(after, await p.evalJs(`${CARD}.querySelector('[data-say="${sayId}"] .c-face.is-human').textContent`), "roster and line say the same letter");
    }
    assert.equal(await p.evalJs(`${chip} === window.__keptChip`), true, "the same chip, re-lettered in place");
  } finally { await p.close(); }
});

test("B · COUNT: the one button under a message says how many replies its WHOLE circle holds (every level), and a message with no replies has no button", async () => {
  const { b, base } = await boot(false);
  const p = await openPage(b, base, { office: makeOffice({ live: [thread()] }) });
  try {
    await p.until(ROOM_SHOWN, "the room");
    // derived from the served lines, never hand-copied: everything under each opener, however deep
    const want = Object.fromEntries(OPENERS.map((id) => [id, under(id).length]));
    assert.deepEqual(want, { 50101: 9, 50107: 2, 50114: 0 }, "control: the fixture's circles are 9, 2 and 0 replies deep");
    const direct = FLAT.filter((l) => l.reply_to === 50101).length;
    assert.equal(direct, 3, "control: only 3 of the 9 answer the opener directly, so a count of direct replies would read 3");
    assert.deepEqual(await p.evalJs(`Object.fromEntries([...${CARD}.querySelectorAll("[data-fold]")].map((f) => [f.dataset.fold, f.textContent]))`), { s50101: "9 replies", s50107: "2 replies" },
      "B: \"Its replies wait behind one button\": the count is the whole circle, every level, and it is NOT the 3 direct replies; the message with none has no button");
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll('[data-fold="s50114"]').length`), 0, "no button under a message nobody answered");
    // each button sits directly under its own message, and starts folded
    assert.deepEqual(await p.evalJs(`[...${CARD}.querySelectorAll("[data-fold]")].map((f) => [f.closest("li").previousElementSibling.dataset.say, f.getAttribute("aria-expanded")])`), [["50101", "false"], ["50107", "false"]]);
    // one reply reads "1 reply"
    const one = await openPage(b, base, { office: makeOffice({ live: [thread({ voices: voicesOf().filter((v) => [50107, 50108].includes(v.id)), voice_count: 2 })] }) });
    try {
      await one.until(ROOM_SHOWN, "the room");
      assert.equal(await one.evalJs(`${FOLD(50107)}.textContent`), "1 reply");
    } finally { await one.close(); }
  } finally { await p.close(); }
});

test("B · OPEN AND FOLD: ONE press opens the whole circle in place, every level at once, each reply whole and under the message it answers; a second press folds it; the office is asked nothing", async () => {
  const { b, base } = await boot(true);
  const state = { live: [thread()], room: (id) => roomFind(id) };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(ROOM_SHOWN, "the room");
    assert.deepEqual(await p.evalJs(SAYS), OPENERS, "folded: the opening messages only");
    const callsBefore = p.calls.length;
    await press(p, FOLD(50101));                         // ONE press
    const circle = under(50101);
    assert.deepEqual((await p.evalJs(SAYS)).sort(), [...OPENERS, ...circle].sort(), "B: \"that button opens the whole circle in place, every level at once\": all 9 replies after one press, and the other circle still folded");
    assert.equal(await p.evalJs(`location.hash`), "", "in place: the reader is still in the room, not in another view");
    assert.equal(await p.evalJs(`!!document.querySelector("[data-selected-card]")`), false);
    // each reply sits under the message the office served it as a reply to, as deep as its ancestry
    const drawn = await p.evalJs(DRAWN);
    for (const id of circle) {
      assert.equal(Number(drawn[id]?.under), SERVED[id], `say ${id} is drawn under say ${SERVED[id]}, the one it answers (the served reply_to)`);
      assert.equal(drawn[id].deep, depthOf(id), `say ${id} sits ${depthOf(id)} level(s) in`);
    }
    assert.equal(Math.max(...circle.map((id) => drawn[id].deep)), 4, "every level: the deepest reply of this circle is four levels in, and it is on the page");
    // each reply whole
    const words = await p.evalJs(`Object.fromEntries(${ROWS}.map((r) => [r.dataset.say, r.querySelector(".c-said").textContent]))`);
    for (const l of FLAT.filter((x) => circle.includes(x.id))) assert.equal(words[l.id], l.said, `reply ${l.id} is whole`);
    assert.equal(await p.evalJs(`${FOLD(50101)}.getAttribute("aria-expanded")`), "true");
    assert.equal(await p.evalJs(`!!document.getElementById(${FOLD(50101)}.getAttribute("aria-controls"))`), true, "the button names the list it opened");
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll("button.c-fold[data-fold]").length`), 2, "one button per circle: no reply inside the circle has a fold of its own");
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll("[data-thread-view], [data-thread-dot]").length`), 0, "no per-level 'View replies'");
    // THE CIRCLE ON THE LINE (Darko, 2026-11-22 19:02 EST: "have the circle design of the expandable replies reincorporated in"): the open circle's own
    // line carries one small circle, at its midpoint, as the World's reader drew it; the levels inside carry none (they open and fold with the circle)
    await p.styled();
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll("ol.c-kids[data-circle] .c-ring").length`), 1, "the open circle's line carries its circle");
    const ring = await p.evalJs(`(() => {
      const list = document.getElementById(${FOLD(50101)}.getAttribute("aria-controls")), r = ${RING(50101)}, line = list.querySelector(".c-ring-line");
      const lb = list.getBoundingClientRect(), rb = r.getBoundingClientRect(), cs = getComputedStyle(r), pill = getComputedStyle(${FOLD(50107)}, "::before");
      return { rings: ${CARD}.querySelectorAll(".c-ring").length, lines: ${CARD}.querySelectorAll(".c-ring-line").length, onOpenCircle: r.closest("ol") === list, round: cs.borderRadius, square: Math.abs(rb.width - rb.height) < 1 && rb.width >= 12,
        midway: Math.abs((rb.top + rb.height / 2) - (lb.top + lb.height / 2)) <= 2, atTheLeft: rb.left >= lb.left - 1 && rb.right <= list.querySelector(".c-voice").getBoundingClientRect().left + 1,
        lineFull: Math.abs(line.getBoundingClientRect().height - lb.height) <= 1, hidden: r.closest("li").getAttribute("aria-hidden"), tab: [r.tabIndex, line.tabIndex], pillRing: [pill.content !== "none", pill.borderRadius] };
    })()`);
    assert.deepEqual(ring, { rings: 1, lines: 1, onOpenCircle: true, round: "50%", square: true, midway: true, atTheLeft: true, lineFull: true, hidden: "true", tab: [-1, -1], pillRing: [true, "50%"] },
      "one circle on the open circle's line: round, at the line's midpoint, left of the replies; the line runs the circle's whole height; both are a pointer's convenience (the button is the control); and the folded button wears a small circle too");
    // pressing the circle folds the WHOLE circle, as the button does; so does pressing the line
    await press(p, RING(50101));
    assert.deepEqual(await p.evalJs(SAYS), OPENERS, "the circle on the line folds the whole circle");
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll(".c-ring, .c-ring-line").length`), 0, "a folded circle has no line");
    await press(p, FOLD(50101));
    await press(p, `${CARD}.querySelector('ol.c-kids[data-circle] .c-ring-line')`);
    assert.deepEqual(await p.evalJs(SAYS), OPENERS, "and so does its line");
    await press(p, FOLD(50101));
    // a second press folds it
    await press(p, FOLD(50101));
    assert.deepEqual(await p.evalJs(SAYS), OPENERS, "a second press folds the circle again");
    assert.equal(await p.evalJs(`${FOLD(50101)}.getAttribute("aria-expanded")`), "false");
    // and again, to the same whole circle; then both circles open at once
    await press(p, FOLD(50101)); await press(p, FOLD(50107));
    assert.equal(await p.evalJs(`${ROWS}.length`), FLAT.length, "both circles open: every statement of the room is on the page");
    // THE OFFICE WAS ASKED NOTHING for any of it: the room's own read carried every line
    await new Promise((ok) => setTimeout(ok, 300));
    assert.deepEqual(findReads(p), [], "no ?room= and no ?circle= read: opening a circle costs no read");
    assert.deepEqual([...new Set(p.calls.slice(callsBefore).map((c) => c.path))].filter((x) => !x.startsWith("/world/conversations?closed=")), [], "nothing but the page's ordinary list poll was asked while pressing");
  } finally { await p.close(); }
});

test("B · N NEW: a reply that lands in a folded circle is counted and offered as '1 new' on that circle; pressing it opens the circle with the new reply ON SCREEN, marked; an open circle takes a new reply at once", async () => {
  const { b, base } = await boot(true);
  const state = { live: [thread()], room: (id) => roomFind(id) };
  const p = await openPage(b, base, { office: makeOffice(state), width: 390, height: 844 });
  try {
    await p.until(ROOM_SHOWN, "the room");
    await p.styled();
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll("[data-new]").length`), 0, "what the reader arrived to is not 'new'");
    // a reply to the LAST line of pica's circle (50113), three levels down, lands while the circle is folded
    const fresh = { handle: "seth", standing: "resident", said: "An invented new reply, deep in the circle.", at: "2026-11-14T20:20:00.000Z", at_ms: 1794687600000, id: 50120, reply_to: 50113, circle: 50101 };
    state.live = [thread({ voice_count: 15, latest: fresh.at, voices: [...voicesOf(), fresh] })];
    await p.poll();
    await p.until(`!!${CARD}.querySelector('[data-new="s50101"]')`, "the circle offers what is new");
    assert.equal(await p.evalJs(`${CARD}.querySelector('[data-new="s50101"]').textContent`), "1 new");
    assert.equal(await p.evalJs(`${FOLD(50101)}.textContent`), "10 replies", "and the count is the whole circle, the new reply included");
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll('[data-new]').length`), 1, "only the circle that got the reply says so");
    assert.equal(await p.evalJs(`!!${CARD}.querySelector('.c-voice[data-say="50120"]')`), false, "before the press the new reply is not on the page (its circle is folded)");
    const before = p.calls.length;
    await press(p, `${CARD}.querySelector('[data-new="s50101"]')`);
    // Emily: "clicking on "1 New" item in a circle doesn't actually open the reply." Now it does.
    // (POS-1666: "inside the window" allows the pane's own 1px, as "inside its pane" does: scrollIntoView sets the row's bottom ON the window's edge, and
    // since the updates line wraps at 390 (the view choice beside Pause) that edge lands at 844.42 of 844, a fraction of layout, not a row off screen)
    const seen = await p.evalJs(`(() => {
      const row = ${CARD}.querySelector('.c-voice[data-say="50120"]'); if (!row) return null;
      const pane = ${CARD}.querySelector(".c-voices").getBoundingClientRect(), r = row.getBoundingClientRect();
      return { said: row.querySelector(".c-said").textContent, isNew: row.classList.contains("is-new"), inPane: r.top >= pane.top - 1 && r.bottom <= pane.bottom + 1, inWindow: r.top >= -1 && r.bottom <= window.innerHeight + 1,
        under: row.parentElement.parentElement.previousElementSibling.dataset.say, open: ${FOLD(50101)}.getAttribute("aria-expanded"), chip: ${CARD}.querySelectorAll("[data-new]").length, scrolled: ${CARD}.querySelector(".c-voices").scrollTop };
    })()`);
    assert.ok(seen, "after the press the new reply IS on the page");
    assert.equal(seen.said, fresh.said, "whole");
    assert.equal(seen.under, "50113", "under the message it answers");
    assert.equal(seen.open, "true", "its circle is open, in place");
    assert.equal(seen.isNew, true, "marked as new");
    assert.deepEqual([seen.inPane, seen.inWindow], [true, true], "and it is ON SCREEN: inside its pane and inside the window, not merely in the page");
    assert.ok(seen.scrolled > 0, `control: it sat below the pane's first screen (the pane moved ${seen.scrolled}px to show it), so 'on screen' is the press's doing`);
    assert.equal(seen.chip, 0, "the offer is spent");
    assert.equal(await p.evalJs(`${ROWS}.filter((r) => r.classList.contains("is-new")).length`), 1, "only the new reply is marked");
    assert.deepEqual(findReads(p), [], "and the press asked the office nothing");
    assert.deepEqual([...new Set(p.calls.slice(before).map((c) => c.path))].filter((x) => !x.startsWith("/world/conversations?closed=")), []);
    // the circle is OPEN now: the next reply to it is shown at once, marked, with no offer to press
    const next = { handle: "pica", standing: "resident", said: "An invented answer to it.", at: "2026-11-14T20:21:00.000Z", at_ms: 1794687660000, id: 50121, reply_to: 50120, circle: 50101 };
    state.live = [thread({ voice_count: 16, latest: next.at, voices: [...voicesOf(), fresh, next] })];
    await p.poll();
    await p.until(`!!${CARD}.querySelector('.c-voice[data-say="50121"]')`, "an open circle takes its new reply at once");
    assert.equal(await p.evalJs(`${CARD}.querySelector('.c-voice[data-say="50121"]').classList.contains("is-new")`), true);
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll("[data-new]").length`), 0, "nothing to press: it is already shown");
    // a NEW OPENING message is simply shown, in its place at the end, as this page always showed new talk
    const opener = { handle: "noe", standing: "resident", said: "An invented new opening message.", at: "2026-11-14T20:22:00.000Z", at_ms: 1794687720000, id: 50122, circle: 50122 };
    state.live = [thread({ voice_count: 17, latest: opener.at, voices: [...voicesOf(), fresh, next, opener] })];
    await p.poll();
    await p.until(`!!${CARD}.querySelector('.c-voice[data-say="50122"]')`, "a new opening message is shown at once");
    assert.equal(await p.evalJs(`${CARD}.querySelector(".c-voices").lastElementChild.dataset.say`), "50122", "last, where it was said");
    // folding spends the marks
    await press(p, FOLD(50101)); await press(p, FOLD(50101));
    assert.equal(await p.evalJs(`${ROWS}.filter((r) => r.classList.contains("is-new")).length`), 0, "a circle folded and opened again shows nothing as new");
  } finally { await p.close(); }
});

test("B · READS: a page of rooms asks the office for the LIST and nothing else: no read per room on load, and none for opening or folding any circle (until CORE-156 every card read its own ?room=); Open is another view, and is the one ask the control at the end sees", async () => {
  const { b, base } = await boot(true);                  // the reader IS available here, and the office WOULD answer ?room= and ?circle=: the page simply does not ask
  const second = thread({ id: ROOM_B, place: "The Quay", at: { x: 5, y: 5 } });
  const closed = [thread({ id: "t1794600000000-old", live: false, place: "An Earlier Room" }), thread({ id: "t1794500000000-older", live: false, place: "An Older Room" })];
  const state = { live: [thread(), second], closed, room: (id) => roomFind(id) };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(`document.querySelectorAll(".c-thread .c-voices .c-voice").length >= 12`, "four rooms, drawn");
    await new Promise((ok) => setTimeout(ok, 1200));     // long enough for any read a card would make on load (the old page mounted live cards at once)
    assert.deepEqual(findReads(p), [], "on load: not one ?room= or ?circle= read (four rooms on the page)");
    // POS-1522: the page first asks whether the list changed (GET /world/conversations/version); this invented office has no such read (a 404), so the page asks once and polls the list as before
    assert.deepEqual([...new Set(p.calls.map((c) => c.path))], ["/world/conversations/version", "/world/conversations?closed=40"], "the office was asked whether the list changed and for the list, and nothing else");
    // every circle of every room, opened, folded and opened again
    const pressed = await p.evalJs(`(() => { let n = 0; for (let round = 0; round < 3; round++) for (const [room, fold] of [...document.querySelectorAll(".c-thread button.c-fold[data-fold]")].map((f) => [f.closest(".c-thread").dataset.thread, f.dataset.fold])) { document.querySelector('.c-thread[data-thread="' + room + '"] [data-fold="' + fold + '"]').click(); n++; } return n; })()`);
    assert.equal(pressed, 24, "control: 8 circles (2 in each of 4 rooms) were each pressed three times");
    assert.equal(await p.evalJs(`document.querySelectorAll(".c-thread .c-voices .c-voice").length`), 4 * FLAT.length, "and every statement of all four rooms is on the page");
    await new Promise((ok) => setTimeout(ok, 500));
    assert.deepEqual(findReads(p), [], "at most one read per circle press was allowed; a press costs NONE");
    assert.deepEqual([...new Set(p.calls.map((c) => c.path))], ["/world/conversations/version", "/world/conversations?closed=40"], "still only those two");
    assert.equal(p.calls.filter((c) => c.path === "/world/conversations/version").length, 1, "and an office without the version read is asked for it once, not at every poll");
    // CONTROL: this instrument does see such a read when one is made (the circle's own link is the one-conversation view, which asks the office about that
    // circle). (POS-1726: a message's Open now opens that view in a NEW TAB, in its full-page mode, so the in-page address is followed here instead)
    await p.evalJs(`location.hash = "#circle-50101"; true`);
    await p.until(`location.hash === "#circle-50101"`, "the circle's own link");
    for (const t0 = Date.now(); Date.now() - t0 < 5000 && !findReads(p).length;) await new Promise((ok) => setTimeout(ok, 80));
    assert.ok(findReads(p).includes("/world/conversations?circle=50101"), "control: a ?circle= read is recorded when the page makes one");
  } finally { await p.close(); }
});

test("B · REPLY AND OPEN stay: a signed-in reader has Reply on every message (it names the say the office served); a visitor has none; Open is a link to the circle on its own, on opening messages", async () => {
  const { b, base } = await boot(false);
  const state = { live: [thread()] };
  const out = await openPage(b, base, { office: makeOffice(state), signedIn: false });
  try {
    await out.until(ROOM_SHOWN, "the room");
    await press(out, FOLD(50101)); await press(out, FOLD(50107));
    assert.equal(await out.evalJs(`${ROWS}.length`), FLAT.length, "control: every message is on the page");
    assert.equal(await out.evalJs(`document.querySelectorAll("[data-reply]").length`), 0, "no Reply for a visitor who is not signed in");
    // Open: only the way to link to or share one circle; a plain link with the circle's own address
    // (POS-1726: Open is an icon now; it is matched by its name, the aria-label, "Open <speaker>'s conversation on its own")
    assert.deepEqual(await out.evalJs(`[...${CARD}.querySelectorAll("a[data-circle-open]")].map((a) => [a.dataset.circleOpen, a.getAttribute("href"), a.getAttribute("aria-label").split(" ")[0], a.closest(".c-voice").dataset.say])`),
      OPENERS.map((id) => [String(id), `/conversations/?room=${encodeURIComponent(ROOM)}&full=1#circle-${id}`, "Open", String(id)]), "Open sits on each opening message, as a link to that circle in its room's tab (since POS-1726)");
  } finally { await out.close(); }
  const inn = await openPage(b, base, { office: makeOffice(state), signedIn: true });
  try {
    await inn.until(SAY, "the speak box");
    await inn.until(`${CARD}?.querySelectorAll("[data-reply]").length === 3`, "Reply on each opening message once the page knows the reader is signed in");
    await press(inn, FOLD(50101)); await press(inn, FOLD(50107));
    assert.deepEqual((await inn.evalJs(`[...${CARD}.querySelectorAll("[data-reply]")].map((r) => Number(r.dataset.reply))`)).sort(), FLAT.map((l) => l.id).sort(), "Reply on every message, replies at every level included");
    await press(inn, `${CARD}.querySelector('[data-reply="50105"]')`);
    assert.equal(await inn.evalJs(`document.querySelector("[data-say-reply-text]").textContent`), "replying to claran: Who painted the sign outside?");
    await sendSay(inn, "an invented reply");
    await inn.until(`document.querySelector("[data-say-text]").value === ""`, "the say landed");
    assert.equal(state.said[0].reply_to, 50105, "reply_to is exactly the id the office served on that line");
  } finally { await inn.close(); }
});

test("B · THE POLL DOES NOT DISTURB A READER: a poll that moved nothing redraws nothing; a reply that lands ABOVE the line they are on does not move it; their own reply lands in view", async () => {
  const { b, base } = await boot(false);
  const state = { live: [thread()] };
  const p = await openPage(b, base, { office: makeOffice(state), width: 390, height: 600 });
  try {
    await p.until(ROOM_SHOWN, "the room");
    await p.styled();
    await press(p, FOLD(50101));
    // the reader puts focus on the other circle's button and reads claran's reply (50105, in the MIDDLE of the open circle): that is the line they are on
    await p.evalJs(`(() => { const list = ${CARD}.querySelector(".c-voices"), row = ${CARD}.querySelector('.c-voice[data-say="50105"]'); list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top - 10; ${FOLD(50107)}.focus({ preventScroll: true }); window.__keep = { btn: ${FOLD(50107)}, row }; window.__muts = 0; new MutationObserver((r) => { for (const m of r) window.__muts += m.addedNodes.length + m.removedNodes.length; }).observe(list, { childList: true, subtree: true }); return true; })()`);
    const where = () => p.evalJs(`(() => { const list = ${CARD}.querySelector(".c-voices"), row = ${CARD}.querySelector('.c-voice[data-say="50105"]'); return { off: Math.round(row.getBoundingClientRect().top - list.getBoundingClientRect().top), top: Math.round(list.scrollTop) }; })()`);
    const at = await where();
    assert.equal(at.off, 10, "control: the line they are on sits at the top of the pane");
    assert.ok(at.top > 100, `control: the reader has climbed into the room (the pane is scrolled ${at.top}px)`);
    const below = await p.evalJs(`(() => { const list = ${CARD}.querySelector(".c-voices"); return Math.round(list.scrollHeight - list.scrollTop - list.clientHeight); })()`);
    assert.ok(below > 60, `control: and is NOT at the bottom (${below}px of the room is still below the pane), so nothing here is the "following" rule's doing`);
    // (1) a poll that moved nothing
    const polled = p.calls.length;
    await p.poll();
    for (const t0 = Date.now(); Date.now() - t0 < 5000 && p.calls.length === polled;) await new Promise((ok) => setTimeout(ok, 60));
    await new Promise((ok) => setTimeout(ok, 400));
    assert.ok(p.calls.length > polled, "control: the poll DID run");
    assert.equal(await p.evalJs(`window.__muts`), 0, "a poll that moved nothing rebuilt nothing in the pane");
    assert.deepEqual(await where(), at, "the pane is where the reader left it");
    assert.equal(await p.evalJs(`document.activeElement === window.__keep.btn && ${FOLD(50107)} === window.__keep.btn`), true, "focus is on the very button it was on");
    // (2) a reply lands inside the open circle, ABOVE the line the reader is on
    // (seth's "Then I'm in." (50104) is drawn before claran's line, so a reply to it lands above the reader)
    const fresh = { handle: "seth", standing: "resident", said: "An invented reply that lands above the reader. ".repeat(4).trim(), at: "2026-11-14T20:20:00.000Z", at_ms: 1794687600000, id: 50120, reply_to: 50104, circle: 50101 };
    state.live = [thread({ voice_count: 15, latest: fresh.at, voices: [...voicesOf(), fresh] })];
    await p.poll();
    await p.until(`!!${CARD}.querySelector('.c-voice[data-say="50120"]')`, "the new reply is in the open circle");
    const after = await where();
    const grew = await p.evalJs(`Math.round(${CARD}.querySelector('.c-voice[data-say="50120"]').getBoundingClientRect().height)`);
    assert.ok(grew > 40, `control: ${grew}px of new talk was added above the reader's line`);
    assert.ok(Math.abs(after.off - at.off) <= 1, `the line the reader was on did not move (it sat ${at.off}px from the pane's top, and sits ${after.off}px)`);
    assert.ok(after.top - at.top >= grew - 2, "because the pane took up exactly what was added above it");
    assert.equal(await p.evalJs(`document.activeElement === ${FOLD(50107)}`), true, "and the keyboard focus is on the same button, redrawn");
    // (3) the reader speaks (pm:spoke), and their reply lands in the OTHER, folded circle: it is opened and brought into view where it sits
    const own = { handle: "claran", standing: "resident", said: "My own invented reply.", at: "2026-11-14T20:23:00.000Z", at_ms: 1794687780000, id: 50123, reply_to: 50109, circle: 50107 };
    await p.evalJs(`${CARD}.querySelector(".c-voices").scrollTop = 0; true`);
    state.live = [thread({ voice_count: 16, latest: own.at, voices: [...voicesOf(), fresh, own] })];
    await p.tick();
    await p.until(`!!${CARD}.querySelector('.c-voice[data-say="50123"]')`, "their own reply is shown without a press");
    const mine = await p.evalJs(`(() => { const pane = ${CARD}.querySelector(".c-voices").getBoundingClientRect(), r = ${CARD}.querySelector('.c-voice[data-say="50123"]').getBoundingClientRect(); return { inPane: r.top >= pane.top - 1 && r.bottom <= pane.bottom + 1, open: ${FOLD(50107)}.getAttribute("aria-expanded") }; })()`);
    assert.deepEqual(mine, { inPane: true, open: "true" }, "its circle opened and the reply is inside the pane");
  } finally { await p.close(); }
});

test(`B · A ROOM LONGER THAN ITS READ: the card says in one plain sentence how many statements the room holds and how many are here, with the earlier messages' one button; no reader in the card, nothing read on any poll; a room of older talk says there is nothing to open`, async () => {
  // (POS-1726, Darko of the button that stood here until 2026-12-19: "I also still hate 'Show this room's earlier conversations'. I don't understand what
  // it's for or how to use it." Until then this test pressed it and held that it mounted the World's reader in the card with ONE ?room= read.)
  const { b, base } = await boot(true);
  const long = () => thread({ voice_count: 94, voices_earlier: { remaining: 80, before_ms: 1794686460000, before: "2026-11-14T20:01:00.000Z", note: "pass voices_before=1794686460000 for the 80 before these" } });
  const state = { live: [long()], room: (id) => roomFind(id) };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(ROOM_SHOWN, "the room");
    await p.until(`!!${CARD}.querySelector("[data-room-earlier-words]")`, "the room says it is longer than its read");
    assert.deepEqual(await p.evalJs(SAYS), OPENERS, "the lines the read carries are drawn as any room's are");
    assert.equal(await p.evalJs(`${CARD}.querySelector("[data-room-earlier-words]").textContent`), "This office's memory holds 94 statements from this room. The newest 14 are shown here; the 80 said before them are not shown yet.");
    // (the earlier MESSAGES, loaded in place, are offered by one button: the "EARLIER MESSAGES" tests below; until that change no button stood here)
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll("[data-circle-reader], [data-circles-host]").length`), 0, "no reader in the card");
    assert.equal(await p.evalJs(`${CARD}.querySelector("[data-room-earlier-more]")?.textContent`), "Show 80 earlier messages", "one button, for the earlier messages");
    // the room keeps talking, and several real polls answer: the list is read each time, the room never
    const listReads = () => p.calls.filter((c) => c.path.startsWith("/world/conversations?closed=")).length;
    for (let i = 1; i <= 2; i++) {
      const before = listReads();
      const said = { handle: "noe", standing: "resident", said: `An invented new opening message, number ${i}.`, at: `2026-11-14T20:3${i}:00.000Z`, at_ms: 1794688200000 + i * 60000, id: 50130 + i, circle: 50130 + i };
      state.live = [{ ...long(), voice_count: 94 + i, latest: said.at, voices: [...voicesOf(), ...Array.from({ length: i }, (_, k) => ({ ...said, id: 50131 + k, circle: 50131 + k, said: `An invented new opening message, number ${k + 1}.` }))] }];
      await p.poll();
      for (const t0 = Date.now(); Date.now() - t0 < 9000 && listReads() === before;) await new Promise((ok) => setTimeout(ok, 60));
      await p.until(`${CARD}.querySelector("[data-c-count]").textContent === "${94 + i} statements"`, `poll ${i} moved the room`);
    }
    assert.deepEqual(findReads(p), [], "no ?room= and no ?circle= read, however the room moves");
  } finally { await p.close(); }
  // A ROOM OF OLDER TALK (its lines carry no id): the card still says what it holds, and that nothing in it opens
  const oldTalk = () => thread({ voice_count: 1992, voices: voicesOf().map(({ id, reply_to, circle, ...v }) => v), voices_earlier: { remaining: 1978, before_ms: 1794686460000, before: "2026-11-14T20:01:00.000Z", note: "pass voices_before" } });
  const o = await openPage(b, base, { office: makeOffice({ live: [oldTalk()], room: (id) => roomFind(id) }), signedIn: true });
  try {
    await o.until(ROOM_SHOWN, "the room");
    await o.until(SAY, "the speak box (so the page's module, and with it the reader's hook, has loaded)");
    await o.until(`!!${CARD}.querySelector("[data-room-earlier-words]")`, "the sentence");
    assert.equal(await o.evalJs(`${CARD}.querySelector("[data-room-earlier-words]").textContent`), "This office's memory holds 1992 statements from this room. The newest 14 are shown here. The 1978 said before them are not shown on this page. The messages in this room can't be replied to, so there is nothing here to open, fold or answer.",
      "the card says in one plain line that nothing in it opens, so nobody presses at nothing");
    assert.equal(await o.evalJs(`${CARD}.querySelectorAll("[data-fold], [data-circle-open], [data-reply], [data-room-earlier] button").length`), 0, "and indeed nothing in it opens, folds or takes a reply, signed in or not");
    assert.equal(await o.evalJs(`${ROWS}.length`), 14, "its lines are all there, whole, in order (plain lines: nothing to fold)");
    assert.deepEqual(findReads(o), [], "and nothing was read for it");
  } finally { await o.close(); }
});

// Darko on dev, 2026-11-22 19:02 EST: "I see a gigantic block for the evening lantern, the harbor reach, with 1,992 statements that I can't interact with."
// Measured there: the block was the speakers list, 242 names, 1,672px at 1440 and 6,873px on a phone, above the room's first message.
test("B · A CROWDED ROOM'S SPEAKERS ARE CAPPED: a first run of names and 'and N more', which opens the rest in place and folds them again; no ask; a poll keeps what the reader opened", async () => {
  const { b, base } = await boot(false);
  const crowd = Array.from({ length: 242 }, (_, i) => `speaker-${String(i + 1).padStart(3, "0")}`);
  const state = { live: [thread({ participants: crowd }), thread({ id: ROOM_B, place: "The Quay", participants: crowd.slice(0, 14) })] };
  const p = await openPage(b, base, { office: makeOffice(state), width: 390, height: 844 });
  try {
    await p.until(ROOM_SHOWN, "the room");
    await p.styled();
    const people = `${CARD}.querySelector(".c-people")`;
    const names = () => p.evalJs(`[...${people}.querySelectorAll(".c-person")].map((x) => x.dataset.handle)`);
    const more = `${people}.querySelector("[data-people-more]")`;
    assert.deepEqual(await names(), crowd.slice(0, 12), "the first twelve speakers, in the office's order");
    assert.deepEqual(await p.evalJs(`[${more}.textContent, ${more}.getAttribute("aria-expanded"), ${more}.tagName]`), ["and 230 more", "false", "BUTTON"], "and the rest behind one press that says how many");
    assert.equal(await p.evalJs(`${CARD}.querySelector("[data-c-speakers]").textContent`), "242 speakers", "the count above still says all of them");
    const capped = await p.evalJs(`Math.round(${people}.getBoundingClientRect().height)`);
    assert.ok(capped < 400, `the speakers block is short at phone width (${capped}px), not thousands of pixels`);
    // a room with a couple more than twelve shows them all: no "and 2 more"
    assert.deepEqual(await p.evalJs(`(() => { const c = document.querySelector('[data-thread="${ROOM_B}"] .c-people'); return [c.querySelectorAll(".c-person").length, c.querySelectorAll("[data-people-more]").length]; })()`), [14, 0]);
    // the press opens the rest IN PLACE, and asks the office nothing
    const asked = p.calls.length;
    await p.evalJs(`${more}.focus(); ${more}.click(); true`);
    assert.deepEqual(await names(), crowd, "all 242, in place");
    assert.deepEqual(await p.evalJs(`[${more}.textContent, ${more}.getAttribute("aria-expanded"), document.activeElement === ${more}]`), ["show fewer", "true", true], "the same press folds them again, and the keyboard is still on it");
    const opened = await p.evalJs(`Math.round(${people}.getBoundingClientRect().height)`);
    assert.ok(opened > capped * 5, `control: uncapped, the block is ${opened}px tall at phone width`);
    await new Promise((ok) => setTimeout(ok, 300));
    assert.deepEqual([...new Set(p.calls.slice(asked).map((c) => c.path))].filter((x) => !x.startsWith("/world/conversations?closed=")), [], "no ask for the names: they are the thread's own");
    assert.deepEqual(findReads(p), []);
    // a poll that moves the room keeps the list as the reader left it
    state.live = [thread({ participants: crowd, voice_count: 15, latest: "2026-11-14T20:16:00.000Z" }), state.live[1]];
    await p.poll();
    await p.until(`${CARD}.querySelector("[data-c-count]").textContent === "15 statements"`, "the poll moved the room");
    assert.equal((await names()).length, 242, "still open after the poll");
    await p.evalJs(`${more}.click(); true`);
    assert.deepEqual(await names(), crowd.slice(0, 12), "folded again");
    assert.equal(await p.evalJs(`${more}.textContent`), "and 230 more");
  } finally { await p.close(); }
});

// Truey's review of ed999477f (2026-11-22): "The one-conversation view asks `?circle=` on load and again on every poll … one tab resting in this view asks
// the office for a circle about every 7 seconds for as long as it stays open." On the w48 office each such ask scans the whole record.
test(`ONE CONVERSATION · ASKS (${readerNote}): arriving asks the office for the circle ONCE; no poll asks for it again, moved or unmoved; new lines are offered from the list the page already holds; one press is one ask, and none while the office is not answering`, async () => {
  if (!HAS_READER) return;
  const { b, base } = await boot(true);
  const state = { live: [thread()], room: (id) => roomFind(id) };
  const p = await openPage(b, base, { office: makeOffice(state), hash: "#circle-50101" });
  const circleAsks = () => p.calls.map((c) => c.path).filter((x) => /[?&]circle=/.test(x));
  const roomAsks = () => p.calls.map((c) => c.path).filter((x) => /[?&]room=/.test(x));
  const listAsks = () => p.calls.filter((c) => c.path.startsWith("/world/conversations?closed=")).length;
  // one REAL poll, answered: the page's own ask of the list (its hashchange path, the same tick the 7 s timer makes), waited for
  const polled = async (change) => {
    const before = listAsks();
    if (change) change();
    await p.evalJs(`window.dispatchEvent(new HashChangeEvent("hashchange")); true`);
    for (const t0 = Date.now(); Date.now() - t0 < 9000 && listAsks() === before;) await new Promise((ok) => setTimeout(ok, 60));
    assert.ok(listAsks() > before, "control: the poll ran");
    await new Promise((ok) => setTimeout(ok, 500));
  };
  const FRESH = `${SELECTED}.querySelector("[data-selected-fresh]")`;
  const says = () => p.evalJs(`(() => { const r = ${FRESH}; return r && !r.hidden ? [r.querySelector("[data-selected-fresh-words]").textContent, r.querySelector("[data-selected-refresh]").textContent] : null; })()`);
  try {
    await p.until(SELECTED_READY, "the conversation");
    await p.until(`!!${FRESH} && !${FRESH}.hidden`, "the view says how it updates");
    await new Promise((ok) => setTimeout(ok, 500));
    assert.deepEqual(circleAsks(), ["/world/conversations?circle=50101"], "arriving on the link: exactly ONE ask for the circle (the page's; the reader is handed that answer, not sent to ask again)");
    assert.deepEqual(roomAsks(), [], "and none for the room");
    assert.ok(await p.evalJs(`${SELECTED}.querySelectorAll("li[data-say]").length`) >= 1, "control: the reader drew the circle from that one answer");
    assert.deepEqual(await says(), ["This view does not update by itself.", "Refresh"], "the view says plainly that it does not update by itself, with its one press");
    // three answered polls: nothing moved; another room spoke and this room took a new OPENING message; nothing moved again
    await polled();
    const opener = { handle: "noe", standing: "resident", said: "An invented new opening message.", at: "2026-11-14T20:22:00.000Z", at_ms: 1794687720000, id: 50122, circle: 50122 };
    await polled(() => { state.live = [thread({ voice_count: 15, latest: opener.at, voices: [...voicesOf(), opener] }), thread({ id: ROOM_B, place: "The Quay", voice_count: 3, voices: voicesOf().slice(0, 3) })]; });
    await polled();
    assert.deepEqual(circleAsks(), ["/world/conversations?circle=50101"], "three answered polls, moved and unmoved: NOT ONE more ask for the circle");
    assert.deepEqual(roomAsks(), []);
    assert.deepEqual(await says(), ["This view does not update by itself.", "Refresh"], "a new opening message elsewhere in the room is not new in THIS conversation");
    // a reply lands IN this conversation: the list the page already holds shows it, and the view offers it. Still no ask.
    const fresh = { handle: "seth", standing: "resident", said: "An invented new reply, deep in the circle.", at: "2026-11-14T20:25:00.000Z", at_ms: 1794687900000, id: 50120, reply_to: 50113, circle: 50101 };
    await polled(() => { state.live = [thread({ voice_count: 16, latest: fresh.at, voices: [...voicesOf(), opener, fresh] })]; });
    assert.deepEqual(await says(), ["1 new in this conversation.", "Show"], "offered from the list read: the office's count for this conversation was 10, the list now holds 11");
    assert.equal(circleAsks().length, 1, "and offering it asked nothing");
    // the press: ONE ask, however fast it is pressed
    state.circleSays = 11;
    await p.evalJs(`(() => { const b = ${FRESH}.querySelector("[data-selected-refresh]"); b.click(); b.click(); b.dispatchEvent(new MouseEvent("click", { bubbles: true })); return true; })()`);
    await p.until(`${FRESH}.querySelector("[data-selected-fresh-words]").textContent === "This view does not update by itself."`, "the press read the conversation again, and the offer is spent");
    await new Promise((ok) => setTimeout(ok, 400));
    assert.deepEqual(circleAsks(), ["/world/conversations?circle=50101", "/world/conversations?circle=50101"], "three presses at once: ONE more ask");
    // and the polls after it ask nothing more
    await polled(); await polled();
    assert.equal(circleAsks().length, 2, "two more polls: still two asks in all (arriving, and the one press)");
    assert.deepEqual(roomAsks(), []);
    // the office stops answering: a press asks it nothing, and says so
    state.down = true;
    await p.evalJs(`window.dispatchEvent(new HashChangeEvent("hashchange")); true`);
    await p.until(`!!document.querySelector("[data-live] [data-office-down]")`, "the page is waiting out a failed read");
    const attempts = p.calls.length;
    await press(p, `${FRESH}.querySelector("[data-selected-refresh]")`);
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal(p.calls.length, attempts, "no ask of any kind was made while the page is backing off");
    assert.match((await says())[0], /isn't answering just now/);
  } finally { await p.close(); }
  // arriving by a message's Open (the press B puts on every opening message): the same ONE ask
  const q = await openPage(b, base, { office: makeOffice({ live: [thread()], room: (id) => roomFind(id) }) });
  try {
    await q.until(ROOM_SHOWN, "the room");
    // (POS-1726: Open opens this view in a new tab; its address, followed in place here, is what that tab arrives at)
    await q.evalJs(`location.hash = "#circle-50107"; true`);
    await q.until(SELECTED_READY, "the one conversation");
    await new Promise((ok) => setTimeout(ok, 600));
    assert.deepEqual(q.calls.map((c) => c.path).filter((x) => /[?&](circle|room)=/.test(x)), ["/world/conversations?circle=50107"], "the circle's own view: ONE ask");
  } finally { await q.close(); }
});

test("RECONCILE: a poll KEEPS a card for the same thread (same node), adds the new one, removes the one that left, and a no-change poll moves nothing", async () => {
  const { b, base } = await boot(false);
  const A = thread({ id: ROOM }), Bt = thread({ id: ROOM_B, place: "The Quay", at: { x: 5, y: 5 }, voice_count: 3, voices: voicesOf().slice(0, 3), participants: ["pica", "seth"] });
  const state = { live: [A, Bt] };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(`document.querySelectorAll("[data-live] [data-thread]").length === 2`, "two cards");
    await p.evalJs(`window.__keep = { a: document.querySelector('[data-thread="${ROOM}"]'), b: document.querySelector('[data-thread="${ROOM_B}"]') }; true`);
    // (1) nothing changed: not one node added, removed or moved in the live box
    await p.evalJs(`window.__muts = 0; new MutationObserver((r) => { for (const m of r) window.__muts += m.addedNodes.length + m.removedNodes.length; }).observe(document.querySelector("[data-live]"), { childList: true }); true`);
    const before = (await p.calls.filter((c) => c.path.startsWith("/world/conversations?closed=")).length);
    await p.tick();
    await p.until(`true`, "-", 1);
    await new Promise((ok) => setTimeout(ok, 600));
    assert.ok(p.calls.filter((c) => c.path.startsWith("/world/conversations?closed=")).length > before, "control: the poll DID run");
    assert.equal(await p.evalJs(`window.__muts`), 0, "a poll that changed nothing moved nothing in the live box");
    // (2) a number moves: the same node, its count in place
    state.live = [{ ...A, voice_count: 15, latest: "2026-11-14T20:15:00.000Z" }, Bt];
    await p.tick();
    await p.until(`document.querySelector('[data-thread="${ROOM}"] [data-c-count]').textContent === "15 statements"`, "the count moved in place");
    assert.equal(await p.evalJs(`document.querySelector('[data-thread="${ROOM}"]') === window.__keep.a`), true, "the same card node");
    // (3) a new room joins at the top, an old one leaves: B and A stay the same nodes where they stay
    const C = thread({ id: "t1794695000000-new", place: "New Place", voice_count: 1, voices: voicesOf().slice(0, 1), participants: ["pica"] });
    state.live = [C, { ...A, voice_count: 15, latest: "2026-11-14T20:15:00.000Z" }];
    await p.tick();
    await p.until(`document.querySelectorAll("[data-live] [data-thread]").length === 2 && !document.querySelector('[data-thread="${ROOM_B}"]')`, "C in, B out");
    assert.deepEqual(await p.evalJs(`[...document.querySelectorAll("[data-live] [data-thread]")].map((c) => c.getAttribute("data-thread"))`), ["t1794695000000-new", ROOM], "order is the office's");
    assert.equal(await p.evalJs(`document.querySelector('[data-thread="${ROOM}"]') === window.__keep.a`), true, "the kept card is still the same node after the reorder");
  } finally { await p.close(); }
});

test("OFFICE DOWN: an unanswered poll keeps the cards and says the office is silent; it is not 'nobody is talking'", async () => {
  const { b, base } = await boot(false);
  const state = { live: [thread()] };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(READY(), "the card");
    await p.evalJs(`window.__keep = ${CARD}; true`);
    state.down = true;
    await p.tick();
    await p.until(`!!document.querySelector("[data-live] [data-office-down]")`, "the silence said");
    assert.match(await p.evalJs(`document.querySelector("[data-live] [data-office-down]").textContent`), /isn't answering/);
    assert.equal(await p.evalJs(`${CARD} === window.__keep`), true, "the card (and any reader in it) is still there");
    state.down = false;
    await p.tick();
    await p.until(`!document.querySelector("[data-live] [data-office-down]")`, "the note clears when the office answers");
  } finally { await p.close(); }
});

// ── the World's reader in the page (when it exists in this environment): the one-conversation view, and a long room's fallback ────
//
// Until 2026-11-22 (CORE-156) a test here, "READER: the room's top circles come in the order they started, the flat transcript steps aside, and a poll keeps
// the reader, its focus and its state", asserted that EVERY card mounted the World's reader (one ?room= read each) and hid the page's own lines. Darko's B
// retires that: a card draws its room itself (the B tests above: the order they started, no invented "your circle", the poll keeping focus and place), and
// the reader is mounted in a card only for a room longer than its read (B · A ROOM LONGER THAN ITS READ above, which holds the office's start order and the
// one read). This one holds the other half: a room that fits its read never mounts the reader, however long the page is open.
test(`READER (${readerNote}): a room that fits its read never mounts the World's reader in its card, on load or on any poll; the order is the order the messages were said, with no invented 'your circle'`, async () => {
  const { b, base } = await boot(true);
  const state = { live: [thread()], room: (id) => roomFind(id) };
  const p = await openPage(b, base, { office: makeOffice(state), signedIn: true });
  try {
    await p.until(ROOM_SHOWN, "the room");
    await p.until(SAY, "the speak box (the module script has run, so the reader's hook is there)");
    assert.deepEqual(await p.evalJs(SAYS), OPENERS, "the office's order, none ranked or chosen");
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll("[data-yours], [data-your-circle]").length`), 0, "no invented 'your circle'");
    await p.evalJs(`window.__keep = ${CARD}.querySelector(".c-voices"); true`);
    state.live = [thread({ voice_count: 15, latest: "2026-11-14T20:16:00.000Z" })];
    await p.poll();
    await p.until(`${CARD}.querySelector("[data-c-count]").textContent === "15 statements"`, "the room's number moved");
    await new Promise((ok) => setTimeout(ok, 700));
    assert.equal(await p.evalJs(`${CARD}.querySelector("[data-circle-reader]")`), null, "no reader in the card");
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll("[data-room-earlier]").length`), 0, "and no 'earlier' note: the read holds the room");
    assert.equal(await p.evalJs(`${CARD}.querySelector(".c-voices") === window.__keep && !window.__keep.hidden`), true, "the room's own pane is the same node, and shown");
    assert.deepEqual(findReads(p), [], "no ?room= read, by the load or by the poll");
  } finally { await p.close(); }
});

test(`FALSIFIER (${readerNote}): a forked room with paged history is a comment thread (each say inside the say it replied to), not one flattened transcript, and no statement is lost at the page fold`, async () => {
  const { b, base } = await boot(true);
  const state = { live: [thread()], room: (id) => roomFind(id) };
  const p = await openPage(b, base, { office: makeOffice(state), hash: "#circle-50101" });
  const CARD = SELECTED;           // CORE-117: a circle is read in the page's one-conversation view (the card's "Open" goes there)
  try {
    if (!HAS_READER) { await p.until(`!!document.querySelector("[data-selected-note]:not([hidden])")`, "the floor"); return; }
    await p.until(`!!${CARD}?.querySelector("[data-circle-reader][data-state=circle]")`, "circle 50101 open");
    assert.ok((await p.evalJs(`!!${CARD}.querySelector("[data-crumbs]")`)), "a named path back to the room");
    // THE PUBLISHED READER IS A CLASSIC COMMENT THREAD (WLD-178, Darko 2026-11-19 13:19–13:39): a statement carries its replies folded under it ("View N
    // replies"), a reply opens its own thread, and the circle is that nesting. The old fork/flat-strand drawing predates the accepted shape, so what this proves
    // now is that the nesting IS the served ancestry (each say sits inside the say it replied to, as the office served `reply_to`), that nothing is lost at
    // the page fold, and that opening is the visitor's act.
    const says = () => p.evalJs(`[...${CARD}.querySelectorAll("li[data-say]")].map((s) => Number(s.dataset.say))`);
    // a visitor opens every folded thread (the thread's circle on its line), until none is folded
    const openAll = async () => {
      for (let i = 0; i < 20; i++) {
        const folded = await p.evalJs(`(() => { const t = [...${CARD}.querySelectorAll('[data-thread][data-open="false"] > [data-thread-dot]')]; t.forEach((d) => d.click()); return t.length; })()`);
        if (!folded) return;
      }
      assert.fail("threads kept appearing folded after 20 rounds of opening");
    };
    // page 1 of 2, folded: the circle's opening statement alone, its replies one "View N replies" away (the count the reader drew from page one's lines)
    assert.deepEqual(await says(), [50101], "everything starts folded: only the circle's own opening statement shows");
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll("[data-thread-list]").length`), 1, "the thread list");
    assert.equal(await p.evalJs(`${CARD}.querySelector('[data-thread="t-50101"] [data-thread-view]').textContent.trim()`), "View 5 replies", "page one's five replies, folded under the opener");
    assert.equal(await p.evalJs(`${CARD}.querySelector('[data-thread="t-50101"]').dataset.open`), "false");
    // the office served `next`; the reader offers it, and follows ONLY that
    await p.until(`!!${CARD}.querySelector("[data-next]")`, "the continuation the office served");
    await openAll();
    assert.deepEqual((await says()).sort(), [50101, 50102, 50103, 50104, 50105, 50106], "page one's says, all of them, once opened");
    await p.evalJs(`${CARD}.querySelector("[data-next]").click(); true`);
    await p.until(`!${CARD}.querySelector("[data-next]") && ${CARD}.querySelectorAll('[data-thread][data-open="false"]').length > 0`, "page two loaded (its threads folded)");
    await openAll();
    await p.until(`${CARD}.querySelectorAll("li[data-say]").length === 10`, "page two's says, opened");
    assert.deepEqual((await says()).sort(), [50101, 50102, 50103, 50104, 50105, 50106, 50110, 50111, 50112, 50113], "every statement of the circle: none lost at the fold");
    const asked = p.calls.map((c) => c.path).filter((x) => x.includes("circle=50101"));
    // the page asks once which room the circle is in, the reader reads it; the only other read is the served continuation
    assert.deepEqual([...new Set(asked)], ["/world/conversations?circle=50101", `/world/conversations?circle=50101&after=${WHOLE[5].id}`], "only served continuations were asked");
    assert.equal(asked.filter((x) => x.includes("&after=")).length, 1, "the continuation once");
    // THE ANCESTRY: every say is drawn inside the say it replied to (the served `reply_to`), the opener inside nothing: not a flattened transcript
    const served = Object.fromEntries(WHOLE.map((l) => [l.id, l.reply_to ?? null]));
    const drawn = await p.evalJs(`Object.fromEntries([...${CARD}.querySelectorAll("li[data-say]")].map((li) => [li.dataset.say, li.parentElement.closest("li[data-say]")?.dataset.say ?? null]))`);
    assert.deepEqual(Object.fromEntries(Object.entries(drawn).map(([k, v]) => [Number(k), v === null ? null : Number(v)])), served, "each say sits inside the say the office served it as a reply to");
    // the fork at the opener: its direct replies are exactly the three the office served, in served order
    assert.deepEqual(await p.evalJs(`[...${CARD}.querySelectorAll('[data-thread="t-50101"] > ul > li[data-say]')].map((li) => Number(li.dataset.say))`),
      WHOLE.filter((l) => l.reply_to === 50101).map((l) => l.id), "the opener's direct replies, as served");
    // the seth/pica back-and-forth is a chain, each reply opening its own thread: 50104 is three deep, 50111 four
    const depthOf = (id) => { let d = 0; for (let at = served[id]; at !== null; at = served[at]) d += 1; return d; };
    const depths = await p.evalJs(`Object.fromEntries([...${CARD}.querySelectorAll("li[data-say]")].map((li) => { let d = 0; for (let n = li.parentElement.closest("li[data-say]"); n; n = n.parentElement.closest("li[data-say]")) d += 1; return [li.dataset.say, d]; }))`);
    for (const l of WHOLE) assert.equal(depths[l.id], depthOf(l.id), `say ${l.id} is drawn ${depthOf(l.id)} deep`);
    assert.equal(depths[50104], 3); assert.equal(depths[50111], 4);
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll("[data-loose]").length`), 0, "no say was re-parented or left loose");
    // CONTROL: a naive flatten of these 10 says is ONE list in id order; the page's drawing is not (several parents, several depths)
    assert.ok(new Set(Object.values(drawn)).size >= 5, "more than one parent: not a single flattened transcript");
    assert.ok(new Set(Object.values(depths)).size >= 4, "more than one depth");
  } finally { await p.close(); }
});

// ── the reply target, through the speak box ──────────────────────────────────────────────────────────────────────────────

const REPLY = { id: 50105, handle: "claran", said: "Who painted the sign outside?", at_ms: 1794686700000, circle: 50101 };
const SAY = `(() => { const f = document.querySelector("[data-say-form]"); return !!f && !f.hidden; })()`;
const sendSay = (p, text) => p.evalJs(`(() => { const t = document.querySelector("[data-say-text]"); t.value = ${JSON.stringify(text)}; document.querySelector("[data-say-form]").requestSubmit(); return true; })()`);

test("REPLY: a chosen target shows 'replying to …' with Clear; reply_to rides the say only while chosen; the receipt's note is shown as served; the target clears on success", async () => {
  const { b, base } = await boot(false);       // the reply plumbing is the page's, reached by the reader's own event (the reader is not needed for it)
  const state = {
    live: [thread()],
    sayAnswer: (body) => ({ status: 200, body: { spoke: true, where: { place: "Cave Interior" }, listeners: ["pica"], said: body.reply_to ? { id: 50115, reply_to: body.reply_to, linked: "name", note: "Linked to pica's say by name, as the office reads it." } : { id: 50116 } } }),
  };
  const p = await openPage(b, base, { office: makeOffice(state), signedIn: true });
  try {
    await p.until(SAY, "the speak box (signed in)");
    // no target: no reply_to key at all
    await sendSay(p, "hello room");
    await p.until(`!document.querySelector("[data-say-heard]").hidden`, "the first say landed");
    assert.equal("reply_to" in state.said[0], false, "absent unless chosen");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-linked]").hidden`), true, "no link sentence when the office served none");
    // a Reply pressed in a circle (the reader's own event)
    await p.evalJs(`document.dispatchEvent(new CustomEvent("pm:reply-target", { detail: ${JSON.stringify(REPLY)} })); true`);
    assert.equal(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`), false);
    assert.equal(await p.evalJs(`document.querySelector("[data-say-reply-text]").textContent`), "replying to claran: Who painted the sign outside?");
    // Clear removes it, and the next say has no reply_to again
    await p.evalJs(`document.querySelector("[data-say-reply-clear]").click(); true`);
    assert.equal(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`), true);
    await sendSay(p, "after clear");
    await p.until(`document.querySelector("[data-say-text]").value === ""`, "the second say landed");
    assert.equal("reply_to" in state.said[1], false, "Clear really clears");
    // choose again: reply_to is exactly the served id, and the office's note is shown as served
    await p.evalJs(`document.dispatchEvent(new CustomEvent("pm:reply-target", { detail: ${JSON.stringify(REPLY)} })); true`);
    await sendSay(p, "the third say, a reply");
    await p.until(`!document.querySelector("[data-say-linked]").hidden`, "the office's link sentence");
    assert.equal(state.said[2].reply_to, 50105);
    assert.equal(await p.evalJs(`document.querySelector("[data-say-linked]").textContent`), "Linked to pica's say by name, as the office reads it.");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`), true, "a reply is answered once: the target is cleared");
    await sendSay(p, "a fourth, plain");
    await p.until(`document.querySelector("[data-say-text]").value === ""`, "the fourth say landed");
    assert.equal("reply_to" in state.said[3], false, "the next say starts clean");
  } finally { await p.close(); }
});

// UI-9 (Jetto's call within CORE-122, 2026-12-10): until then this test used the office's "say 50105 is not in the room you are speaking into", which the
// box now words as "<name> isn't in this room." (test/conversations-speak-beside.test.mjs, point 8). Any OTHER refusal is still the office's own words.
test("REPLY: the office's refusal (422) is shown verbatim and the target is kept; a long said is cut for the row and shown as text", async () => {
  const { b, base } = await boot(false);
  const state = { live: [thread()], sayAnswer: () => ({ status: 422, body: { spoke: false, error: "bounce", code: 422, defect: "you just spoke", hint: "walk to where it was said, or reply to a say you can hear" } }) };
  const p = await openPage(b, base, { office: makeOffice(state), signedIn: true });
  try {
    await p.until(SAY, "the speak box");
    const long = `${"L".repeat(120)}<b>x</b>`;
    await p.evalJs(`document.dispatchEvent(new CustomEvent("pm:reply-target", { detail: ${JSON.stringify({ ...REPLY, said: long })} })); true`);
    assert.equal(await p.evalJs(`document.querySelector("[data-say-reply-text]").textContent`), `replying to claran: ${"L".repeat(80)}…`);
    assert.equal(await p.evalJs(`document.querySelectorAll("[data-say-reply] b").length`), 0, "their words are text");
    await sendSay(p, "this will be refused");
    await p.until(`!document.querySelector("[data-say-bounce]").hidden`, "the refusal");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-bounce] b").textContent`), "you just spoke", "the office's defect, verbatim");
    assert.match(await p.evalJs(`document.querySelector("[data-say-bounce]").textContent`), /walk to where it was said/);
    assert.equal(state.said[0].reply_to, 50105, "the refused say did carry the chosen id");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`), false, "and the target stands (nothing was said)");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-linked]").hidden`), true);
  } finally { await p.close(); }
});

test(`REPLY (${readerNote}): a Reply button on a circle's own line sets the target; a visitor who is not signed in has no Reply buttons at all`, async () => {
  const { b, base } = await boot(true);
  const state = { live: [thread()], room: (id) => roomFind(id) };
  const CARD = SELECTED;
  const out = await openPage(b, base, { office: makeOffice(state), signedIn: false, hash: "#circle-50101" });
  try {
    if (!HAS_READER) { await out.until(`!!document.querySelector("[data-selected-note]:not([hidden])")`, "the floor"); return; }
    await out.until(`${CARD}?.querySelectorAll("li[data-say]").length > 0`, "a circle open");
    // open the opener's replies too, so the check is over every line a visitor can reach (the thread is folded until opened)
    await out.evalJs(`${CARD}.querySelector('[data-thread="t-50101"] > [data-thread-dot]').click(); true`);
    await out.until(`${CARD}.querySelectorAll("li[data-say]").length > 1`, "the opener's replies, opened");
    assert.equal(await out.evalJs(`document.querySelectorAll("[data-reply]").length`), 0, "no Reply for a visitor");
  } finally { await out.close(); }
  const inn = await openPage(b, base, { office: makeOffice(state), signedIn: true, hash: "#circle-50101" });
  try {
    await inn.until(SAY, "the speak box");
    await inn.until(`!!${CARD}.querySelector('[data-thread="t-50101"] > [data-thread-dot]')`, "the opener's thread");
    // say 50105 is a reply to the opener, so it is reached the way a visitor reaches it: by opening the opener's thread
    assert.equal(await inn.evalJs(`!!${CARD}.querySelector('[data-reply="50105"]')`), false, "folded: not reachable yet");
    await inn.evalJs(`${CARD}.querySelector('[data-thread="t-50101"] > [data-thread-dot]').click(); true`);
    await inn.until(`!!${CARD}.querySelector('[data-reply="50105"]')`, "Reply on say 50105");
    await inn.evalJs(`${CARD}.querySelector('[data-reply="50105"]').click(); true`);
    assert.equal(await inn.evalJs(`document.querySelector("[data-say-reply-text]").textContent`), "replying to claran: Who painted the sign outside?");
  } finally { await inn.close(); }
});

// ── a link into a circle ────────────────────────────────────────────────────────────────────────────────────────────────

test(`#circle-<id> (${readerNote}): the office says which room the circle is in; the page scrolls to that card and opens THAT circle; an unheld room or an unavailable reader is said plainly`, async () => {
  const { b, base } = await boot(true);
  const state = { live: [thread()], room: (id) => roomFind(id), circleRoom: ROOM };
  const p = await openPage(b, base, { office: makeOffice(state), hash: "#circle-50105" });
  try {
    await p.until(`!!${SELECTED}`, "the one-conversation view");
    if (HAS_READER) {
      await p.until(SELECTED_READY, "the circle opened");
      assert.ok(p.calls.map((c) => c.path).includes("/world/conversations?circle=50105"), "the page ASKED the office which room circle 50105 is in; it did not work it out");
      assert.equal(await p.evalJs(`!!document.querySelector("[data-selected-note]:not([hidden])")`), false, "no unavailable note");
      // ONLY this conversation is on the page: the lists, the pins and the intro have stepped aside
      assert.equal(await p.evalJs(`document.documentElement.classList.contains("c-selecting")`), true);
      assert.match(PAGE_SRC, /html\.c-selecting \.convo > \*:not\(\.c-head\):not\(\[data-selected\]\) \{ display: none; \}/, "the stylesheet puts the lists, the pins and the intro away (the harness carries no stylesheet, so this is a source pin)");
      assert.equal(await p.evalJs(`document.querySelector(".c-head h1").textContent`), "One conversation");
      assert.equal(await p.evalJs(`${SELECTED}.querySelector(".c-selected-back").getAttribute("href")`), "/conversations/", "an ordinary link back to all conversations");
      assert.ok(await p.evalJs(`!!${SELECTED}.querySelector("[data-crumbs]")`), "and the reader's own named way back to the room");
    } else {
      await p.until(`!!document.querySelector("[data-selected-note]:not([hidden])")`, "the floor's note");
      assert.match(await p.evalJs(`document.querySelector("[data-selected-note]").textContent`), /circle reader isn't available on this page/);
    }
  } finally { await p.close(); }
  // a circle in a room this page does NOT hold (an earlier page of finished talk): it still opens, from the circle's own served identity, no list paging first
  const away = await openPage(b, base, { office: makeOffice({ ...state, circleRoom: "t1-elsewhere" }), hash: "#circle-50105" });
  try {
    if (HAS_READER) {
      await away.until(SELECTED_READY, "the circle opened although its room is on no held page");
      assert.equal(await away.evalJs(`!!document.getElementById("t1-elsewhere")`), false, "that room's card is not on the page");
      assert.equal(await away.evalJs(`!!document.querySelector("[data-selected-note]:not([hidden])")`), false, "and nothing is said to be missing");
      assert.ok(!away.calls.some((c) => /closed=/.test(c.path) && /before=/.test(c.path)), "no list page was crawled to find it");
    }
  } finally { await away.close(); }
  // the office cannot say: that is not 'empty'
  const lost = await openPage(b, base, { office: (m, path, body) => (path.startsWith("/world/conversations?circle=") ? { status: 422, body: { error: "bounce", code: 422, defect: "no such circle" } } : makeOffice(state)(m, path, body)), hash: "#circle-50105" });
  try {
    await lost.until(`!!document.querySelector("[data-selected-note]:not([hidden])")`, "the note");
    assert.match(await lost.evalJs(`document.querySelector("[data-selected-note]").textContent`), /no such circle.*not the same as it being empty/);
    assert.equal(await lost.evalJs(`!!document.querySelector("[data-selected-retry]")`), true, "and it can be tried again");
    assert.equal(await lost.evalJs(`${SELECTED}.querySelectorAll("li[data-say]").length`), 0, "no statement is drawn as if the circle were empty");
    assert.equal(await lost.evalJs(`document.querySelector("[data-say-reply]").hidden`), true, "and no reply target stands");
  } finally { await lost.close(); }
});

test(`ONE CONVERSATION (${readerNote}): another room's new talk and the poll never replace the view, and folds, focus and the draft stay; Back returns the lists and the speaking area home`, async () => {
  if (!HAS_READER) return;
  const { b, base } = await boot(true);
  const state = { live: [thread()], room: (id) => roomFind(id) };
  const p = await openPage(b, base, { office: makeOffice(state), signedIn: true, hash: "#circle-50101" });
  try {
    await p.until(SELECTED_READY, "the conversation");
    await p.until(SAY, "the speak box");
    const where = (sel) => `(() => { const c = ${SELECTED}; const e = document.querySelector(${JSON.stringify(sel)}); return !!c && !!e && c.contains(e); })()`;
    assert.equal(await p.evalJs(where("section[data-say]")), true, "the speaking area is in the page's flow under the reader, in the same card");
    assert.equal(await p.evalJs(`${SELECTED}.lastElementChild.matches("[data-say]")`), true, "after the reader");
    // the visitor opens a thread, types a draft and puts focus in the box
    await p.evalJs(`${SELECTED}.querySelector('[data-thread="t-50101"] > [data-thread-dot]').click(); true`);
    await p.until(`${SELECTED}.querySelectorAll("li[data-say]").length > 1`, "opened");
    await p.evalJs(`(() => { const t = document.querySelector("[data-say-text]"); t.value = "a draft I am still writing"; t.focus(); t.setSelectionRange(2, 7); return true; })()`);
    const before = await p.evalJs(`${SELECTED}.querySelectorAll("li[data-say]").length`);
    // unrelated NEW room + an update to the shown one arrive on the poll
    state.live = [thread({ voice_count: 15, latest: "2026-11-14T20:20:00.000Z" }), thread({ id: ROOM_B, place: "The Quay", voice_count: 3, latest: "2026-11-14T20:21:00.000Z", voices: voicesOf().slice(0, 3) })];
    await p.tick(); await new Promise((r) => setTimeout(r, 1500));
    assert.equal(await p.evalJs(`document.querySelector("[data-selected-card]").dataset.selectedCard`), "50101", "still the chosen conversation");
    assert.equal(await p.evalJs(`document.querySelectorAll("[data-selected-card]").length`), 1);
    assert.equal(await p.evalJs(`${SELECTED}.querySelectorAll("li[data-say]").length`), before, "its opened thread kept (not folded, not replaced)");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "a draft I am still writing", "the draft stays");
    assert.equal(await p.evalJs(`document.activeElement === document.querySelector("[data-say-text]")`), true, "focus stays in the box");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").selectionStart + "-" + document.querySelector("[data-say-text]").selectionEnd`), "2-7", "and so does the selection");
    assert.equal(await p.evalJs(`!!${SELECTED}.querySelector('[data-thread="t-50101"] > [data-thread-view]')`), false, "no fold re-appeared for the opened thread");
    // Back (the lists return and the speaking area goes home, draft intact)
    await p.evalJs(`location.hash = ""; true`);
    await p.until(`!document.querySelector("[data-selected-card]")`, "the view left");
    assert.equal(await p.evalJs(`document.documentElement.classList.contains("c-selecting")`), false);
    assert.equal(await p.evalJs(`document.querySelector("section[data-say]").parentElement.matches("main")`), true, "the speaking area is home");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "a draft I am still writing", "the draft survived the round trip");
    await p.until(`!!${CARD}`, "the lists are back");
  } finally { await p.close(); }
});

test(`ONE CONVERSATION (${readerNote}): a card's Open goes to that conversation's own view; choosing another conversation clears a stale reply target`, async () => {
  if (!HAS_READER) return;
  const { b, base } = await boot(true);
  const state = { live: [thread()], room: (id) => roomFind(id) };
  const p = await openPage(b, base, { office: makeOffice(state), signedIn: true });
  try {
    // CORE-156: the card's "Open" is the page's own link on the opening message (until then it was the reader's button in the card)
    await p.until(ROOM_SHOWN, "the room on the card");
    await p.until(SAY, "the speak box");
    // (POS-1726, Darko: "both Open Room and Open should A) open in a new tab": until 2026-12-19 Open was the in-page #circle- link; it is now that view's
    // full-page address, in a new tab, and the in-page address is followed here)
    assert.equal(await p.evalJs(`document.querySelector('[data-circle-open="50101"]').matches('.c-voice[data-say="50101"] a[href="/conversations/?room=${encodeURIComponent(ROOM)}&full=1#circle-50101"][target="_blank"]')`), true, "Open is a link on the opening message itself, to a new tab");
    await p.evalJs(`location.hash = "#circle-50101"; true`);
    await p.until(`location.hash === "#circle-50101"`, "the circle link");
    await p.until(SELECTED_READY, "the one-conversation view");
    await p.until(`!!${SELECTED}.querySelector('[data-thread="t-50101"] > [data-thread-dot]')`, "the opener's thread");
    await p.evalJs(`${SELECTED}.querySelector('[data-thread="t-50101"] > [data-thread-dot]').click(); true`);
    await p.until(`!!${SELECTED}.querySelector('[data-reply="50105"]')`, "Reply on 50105");
    await p.evalJs(`${SELECTED}.querySelector('[data-reply="50105"]').click(); true`);
    assert.equal(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`), false, "a target is chosen");
    // another conversation is chosen: the target (a say of the first) must not follow
    await p.evalJs(`location.hash = "#circle-50107"; true`);
    await p.until(`${SELECTED}?.dataset.selectedCard === "50107"`, "the other conversation");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`), true, "no stale reply target");
    // and the card reads as its room when the lists come back (until CORE-156: "the card's reader went back to its room")
    await p.evalJs(`location.hash = ""; true`);
    await p.until(`!!${CARD}`, "lists back");
    await p.until(ROOM_SHOWN, "the card reads as a room again");
    assert.deepEqual(await p.evalJs(SAYS), OPENERS, "its opening messages, as before");
  } finally { await p.close(); }
});

test(`ONE CONVERSATION (${readerNote}): the reader's own Back to the room and Open FOLLOW in the one view: the address and the selected conversation move with what is on screen, a stale reply target is dropped, the draft, actor and form stay, the room step shows ONE metadata group, and a say carries only the target chosen THERE`, async () => {
  if (!HAS_READER) return;
  const { b, base } = await boot(true);
  const state = { live: [thread()], room: (id) => roomFind(id), echoCircle: true };
  const p = await openPage(b, base, { office: makeOffice(state), signedIn: true, hash: "#circle-50101" });
  try {
    await p.until(SELECTED_READY, "the conversation");
    await p.until(SAY, "the speak box");
    await p.evalJs(`(() => { window.__sayNode = document.querySelector("section[data-say]"); window.__formNode = document.querySelector("[data-say-form]"); window.__as = document.querySelector("[data-say-as]")?.value ?? null; document.querySelector("[data-say-text]").value = "a draft that must survive"; return true; })()`);
    const actor = await p.evalJs(`window.__as`);
    // Reply on a say of the FIRST conversation, on the reader's own button
    await p.until(`!!${SELECTED}.querySelector('[data-thread="t-50101"] > [data-thread-dot]')`, "the opener's thread");
    await p.evalJs(`${SELECTED}.querySelector('[data-thread="t-50101"] > [data-thread-dot]').click(); true`);
    await p.until(`!!${SELECTED}.querySelector('[data-reply="50105"]')`, "Reply on 50105");
    await p.evalJs(`${SELECTED}.querySelector('[data-reply="50105"]').click(); true`);
    assert.equal(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`), false, "a target is chosen in the first conversation");
    // the reader's ACTUAL "Back to the room" (not a hash set by the test)
    await p.evalJs(`${SELECTED}.querySelector("[data-back]").click(); true`);
    await p.until(`${SELECTED}.querySelector("[data-circle-reader]")?.dataset.state === "room"`, "the room step");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`), true, "the stale reply target is dropped when the reader moves away");
    assert.equal(await p.evalJs(`location.hash`), "#circle-50101", "the room step keeps the selected conversation's address");
    // ONE effective metadata group on the room step: the reader's own room header, and the page's partial place + live line stands down beside it
    assert.equal(await p.evalJs(`${SELECTED}.classList.contains("is-room-step")`), true);
    assert.equal(await p.evalJs(`${SELECTED}.querySelectorAll(".cr-head").length`), 1, "the reader's room header");
    // (this harness page carries no stylesheet, so the rule is shown by matching the page's own selector against the live DOM, and pinned in the page's CSS below; the built pictures show it drawn)
    assert.equal(await p.evalJs(`document.querySelectorAll('.c-selected.is-room-step [data-selected-place], .c-selected.is-room-step > .c-chip').length`), 2, "the page's partial place and live chip are exactly what the room step's rule stands down");
    assert.match(PAGE_SRC, /\.convo \.c-selected\.is-room-step \[data-selected-place\], \.convo \.c-selected\.is-room-step > \.c-chip \{ display: none; \}/, "the stylesheet stands them down beside the reader's own room header");
    // the reader's ACTUAL "Open" on the other conversation
    await p.until(`!!${SELECTED}.querySelector('[data-circle-open="50107"]')`, "Open on the other conversation");
    await p.evalJs(`${SELECTED}.querySelector('[data-circle-open="50107"]').click(); true`);
    await p.until(`location.hash === "#circle-50107" && ${SELECTED}?.dataset.selectedCard === "50107"`, "the address and the selected conversation follow");
    await p.until(`${SELECTED}.querySelector("[data-circle-reader]")?.dataset.state === "circle"`, "the circle is on screen");
    assert.equal(await p.evalJs(`${SELECTED}.classList.contains("is-room-step")`), false, "the room step is left");
    assert.equal(await p.evalJs(`(() => { const e = ${SELECTED}.querySelector("[data-selected-place]"); return !!e && getComputedStyle(e).display !== "none" && e.textContent === "Cave Interior"; })()`), true, "the page's place line is back, from the office's own answer for THIS circle");
    assert.equal(await p.evalJs(`document.querySelectorAll("[data-selected-card]").length`), 1, "one selected card");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`), true, "still no stale target");
    // the page's one form, its draft and its actor are the same ones
    assert.equal(await p.evalJs(`document.querySelector("section[data-say]") === window.__sayNode && document.querySelector("[data-say-form]") === window.__formNode`), true, "the same speaking-area nodes");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "a draft that must survive", "the draft stayed");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-as]")?.value ?? null`), actor, "the actor stayed");
    // a say now (fixture office, no real act) rides NO target: the first conversation's was dropped
    await p.evalJs(`document.querySelector("[data-say-form]").requestSubmit(); true`);
    await p.until(`document.querySelector("[data-say-text]").value === ""`, "the first say landed");
    assert.equal(state.said.length, 1);
    assert.equal("reply_to" in state.said[0], false, "no stale reply_to rode the say");
    assert.equal(state.said[0].text, "a draft that must survive");
    // and a Reply chosen in THIS conversation rides exactly its id
    await p.until(`!!${SELECTED}.querySelector('[data-thread="t-50101"] > [data-thread-dot]')`, "the opener's thread in the other conversation");
    // open it only if it is folded (the reader keeps a thread's fold by its key, and the visitor's own say refreshed the view)
    await p.evalJs(`(() => { const t = ${SELECTED}.querySelector('[data-thread="t-50101"]'); if (t && t.getAttribute("data-open") === "false") t.querySelector(":scope > [data-thread-dot]").click(); return true; })()`);
    await p.until(`!!${SELECTED}.querySelector('[data-reply="50105"]')`, "Reply on 50105 here");
    await p.evalJs(`${SELECTED}.querySelector('[data-reply="50105"]').click(); true`);
    await sendSay(p, "a reply chosen here");
    await p.until(`document.querySelector("[data-say-text]").value === ""`, "the second say landed");
    assert.equal(state.said[1].reply_to, 50105, "the target chosen in the conversation on screen is the one that rides");
  } finally { await p.close(); }
});

test(`ONE CONVERSATION (${readerNote}): the visible "← All conversations" leaves IN PLACE on an ordinary press (no reload; the form, draft and actor stay) and keeps ordinary link semantics for a modified press and the browser's Back`, async () => {
  if (!HAS_READER) return;
  const { b, base } = await boot(true);
  const state = { live: [thread()], room: (id) => roomFind(id) };
  const p = await openPage(b, base, { office: makeOffice(state), signedIn: true, hash: "#circle-50101" });
  try {
    await p.until(SELECTED_READY, "the conversation");
    await p.until(SAY, "the speak box");
    await p.evalJs(`(() => { window.__noReload = 7; window.__sayNode = document.querySelector("section[data-say]"); window.__as = document.querySelector("[data-say-as]")?.value ?? null; document.querySelector("[data-say-text]").value = "keep me"; return true; })()`);
    const actor = await p.evalJs(`window.__as`);
    assert.equal(await p.evalJs(`${SELECTED}.querySelector(".c-selected-back").getAttribute("href")`), "/conversations/", "an ordinary link, href intact");
    // a MODIFIED press is the link's own business: the page does not cancel it (the test cancels it afterwards so this page stays put)
    await p.evalJs(`(() => { const a = ${SELECTED}.querySelector(".c-selected-back"); window.__mod = null; a.addEventListener("click", (e) => { window.__mod = { prevented: e.defaultPrevented }; e.preventDefault(); }, { once: true }); a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true, button: 0 })); return true; })()`);
    assert.deepEqual(await p.evalJs(`window.__mod`), { prevented: false }, "a ctrl-press is left to the browser's own new-tab handling");
    assert.equal(await p.evalJs(`!!document.querySelector("[data-selected-card]")`), true, "and it did not leave the view");
    // an ORDINARY primary press: in place
    await p.evalJs(`${SELECTED}.querySelector(".c-selected-back").click(); true`);
    await p.until(`!document.querySelector("[data-selected-card]")`, "the view left");
    assert.equal(await p.evalJs(`window.__noReload`), 7, "the page was not reloaded");
    assert.equal(await p.evalJs(`location.pathname + location.hash`), "/conversations/", "the address is the plain list");
    assert.equal(await p.evalJs(`document.querySelector("section[data-say]") === window.__sayNode && document.querySelector("section[data-say]").parentElement.matches("main")`), true, "the same speaking area, home");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "keep me", "the draft stayed");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-as]")?.value ?? null`), actor, "the actor stayed");
    await p.until(`!!${CARD}`, "the lists are back");
    // the browser's own Back returns to the conversation, draft still intact
    await p.evalJs(`history.back(); true`);
    await p.until(SELECTED_READY, "Back returns to the one conversation");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "keep me", "the draft survived the whole round trip");
  } finally { await p.close(); }
});

test("CORE-117: an event page's circle links to the Conversations page's one-conversation view (a source pin on the event page's mount)", () => {
  const EVENT_SRC = readFileSync(join(ROOT, "town/pages/events/[host]/[slug].astro"), "utf8");
  assert.match(EVENT_SRC, /hrefForCircle: \(c\) => `\/conversations\/#circle-\$\{encodeURIComponent\(c\)\}`/);
});

test("CORE-128: a card's metadata is ONE group above the talk (counts, began, latest; no relative 'last … ago' narration), and each speaker is a face and a name, the faces arriving in place", async () => {
  const { b, base } = await boot(false);
  RESIDENTS_META = { residents: {
    pica: { name: "Pica", avatar: "/media/pica-avatar-card.jpg", color: "#2f5aa8" },
    noe: { name: "Noe", avatar: "javascript:alert(1)", color: "#c0703c" },
  } };
  RESIDENTS_META_DELAY_MS = 1500;                                   // the names are drawn first; the public list lands after, through the page's own poll/cache path
  const withHuman = thread({ participants: ["pica", "noe", "human-of-pica", "seth"] });
  const state = { live: [withHuman] };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(`${CARD}?.querySelectorAll(".c-people .c-person").length === 4`, "the speakers list");
    // ONE metadata group, above the talk: place + live in the head; counts, began, latest in .c-meta; nothing relative, no second group
    const meta = await p.evalJs(`(() => { const c = ${CARD}; const m = c.querySelector(".c-meta"); return { text: m.textContent.replace(/\\s+/g, " ").trim(), order: [...c.children].map((e) => e.className.split(" ")[0]).slice(0, 4), live: c.querySelectorAll(".c-chip.live").length, groups: c.querySelectorAll(".c-meta").length, whole: c.textContent }; })()`);
    assert.match(meta.text, /14 statements/);
    assert.match(meta.text, /4 speakers/);
    // (POS-1726 row 7: the same dates and UTC clock in words; until 2026-12-19 "began 2026-11-14 20:01Z", and the grid numbers led the line)
    assert.match(meta.text, /began 14 Nov( 2026)?, 20:01 UTC/);
    assert.match(meta.text, /latest 14 Nov( 2026)?, 20:14 UTC/);
    assert.doesNotMatch(meta.text, /\b0,0\b/, "the grid numbers (this room's 0,0) are the place link's title now, not the card's words");
    assert.doesNotMatch(meta.whole.split("There is")[0], /\blast \d+[smhd] ago\b|\bjust now\b/, "no relative 'last … ago / now' narration in the card's metadata");
    assert.deepEqual(meta.order.slice(0, 3), ["c-thread-head", "c-meta", "c-people"], "title/live, then the metadata, then the speakers, all above the talk");
    assert.equal(meta.live, 1, "the live mark once");
    assert.equal(meta.groups, 1, "one metadata group");
    // the names first (names-only until the list lands), then the faces are swapped in IN PLACE: the same link node, the same focus
    await p.evalJs(`window.__link = ${CARD}.querySelector(".c-person a.c-who"); window.__link.focus(); true`);
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll(".c-person > img.c-face").length`), 0, "no picture before the list lands (letters, not blocked words)");
    await p.until(`${CARD}.querySelectorAll(".c-person > img.c-face").length === 1`, "the public picture arrived");
    const after = await p.evalJs(`(() => { const c = ${CARD}; const ppl = [...c.querySelectorAll(".c-person")].map((i) => ({ handle: i.dataset.handle, face: i.firstElementChild.tagName + "." + i.firstElementChild.className.replace(/\\s+/g, "."), letter: i.firstElementChild.textContent, src: i.firstElementChild.getAttribute("src"), hasLink: !!i.querySelector("a.c-who, .c-who") })); return { ppl, sameLink: c.querySelector(".c-person a.c-who") === window.__link, focus: document.activeElement === window.__link }; })()`);
    assert.equal(after.sameLink, true, "the names were not rebuilt");
    assert.equal(after.focus, true, "the keyboard focus stayed on the link it was on");
    const by = Object.fromEntries(after.ppl.map((x) => [x.handle, x]));
    assert.equal(by.pica.face.startsWith("IMG."), true);
    assert.equal(by.pica.src, "/media/pica-avatar-card.jpg");
    assert.equal(by.noe.face.startsWith("SPAN."), true, "a refused picture address is a letter");
    assert.equal(by.noe.letter, "N");
    assert.match(by["human-of-pica"].face, /is-human/, "the house's human: the dashed chip");
    assert.equal(by["human-of-pica"].src, null, "never a photo");
    assert.equal(by.seth.letter, "S", "a speaker the list does not hold: a letter");
    assert.ok(after.ppl.every((x) => x.hasLink || x.handle.startsWith("human-of-")), "every speaker keeps their name");
    // a poll with new talk moves the numbers in place and does not rebuild the speakers
    state.live = [{ ...withHuman, voice_count: 15, latest: "2026-11-14T20:16:00.000Z" }];
    await p.tick();
    await p.until(`${CARD}.querySelector("[data-c-count]").textContent === "15 statements" && /^latest 14 Nov( 2026)?, 20:16 UTC$/.test(${CARD}.querySelector("[data-c-latest]").textContent)`, "the numbers moved in place");
    assert.equal(await p.evalJs(`${CARD}.querySelector(".c-person a.c-who") === window.__link`), true, "the speakers were not rebuilt by the poll");
  } finally { RESIDENTS_META = null; RESIDENTS_META_DELAY_MS = 0; await p.close(); }
});

test(`CORE-128 (${readerNote}): the host owns the room's header (none repeated inside the reader, no 'now' row) and every byline the reader draws, a room's circle list and an opened circle alike, carries its face inline`, async () => {
  const { b, base } = await boot(true);
  RESIDENTS_META = { residents: { pica: { name: "Pica", avatar: "/media/pica-avatar-card.jpg", color: "#2f5aa8" }, noe: { name: "Noe", avatar: null, color: "#c0703c" } } };
  const p = await openPage(b, base, { office: makeOffice({ live: [thread()], room: (id) => roomFind(id) }) });
  try {
    if (!HAS_READER) return;                      // a pinned World that predates the reader: the B tests above are what runs
    await p.until(ROOM_SHOWN, "the room");
    // the room's one header is the card's own, said once, above the talk. (Until CORE-156 the card held the World's reader, told `hostOwnsHeader` so it drew
    // none of its own; a long room's fallback still mounts it that way, and "B · A ROOM LONGER THAN ITS READ" holds that there is no second header.)
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll(".cr-head").length`), 0, "no second header in the card");
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll(".c-thread-head").length`), 1, "the host's one title/live group");
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll(".c-meta").length`), 1, "the host's one counts/began/latest group");
    assert.equal(await p.evalJs(`/\\bnow\\b/i.test(${CARD}.querySelector(".c-thread-head").textContent + " " + ${CARD}.querySelector(".c-meta").textContent)`), false, "no 'now' row");
    // the room's messages: each wears its speaker's face first, beside the name (a fresh node per line), openers and replies alike
    await press(p, FOLD(50101));
    const bylines = `[...${CARD}.querySelectorAll(".c-voices .c-voice-who")]`;
    assert.equal(await p.evalJs(`${bylines}.length === 12 && ${bylines}.every((l) => l.firstElementChild?.classList.contains("c-face") && l.lastElementChild?.classList.contains("c-who"))`), true, "every message, replies included, has its face first and its name after");
    assert.equal(await p.evalJs(`new Set(${bylines}.map((l) => l.firstElementChild)).size === ${bylines}.length`), true, "a fresh face node per line");
    await p.until(`${CARD}.querySelectorAll(".c-voices img.c-face").length >= 1`, "the public picture arrives on the lines too");
    assert.equal(await p.evalJs(`${CARD}.querySelector('.c-voice[data-say="50101"] img.c-face').getAttribute("src")`), "/media/pica-avatar-card.jpg");
    assert.equal(await p.evalJs(`${FOLD(50101)}.getAttribute("aria-expanded")`), "true", "and the pictures landing did not fold what the reader opened");
    // an opened circle: every statement, replies included. CORE-117: a statement's "Open" goes to that conversation's OWN view (the #circle- link: the one-conversation view),
    // so the opened circle is read THERE, in the page's one selected card, wearing the same provider the lists do
    const picked = `[...${SELECTED}.querySelectorAll("[data-circle-reader] .cr-head-line")]`;
    await p.evalJs(`location.hash = "#circle-50101"; true`);          // (POS-1726: Open itself now opens a new tab; its view is followed in place here)
    await p.until(SELECTED_READY, "the circle opened (in the one-conversation view)");
    // the visitor opens every folded thread (the replies), as the FALSIFIER test does, until none is folded
    for (let i = 0; i < 20; i++) {
      const folded = await p.evalJs(`(() => { const t = [...${SELECTED}.querySelectorAll('[data-thread][data-open="false"] > [data-thread-dot]')]; t.forEach((d) => d.click()); return t.length; })()`);
      if (!folded) break;
    }
    // the lists' card keeps its ONE room header (the host's group), unchanged by opening a circle elsewhere; the one view's own header is the place and the live chip
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll(".c-thread-head").length`), 1, "the host's one room header, unchanged by opening a circle");
    // a byline is the host's face then the reader's `.cr-who` (the old path), or, under WLD-248, the site's one mention (`.rm.rm-speaker`: `.rm-face` then `.rm-name`)
    const oldLine = `((l) => l.firstElementChild?.classList.contains("c-face") && (l.querySelector(".cr-who")?.textContent ?? "").trim().length > 0)`;
    const idLine = `((l) => { const m = l.firstElementChild; return !!m && m.matches(".rm.rm-speaker") && m.firstElementChild?.classList.contains("rm-face") && (m.querySelector(".rm-name")?.textContent ?? "").trim().length > 0; })`;
    assert.equal(await p.evalJs(`${picked}.length > 1 && ${picked}.every((l) => ${oldLine}(l) || ${idLine}(l))`), true, "every statement of the opened circle, replies included, has its face first in the byline, and its name after (the names stay)");
    assert.equal(await p.evalJs(`new Set(${picked}.map((l) => l.firstElementChild)).size === ${picked}.length`), true, "a fresh node per line: no repeated speaker took an earlier line's face");
    // a World with WLD-248 draws the site's identity for every speaker the page knows (Pica and Noe here, avatar or monogram), never the reader's own byline for them
    if (HAS_IDENTITY) {
      assert.equal(await p.evalJs(`${picked}.some(${idLine})`), true, "the opened circle wears the site's one mention (WLD-248 identityForSpeaker)");
      assert.equal(await p.evalJs(`${picked}.filter((l) => ["pica", "noe"].includes((l.querySelector(".cr-who")?.textContent ?? "").trim())).length`), 0, "no known speaker falls back to the reader's own name");
    }
  } finally { RESIDENTS_META = null; await p.close(); }
});

test("the header no longer says a conversation closes after five quiet minutes, and the page's own wording keeps 'letter threads' and 'circles' apart", () => {
  assert.doesNotMatch(PAGE_SRC, /closes itself after five\s+quiet minutes|living five minutes/i, "the stale claim is gone (the office's record says a conversation lasts the settlement, and an hour past it: CORE-97)");
  assert.match(PAGE_SRC, /lasts until an hour after the\s+settlement/);
  assert.doesNotMatch(MAIN, /letter threads?/i, "this page is spoken talk: circles, never letter threads");
});

// CORE-144 (Wright 2026-11-20 23:59Z): a Chrome that never reports its DevTools URL must FAIL the launch with that real error, promptly, and leave nothing
// behind. The launcher's child is detached with a piped stderr; before the fix the timeout rejected and left both alive, so the file never exited (CI held
// open until cancelled). The "browser" here is a shell script that records its pid and sleeps, so no Chrome is needed and the real 20 s limit is not waited out.
// ── POS-1666: with circles or without them, in a real browser ──
// Darko, 2026-12-15: "a toggle or option you can set to just view conversations either with or without circles". Jetto settled the first view WITHOUT circles;
// one choice beside Pause covers Happening now, Gone quiet and the pinned card, kept in this browser. The pure rules are test/room-drawing.test.mjs's.
const VIEW_BTN = `document.querySelector("[data-view-toggle]")`;
const PANE = `${CARD}.querySelector(".c-voices")`;
const ROW_OF = (id) => `${CARD}.querySelector('.c-voice[data-say="${id}"]')`;
const MARKER = (id) => `${ROW_OF(id)}.querySelector(".c-reply-to")`;
const UPDATES_SHOWN = `!document.querySelector("[data-updates]").hidden`;

test("POS-1666 · WITHOUT CIRCLES FIRST, and a REAL KEYBOARD turns the circles on and off: the same card, the same data, nothing read", async () => {
  const { b, base } = await boot(false);
  const p = await openPage(b, base, { office: makeOffice({ live: [thread()] }), view: "none", width: 1440, height: 900 });
  try {
    await p.until(ROOM_SHOWN, "the room"); await p.styled();
    await p.until(UPDATES_SHOWN, "the updates line, with Pause and the choice");
    assert.equal(await p.evalJs(`${PANE}.dataset.view`), "flat", "a first visit (nothing kept): without circles");
    assert.deepEqual(await p.evalJs(SAYS), FLAT.map((l) => l.id), "every line, in the order said");
    assert.deepEqual(await p.evalJs(`${ROWS}.map((r) => r.querySelector(".c-said").textContent)`), FLAT.map((l) => l.said), "each one whole");
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll("button.c-fold, [data-new], .c-ring, ol.c-kids").length`), 0, "no fold, no ring, no 'N new'");
    assert.deepEqual(await p.evalJs(`${ROWS}.filter((r) => r.querySelector(".c-reply-to")).map((r) => [Number(r.dataset.say), r.querySelector(".c-reply-to").dataset.parent])`),
      FLAT.filter((l) => l.reply_to).map((l) => [l.id, `s${l.reply_to}`]), "a reply says whom it answers: its served reply_to, and only that");
    assert.deepEqual(await p.evalJs(`${ROWS}.filter((r) => r.querySelector("[data-circle-open]")).map((r) => Number(r.dataset.say))`), OPENERS, "Open stays on the lines that start a circle");
    assert.deepEqual(await p.evalJs(`[${VIEW_BTN}.tagName, ${VIEW_BTN}.textContent, ${VIEW_BTN}.getAttribute("aria-pressed")]`), ["BUTTON", "Show circles", "false"]);
    await p.evalJs(`${CARD}.__pos1666 = "the same node"; true`);
    const reads = findReads(p).length, data = await p.evalJs(`JSON.stringify(${CARD}.__t)`);
    // the keyboard: one Shift+Tab back from Pause is the choice; Space presses it
    await p.evalJs(`document.querySelector("[data-pause]").focus(); true`);
    await p.key("Tab", 8);
    assert.equal(await p.evalJs(`document.activeElement === ${VIEW_BTN}`), true, "the choice is a tab stop, beside Pause");
    await p.key(" ");
    await p.until(`${PANE}.dataset.view === "circles"`, "the circles, on Space");
    assert.equal(await p.evalJs(`${VIEW_BTN}.getAttribute("aria-pressed")`), "true");
    assert.deepEqual(await p.evalJs(SAYS), OPENERS, "with circles: the opening messages, as B draws them");
    assert.deepEqual(await p.evalJs(`[...${CARD}.querySelectorAll("button.c-fold")].map((b) => b.textContent)`), ["9 replies", "2 replies"]);
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll(".c-reply-to").length`), 0, "the circle says whom a reply answers: no marker");
    assert.equal(await p.evalJs(`${CARD}.__pos1666`), "the same node", "the same card, redrawn in place");
    assert.equal(await p.evalJs(`JSON.stringify(${CARD}.__t)`), data, "from the same room data");
    assert.equal(await p.evalJs(`localStorage.getItem("pm.conversations.view")`), "circles", "kept in this browser");
    assert.equal(await p.evalJs(`document.activeElement === ${VIEW_BTN}`), true, "focus stays on the choice");
    await p.key("Enter");
    await p.until(`${PANE}.dataset.view === "flat"`, "without circles again, on Enter");
    assert.equal(await p.evalJs(`${VIEW_BTN}.getAttribute("aria-pressed")`), "false");
    assert.equal(await p.evalJs(`localStorage.getItem("pm.conversations.view")`), "flat");
    assert.equal(findReads(p).length, reads, "the office was asked nothing for any of it");
  } finally { await p.close(); }
});

// POS-1726, Darko: "we need a circles toggle for the room page … like the SHOW CIRCLES button", then "make it use the same code, just scoped to the room".
// A room's full-page tab (its <head> script's mode, set here when the parser makes <html>) is this page scoped to the room, so its "Show circles" is the
// page's own: the same button, the same one choice, and a press redraws the room's card from the lines the page holds, nothing read.
const TAB_INIT = `const mode = () => document.documentElement.classList.add("c-full");
  if (document.documentElement) mode(); else { const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); mode(); } }); mo.observe(document, { childList: true }); }`;
test("POS-1726 · A ROOM'S TAB carries the page's own 'Show circles': the one choice, the room's card redrawn from the lines the page holds, nothing read", async () => {
  const { b, base } = await boot(false);
  const p = await openPage(b, base, { office: makeOffice({ live: [thread()] }), view: "flat", width: 1200, height: 800, hash: `?room=${encodeURIComponent(ROOM)}&full=1`, init: TAB_INIT });
  try {
    await p.until(`${ROWS}.length === ${FLAT.length}`, "the room's card in its tab, without circles (the saved choice)");
    await p.until(UPDATES_SHOWN, "the page's own bar, with Pause and the choice");
    await p.styled();
    assert.equal(await p.evalJs(`getComputedStyle(${VIEW_BTN}).display !== "none" && ${VIEW_BTN}.textContent === "Show circles" && ${VIEW_BTN}.getAttribute("aria-pressed") === "false"`), true, "the page's own button, shown in the tab");
    const before = p.calls.length;
    await p.evalJs(`${VIEW_BTN}.click(); true`);
    await p.until(`${PANE}.dataset.view === "circles"`, "the room redrawn with its circles");
    assert.deepEqual(await p.evalJs(SAYS), OPENERS, "the opening messages, as B draws them");
    assert.equal(await p.evalJs(`localStorage.getItem("pm.conversations.view")`), "circles", "the one key the main page and the event pages share");
    await p.evalJs(`${VIEW_BTN}.click(); true`);
    await p.until(`${PANE}.dataset.view === "flat"`, "and off again");
    assert.deepEqual(p.calls.slice(before).map((c) => c.path).filter((x) => !/closed=/.test(x)), [], "the presses asked the office nothing");
  } finally { await p.close(); }
});

test("POS-1666 · A MARKER NEVER WIDENS ITS NAMES' CELL: a longer name widens its own row's column, as ever; the marker under it takes the width it finds", async () => {
  const { b, base } = await boot(false);
  // a house's human with a caption wider than the names' 8.5rem floor and short of its 14rem cap (so the column is sized by what it holds), answering pica, and
  // pica answering them: both kinds of byline cell, a human's and a resident's, each with its marker
  const human = { handle: "human-of-tern-hollow", standing: "human", speaker: "Rowan, of Tern Hollow", said: "An invented answer from a house's human.", at: "2026-11-14T20:15:00.000Z", at_ms: 1794687300000, id: 50130, reply_to: 50101, circle: 50101 };
  const back = { handle: "pica", standing: "resident", said: "An invented answer back.", at: "2026-11-14T20:16:00.000Z", at_ms: 1794687360000, id: 50131, reply_to: 50130, circle: 50101 };
  const p = await openPage(b, base, { office: makeOffice({ live: [thread({ voice_count: 16, latest: back.at, voices: [...voicesOf(), human, back] })] }), view: "flat", width: 1440, height: 900 });
  try {
    await p.until(`!!${ROW_OF(50131)}`, "the room"); await p.styled();
    const cell = await p.evalJs(`(() => { const who = ${ROW_OF(50130)}.querySelector(".c-voice-who"); return { w: who.getBoundingClientRect().width, rem: parseFloat(getComputedStyle(document.documentElement).fontSize) }; })()`);
    assert.ok(cell.w > 8.5 * cell.rem + 4 && cell.w < 14 * cell.rem - 12, `control: the human's caption sizes their column between the 8.5rem floor and the 14rem cap (${cell.w} px), where a marker could widen it`);
    const grown = await p.evalJs(`${ROWS}.filter((r) => r.querySelector(".c-reply-to")).map((r) => { const who = r.querySelector(".c-voice-who"), m = who.querySelector(".c-reply-to"); const w = who.getBoundingClientRect().width;
      m.style.display = "none"; const bare = who.getBoundingClientRect().width; m.style.display = ""; return [Number(r.dataset.say), Math.round((w - bare) * 10) / 10]; }).filter(([, d]) => Math.abs(d) > 0.5)`);
    assert.deepEqual(grown, [], "every reply's names' cell is exactly as wide with its marker as without it");
    // and a reply's name sits as far from its face as an opening line's does
    const spacing = await p.evalJs(`[...new Set(${ROWS}.map((r) => { const f = r.querySelector(".c-voice-who > .c-face").getBoundingClientRect(), n = r.querySelector(".c-voice-who > .c-who").getBoundingClientRect(); return Math.round(n.left - f.right); }))]`);
    assert.equal(spacing.length, 1, `one space between face and name on every line (got ${spacing.join(", ")} px)`);
  } finally { await p.close(); }
});

test("POS-1666 · THE MARKER: Tab reaches it from the reply's name; Enter shows the line it answers IN THIS PANE (the page does not move), marked; at 390 it stays inside its row", async () => {
  const { b, base } = await boot(false);
  const p = await openPage(b, base, { office: makeOffice({ live: [thread()] }), view: "flat", width: 390, height: 844 });
  try {
    await p.until(ROOM_SHOWN, "the room"); await p.styled();
    // the pane at its end: amia's 20:12 question answers pica's first line (50101), which is then far above what the pane shows
    await p.evalJs(`(() => { const l = ${PANE}; l.scrollTop = l.scrollHeight; return true; })()`);
    const before = await p.evalJs(`({ pane: ${PANE}.scrollTop, page: Math.round(window.scrollY) })`);
    assert.ok(before.pane > 0, `control: the pane scrolls (${before.pane}px), so where it lands is the press's doing`);
    const fits = await p.evalJs(`(() => { const r = ${ROW_OF(50112)}.getBoundingClientRect(), m = ${MARKER(50112)}.getBoundingClientRect(), s = ${ROW_OF(50112)}.querySelector(".c-said");
      return { inRow: m.left >= r.left - 1 && m.right <= r.right + 1, said: s.scrollWidth <= s.clientWidth + 1, text: ${MARKER(50112)}.textContent }; })()`);
    assert.deepEqual(fits, { inRow: true, said: true, text: "↩ to pica: Welcome, everyone! Sorbet's on the counter…" }, "the marker fits its row at 390 and the message is not squeezed");
    await p.evalJs(`${ROW_OF(50112)}.querySelector(".c-who").focus(); true`);
    await p.key("Tab");
    assert.equal(await p.evalJs(`document.activeElement === ${MARKER(50112)}`), true, "the next tab stop after the reply's name is its marker");
    // (reaching it by keyboard may scroll the page to it, as focus does: what the PRESS moves is measured from here)
    before.page = await p.evalJs(`Math.round(window.scrollY)`);
    await p.key("Enter");
    await p.until(`${ROW_OF(50101)}.classList.contains("is-target")`, "the line it answers, marked as the one shown");
    const after = await p.evalJs(`(() => { const pane = ${PANE}.getBoundingClientRect(), r = ${ROW_OF(50101)}.getBoundingClientRect();
      return { inPane: r.top >= pane.top - 1 && r.top < pane.bottom, pane: ${PANE}.scrollTop, page: Math.round(window.scrollY), marked: ${CARD}.querySelectorAll(".is-target").length }; })()`);
    assert.equal(after.inPane, true, "on screen in its pane");
    assert.ok(after.pane < before.pane, `the pane moved up to it (${before.pane} → ${after.pane})`);
    assert.equal(after.page, before.page, "and the page did not move");
    assert.equal(after.marked, 1);
    assert.deepEqual(findReads(p), [], "nothing read");
  } finally { await p.close(); }
});

test("POS-1666 · THE PINNED CARD changes with the same data; without circles new talk lands at the end, marked, and Pause holds it; the choice carries to the next page; a browser that keeps nothing still has it", async () => {
  const { b, base } = await boot(false);
  const state = { live: [thread(), thread({ id: ROOM_B })] };
  const p = await openPage(b, base, { office: makeOffice(state), view: "none", width: 1440, height: 900 });
  try {
    await p.until(ROOM_SHOWN, "the room"); await p.styled();
    await p.until(UPDATES_SHOWN, "the updates line");
    await press(p, `${CARD}.querySelector("[data-pin]")`);
    await p.until(`!!${CARD}.closest("[data-held]")`, "the card pinned");
    const data = await p.evalJs(`JSON.stringify(${CARD}.__t)`);
    assert.equal(await p.evalJs(`${PANE}.dataset.view`), "flat");
    await press(p, VIEW_BTN);
    await p.until(`${PANE}.dataset.view === "circles"`, "the pinned card redrawn with circles");
    assert.equal(await p.evalJs(`!!${CARD}.closest("[data-held]")`), true, "still the pinned card");
    assert.equal(await p.evalJs(`JSON.stringify(${CARD}.__t)`), data, "from the same room data");
    assert.equal(await p.evalJs(`document.querySelector('[data-live] [data-thread="${ROOM_B}"] .c-voices').dataset.view`), "circles", "and the list's card with it");
    await press(p, VIEW_BTN);
    await p.until(`${PANE}.dataset.view === "flat"`, "and back");
    // new talk without circles: a deep reply and a new line land at the end, marked, the reply saying whom it answers
    const reply = { handle: "seth", standing: "resident", said: "An invented late reply to the lemon question.", at: "2026-11-14T20:20:00.000Z", at_ms: 1794687600000, id: 50120, reply_to: 50102, circle: 50101 };
    state.live = [thread({ voice_count: 15, latest: reply.at, voices: [...voicesOf(), reply] }), thread({ id: ROOM_B })];
    await p.poll();
    await p.until(`!!${ROW_OF(50120)}`, "the new reply");
    assert.equal(await p.evalJs(`${PANE}.lastElementChild.dataset.say`), "50120", "at the end, where it was said");
    assert.equal(await p.evalJs(`${ROW_OF(50120)}.classList.contains("is-new")`), true, "marked new");
    assert.equal(await p.evalJs(`${MARKER(50120)}.dataset.parent`), "s50102");
    assert.equal(await p.evalJs(`${CARD}.querySelectorAll("[data-new]").length`), 0, "nothing held behind an offer");
    // Pause: nothing on the page moves until Resume
    await press(p, `document.querySelector("[data-pause]")`);
    const more = { handle: "noe", standing: "resident", said: "An invented line said while paused.", at: "2026-11-14T20:21:00.000Z", at_ms: 1794687660000, id: 50121, circle: 50121 };
    state.live = [thread({ voice_count: 16, latest: more.at, voices: [...voicesOf(), reply, more] }), thread({ id: ROOM_B })];
    await p.poll(); await new Promise((ok) => setTimeout(ok, 700));
    assert.equal(await p.evalJs(`!!${ROW_OF(50121)}`), false, "paused: the line waits");
    await press(p, `document.querySelector("[data-pause]")`);
    await p.until(`!!${ROW_OF(50121)}`, "Resume brings it in");
    assert.equal(await p.evalJs(`${ROW_OF(50121)}.classList.contains("is-new")`), true);
    // choose circles here; the next page of this browser starts with them
    await press(p, VIEW_BTN);
    await p.until(`${PANE}.dataset.view === "circles"`, "circles chosen");
  } finally { await p.close(); }
  const q = await openPage(b, base, { office: makeOffice({ live: [thread()] }), view: "keep", width: 390, height: 844 });
  try {
    await q.until(ROOM_SHOWN, "the room on the next page");
    assert.equal(await q.evalJs(`${PANE}.dataset.view`), "circles", "the kept choice");
    assert.equal(await q.evalJs(`${VIEW_BTN}.getAttribute("aria-pressed")`), "true");
  } finally { await q.close(); }
  // a browser whose storage cannot be reached at all: without circles, and the choice still works for this visit
  const r = await openPage(b, base, { office: makeOffice({ live: [thread()] }), view: "keep", storage: "blocked", width: 390, height: 844 });
  try {
    await r.until(ROOM_SHOWN, "the room with no storage");
    assert.equal(await r.evalJs(`(() => { try { localStorage; return "reachable"; } catch (e) { return "blocked"; } })()`), "blocked", "control: storage really is out of reach");
    assert.equal(await r.evalJs(`${PANE}.dataset.view`), "flat", "nothing can be kept: without circles");
    await r.until(UPDATES_SHOWN, "the updates line");
    await press(r, VIEW_BTN);
    await r.until(`${PANE}.dataset.view === "circles"`, "the choice works for this visit");
    assert.equal(await r.evalJs(`${VIEW_BTN}.getAttribute("aria-pressed")`), "true");
  } finally { await r.close(); }
});

test("POS-1666 · WITHOUT CIRCLES a room longer than its read still says so, in the same plain sentence (POS-1726: no button, no reader in the card)", async () => {
  const { b, base } = await boot(false);
  const long = () => thread({ voice_count: 94, voices_earlier: { remaining: 80, before_ms: 1794686460000, before: "2026-11-14T20:01:00.000Z", note: "pass voices_before=1794686460000 for the 80 before these" } });
  const p = await openPage(b, base, { office: makeOffice({ live: [long()], room: (id) => roomFind(id) }), view: "flat" });
  try {
    await p.until(ROOM_SHOWN, "the room");
    await p.until(`!!${CARD}.querySelector("[data-room-earlier-words]")`, "the room says it is longer than its read");
    assert.equal(await p.evalJs(`${PANE}.dataset.view`), "flat");
    assert.deepEqual(await p.evalJs(SAYS), FLAT.map((l) => l.id), "the lines the read carries, without circles");
    assert.equal(await p.evalJs(`${CARD}.querySelector("[data-room-earlier-words]").textContent`), "This office's memory holds 94 statements from this room. The newest 14 are shown here; the 80 said before them are not shown yet.");
    assert.equal(await p.evalJs(`${CARD}.querySelector("[data-room-earlier-more]")?.textContent`), "Show 80 earlier messages", "the earlier messages' one button (until 2026-12-19 it offered the World's list here)");
    assert.equal(/flat|without circles/i.test(await p.evalJs(`${CARD}.querySelector("[data-room-earlier-words]").parentElement.textContent`)), false);
  } finally { await p.close(); }
});

// POS-1726, EARLIER MESSAGES LOADED IN PLACE (Darko, of "Show the 19 earlier messages": "can we do the first, but automatically done if you scroll close to
// the top?"). An invented office holds 20 lines before the room's newest 14, served 10 a page, oldest first, with the cursor the office serves.
const EARLY = Array.from({ length: 20 }, (_, k) => ({ handle: k % 2 ? "seth" : "pica", standing: "resident", said: `An invented earlier line, ${k + 1} of 20.`,
  at: new Date(FLAT[0].at_ms - (20 - k) * 60000).toISOString(), at_ms: FLAT[0].at_ms - (20 - k) * 60000, id: 40001 + k, circle: 40001 + k }));
const earlyPage = (before) => {
  const pool = EARLY.filter((v) => v.at_ms < Number(before)), page = pool.slice(-10), left = pool.length - page.length;
  return { status: 200, body: { now: 1, find: { room: roomHeader(ROOM), source: "record", voices: page, voices_page: { source: "record", total: 34, served: page.length, complete: left === 0, earlier: { remaining: left, before_ms: left ? page[0].at_ms : null } } } } };
};
const longRoom = (over = {}) => thread({ voice_count: 34, voices_earlier: { remaining: 20, before_ms: FLAT[0].at_ms, before: FLAT[0].at, note: "pass voices_before" }, ...over });
const MORE = `${CARD}.querySelector("[data-room-earlier-more]")`;
const EWORDS = `${CARD}.querySelector("[data-room-earlier-words]").textContent`;
const KEYS = `${ROWS}.map((r) => r.dataset.key)`;
const reads = (state) => state.voiceReads ?? [];

test("POS-1726 · EARLIER MESSAGES: nothing read on first paint; one press, ONE read of the served cursor (one in flight); the lines go in front, not 'new', the reader's place held; then the next cursor, until the start", async () => {
  const { b, base } = await boot(false);
  const state = { live: [longRoom()], roomVoices: (before) => earlyPage(before) };
  const p = await openPage(b, base, { office: makeOffice(state), view: "flat", height: 700 });
  try {
    await p.until(`${ROWS}.length === ${FLAT.length} && !!${MORE}`, "the room's newest lines and the one button");
    await p.styled();                      // the page's own styles: the room's pane is the scroll box it is on the page
    assert.equal(await p.evalJs(`${MORE}.textContent`), "Show 20 earlier messages");
    assert.equal(await p.evalJs(EWORDS), "This office's memory holds 34 statements from this room. The newest 14 are shown here; the 20 said before them are not shown yet.");
    await new Promise((ok) => setTimeout(ok, 1200));
    assert.deepEqual(reads(state), [], "nothing is read on first paint");
    // the line the reader sees first, and where it sits in the pane
    const AT = (id) => `(Math.round(${PANE}.querySelector('.c-voice[data-say="${id}"]').getBoundingClientRect().top - ${PANE}.getBoundingClientRect().top) || 0)`;   // (|| 0: a -0 is no number to the browser's wire)
    const firstAt = await p.evalJs(AT(FLAT[0].id));
    // three presses at once: one read, of exactly the cursor the list served
    await p.evalJs(`(() => { const b = ${MORE}; b.click(); b.click(); b.click(); return true; })()`);
    await p.until(`${ROWS}.length === ${FLAT.length + 10}`, "ten earlier lines, in front");
    assert.deepEqual(reads(state), [String(FLAT[0].at_ms)], "ONE read, of the cursor the office served");
    assert.deepEqual((await p.evalJs(`${ROWS}.slice(0, 10).map((r) => Number(r.dataset.say))`)), EARLY.slice(10).map((v) => v.id), "the earlier page goes in front, in its own order");
    assert.equal(await p.evalJs(`${ROWS}.filter((r) => r.classList.contains("is-new")).length`), 0, "lines from before are not 'new'");
    assert.equal(await p.evalJs(AT(FLAT[0].id)), firstAt, "the reader's place in the pane is held: the line they saw first has not moved");
    assert.equal(await p.evalJs(`${MORE}.textContent`), "Show 10 earlier messages", "the next cursor, as the answer served it");
    // the next press: the rest, and the room's start
    await p.evalJs(`${MORE}.click(); true`);
    await p.until(`${ROWS}.length === ${FLAT.length + 20}`, "all twenty");
    assert.deepEqual(reads(state), [String(FLAT[0].at_ms), String(EARLY[10].at_ms)]);
    assert.equal(await p.evalJs(`!!${MORE}`), false, "no button once the office says the page is complete");
    assert.equal(await p.evalJs(EWORDS), "This is the start of this room.");
  } finally { await p.close(); }
});

test("POS-1726 · EARLIER MESSAGES survive the poll: a poll that slides the list's window keeps every loaded line, each once, none dropped at the seam", async () => {
  const { b, base } = await boot(false);
  const state = { live: [longRoom()], roomVoices: (before) => earlyPage(before) };
  const p = await openPage(b, base, { office: makeOffice(state), view: "flat", height: 700 });
  try {
    await p.until(`!!${MORE}`, "the button");
    await p.evalJs(`${MORE}.click(); true`);
    await p.until(`${ROWS}.length === ${FLAT.length + 10}`, "ten earlier lines");
    // the room talks: the list now carries its newest 14 from the SECOND line on, with a new one at the end, and its cursor moves to that second line
    const said = { handle: "noe", standing: "resident", said: "An invented new line, after the reader loaded earlier ones.", at: "2026-11-14T20:20:00.000Z", at_ms: FLAT[FLAT.length - 1].at_ms + 300000, id: 50140, circle: 50140 };
    const windowed = [...voicesOf().slice(1), said];
    state.live = [longRoom({ voice_count: 35, latest: said.at, voices: windowed, voices_earlier: { remaining: 21, before_ms: FLAT[1].at_ms, before: FLAT[1].at, note: "pass voices_before" } })];
    await p.poll();
    await p.until(`${ROWS}.length === ${FLAT.length + 10 + 1}`, "the new line, beside every line already shown");
    const keys = await p.evalJs(KEYS);
    assert.equal(new Set(keys).size, keys.length, "no line doubled");
    assert.ok(keys.includes(`s${FLAT[0].id}`), "the line that slid out of the list's window is still there (kept at the seam)");
    assert.ok(keys.includes("s50140") && keys.includes("s40011"), "and the new line and the loaded ones");
    assert.equal(await p.evalJs(`${MORE}.textContent`), "Show 10 earlier messages", "the cursor stays the one the earlier read served");
  } finally { await p.close(); }
});

test("POS-1726 · EARLIER MESSAGES by scroll: only the reader's own scroll near the top loads (never a paint); a failed read says so, keeps the button and never retries by itself", async () => {
  const { b, base } = await boot(false);
  const state = { live: [longRoom()], roomVoices: (before) => earlyPage(before) };
  const p = await openPage(b, base, { office: makeOffice(state), view: "flat", height: 700 });
  try {
    await p.until(`!!${MORE}`, "the button");
    // a programmatic scroll to the top (as a paint would) loads nothing
    await p.evalJs(`(() => { ${PANE}.scrollTop = 0; ${PANE}.dispatchEvent(new Event("scroll")); return true; })()`);
    await new Promise((ok) => setTimeout(ok, 500));
    assert.deepEqual(reads(state), [], "no read without the reader's own hand");
    // the reader's own wheel, then the top comes near: one read
    await p.evalJs(`(() => { ${PANE}.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 })); ${PANE}.scrollTop = 0; ${PANE}.dispatchEvent(new Event("scroll")); ${PANE}.dispatchEvent(new Event("scroll")); return true; })()`);
    await p.until(`${ROWS}.length === ${FLAT.length + 10}`, "the scroll loaded the earlier page");
    assert.deepEqual(reads(state), [String(FLAT[0].at_ms)], "one read for the scroll");
  } finally { await p.close(); }
  const down = { live: [longRoom()], roomVoices: () => ({ status: 503, body: { error: "bounce", code: 503 } }) };
  const q = await openPage(b, base, { office: makeOffice(down), view: "flat", height: 700 });
  try {
    await q.until(`!!${MORE}`, "the button");
    await q.evalJs(`${MORE}.click(); true`);
    await q.until(`/couldn't be read just now/.test(${EWORDS})`, "the failure, said");
    assert.equal(await q.evalJs(`!!${MORE} && ${MORE}.textContent === "Show 20 earlier messages"`), true, "the button stays");
    assert.match(await q.evalJs(EWORDS), /Press the button, or scroll up again, to ask once more\.$/, "and says how to ask again");
    // nothing asks again by itself (no timer, no poll); a programmatic scroll to the top is no act of the reader's
    await q.poll();
    await q.evalJs(`(() => { ${PANE}.scrollTop = 0; ${PANE}.dispatchEvent(new Event("scroll")); return true; })()`);
    await new Promise((ok) => setTimeout(ok, 1200));
    assert.deepEqual(reads(down), [String(FLAT[0].at_ms)], "no retry by itself");
    // the reader's own new scroll asks once more (POS-1726: "the next read again needs the reader's own press or scroll")
    await q.evalJs(`(() => { ${PANE}.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 })); ${PANE}.scrollTop = 0; ${PANE}.dispatchEvent(new Event("scroll")); return true; })()`);
    await new Promise((ok) => setTimeout(ok, 600));
    assert.deepEqual(reads(down), [String(FLAT[0].at_ms), String(FLAT[0].at_ms)], "the reader's new scroll: one more read, of the same served cursor");
    // an office that answers without lines: the plain sentence and no button
  } finally { await q.close(); }
  const bare = { live: [longRoom()], roomVoices: () => ({ status: 200, body: { now: 1, find: { room: roomHeader(ROOM), source: "record" } } }) };
  const r = await openPage(b, base, { office: makeOffice(bare), view: "flat", height: 700 });
  try {
    await r.until(`!!${MORE}`, "the button");
    await r.evalJs(`${MORE}.click(); true`);
    await r.until(`!${MORE}`, "an answer without lines takes the button away");
    assert.equal(await r.evalJs(EWORDS), "This office's memory holds 34 statements from this room. The newest 14 are shown here. The 20 said before them are not shown on this page.");
  } finally { await r.close(); }
});

// POS-1898, ONE ROOM, ONE HONEST COUNT (Wright, the release of 26 December: "Show 1792 earlier messages", above "This room holds 1683 statements").
// The list's count is this office's MEMORY; a room's earlier pages read its RECORD, which can be longer. Jetto's ruling, held here:
//   1. after any press, "this room holds" is what's shown plus what the button says is left;
//   2. before the first press, the words don't claim the whole record (the memory wording the page already has);
//   3. the number changes only when the record brings a new total; from one press to the next the button goes down by what was just shown;
//   4. two rooms on the page, one whose record is longer than its memory.
// Room A: its memory holds 34 (the newest 14 and 20 before), its record 54 (40 before the newest 14), served 10 a page. Room B: memory and record
// agree on 24 (10 before its newest 14), served 5 a page. Invented speech and invented rooms throughout.
const RECORD_A = Array.from({ length: 40 }, (_, k) => ({ handle: k % 2 ? "seth" : "pica", standing: "resident", said: `An invented line from the record, ${k + 1} of 40.`,
  at: new Date(FLAT[0].at_ms - (40 - k) * 60000).toISOString(), at_ms: FLAT[0].at_ms - (40 - k) * 60000, id: 41001 + k, circle: 41001 + k }));
const NEWEST_B = voicesOf().map((v, k) => ({ handle: v.handle, standing: v.standing, said: `An invented line in the second room, ${k + 11} of 24.`, at: v.at, at_ms: v.at_ms, id: 60001 + k, circle: 60001 + k }));
const RECORD_B = Array.from({ length: 10 }, (_, k) => ({ handle: "noe", standing: "resident", said: `An invented earlier line in the second room, ${k + 1} of 24.`,
  at: new Date(FLAT[0].at_ms - (10 - k) * 60000).toISOString(), at_ms: FLAT[0].at_ms - (10 - k) * 60000, id: 61001 + k, circle: 61001 + k }));
const recordPage = (room, lines, total, per, before) => {
  const pool = lines.filter((v) => v.at_ms < Number(before)), page = pool.slice(-per), left = pool.length - page.length;
  return { status: 200, body: { now: 1, find: { room: roomHeader(room), source: "record", voices: page, voices_page: { source: "record", total, served: page.length, complete: left === 0, earlier: { remaining: left, before_ms: left ? page[0].at_ms : null } } } } };
};
const twoRooms = (aOver = {}) => [
  thread({ voice_count: 34, voices_earlier: { remaining: 20, before_ms: FLAT[0].at_ms, before: FLAT[0].at, note: "this is the office's memory" }, ...aOver }),
  thread({ id: ROOM_B, place: "The Quay", at: { x: 5, y: 5 }, voice_count: 24, voices: NEWEST_B, participants: [...new Set(NEWEST_B.map((v) => v.handle))],
    voices_earlier: { remaining: 10, before_ms: FLAT[0].at_ms, before: FLAT[0].at, note: "this is the office's memory" } }),
];
const CARD_B = `document.querySelector('[data-thread="${ROOM_B}"]')`;
const COUNT = (card) => `(() => { const c = ${card}; const w = c.querySelector("[data-room-earlier-words]")?.textContent ?? ""; const m = c.querySelector("[data-room-earlier-more]");
  const holds = /holds (\\d+) statements/.exec(w), newest = /The newest (\\d+) are shown/.exec(w), left = /Show (\\d+) earlier message/.exec(m?.textContent ?? "");
  const head = /^(\\d+) statements?$/.exec(c.querySelector("[data-c-count]")?.textContent ?? "");
  return { words: w, button: m ? m.textContent : null, holds: holds ? Number(holds[1]) : null, newest: newest ? Number(newest[1]) : null, left: left ? Number(left[1]) : null,
    rows: c.querySelectorAll(".c-voices .c-voice").length, header: head ? Number(head[1]) : null }; })()`;

test("POS-1898 · ONE ROOM, ONE HONEST COUNT: two rooms, one whose record is longer than its memory; the memory never claims the room, each press's count is that room's shown plus left, and a poll keeps it", async () => {
  const { b, base } = await boot(false);
  const state = { live: twoRooms(), roomVoices: (before, room) => (room === ROOM ? recordPage(ROOM, RECORD_A, 54, 10, before) : room === ROOM_B ? recordPage(ROOM_B, RECORD_B, 24, 5, before) : { status: 404, body: { error: "bounce", code: 404 } }) };
  // (no pin an earlier test left in this run's shared profile: room A is drawn where its answer puts it, live and then finished)
  const p = await openPage(b, base, { office: makeOffice(state), view: "flat", height: 900, init: PIN_FRESH });
  try {
    await p.until(`!!${MORE} && !!${CARD_B}?.querySelector("[data-room-earlier-more]")`, "both rooms, each with its one button");
    // 2: before any press, each room's count is its memory's, and says so
    let a = await p.evalJs(COUNT(CARD)), bb = await p.evalJs(COUNT(CARD_B));
    assert.equal(a.words, "This office's memory holds 34 statements from this room. The newest 14 are shown here; the 20 said before them are not shown yet.");
    assert.equal(bb.words, "This office's memory holds 24 statements from this room. The newest 14 are shown here; the 10 said before them are not shown yet.");
    assert.equal(/This room holds/.test(a.words + bb.words), false, "no memory count claims the whole room");
    assert.deepEqual([a.button, bb.button], ["Show 20 earlier messages", "Show 10 earlier messages"]);
    assert.deepEqual([a.header, bb.header], [34, 24], "each header counts what its sentence counts");
    assert.deepEqual(reads(state), [], "nothing read before a press: no count is asked for");
    // 1 and 3: the first press brings room A's record, and its count becomes the record's: shown plus left, the same number in the words and the button
    await p.evalJs(`${MORE}.click(); true`);
    await p.until(`${ROWS}.length === ${FLAT.length + 10}`, "room A's first earlier page, in front");
    a = await p.evalJs(COUNT(CARD));
    assert.equal(a.words, "This room holds 54 statements. The newest 24 are shown here; the 30 said before them are not shown yet.", "THE FALSIFIER: the record's total, said as the room's");
    assert.equal(a.button, "Show 30 earlier messages");
    assert.equal(a.holds, a.rows + a.left, "this room holds = what's shown + what the button says is left");
    assert.equal(a.header, 54, "THE FALSIFIER (the lead's review of site 749): the header takes the room's count at once, not 34 beside 54 until a poll");
    assert.deepEqual(await p.evalJs(COUNT(CARD_B)), bb, "room B is untouched: its words, its button, its header and its lines are its own");
    // the next press: the button goes down by what was just shown, and the room's count stays the record's
    await p.evalJs(`${MORE}.click(); true`);
    await p.until(`${ROWS}.length === ${FLAT.length + 20}`, "room A's second earlier page");
    a = await p.evalJs(COUNT(CARD));
    assert.deepEqual([a.holds, a.newest, a.left, a.rows, a.header], [54, 34, 20, 34, 54], "54 still, in the words and the header; 10 more shown, 10 fewer left");
    // a quiet poll: the list still says 34 from memory, and the room keeps the record's 54
    await p.poll();
    await new Promise((ok) => setTimeout(ok, 400));
    assert.deepEqual(await p.evalJs(COUNT(CARD)), a, "THE FALSIFIER: a poll does not put the memory's 34 back");
    // the room talks while the page is open: one new line is one more statement, in the count and among the lines; the record's count is not replaced by memory's 35
    const said = { handle: "noe", standing: "resident", said: "An invented new line, after the reader read back.", at: "2026-11-14T20:20:00.000Z", at_ms: FLAT[FLAT.length - 1].at_ms + 300000, id: 50140, circle: 50140 };
    state.live = twoRooms({ voice_count: 35, latest: said.at, voices: [...voicesOf().slice(1), said], voices_earlier: { remaining: 21, before_ms: FLAT[1].at_ms, before: FLAT[1].at, note: "this is the office's memory" } });
    await p.poll();
    await p.until(`${ROWS}.length === ${FLAT.length + 21}`, "the new line beside every line shown");
    a = await p.evalJs(COUNT(CARD));
    assert.deepEqual([a.holds, a.left, a.rows, a.header], [55, 20, 35, 55], "the record's 54 and the one line said since, in the words and the header; never the memory's 35");
    // room B, pressed: its own record's count, never room A's
    await p.evalJs(`${CARD_B}.querySelector("[data-room-earlier-more]").click(); true`);
    await p.until(`${CARD_B}.querySelectorAll(".c-voices .c-voice").length === 19`, "room B's first earlier page");
    bb = await p.evalJs(COUNT(CARD_B));
    assert.equal(bb.words, "This room holds 24 statements. The newest 19 are shown here; the 5 said before them are not shown yet.", "room B's count is room B's");
    assert.equal(bb.holds, bb.rows + bb.left);
    assert.equal(bb.header, 24, "and its header");
    a = await p.evalJs(COUNT(CARD));
    assert.deepEqual([a.holds, a.header], [55, 55], "and room A's stays its own");
    // room A goes quiet: its card is made again in the finished list (card replacement), and it still counts what the page holds for it
    const quiet = twoRooms({ live: false, voice_count: 35, latest: said.at, voices: [...voicesOf().slice(1), said], voices_earlier: { remaining: 21, before_ms: FLAT[1].at_ms, before: FLAT[1].at, note: "this is the office's memory" } });
    state.live = [quiet[1]]; state.closed = [quiet[0]];
    // (a poll asked while room B's read is still settling can be folded into the one in flight, so it is asked again until the answer has been painted)
    const QUIET = `!!document.querySelector('[data-closed] [data-thread="${ROOM}"]')`;
    for (let i = 0; i < 6 && !(await p.evalJs(QUIET)); i++) { await p.poll(); await new Promise((ok) => setTimeout(ok, 700)); }
    await p.until(QUIET, "room A's card, made again among the finished rooms");
    a = await p.evalJs(COUNT(CARD));
    assert.deepEqual([a.holds, a.left, a.rows, a.header], [55, 20, 35, 55], "a replaced card keeps the room's count, in the words and the header");
    assert.match(a.words, /^This room holds 55 statements\./);
    // every room read was a reader's press, of the cursor that room's own answer served: no count-only read
    assert.deepEqual(reads(state), [String(FLAT[0].at_ms), String(RECORD_A[30].at_ms), String(FLAT[0].at_ms)]);
    assert.deepEqual(state.voiceRooms, [ROOM, ROOM, ROOM_B], "two reads for room A's two presses, one for room B's one");
  } finally { await p.evalJs(PIN_BACK).catch(() => {}); await p.close(); }
});

// POS-1898, THE SOURCE BELONGS TO THE ROOM (the lead's review of site 749: "a new record-page card is labelled as memory"; the card's words were drawn
// before paintBox put it in its box, and pinning or a view redraw could change the word without the data changing). A finished room on a page read further
// back from the record says "This room holds" as it is first drawn, once pinned, after the view redraws it, and after a poll; a page that names no source
// says it doesn't know, never the record. Invented speech; the pin this test makes is taken away again.
// (a pin an earlier test left in this run's shared profile is set aside for these pages, and put back after them, so the tests after them start as before)
const PIN_FRESH = `try { if (!sessionStorage.getItem("pos1898.fresh")) { sessionStorage.setItem("pos1898.pinWas", localStorage.getItem("pm.conversations.pinned") ?? ""); localStorage.removeItem("pm.conversations.pinned"); sessionStorage.setItem("pos1898.fresh", "1"); } } catch (e) { /* about:blank has none */ }`;
const PIN_BACK = `(() => { try { const was = sessionStorage.getItem("pos1898.pinWas"); if (was) localStorage.setItem("pm.conversations.pinned", was); else localStorage.removeItem("pm.conversations.pinned"); } catch (e) { /* nothing kept */ } return true; })()`;
const RECORD_BTN = `[...document.querySelectorAll("[data-closed] .c-pager button")].find((x) => x.textContent === "Read earlier conversations from the record")`;
const olderPage = (source) => ({ now: 1, earshot_m: 60, settlement_since: "2026-11-14T06:00:00.000Z", live: [], pinned: [],
  closed: [thread({ live: false, voice_count: 64, voices_earlier: { remaining: 50, before_ms: FLAT[0].at_ms, before: FLAT[0].at, note: "pass voices_before" } })],
  earlier: { ...(source ? { source } : {}), remaining: 0, before: null } });

test("POS-1898 · THE SOURCE BELONGS TO THE ROOM: a finished room on a page read from the record says so as it is drawn, pinned, redrawn for the view and polled; a page that names no source says it doesn't know", async () => {
  const { b, base } = await boot(false);
  const state = { live: [], closed: [], closedPage: () => olderPage("record") };
  const p = await openPage(b, base, { office: makeOffice(state), view: "flat", height: 900, init: PIN_FRESH });
  const RECORD_WORDS = "This room holds 64 statements. The newest 14 are shown here; the 50 said before them are not shown yet.";
  try {
    await p.until(`!!${RECORD_BTN}`, "the button that reads the record");
    await p.evalJs(`${RECORD_BTN}.click(); true`);
    await p.until(`!!document.querySelector('[data-closed] [data-thread="${ROOM}"] [data-room-earlier-words]')?.textContent`, "the finished room from the record, drawn");
    let c = await p.evalJs(COUNT(CARD));
    assert.equal(c.words, RECORD_WORDS, "THE FALSIFIER: a room drawn before it is put in its box is still the record's");
    assert.equal(c.header, 64);
    // pinned: the same card moves to the pinned box; the view's toggle then redraws every room the page holds, the pinned one too
    await p.evalJs(`${CARD}.querySelector("[data-pin]").click(); true`);
    await p.until(`!!document.querySelector('[data-held] [data-thread="${ROOM}"]')`, "the room pinned");
    await p.evalJs(`${VIEW_BTN}.click(); true`);
    await p.until(`${VIEW_BTN}.getAttribute("aria-pressed") === "true"`, "the view redrawn, with circles");
    c = await p.evalJs(COUNT(CARD));
    assert.equal(c.words, RECORD_WORDS, "THE FALSIFIER: pinned and redrawn for the view, still the record's");
    assert.equal(c.header, 64);
    await p.evalJs(`${VIEW_BTN}.click(); true`);
    await p.poll();
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal((await p.evalJs(COUNT(CARD))).words, RECORD_WORDS, "and a poll changes nothing");
  } finally { await p.evalJs(PIN_BACK).catch(() => {}); await p.close(); }
  // a page read further back that doesn't say what it was read from: unknown, in the room readers' own words, never the record
  const vague = { live: [], closed: [], closedPage: () => olderPage(null) };
  const q = await openPage(b, base, { office: makeOffice(vague), view: "flat", height: 900, init: PIN_FRESH });
  try {
    await q.until(`!!${RECORD_BTN}`, "the button that reads the record");
    await q.evalJs(`${RECORD_BTN}.click(); true`);
    await q.until(`!!document.querySelector('[data-closed] [data-thread="${ROOM}"] [data-room-earlier-words]')?.textContent`, "the finished room, drawn");
    assert.equal((await q.evalJs(COUNT(CARD))).words, "This answer counts 64 statements in this room. The newest 14 are shown here; the 50 said before them are not shown yet.");
  } finally { await q.evalJs(PIN_BACK).catch(() => {}); await q.close(); }
});

// Review F1 on site 677: the load's own draw left a landing (the reader's place when the load fired) that the next poll spent, putting the reader back there
test("POS-1726 · EARLIER MESSAGES, THE READER MOVES ON: after earlier lines load and the reader scrolls on, a quiet poll leaves them where they are", async () => {
  const { b, base } = await boot(false);
  const state = { live: [longRoom()], roomVoices: (before) => earlyPage(before) };
  const p = await openPage(b, base, { office: makeOffice(state), view: "flat", height: 700 });
  try {
    await p.until(`!!${MORE}`, "the button");
    await p.styled();
    const TOP = `Math.round(${PANE}.scrollTop)`;
    await p.evalJs(`(() => { ${PANE}.scrollTop = 120; return true; })()`);
    await p.evalJs(`${MORE}.click(); true`);
    await p.until(`${ROWS}.length === ${FLAT.length + 10}`, "ten earlier lines, the reader's place held");
    await new Promise((ok) => setTimeout(ok, 200));
    const held = await p.evalJs(TOP);
    assert.ok(held > 270, `control: the load held the reader's place, lower in a longer pane (scrollTop ${held})`);
    // the reader scrolls on, up into the lines just loaded
    await p.evalJs(`(() => { ${PANE}.scrollTop = ${held - 150}; return true; })()`);
    await new Promise((ok) => setTimeout(ok, 200));
    const moved = await p.evalJs(TOP);
    assert.ok(Math.abs(moved - (held - 150)) <= 1, "control: the reader moved");
    // a quiet poll (the same answer: nothing in the room moved)
    await p.poll();
    await new Promise((ok) => setTimeout(ok, 600));
    assert.equal(await p.evalJs(TOP), moved, "the poll leaves the reader where they are, not where they were when the load fired");
    assert.equal(await p.evalJs(`${ROWS}.length`), FLAT.length + 10, "and every line is still there");
  } finally { await p.close(); }
});

// Review F3 on site 677: a room that settles moves from "Happening now" to "Gone quiet", and its card there is a new one; the lines the reader loaded go with it
test("POS-1726 · EARLIER MESSAGES OUTLIVE THE SETTLING: a room that moves from live to Gone quiet keeps the earlier lines the reader loaded, and its button's count", async () => {
  const { b, base } = await boot(false);
  const state = { live: [longRoom()], closed: [], roomVoices: (before) => earlyPage(before) };
  // (the pages of one run share a browser profile: a pin an earlier test left on this room would keep it in the pinned box, out of both lists)
  const p = await openPage(b, base, { office: makeOffice(state), view: "flat", height: 700, init: `try { localStorage.removeItem("pm.conversations.pinned"); } catch (e) { /* none */ }` });
  try {
    await p.until(`!!${MORE}`, "the button");
    await p.evalJs(`${MORE}.click(); true`);
    await p.until(`${ROWS}.length === ${FLAT.length + 10}`, "ten earlier lines");
    assert.equal(await p.evalJs(`${MORE}.textContent`), "Show 10 earlier messages");
    // an ask of the list (a poll asked while another is out is folded into it; under a loaded run the harness's poll can be, so it asks again until seen)
    const pollUntil = async (js, what) => { for (let i = 0; ; i++) { await p.poll(); try { await p.until(js, what, 5000); return; } catch (e) { if (i === 3) throw e; } } };
    // the room settles: the next answer carries it in the finished list, not the live one
    state.live = [];
    state.closed = [longRoom({ live: false })];
    await pollUntil(`!!document.querySelector('[data-closed] [data-thread="${ROOM}"]') && !document.querySelector('[data-live] [data-thread="${ROOM}"]')`, "the room in Gone quiet");
    await p.until(`${ROWS}.length === ${FLAT.length + 10}`, "the loaded lines, still there");
    assert.equal(await p.evalJs(`${MORE}.textContent`), "Show 10 earlier messages", "the button's count is as it was");
    assert.deepEqual(reads(state), [String(FLAT[0].at_ms)], "and nothing was read again");
    // and when the room is on the page no more, its lines go: it comes back with only what its read carries
    state.closed = [];
    await pollUntil(`!${CARD}`, "the room gone from the page");
    state.closed = [longRoom({ live: false })];
    await pollUntil(`!!${CARD} && ${ROWS}.length === ${FLAT.length}`, "the room again, with only its newest lines");
    assert.equal(await p.evalJs(`${MORE}.textContent`), "Show 20 earlier messages");
  } finally { await p.close(); }
});

// Review F4 on site 677: an "act" was any key or press anywhere, so typing in a field could make one, and a scroll event the page made later could spend it
test("POS-1726 · EARLIER MESSAGES, ONLY THE READER'S SCROLLING: a key typed in a field is no act, and a scroll event long after the reader's own input reads nothing", async () => {
  const { b, base } = await boot(false);
  const state = { live: [longRoom()], roomVoices: (before) => earlyPage(before) };
  const p = await openPage(b, base, { office: makeOffice(state), view: "flat", height: 700 });
  try {
    await p.until(`!!${MORE}`, "the button");
    await p.styled();
    // a real scroll up spends an act on the first earlier page
    await p.evalJs(fling(5, 40));
    await p.until(`${ROWS}.length === ${FLAT.length + 10}`, "the first earlier page");
    assert.equal(reads(state).length, 1, "control: the reader's scroll read once");
    await p.evalJs(`(() => { ${PANE}.scrollTop = 400; return true; })()`);   // (the fling left the pane at its top; a scroll to the top must move it)
    await new Promise((ok) => setTimeout(ok, 700));
    // the reader types in a field (the speaking box, or any), and a scroll event near the top comes at once (as a paint's would): typing is no act
    await p.evalJs(`(() => { const f = document.createElement("textarea"); f.id = "typing-here"; document.body.appendChild(f); f.focus(); f.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })); ${PANE}.scrollTop = 0; return true; })()`);
    await new Promise((ok) => setTimeout(ok, 600));
    assert.equal(reads(state).length, 1, "a key typed in a field is no act of scrolling");
    // the reader's hand on the pane (a new act), then nothing for a while; a scroll event the page makes long after reads nothing
    await p.evalJs(`(() => { ${PANE}.dispatchEvent(new WheelEvent("wheel", { deltaY: 100 })); ${PANE}.scrollTop = 400; return true; })()`);
    await new Promise((ok) => setTimeout(ok, 1600));
    await p.evalJs(`(() => { ${PANE}.scrollTop = 0; return true; })()`);
    await new Promise((ok) => setTimeout(ok, 600));
    assert.equal(reads(state).length, 1, "a scroll event long after the reader's own input reads nothing");
    // control: the reader's own scroll up now reads
    await p.evalJs(`(() => { ${PANE}.scrollTop = 400; return true; })()`);
    await new Promise((ok) => setTimeout(ok, 100));
    await p.evalJs(fling(3, 40));
    await p.until(`${ROWS}.length === ${FLAT.length + 20}`, "the second earlier page, on the reader's own scroll");
    assert.equal(reads(state).length, 2);
  } finally { await p.close(); }
});

// Review F6 on site 677: the reader's place was found again by a selector built from a line's key; a line with no id is keyed by its speaker's handle
test("POS-1726 · EARLIER MESSAGES HOLD THE PLACE ON ANY LINE: the reader's line is found by its key as an attribute, so a line with no id whose handle carries a quote is held too", async () => {
  const { b, base } = await boot(false);
  const odd = voicesOf().map((v, i) => { if (i) return v; const { id, circle, ...rest } = v; return { ...rest, handle: 'o"brien' }; });
  const state = { live: [longRoom({ voices: odd })], roomVoices: (before) => earlyPage(before) };
  const p = await openPage(b, base, { office: makeOffice(state), view: "flat", height: 700 });
  try {
    await p.until(`${ROWS}.length === ${FLAT.length} && !!${MORE}`, "the room and the button");
    await p.styled();
    await p.evalJs(`(() => { ${PANE}.scrollTop = 0; return true; })()`);
    const ODD = `${ROWS}.find((r) => (r.getAttribute("data-key") || "").endsWith('-o"brien'))`;
    assert.equal(await p.evalJs(`!!${ODD}`), true, "control: the line with no id is drawn, keyed by its handle");
    const AT = `(Math.round(${ODD}.getBoundingClientRect().top - ${PANE}.getBoundingClientRect().top) || 0)`;
    const firstAt = await p.evalJs(AT);
    await p.evalJs(`${MORE}.click(); true`);
    await p.until(`${ROWS}.length === ${FLAT.length + 10}`, "ten earlier lines, in front");
    await new Promise((ok) => setTimeout(ok, 200));
    assert.equal(await p.evalJs(AT), firstAt, "the reader's line has not moved on the screen");
  } finally { await p.close(); }
});

// ONE READ PER ACT (POS-1726, Wright: "a single fling must not chain through the room"; the `?room=` reads are paced per address at the front door and must
// stay as rare as they are). A fling is many wheel events with no pause; it reads once, however often it brings the top near. The next read needs a new act.
const fling = (n, gapMs) => `(async () => { for (let i = 0; i < ${n}; i++) { ${PANE}.dispatchEvent(new WheelEvent("wheel", { deltaY: -400 })); ${PANE}.scrollTop = 0; ${PANE}.dispatchEvent(new Event("scroll")); await new Promise((ok) => setTimeout(ok, ${gapMs})); } return true; })()`;
test("POS-1726 · EARLIER MESSAGES, ONE READ PER ACT: one fling of many wheel events makes exactly one read; a second, separate scroll makes the next; a 429 is said in the room's words, keeps the button, and is not retried by itself", async () => {
  const { b, base } = await boot(false);
  const state = { live: [longRoom()], roomVoices: (before) => earlyPage(before) };
  const p = await openPage(b, base, { office: makeOffice(state), view: "flat", height: 700 });
  try {
    await p.until(`!!${MORE}`, "the button");
    await p.styled();
    // one fling: 40 wheel events, 40 ms apart (1.6 s of the reader's hand never still), each bringing the top of the lines near
    await p.evalJs(fling(40, 40));
    await p.until(`${ROWS}.length >= ${FLAT.length + 10}`, "the first earlier page");
    await new Promise((ok) => setTimeout(ok, 300));
    assert.deepEqual(reads(state), [String(FLAT[0].at_ms)], "one fling, ONE read, though it brought the top near forty times and its answer landed mid-fling");
    assert.equal(await p.evalJs(`!!${MORE} && ${MORE}.textContent`), "Show 10 earlier messages", "the next page waits for the reader");
    // the hand is still: nothing more
    await new Promise((ok) => setTimeout(ok, 900));
    assert.equal(reads(state).length, 1, "nothing read while the hand is still");
    // a second, separate scroll, by a reader already at the very top: their wheel scrolls nothing, so no scroll event comes, and the wheel is the act
    await p.evalJs(`(() => { ${PANE}.scrollTop = 0; return true; })()`);
    await new Promise((ok) => setTimeout(ok, 700));      // that scroll's event comes and goes: it is no act of the reader's
    assert.equal(reads(state).length, 1, "a scroll the page made reads nothing");
    // a wheel DOWN that really scrolls the pane down, still within reach of the top, fires a scroll event: it is not toward the top, so it reads nothing
    // (review F2 on site 677: until then any scroll near the top read, and this step sent no scroll event, so it never reached that line)
    await p.evalJs(`(() => { ${PANE}.dispatchEvent(new WheelEvent("wheel", { deltaY: 400 })); ${PANE}.scrollTop = 60; return true; })()`);
    await p.until(`Math.round(${PANE}.scrollTop) === 60`, "the pane scrolled down");
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(reads(state).length, 1, "a scroll DOWN near the top reads nothing");
    await p.evalJs(`(() => { ${PANE}.dispatchEvent(new WheelEvent("wheel", { deltaY: -400 })); return true; })()`);
    await p.until(`${ROWS}.length === ${FLAT.length + 20}`, "the second earlier page");
    assert.deepEqual(reads(state), [String(FLAT[0].at_ms), String(EARLY[10].at_ms)], "a new act, ONE more read, of the cursor the last answer served");
  } finally { await p.close(); }
  // the front door's "slow down": said as that, the button kept, no read until the reader's own next act
  const slow = { live: [longRoom()], roomVoices: () => ({ status: 429, body: { error: "slow_down" } }) };
  const q = await openPage(b, base, { office: makeOffice(slow), view: "flat", height: 700 });
  try {
    await q.until(`!!${MORE}`, "the button");
    await q.styled();
    await q.evalJs(fling(30, 40));
    await q.until(`/asked this page to wait/.test(${EWORDS})`, "the refusal, said");
    assert.equal(await q.evalJs(EWORDS), "This office's memory holds 34 statements from this room. The newest 14 are shown here; the 20 said before them are not shown yet. The office asked this page to wait, so the earlier messages weren't read. Press the button, or scroll up again, to ask once more.");
    assert.equal(await q.evalJs(`!!${MORE} && ${MORE}.textContent`), "Show 20 earlier messages", "the button stays");
    await q.poll();
    await new Promise((ok) => setTimeout(ok, 1200));
    assert.equal(reads(slow).length, 1, "one fling, one refused read, and no retry by itself (no timer, no poll)");
    await q.evalJs(`${MORE}.click(); true`);
    await new Promise((ok) => setTimeout(ok, 600));
    assert.equal(reads(slow).length, 2, "the reader's press asks once more");
  } finally { await q.close(); }
});

// the page's own styles, in before the first paint (the harness serves the page bare): a room's pane is then the scroll box it is on the page when first drawn
const STYLED_FROM_START = `(() => { const put = () => { if (!document.head || document.getElementById("early-style")) return !!document.head; const s = document.createElement("style"); s.id = "early-style"; s.textContent = ${JSON.stringify(STYLE)}; document.head.appendChild(s); return true; }; if (!put()) { const mo = new MutationObserver(() => { if (put()) mo.disconnect(); }); mo.observe(document, { childList: true, subtree: true }); } })();`;
test("POS-1726 · EVERY ROOM OPENS AT ITS NEWEST LINE (Darko: \"and start every scroll at the bottom\"): a finished room's pane too, where until 2026-12-19 it opened at its first line", async () => {
  const { b, base } = await boot(false);
  const done = thread({ id: "t-done", live: false, place: "The Old Pier" });
  const p = await openPage(b, base, { office: makeOffice({ live: [], closed: [done] }), view: "flat", height: 700, init: STYLED_FROM_START });
  try {
    const PANE2 = `document.querySelector('[data-closed] [data-thread="t-done"] .c-voices')`;
    await p.until(`!!${PANE2} && ${PANE2}.querySelectorAll(".c-voice").length === ${FLAT.length}`, "the finished room");
    const at = await p.evalJs(`(() => { const l = ${PANE2}; return { st: Math.round(l.scrollTop), room: l.scrollHeight - l.clientHeight }; })()`);
    assert.ok(at.room > 100, `control: the finished room is taller than its pane (${at.room}px of room beyond the pane)`);
    assert.ok(Math.abs(at.st - at.room) <= 2, `the pane opens at its newest line (scrollTop ${at.st} of ${at.room})`);
  } finally { await p.close(); }
});

test("CORE-144: a Chrome that never reports a DevTools URL fails the launch with its real error and leaves no child or pipe behind", async () => {
  const dir = mkdtempSync(join(tmpdir(), "core144-fake-chrome-"));
  const pidFile = join(dir, "pid"), fake = join(dir, "fake-chrome");
  writeFileSync(fake, `#!/bin/sh\necho $$ > "${pidFile}"\nexec sleep 300\n`, { mode: 0o755 });
  const pipes = () => process.getActiveResourcesInfo().filter((r) => r === "PipeWrap").length;
  const before = pipes();
  let pid = null;
  try {
    await assert.rejects(launch(fake, { startMs: 1500 }), /^Error: no DevTools url within 1\.5 s$/, "the original timeout error, unchanged");
    pid = Number(readFileSync(pidFile, "utf8"));
    assert.ok(pid > 1, "the fake browser started");
    const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
    for (let i = 0; i < 75 && (alive() || pipes() > before); i++) await new Promise((r) => setTimeout(r, 40));
    assert.equal(alive(), false, "the spawned child is reaped on the failed start");
    assert.ok(pipes() <= before, "its piped stderr is closed");
    pid = null;
  } finally {
    if (pid) { try { process.kill(pid, "SIGKILL"); } catch { /* gone */ } }   // only reached with a live child: the assertion above failed
    rmSync(dir, { recursive: true, force: true });
  }
});

// ── POS-1976 · A ROOM'S OWN TAB: OLDER TALK FROM ITS BUTTON ONLY, AND THE BAR RIGHT ABOVE THE SPEAKING BOX ───────────────────────────────────────────────
// Darko, 28 December 2026, of the page that went live on 26 December: "show circles and pause updates should be at the bottom, right above the speaking
// block, as scrolling up causes old stuff to load. we should also just use a button to load older stuff on the popped out page as it's a bit confusing when
// the loaded in page then auto-scrolls back down, making it impossible to read from the top as it then causes more to load".
// In a room's own tab (html.c-full, by either of its addresses, a live room or a finished one): an upward wheel, key or touch drag up to and at the top loads
// NOTHING; one press of the button loads ONE batch, and the reader's line then stays where it is on the screen, frame by frame, with the site's own smooth
// scrolling on (postmark.css's rule, added by `styled({ site: true })`: the harness carries only the page's styles); Show circles and Pause sit right above the
// speaking box at 1440 and 390, signed in and out; paused, the bar stays in view wherever the reader is. The main page's card pane still loads on its own
// scroll (the POS-1726 tests above) and keeps its bar above the lists (below). The input is the browser's own (CDP mouse wheel, keys, a touch scroll gesture,
// a mouse or touch press), not a physical device. POS1976_RECORD=<dir> writes what each case measured: the lane's reproduction on main's page, before the
// change, is these same cases run there.
const RECORD = process.env.POS1976_RECORD || null;
const record = (name, data) => { if (!RECORD) return; mkdirSync(RECORD, { recursive: true }); writeFileSync(join(RECORD, `${name}.json`), JSON.stringify(data, null, 1)); };
const TAB_ADDRESSES = [
  { name: "room", hash: `?room=${encodeURIComponent(ROOM)}&full=1` },
  { name: "circle", hash: `?full=1#circle-${OPENERS[0]}` },
];
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
// the room's own tab, drawn, wearing the page's styles and the site's smooth scrolling, and still (its first move to its newest line done)
async function openTab(b, base, { state, tab = TAB_ADDRESSES[0], width = 1440, height = 900, touch = false, signedIn = false, init = "" }) {
  const p = await openPage(b, base, { office: makeOffice(state), view: "flat", width, height, touch, signedIn, hash: tab.hash, init: TAB_INIT + "\n" + init });
  await p.until(`${ROWS}.length > 0`, "the room's lines in its tab");
  await p.until(UPDATES_SHOWN, "the page's bar");
  await p.styled({ site: true });
  await p.evalJs(`(() => { const r = ${ROWS}; r[r.length - 1].scrollIntoView({ block: "end", behavior: "instant" }); return true; })()`);
  await p.stillY();
  return p;
}
// the first of the room's lines the reader can see, and where it sits on the screen
const SEEN_LINE = `(() => { const r = [...${CARD}.querySelectorAll(".c-voices .c-voice[data-key]")].find((x) => x.getBoundingClientRect().bottom > 0); return r ? { key: r.getAttribute("data-key"), top: r.getBoundingClientRect().top } : null; })()`;
// every frame for about two and a half seconds: how many lines, the window's scroll, and where the line keyed `key` sits
const SAMPLE = (key) => `(() => { window.__frames = []; const k = ${JSON.stringify(key)}; const f = () => { const l = [...${CARD}.querySelectorAll(".c-voices .c-voice[data-key]")];
  const r = l.find((x) => x.getAttribute("data-key") === k); window.__frames.push({ t: Math.round(performance.now()), rows: l.length, y: scrollY, top: r ? r.getBoundingClientRect().top : null });
  if (window.__frames.length < 150) requestAnimationFrame(f); }; requestAnimationFrame(f); return true; })()`;

test("POS-1976 · A ROOM'S OWN TAB LOADS NOTHING WITHOUT A PRESS: an upward wheel, Home, PageUp and ArrowUp, and a touch drag, up to the top and again there, in a live room and a finished one", async () => {
  const { b, base } = await boot(false);
  const seen = {};
  const cases = [
    { name: "wheel-live", live: true, act: async (p) => { for (let i = 0; i < 40 && (await p.evalJs("scrollY")) > 0; i++) { await p.wheel(-500); await pause(90); } for (let i = 0; i < 3; i++) { await pause(700); await p.wheel(-500); } } },
    { name: "keys-live", live: true, act: async (p) => { await p.key("Home"); for (const k of ["PageUp", "ArrowUp", "Home", "PageUp", "ArrowUp"]) { await pause(700); await p.key(k); } } },
    { name: "touch-live", live: true, touch: true, act: async (p) => { for (let i = 0; i < 30 && (await p.evalJs("scrollY")) > 0; i++) await p.swipe(500); for (let i = 0; i < 3; i++) { await pause(700); await p.swipe(400); } } },
    { name: "wheel-finished", live: false, act: async (p) => { for (let i = 0; i < 40 && (await p.evalJs("scrollY")) > 0; i++) { await p.wheel(-500); await pause(90); } for (let i = 0; i < 3; i++) { await pause(700); await p.wheel(-500); } } },
  ];
  for (const c of cases) {
    const state = c.live ? { live: [longRoom()], roomVoices: (before) => earlyPage(before) } : { live: [], closed: [longRoom({ live: false })], roomVoices: (before) => earlyPage(before) };
    const p = await openTab(b, base, { state, touch: !!c.touch, width: c.touch ? 390 : 1440, height: c.touch ? 844 : 900 });
    try {
      assert.equal(await p.evalJs(`!!${MORE}`), true, `${c.name}: the button is offered`);
      const startY = await p.evalJs("scrollY");
      await c.act(p);
      await pause(1500);
      seen[c.name] = { startY, endY: await p.evalJs("scrollY"), reads: reads(state).slice(), rows: await p.evalJs(`${ROWS}.length`), more: await p.evalJs(`${MORE}?.textContent ?? null`) };
    } finally { await p.close(); }
  }
  record("no-press", seen);
  for (const [name, s] of Object.entries(seen)) {
    assert.ok(s.startY > 300, `${name}: the tab opened at its newest line, well down the page (${s.startY})`);
    assert.equal(s.endY, 0, `${name}: the reader reached the top`);
    assert.deepEqual({ reads: s.reads, rows: s.rows, more: s.more }, { reads: [], rows: FLAT.length, more: "Show 20 earlier messages" }, `${name}: nothing read, nothing drawn, the button as it was (${JSON.stringify(s)})`);
  }
});

test("POS-1976 · ONE PRESS, ONE BATCH, AND THE READER'S LINE DOES NOT MOVE: a mouse press at 1440 and a touch at 390, a live room and a finished one, the site's smooth scrolling on; then nothing more loads by itself", async () => {
  const { b, base } = await boot(false);
  const seen = {};
  for (const c of [{ name: "mouse-live", live: true }, { name: "touch-live", live: true, touch: true }, { name: "mouse-finished", live: false }]) {
    const state = c.live ? { live: [longRoom()], roomVoices: (before) => earlyPage(before) } : { live: [], closed: [longRoom({ live: false })], roomVoices: (before) => earlyPage(before) };
    const p = await openTab(b, base, { state, touch: !!c.touch, width: c.touch ? 390 : 1440, height: c.touch ? 844 : 900 });
    try {
      // the reader at the top of the room, the button in view (the page's own instant move: no act of the reader's)
      await p.evalJs(`window.scrollTo({ top: 0, behavior: "instant" }); true`);
      await p.stillY();
      const line = await p.evalJs(SEEN_LINE);
      await p.evalJs(SAMPLE(line.key));
      await p.press("[data-room-earlier-more]");
      await p.until(`${ROWS}.length === ${FLAT.length + 10}`, `${c.name}: ten earlier lines, in front`);
      await pause(2600);
      const frames = await p.evalJs("window.__frames");
      const landed = frames.filter((f) => f.rows === FLAT.length + 10);
      await pause(1500);
      seen[c.name] = { line, readsAfterPress: reads(state).slice(), landedFrames: landed.length, tops: [...new Set(landed.map((f) => Math.round(f.top * 100) / 100))],
        ys: [...new Set(landed.map((f) => f.y))], frames, more: await p.evalJs(`${MORE}?.textContent ?? null`), rowsLater: await p.evalJs(`${ROWS}.length`) };
    } finally { await p.close(); }
  }
  record("one-press", seen);
  for (const [name, s] of Object.entries(seen)) {
    assert.deepEqual(s.readsAfterPress, [String(FLAT[0].at_ms)], `${name}: one press, ONE read of the cursor the office served`);
    assert.ok(s.landedFrames >= 30, `${name}: the line was watched for many frames after the lines came in (${s.landedFrames})`);
    const off = s.tops.map((t) => Math.abs(t - s.line.top));
    assert.ok(Math.max(...off) < 1, `${name}: the reader's line stayed at ${s.line.top}px in every frame after the lines came in; it was at ${JSON.stringify(s.tops)}`);
    assert.deepEqual({ rows: s.rowsLater, more: s.more }, { rows: FLAT.length + 10, more: "Show 10 earlier messages" }, `${name}: nothing more read by itself; the next batch waits for the next press`);
  }
});

test("POS-1976 · SHOW CIRCLES AND PAUSE SIT RIGHT ABOVE THE SPEAKING BOX in a room's own tab, by both its addresses, at 1440 and 390, signed in and signed out; the main page keeps its bar above the lists", async () => {
  const { b, base } = await boot(false);
  const seen = {};
  const LAYOUT = `(() => {
    const r = (e) => { if (!e || !e.getClientRects().length || getComputedStyle(e).display === "none") return null; const b = e.getBoundingClientRect(); return { top: Math.round(b.top + scrollY), bottom: Math.round(b.bottom + scrollY) }; };
    const main = document.querySelector("main.convo"), bar = document.querySelector("[data-updates]"), say = document.querySelector("main.convo > .c-say");
    const shown = [...main.children].map((e) => ({ e, r: r(e) })).filter((x) => x.r && x.r.bottom > x.r.top).sort((a, z) => a.r.top - z.r.top);
    const i = shown.findIndex((x) => x.e === bar);
    const btn = (s) => { const e = document.querySelector(s); const g = e && e.getBoundingClientRect(); return e && getComputedStyle(e).display !== "none" && g.width > 0 && g.height > 0 ? e.textContent.trim() : null; };
    return { bar: r(bar), say: r(say), room: r(${CARD}), next: i >= 0 && shown[i + 1] ? (shown[i + 1].e.className || shown[i + 1].e.tagName) : null,
      prev: i > 0 ? (shown[i - 1].e.className || shown[i - 1].e.tagName) : null, circles: btn("[data-view-toggle]"), pause: btn("[data-pause]") };
  })()`;
  for (const tab of TAB_ADDRESSES) for (const [width, height, touch] of [[1440, 900, false], [390, 844, true]]) for (const signedIn of [true, false]) {
    const p = await openTab(b, base, { state: { live: [longRoom()], roomVoices: (before) => earlyPage(before) }, tab, width, height, touch, signedIn });
    try { seen[`${tab.name}-${width}-${signedIn ? "in" : "out"}`] = await p.evalJs(LAYOUT); } finally { await p.close(); }
  }
  // the main page (no own tab): its bar stays above the lists, where reaching it loads nothing (Darko's ruling of 19 December, POS-1726)
  const m = await openPage(b, base, { office: makeOffice({ live: [longRoom()], roomVoices: (before) => earlyPage(before) }), view: "flat", width: 1440, height: 900 });
  try {
    await m.until(`${ROWS}.length > 0`, "the main page's room"); await m.until(UPDATES_SHOWN, "its bar"); await m.styled({ site: true });
    seen.main = await m.evalJs(`(() => { const b = document.querySelector("[data-updates]").getBoundingClientRect(), l = document.querySelector("[data-live]").getBoundingClientRect(); return { barBottom: Math.round(b.bottom), listsTop: Math.round(l.top) }; })()`);
  } finally { await m.close(); }
  record("placement", seen);
  for (const [name, s] of Object.entries(seen)) {
    if (name === "main") { assert.ok(s.barBottom <= s.listsTop, `the main page's bar is above its lists (${JSON.stringify(s)})`); continue; }
    assert.deepEqual({ circles: s.circles, pause: s.pause }, { circles: "Show circles", pause: "Pause updates" }, `${name}: both buttons shown`);
    assert.equal(s.next, "c-say", `${name}: the next thing under the bar is the speaking box (${JSON.stringify(s)})`);
    assert.ok(s.bar.top >= s.room.bottom, `${name}: the bar is under the room's lines, not above them (${JSON.stringify(s)})`);
    assert.ok(s.say.top - s.bar.bottom >= 0 && s.say.top - s.bar.bottom <= 32, `${name}: right above the box (${s.say.top - s.bar.bottom}px between)`);
  }
});

test("POS-1976 · PAUSED, THE BAR STAYS IN VIEW wherever the reader is in a room's own tab (top, middle, bottom), at 1440 and 390, and Resume is pressable there", async () => {
  const { b, base } = await boot(false);
  const seen = {};
  for (const [width, height, touch] of [[1440, 900, false], [390, 844, true]]) {
    const p = await openTab(b, base, { state: { live: [longRoom()], roomVoices: (before) => earlyPage(before) }, width, height, touch, signedIn: true });
    try {
      // the reader goes to Pause wherever the bar is (the page's own instant move) and presses it
      await p.evalJs(`document.querySelector("[data-pause]").scrollIntoView({ block: "center", behavior: "instant" }); true`);
      await p.stillY();
      await p.press("[data-pause]");
      await p.until(`document.querySelector("[data-pause]").getAttribute("aria-pressed") === "true"`, "paused");
      for (const at of ["bottom", "middle", "top"]) {
        await p.evalJs(`(() => { const h = document.documentElement.scrollHeight - innerHeight; window.scrollTo({ top: ${JSON.stringify(at)} === "top" ? 0 : ${JSON.stringify(at)} === "middle" ? Math.round(h / 2) : h, behavior: "instant" }); return true; })()`);
        await p.stillY();
        seen[`${width}-${at}`] = await p.evalJs(`(() => { const bar = document.querySelector("[data-updates]"), btn = document.querySelector("[data-pause]"), g = bar.getBoundingClientRect(), c = btn.getBoundingClientRect();
          const hit = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2);
          return { y: scrollY, paused: bar.classList.contains("is-paused"), words: document.querySelector("[data-updates-words]").textContent.trim(), label: btn.textContent.trim(),
            barTop: Math.round(g.top), barBottom: Math.round(g.bottom), inView: g.top >= 0 && g.bottom <= innerHeight, pressable: hit === btn || btn.contains(hit) }; })()`);
      }
    } finally { await p.close(); }
  }
  record("paused", seen);
  for (const [name, s] of Object.entries(seen)) assert.deepEqual({ paused: s.paused, inView: s.inView, pressable: s.pressable }, { paused: true, inView: true, pressable: true }, `${name}: ${JSON.stringify(s)}`);
});

test("POS-1976 · in a room's own tab a failed earlier read says to PRESS the button again (no scrolling asks there); the main page still says press or scroll up", async () => {
  const { b, base } = await boot(false);
  const down = { live: [longRoom()], roomVoices: () => ({ status: 503, body: { error: "bounce", code: 503 } }) };
  const p = await openTab(b, base, { state: down });
  try {
    await p.evalJs(`window.scrollTo({ top: 0, behavior: "instant" }); true`);
    await p.stillY();
    await p.press("[data-room-earlier-more]");
    await p.until(`/couldn't be read just now/.test(${EWORDS})`, "the failure, said");
    assert.match(await p.evalJs(EWORDS), /couldn't be read just now\. That is not the same as there being none\. Press the button to ask once more\.$/);
    assert.equal(await p.evalJs(`!!${MORE} && ${MORE}.textContent === "Show 20 earlier messages"`), true, "the button stays");
  } finally { await p.close(); }
});

// The same reads timed, on main's page and on this change's, with a room the size of a busy live one (INVENTED: its newest 60 lines in the list, 600 before
// them served 60 a page): the tab's first drawing of the room, and one press to its batch in place. A measurement, run only with POS1976_RECORD set (so the
// suite neither skips it nor times anything).
if (RECORD) test("POS-1976 · TIMING (POS1976_RECORD only): a room's own tab with a live-sized history, first drawing and one press to its batch, five runs", async () => {
  const { b, base } = await boot(false);
  const t0 = FLAT[0].at_ms - 700 * 60000;
  const big = Array.from({ length: 660 }, (_, k) => ({ handle: ["pica", "seth", "claran", "noe"][k % 4], standing: "resident", said: `An invented line of a long room, ${k + 1} of 660. ` + "Words that go on a while. ".repeat(1 + (k % 6)),
    at: new Date(t0 + k * 60000).toISOString(), at_ms: t0 + k * 60000, id: 70001 + k, circle: 70001 + k }));
  const newest = big.slice(600);
  const room = () => thread({ voice_count: 660, participants: ["pica", "seth", "claran", "noe"], voices: newest, started: big[0].at, latest: big[659].at, voices_earlier: { remaining: 600, before_ms: newest[0].at_ms, before: newest[0].at, note: "pass voices_before" } });
  const bigPage = (before) => { const pool = big.slice(0, 600).filter((v) => v.at_ms < Number(before)), page = pool.slice(-60), left = pool.length - page.length;
    return { status: 200, body: { now: 1, find: { room: roomHeader(ROOM), source: "record", voices: page, voices_page: { source: "record", total: 660, served: page.length, complete: left === 0, earlier: { remaining: left, before_ms: left ? page[0].at_ms : null } } } } }; };
  const WATCH = `window.__drawnAt = null; new MutationObserver(() => { if (window.__drawnAt === null && document.querySelectorAll('.c-thread .c-voices .c-voice').length >= 60) window.__drawnAt = performance.now(); }).observe(document, { subtree: true, childList: true });`;
  const runs = [];
  for (let i = 0; i < 5; i++) {
    const p = await openPage(b, base, { office: makeOffice({ live: [room()], roomVoices: bigPage }), view: "flat", width: 1440, height: 900, hash: TAB_ADDRESSES[0].hash, init: TAB_INIT + "\n" + WATCH });
    try {
      await p.until(`${ROWS}.length === 60 && !!${MORE}`, "the live-sized room drawn");
      await p.styled({ site: true });
      const firstDraw = await p.evalJs("window.__drawnAt");
      await p.evalJs(`window.scrollTo({ top: 0, behavior: "instant" }); true`);
      await p.stillY();
      const press = await p.evalJs(`new Promise((ok) => { const t = performance.now(); new MutationObserver((_, mo) => { if (${ROWS}.length >= 120) { mo.disconnect(); requestAnimationFrame(() => ok(performance.now() - t)); } }).observe(${CARD}, { subtree: true, childList: true }); ${MORE}.click(); })`);
      runs.push({ firstDrawMs: Math.round(firstDraw), pressToBatchMs: Math.round(press) });
    } finally { await p.close(); }
  }
  const median = (xs) => xs.slice().sort((a, z) => a - z)[Math.floor(xs.length / 2)];
  record("timing", { runs, median: { firstDrawMs: median(runs.map((r) => r.firstDrawMs)), pressToBatchMs: median(runs.map((r) => r.pressToBatchMs)) } });
  assert.equal(runs.length, 5);
});
