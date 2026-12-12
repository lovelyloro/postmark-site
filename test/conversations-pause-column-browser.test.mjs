// conversations-pause-column-browser.test.mjs — POS-1503 (the house carry of #569): the Pause line keeps the page's reading column, RENDERED on the built site.
//
//   run-heavy node --test test/conversations-pause-column-browser.test.mjs      (a browser test is a heavy run: CRAFT/LANE-DISCIPLINE, STAR-223)
//
// WHY A BUILT PAGE. Every child of the page's <main> sits in the site's one reading column: global.css's `main > *` caps it at the shell's width and
// centres it with auto side margins. conversations-pin.test.mjs serves the page's own style island WITHOUT the site's global sheet, so it could not
// see the Pause line's own margin shorthand cancel that centring (Truey's carrier FIX and Facet's pass on #583: at desktop the line sat at the page's
// left edge, outside the column the rooms use). This file serves dist-town/, where the whole cascade is the page's real one.
// WHAT IT PROVES, at 1440 and at 390, against the rooms' own column (section.c-live, which keeps the global rule):
//   · RUNNING: the line spans exactly the rooms' column;
//   · PAUSED (a real mouse press on "Pause updates", at its checked centre): the sticky band reaches 0.6rem past the column on each side, as it
//     always did past the page's gutter on a phone, and it stays so when the reader has scrolled and it is stuck to the top of the window.
// The office is INVENTED, in the browser's own requests (GET /api/world/conversations: two rooms talking); nothing leaves the local server.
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

// the invented town: two rooms talking (invented places, residents and words), in the office's order, newest voice first
const MIN = 60_000;
function townAnswer() {
  const T0 = Date.now() - 40 * MIN;
  let vid = 81000;
  const room = (id, place, people, k) => {
    const voices = Array.from({ length: 8 }, (_, i) => ({ id: ++vid, handle: people[i % people.length], standing: "the-town/resident", said: `${place}: invented line ${i + 1}.`, at: new Date(T0 + k * 7 * MIN + i * 3 * MIN).toISOString() }));
    return { id, live: true, place, at: { x: 0, y: 0 }, started: voices[0].at, latest: voices.at(-1).at, voice_count: voices.length, participants: [...new Set(voices.map((v) => v.handle))], voices };
  };
  return { now: 1, earshot_m: 60, settlement_since: new Date(Date.now() - 6 * 60 * MIN).toISOString(),
    live: [room("t-mill", "the Mill Steps", ["elm-e", "fern-f"], 1), room("t-inn", "the Lantern Inn", ["ash-a", "birch-b"], 0)], closed: [], pinned: [], earlier: { source: "memory", remaining: 0, before: null } };
}

async function openPage(b, base, { width, height, mobile }) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  const listener = (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    const u = new URL(request.url);
    if (u.origin === base && u.pathname === "/api/world/conversations" && request.method === "GET" && !/[?&](room|circle|before)=/.test(u.search))
      return S("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "cache-control", value: "no-store" }],
        body: Buffer.from(JSON.stringify(townAnswer())).toString("base64") }).catch(() => {});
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
  /** A real mouse press at the centre of `selector`, which must be the thing under it. */
  const click = async (selector) => {
    const c = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e || !e.getClientRects().length) return null; e.scrollIntoView({ block: "center", behavior: "instant" });
      const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y); return { x, y, hit: !!hit && (hit === e || e.contains(hit)) }; })()`);
    assert.ok(c?.hit, `${selector} is not under its own centre`);
    for (const type of ["mousePressed", "mouseReleased"]) await S("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, button: "left", clickCount: 1 });
  };
  return { evalJs, until, click, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await S("Target.closeTarget", { targetId }).catch(() => {}); } };
}

// the Pause line's box against the rooms' column (section.c-live keeps the global `main > *` column), in CSS px, and one rem
const BOXES = `(() => { const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top }; };
  return { line: r("[data-updates]"), column: r("section.c-live"), rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
    paused: document.querySelector("[data-updates]").classList.contains("is-paused"), position: getComputedStyle(document.querySelector("[data-updates]")).position }; })()`;
const near = (a, b, why) => assert.ok(Math.abs(a - b) <= 0.5, `${why}: ${a.toFixed(1)} against ${b.toFixed(1)}`);

let server = null, browser = null, base = null;
const chrome = SKIP ? null : findChrome();
async function setup() {
  if (browser) return;
  assert.ok(chrome, "built pages exist but no Chrome was found (set CHROME_BIN): this must fail, not skip");
  if (!server) { server = await serveDist(); base = `http://127.0.0.1:${server.address().port}`; }   // POS-1526: one server, never orphaned by a failed launch
  browser = await launch(chrome);
}
after(() => { browser?.close(); server?.close(); });

for (const [label, width, height, mobile] of [["1440", 1440, 900, false], ["390", 390, 844, true]]) {
  test(`at ${label}: the Pause line keeps the rooms' column, running and paused (sticky, after a real press), on the built page`, { skip: SKIP }, async () => {
    await setup();
    const p = await openPage(browser, base, { width, height, mobile });
    try {
      await p.until(`(() => { const u = document.querySelector("[data-updates]"); return !!u && !u.hidden && document.querySelectorAll("[data-live] .c-thread").length === 2; })()`, "the Pause line and the two rooms");
      const running = await p.evalJs(BOXES);
      assert.equal(running.paused, false);
      near(running.line.left, running.column.left, `at ${label}, running: the line's left edge is the column's`);
      near(running.line.right, running.column.right, `at ${label}, running: the line's right edge is the column's`);
      await p.click("[data-pause]");
      await p.until(`document.querySelector("[data-pause]").getAttribute("aria-pressed") === "true"`, "paused");
      const bleed = running.rem * 0.6;
      const paused = await p.evalJs(BOXES);
      assert.equal(paused.paused, true); assert.equal(paused.position, "sticky");
      near(paused.line.left, paused.column.left - bleed, `at ${label}, paused: the band reaches 0.6rem past the column on the left`);
      near(paused.line.right, paused.column.right + bleed, `at ${label}, paused: and 0.6rem past it on the right`);
      // scrolled into the rooms, the band is stuck to the top of the window, and still in the column
      await p.evalJs(`(() => { const last = [...document.querySelectorAll("[data-live] .c-thread")].at(-1); last.scrollIntoView({ block: "start", behavior: "instant" }); return true; })()`);
      await p.until(`Math.abs(document.querySelector("[data-updates]").getBoundingClientRect().top) <= 0.5`, "the band stuck to the top of the window");
      const stuck = await p.evalJs(BOXES);
      near(stuck.line.left, stuck.column.left - bleed, `at ${label}, stuck: the band's left edge`);
      near(stuck.line.right, stuck.column.right + bleed, `at ${label}, stuck: the band's right edge`);
    } finally { await p.close(); }
  });
}
