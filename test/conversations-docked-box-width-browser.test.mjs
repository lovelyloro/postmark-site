// conversations-docked-box-width-browser.test.mjs — the speaking box, moved in under the line Reply was pressed on, never makes the room wider than its
// card, RENDERED on the built site.
//
//   run-heavy node --test test/conversations-docked-box-width-browser.test.mjs      (a browser test is a heavy run)
//
// THE BUG (Hartfield, 23 December 2026, weeks 53 and 54): on a phone, pressing Reply under a line drew every line of that room, the box and its notes
// past the card's right edge. The pane's one grid column was implicit, so it grew to the least width of its widest line; a phone's line is a flex row
// (POS-1548), where the docked box counts at the full width of its "speaking as" menu's longest name.
// HOW: dist-town/ as it is served, with the office invented in the browser's own requests (conversations-byline-phone-browser.test.mjs's way). Nothing
// leaves the local server, nobody speaks, and every name and message here is invented.
// WHAT IT PROVES, at 320, 360, 390 and 430 by a touch tap and at 1440 by a mouse, with circles and without, in a room's own tab, and in the one conversation: Reply opens the
// box under the line; the room and the page do not scroll sideways; every line, the menu, the reply row, the text box and Speak are inside the room;
// and Stop replying leaves the room as wide as it was.
// WITHOUT dist-town the test SKIPS and says so; WITH built pages and no browser it FAILS.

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

// an invented household whose resident has a long name, and an invented room
const LONG = { handle: "invented-wren-of-the-long-quay", name: "Invented Wren of the Long Quay Lantern House" };
const ROLL = { [LONG.handle]: { name: LONG.name, avatar: null, color: "#2f6b3a", household: "Invented House", home: null } };
const LINES = 9, ANSWERED = 95004, ROOM = "t-invented-quay";
function townAnswer() {
  const t0 = Date.now() - 1_800_000;
  const voices = Array.from({ length: LINES }, (_, k) => ({ id: 95001 + k, handle: `guest-${k % 4}-inv`, standing: "the-town/resident", at: new Date(t0 + k * 60_000).toISOString(),
    said: `An invented line, number ${k + 1}, long enough to wrap on a phone while the lamps along the quay are being lit.`, ...(k === 4 ? { reply_to: ANSWERED } : {}) }));
  return { now: 1, earshot_m: 60, closed: [], pinned: [], earlier: { source: "memory", remaining: 0, before: null },
    live: [{ id: ROOM, live: true, place: "the Quay Reach", at: { x: 0, y: 0 }, started: voices[0].at, latest: voices.at(-1).at, voice_count: LINES,
      participants: [...new Set(voices.map((v) => v.handle))], voices }] };
}

// the one conversation's answer (GET ?circle=), as conversations-speak-beside.test.mjs's office gives it
function circleAnswer(id) {
  const t = townAnswer().live[0], lines = t.voices.filter((v) => v.id === id || v.reply_to === id).map((v) => ({ ...v, circle: id, depth: v.reply_to ? 1 : 0 }));
  return { now: 1, find: { circle: id, history: "complete", source: "record", room: { id: ROOM, live: true, place: t.place, at: t.at, participants: t.participants, voice_count: LINES },
    circle_read: { circle: id, path: [id], says: lines.length, people: 2, lines, next: null, complete: true, budget: { bytes: 8192, used: 1 } }, sparks: null } };
}

async function openPage(b, base, { width, height, mobile, view, path = "/conversations/" }) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("pm.conversations.view", ${JSON.stringify(view)});
    localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented", obtained: Date.now(), expires_in: 3600 })); } catch (e) { /* about:blank has none */ }` });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  const json = (requestId, value, code = 200) => S("Fetch.fulfillRequest", { requestId, responseCode: code,
    responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "cache-control", value: "no-store" }], body: Buffer.from(JSON.stringify(value)).toString("base64") }).catch(() => {});
  const listener = (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params, u = new URL(request.url);
    if (u.origin === base && u.pathname === "/api/me") return json(requestId, { handles: [LONG.handle], household: "invented-login", households: { [LONG.handle]: { slug: "invented-house" } } });
    if (u.origin === base && u.pathname === "/api/world/conversations" && request.method === "GET" && !/[?&](circle|before)=/.test(u.search)) return json(requestId, townAnswer());
    if (u.origin === base && u.pathname === "/api/world/conversations" && u.searchParams.get("circle")) return json(requestId, circleAnswer(Number(u.searchParams.get("circle"))));
    if (u.origin === base && u.pathname === "/world-engine/residents-meta.json") return json(requestId, { residents: ROLL });
    if (u.origin === base && u.pathname.startsWith("/api/")) return json(requestId, { error: "bounce", defect: "not in this fixture" }, 404);
    (u.origin === base ? S("Fetch.continueRequest", { requestId }) : S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" })).catch(() => {});
  };
  b.listeners.push(listener);
  if (mobile) await S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await S("Page.navigate", { url: base + path });
  const evalJs = async (expression) => {
    const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const until = async (expr, what, ms = 15_000) => {
    for (const end = Date.now() + ms; ;) { if (await evalJs(expr).catch(() => false)) return; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 80)); }
  };
  /** a real press at the centre of what `expr` finds, which must be the thing under it: a tap on a phone, a mouse press at a desk */
  const press = async (expr, what) => {
    await evalJs(`(() => { const e = ${expr}; if (e) e.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); return new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true)))); })()`);
    const c = await evalJs(`(() => { const e = ${expr}; if (!e?.getClientRects().length) return null; const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, h = document.elementFromPoint(x, y);
      return { x, y, hit: !!h && (h === e || e.contains(h)) }; })()`);
    assert.ok(c?.hit, `${what} is not under its own centre`);
    if (mobile) { await S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: c.x, y: c.y }] }); await S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }
    else for (const type of ["mousePressed", "mouseReleased"]) await S("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, button: "left", clickCount: 1 });
  };
  return { evalJs, until, press, S, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await b.send("Target.closeTarget", { targetId }).catch(() => {}); } };
}

// the line Reply is pressed on: in a room's list, or in the one conversation's card (a #circle- link), whose drawing is the World's own reader
const LINE = `[...document.querySelectorAll('[data-say="${ANSWERED}"]')].find((e) => e.getClientRects().length && e.querySelector("[data-reply]"))`;
const PANE = `(${LINE}.closest(".c-voices") ?? ${LINE}.closest("[data-selected-card]"))`;
// the box, when it is under that line and not at its own place on the page
const UNDER = `(() => { const f = document.querySelector("[data-say-form]"), at = f.closest("[data-say-dock], li"); return at && !at.closest("[hidden]") && f.getClientRects().length ? at : null; })()`;
const REPLY = `${LINE}?.querySelector("[data-reply]")`;
// the room's width, and everything in it that a reader needs, by how far it runs past the room's (and the screen's) right edge
const MEASURE = `(() => { const pane = ${PANE}, card = pane.closest(".c-thread") ?? pane, edge = Math.min(pane.getBoundingClientRect().left + pane.clientWidth, document.documentElement.clientWidth);
  const over = (e) => Math.round(Math.max(0, e.getBoundingClientRect().right - edge));
  const dock = ${UNDER}, part = (q) => { const e = dock?.querySelector(q); return e ? over(e) : null; };
  // and how far Stop replying runs out of its own row, on either side
  const own = (() => { const b = dock?.querySelector("[data-say-reply-clear]")?.getBoundingClientRect(), w = dock?.querySelector("[data-say-reply]")?.getBoundingClientRect(); return b && w ? Math.round(Math.max(0, w.left - b.left, b.right - w.right)) : null; })();
  return { pane: pane.clientWidth, inside: pane.scrollWidth, card: Math.round(card.getBoundingClientRect().width), page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    lines: [...pane.querySelectorAll(".c-said, .c-ago, .cr-say")].map(over), docked: !!dock, own, menu: part("[data-say-as]"), row: part("[data-say-reply]"), stop: part("[data-say-reply-clear]"), box: part("[data-say-text]"), speak: part("[data-say-send]") }; })()`;

let server = null, browser = null, base = null;
const chrome = SKIP ? null : findChrome();
async function setup() {
  if (browser) return;
  assert.ok(chrome, "built pages exist but no Chrome was found (set CHROME_BIN): this must fail, not skip");
  server = await serveDist(); base = `http://127.0.0.1:${server.address().port}`;
  browser = await launch(chrome);
}
after(async () => { await browser?.close(); server?.close(); });

const TAB = `/conversations/?room=${ROOM}&full=1`, ONE = `/conversations/#circle-${ANSWERED}`;
for (const [width, height, mobile, view, path] of [
  [320, 640, true, "flat"], [320, 640, true, "flat", TAB], [320, 640, true, "flat", ONE], [360, 740, true, "flat"], [390, 844, true, "flat"], [390, 844, true, "circles"], [390, 844, true, "flat", TAB], [390, 844, true, "flat", ONE], [430, 932, true, "flat"],
  [1440, 900, false, "flat"], [1440, 900, false, "circles"], [1440, 900, false, "flat", TAB], [1440, 900, false, "flat", ONE],
]) {
  test(`Reply opens the speaking box under a line, and the room stays as wide as its card · ${width}, ${path === ONE ? "the one conversation" : path ? "the room's own tab" : view}`, { skip: SKIP, timeout: 90_000 }, async (t) => {
    await setup();
    const p = await openPage(browser, base, { width, height, mobile, view, path });
    try {
      await p.until(`!!${REPLY} && document.querySelector("[data-say-as]")?.options.length >= 2`, "the room, signed in");
      const before = await p.evalJs(MEASURE);
      assert.equal(before.docked, false);
      await p.press(REPLY, "Reply");
      await p.until(`!!${UNDER} && !document.querySelector("[data-say-reply]").hidden`, "the box under the line");
      const m = await p.evalJs(MEASURE);
      t.diagnostic(JSON.stringify({ width, view, where: path ?? "list", before, m }));
      if (process.env.SHOTS) { await p.evalJs(`document.querySelector("[data-say-as]").scrollIntoView({ block: "center", behavior: "instant" }); new Promise((ok) => setTimeout(() => ok(true), 400))`); const { data } = await p.S("Page.captureScreenshot", { format: "png" }); (await import("node:fs")).writeFileSync(join(process.env.SHOTS, `${process.env.SHOTS_TAG ?? "shot"}-${width}-${path === ONE ? "one" : path ? "tab" : view}.png`), Buffer.from(data, "base64")); }
      assert.ok(m.inside <= m.pane + 1, `the room is ${m.inside} px wide inside a ${m.pane} px pane: it is cut at the right`);
      assert.equal(m.page, 0, "and the page does not scroll sideways");
      assert.deepEqual([before.pane, before.card], [m.pane, m.card], "the card and its pane keep their width");
      assert.equal(m.lines.filter((x) => x > 1).length, 0, `every message and its time are whole: ${m.lines}`);
      for (const k of ["menu", "row", "stop", "box", "speak"]) assert.ok(m[k] !== null && m[k] <= 1, `the box's ${k} runs ${m[k]} px past the room`);
      assert.equal(m.own, 0, `Stop replying runs ${m.own} px out of its own row`);
      await p.press(`document.querySelector("[data-say-reply-clear]")`, "Stop replying");
      await p.until(`!${UNDER}`, "the box goes home");
      assert.equal((await p.evalJs(MEASURE)).inside, before.inside, "and the room is as it was");
    } finally { await p.close(); }
  });
}
