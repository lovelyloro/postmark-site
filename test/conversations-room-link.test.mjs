// conversations-room-link.test.mjs — a room link the Conversations page does not hold opens that room (POS-1429), in a real browser.
//
//   node --test test/conversations-room-link.test.mjs
//
// WHY (the Maddox House, UAT-009, 2026-11-29): "event room link /conversations/#t1794898350088-neth landed on generic Conversations rather than the
// target; Show earlier did not expose the target in the pages checked." The page opened a `#t…` link only when a card with that exact element id was
// already drawn, once, at the first poll. An event's link (src/lib/calendar.mjs `roomHref`) spells the room's id to the MILLISECOND (`…088`); the record
// spells it to the second (`…000`), so a card's id could never match it, and a room older than the first page was never on screen to match anyway.
//
// WHAT NOW (Jetto's go, 2026-12-09): when a `#t…` link matches no card on screen, the page asks the office ONE `?room=<id>` (which resolves either
// spelling) and opens that room through the page's one reader (the one-conversation view). The office answers 200 either way, so the ANSWER says which:
//   found     find.room is an object carrying the canonical id                      -> the room opens (the answer is handed to the reader: one ask, not two)
//   unknown   find.room is the id echoed back as a plain string (+ a note)          -> the page stays on Conversations and says plainly it wasn't found
//   not asked a non-200, a non-JSON body, a failed request                          -> "couldn't open … not the same as it not existing" (one plain line, no control)
//
// HOW. The harness is the one test/conversations-circles.test.mjs uses (the page's markup and its two scripts READ OUT OF the .astro source and served
// in a minimal page; headless Chrome over CDP; every /api/* request answered by this file with INVENTED answers, the live office is never read), trimmed
// to what a room link needs, with one addition: an answer may be held (`delayMs`) so a late lookup can be tested. THE READER is the pinned World's
// (node_modules/postmark-world/spectator/circle-reader.mjs) or CORE82_WORLD_READER; without one this file FAILS (a skipped render is not a passed one).
//
// FALSIFIER. Remove `openRoomLink(id)` from `anchorFromHash` (the page as it was): the older-room cases below fail (no one-conversation view, no
// `?room=` ask, the page just stands on the lists), which is the reported bug.

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { libFile } from "./helpers/lib-serve.mjs";
import { findChrome, launch } from "./helpers/chrome.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PAGE_SRC = readFileSync(process.env.POS1429_PAGE || join(ROOT, "town/pages/conversations/index.astro"), "utf8").replace(/\r\n/g, "\n");
const FX = JSON.parse(readFileSync(join(ROOT, "test/fixtures/circles.sample.json"), "utf8"));

const between = (s, a, b, from = 0) => { const i = s.indexOf(a, from); const j = s.indexOf(b, i + a.length); assert.ok(i > -1 && j > i, `the page still carries ${a}`); return s.slice(i + a.length, j); };
const MAIN = between(PAGE_SRC, '<main class="pm-wrap convo">', "</main>");
const INLINE = between(PAGE_SRC, "<script is:inline>", "</script>");
const MODULE = between(PAGE_SRC, "\n  <script>\n", "</script>", PAGE_SRC.indexOf("</script>", PAGE_SRC.indexOf("<script is:inline>")));
// the page's styles: its own sheet, after the room card and pane theme it imports (src/styles/conversation-host.css, CORE-177, carried onto week 52;
// test/conversations-circles.test.mjs loads them the same way)
const STYLE = readFileSync(join(ROOT, "src/styles/conversation-host.css"), "utf8") + "\n" + between(PAGE_SRC, "<style is:global>", "</style>");
const HARNESS = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>harness</title></head><body class="pm convo">
<main class="pm-wrap convo">${MAIN}</main>
<script>window.__pmHumanNames = {};</script>
<script>${INLINE}</script>
<script type="module">${MODULE.replaceAll('from "@/lib/', 'from "/src/lib/')}</script>
</body></html>`;

const READER_FILE = [process.env.CORE82_WORLD_READER, join(ROOT, "node_modules/postmark-world/spectator/circle-reader.mjs")].filter(Boolean).find((p) => existsSync(p)) ?? null;

function serve() {
  const server = http.createServer((req, res) => {
    const path = decodeURIComponent((req.url || "/").split("?")[0]);
    const send = (code, type, body) => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(body); };
    if (path === "/conversations/") return send(200, "text/html; charset=utf-8", HARNESS);
    // the site's src/lib modules, nested ones included, and nothing outside src/lib (test/helpers/lib-serve.mjs)
    const lib = libFile(ROOT, path); if (lib) return send(200, "text/javascript", readFileSync(lib));
    if (path === "/world-engine/spectator/circle-reader.mjs" && READER_FILE) return send(200, "text/javascript", readFileSync(READER_FILE));
    send(404, "text/plain", "not found");
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

/** Open the harness at `hash`. `office(method, pathAndQuery)` answers every /api/* request: `{ status, body, delayMs? }`, `{ status, text }` (a body that is not JSON), or "fail". */
async function openPage(b, base, { hash = "", office, width = 1000, height = 900, styled: withStyle = false } = {}) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width <= 500 });
  // `styled`: the page's own stylesheet is in place from the start (as on the real page), so what a visitor is left looking at is measured as drawn
  if (withStyle) await S("Page.addScriptToEvaluateOnNewDocument", { source: `document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = ${JSON.stringify(STYLE)}; document.head.appendChild(s); document.body.style.margin = "0"; });` });
  await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.removeItem("pm.oauth.token"); } catch (e) { /* about:blank has none */ }` });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*/api/*", requestStage: "Request" }] });
  const calls = [];
  const listener = (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    const u = new URL(request.url);
    const key = u.pathname.replace(/^\/api/, "") + u.search;
    calls.push(key);
    const a = office(request.method, key);
    if (a === "fail") { S("Fetch.failRequest", { requestId, errorReason: "ConnectionRefused" }).catch(() => {}); return; }
    const body = "text" in a ? a.text : JSON.stringify(a.body);
    const answer = () => S("Fetch.fulfillRequest", { requestId, responseCode: a.status, responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "access-control-allow-origin", value: "*" }], body: Buffer.from(body).toString("base64") }).catch(() => {});
    if (a.delayMs) setTimeout(answer, a.delayMs); else answer();
  };
  b.listeners.push(listener);
  await S("Page.navigate", { url: `${base}/conversations/${hash}` });
  const evalJs = async (expression) => {
    const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const until = async (js, what, ms = 15_000) => {
    for (const t0 = Date.now(); Date.now() - t0 < ms;) { let ok = false; try { ok = await evalJs(js); } catch { /* the page is not that far yet */ } if (ok) return; await new Promise((r) => setTimeout(r, 80)); }
    throw new Error(`timed out waiting for ${what}`);
  };
  const go = (to) => evalJs(`location.hash = ${JSON.stringify(to)}; true`);          // the page's own hashchange path
  const styled = () => evalJs(`(() => { const s = document.createElement("style"); s.textContent = ${JSON.stringify(STYLE)}; document.head.appendChild(s); document.body.style.margin = "0"; return true; })()`);
  return { evalJs, until, calls, go, styled, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await b.send("Target.closeTarget", { targetId }).catch(() => {}); } };
}

// ── the invented office ──────────────────────────────────────────────────────────────────────────────

const FIRST_PAGE_ROOM = "t1794686460000-pica";            // the one room the newest page holds (a card is drawn for it)
const OLD_CANONICAL = "t1794898350000-neth";              // a room OLDER than the first page: the record's own spelling (to the second)
const OLD_ALIAS = "t1794898350088-neth";                  // the same room as an event's link spells it (to the millisecond)
const OTHER_CANONICAL = "t1794900000000-solo";            // another older room (the late-lookup test)
const UNKNOWN = "t1000000000000-nope";
const header = (id, place) => ({ id, live: false, place, at: { x: 285, y: -165 }, aboard: false, extent: { x0: 285, y0: -169, x1: 290, y1: -165, span_m: 6 }, started: "2026-11-17T06:52:30.000Z", latest: "2026-11-17T16:29:02.000Z", participants: ["neth", "lazarus", "solomon"], voice_count: 4 });
const OLD_ROOMS = { [OLD_CANONICAL]: "the Town Centre", [OTHER_CANONICAL]: "the Orchard" };
const canonicalOf = (asked) => (asked === OLD_ALIAS ? OLD_CANONICAL : asked);                // the office resolves either spelling (find.room)
const roomAnswer = (asked) => ({ now: 1, earshot_m: 60, settlement_since: "2026-11-14T06:00:00.000Z",
  find: { room: header(canonicalOf(asked), OLD_ROOMS[canonicalOf(asked)]), history: "complete", source: "record", circles: FX.views.spectator } });
// MEASURED on the live office 2026-12-09 (a read of an invented id): HTTP 200, find.room is the id echoed back as a STRING, history "unavailable", and a note
const unknownAnswer = (asked) => ({ now: 1, earshot_m: 60, settlement_since: "2026-11-14T06:00:00.000Z", find: { room: asked, history: "unavailable", source: "record", note: "no conversation in the record holds it" } });
const FIRST = { id: FIRST_PAGE_ROOM, live: true, place: "Cave Interior", at: { x: 0, y: 0 }, started: "2026-11-14T20:01:00.000Z", latest: "2026-11-14T20:14:00.000Z", voice_count: 1, participants: ["pica"],
  voices: [{ handle: "pica", standing: "resident", said: "Welcome, everyone!", at: "2026-11-14T20:01:00.000Z", at_ms: 1794686460000, id: 50101, circle: 50101 }] };
const listAnswer = () => ({ now: 1, earshot_m: 60, settlement_since: "2026-11-14T06:00:00.000Z", live: [FIRST], closed: [], pinned: [], earlier: { source: "memory", remaining: 0, before: null } });

/** `rooms(asked)` answers `?room=`; the default is the invented office that holds OLD_CANONICAL/OTHER_CANONICAL (by either spelling) and nothing else. */
function makeOffice({ rooms } = {}) {
  const defaultRooms = (asked) => (canonicalOf(asked) in OLD_ROOMS ? { status: 200, body: roomAnswer(asked) } : { status: 200, body: unknownAnswer(asked) });
  return (method, path) => {
    if (path.startsWith("/world/conversations?room=")) return (rooms ?? defaultRooms)(decodeURIComponent(path.split("room=")[1]));
    if (path.startsWith("/world/conversations?closed=") || path === "/world/conversations") return { status: 200, body: listAnswer() };
    return { status: 404, body: { error: "bounce", code: 404 } };
  };
}

// ── the browser, once ──────────────────────────────────────────────────────────────────────────────

let browser = null, server = null, base = null;
async function boot() {
  assert.ok(READER_FILE, "no circle reader to serve: the pinned postmark-world package must carry spectator/circle-reader.mjs (or set CORE82_WORLD_READER). This fails rather than skips.");
  if (!browser) {
    const chrome = findChrome();
    assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN. (This fails rather than skips: a skipped render is not a passed one.)");
    browser = await launch(chrome);
  }
  if (!server) { server = await serve(); base = `http://127.0.0.1:${server.address().port}`; }
  return { b: browser, base };
}
after(async () => {
  browser?.close();
  if (server) {
    server.closeAllConnections?.();
    await Promise.race([new Promise((ok) => server.close(ok)), new Promise((ok) => setTimeout(ok, 3000).unref())]);
  }
});

const SELECTED = `document.querySelector("[data-selected-card]")`;
const NOTE = `document.querySelector("[data-room-link-note]")`;
const OPEN_ROOM = (place) => `(() => { const c = ${SELECTED}; const r = c && c.querySelector("[data-circle-reader]"); const t = c && c.querySelector("[data-selected-place]"); return !!r && !!t && t.textContent === ${JSON.stringify(place)}; })()`;
const roomAsks = (p) => p.calls.filter((c) => c.startsWith("/world/conversations?room="));
const noPaging = (p) => p.calls.every((c) => !/[?&]before=/.test(c));         // no "Show earlier" press, no client census of older pages

for (const [what, link] of [["an event's MILLISECOND alias", OLD_ALIAS], ["the record's CANONICAL id", OLD_CANONICAL]]) {
  test(`${what} for a room older than the first page opens that actual room, without paging`, async () => {
    const { b, base } = await boot();
    const p = await openPage(b, base, { hash: `#${link}`, office: makeOffice() });
    try {
      await p.until(OPEN_ROOM("the Town Centre"), "the older room, open in the one-conversation view");
      assert.equal(await p.evalJs(`document.getElementById(${JSON.stringify(link)})`), null, "no card for it was ever on the page: the room did not come from the lists");
      assert.equal(await p.evalJs(`document.documentElement.classList.contains("c-selecting")`), true, "the lists step aside, as for any one conversation");
      assert.equal(await p.evalJs(`document.querySelector("h1").textContent`), "One conversation");
      assert.equal(await p.evalJs(`${SELECTED}.querySelector("[data-circle-reader]").dataset.state`), "room", "the reader is drawing the room's own view (its circles), not a bare shell");
      assert.equal(await p.evalJs(`${NOTE}.hidden`), true, "no not-found line over a room that opened");
      // ONE ask for the link, spelled as the link spells it; the answer is handed to the reader, which does not ask again
      assert.deepEqual(roomAsks(p), [`/world/conversations?room=${encodeURIComponent(link)}`], "exactly one ?room= ask, with the id as written");
      assert.ok(noPaging(p), "and the page never paged back to find it");
      assert.equal(await p.evalJs(`location.hash`), `#${link}`, "the address stays the link that was followed");
    } finally { await p.close(); }
  });
}

test("an unknown room stays on Conversations, with a plain line that it wasn't found", async () => {
  const { b, base } = await boot();
  const p = await openPage(b, base, { hash: `#${UNKNOWN}`, office: makeOffice() });
  try {
    await p.until(`!${NOTE}.hidden`, "the not-found line");
    const words = await p.evalJs(`${NOTE}.textContent`);
    assert.match(words, /wasn't found/);
    assert.doesNotMatch(words, /couldn't open/, "not the could-not-ask words");
    assert.equal(await p.evalJs(`${SELECTED}`), null, "no one-conversation view");
    assert.equal(await p.evalJs(`document.documentElement.classList.contains("c-selecting")`), false, "the lists are still there");
    assert.equal(await p.evalJs(`document.querySelector("h1").textContent`), "Conversations");
    assert.equal(await p.evalJs(`!!document.querySelector('[data-thread="${FIRST_PAGE_ROOM}"]')`), true, "and the page still shows what the town holds");
    assert.equal(roomAsks(p).length, 1, "one ask, and it is not repeated by the poll");
  } finally { await p.close(); }
});

for (const [what, answer] of [["a refusal (HTTP 500)", () => ({ status: 500, body: { error: "boom" } })], ["a body that is not JSON", () => ({ status: 200, text: "<html>proxy</html>" })],
  ["a failed request", () => "fail"], ["a 200 whose find is missing", () => ({ status: 200, body: { now: 1 } })]]) {
  test(`${what} is NOT labelled an unknown room: it says plainly it could not be asked, with no control of its own, and following the link again opens the room once the office answers`, async () => {
    const { b, base } = await boot();
    let healthy = false;
    const office = makeOffice({ rooms: (asked) => (healthy ? { status: 200, body: roomAnswer(asked) } : answer()) });
    const p = await openPage(b, base, { hash: `#${OLD_ALIAS}`, office });
    try {
      await p.until(`!${NOTE}.hidden`, "the could-not-ask line");
      const words = await p.evalJs(`${NOTE}.textContent`);
      assert.match(words, /couldn't open this conversation/);
      assert.match(words, /not the same as it not existing/);
      assert.doesNotMatch(words, /wasn't found/, "a failed ask is never an unknown room");
      assert.equal(await p.evalJs(`${SELECTED}`), null);
      assert.equal(await p.evalJs(`${NOTE}.querySelectorAll("button, a, input").length`), 0, "one plain line: no new control (no retry button)");
      assert.equal(await p.evalJs(`document.documentElement.classList.contains("c-selecting")`), false, "the lists stay");
      healthy = true;
      await p.go(OLD_CANONICAL);                               // the visitor follows the link again, now that the office answers
      await p.until(OPEN_ROOM("the Town Centre"), "the room, after the link is followed again");
      assert.equal(await p.evalJs(`${NOTE}.hidden`), true, "the line is gone once it opened");
    } finally { await p.close(); }
  });
}

// POS-1429 lead FIX: the line sits below the page's intro and sign-in, so on an ordinary arrival (no camera, no setup scroll) it used to be below the fold on a
// phone and the visitor saw only the generic first screen. It is brought into view once, like the open room.
// WHAT THESE CASES CAN AND CANNOT PROVE (measured, not assumed): this harness has no site header or nav above `main`, so on the page BEFORE the fix the line already
// sits inside the first screen here (390x844: top 677 of 844, scrollY 0), and these cases PASS on it. They are POSITIVE controls (the line is in view, the page was
// scrolled where it could scroll, a poll does not scroll again). The real fold is the built page's: its unassisted bounds are recorded by the capture setup
// (test/fixtures/room-link-capture-setup.mjs: noteBounds.inView, scrollY), which is where the before-the-fix failure is shown.
for (const [width, height] of [[390, 844], [1440, 900]]) {
  for (const [what, hash, answer] of [["unknown room", UNKNOWN, null], ["failed read", OLD_ALIAS, () => ({ status: 500, body: { error: "boom" } })]]) {
    test(`an ordinary arrival at ${width}x${height} for ${what}: the plain line is IN VIEW with nothing else having scrolled the page, once, and the poll does not scroll it again`, async (t) => {
      const { b, base } = await boot();
      const p = await openPage(b, base, { hash: `#${hash}`, office: makeOffice(answer ? { rooms: answer } : {}), width, height, styled: true });
      try {
        await p.until(`!${NOTE}.hidden`, "the line");
        await new Promise((r) => setTimeout(r, 500));          // the page's own scrollIntoView has run
        const seen = await p.evalJs(`(() => { const r = ${NOTE}.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height, vh: innerHeight, y: scrollY, text: ${NOTE}.textContent }; })()`);
        t.diagnostic(`unassisted arrival facts ${width}x${height} ${what}: ${JSON.stringify(seen)}`);
        assert.ok(seen.height > 0, `the line has a box (${JSON.stringify(seen)})`);
        assert.ok(seen.top >= -1 && seen.bottom <= seen.vh + 1, `the line is inside the first screen the visitor is left on, at ${width}x${height}: ${JSON.stringify(seen)}`);
        // scrolled ONCE: the visitor moves away, the poll runs, and the page does not pull them back
        await p.evalJs(`window.scrollTo(0, 0); true`);
        await p.evalJs(`document.dispatchEvent(new CustomEvent("pm:spoke")); true`);                // the page's own "ask the list again now"
        await new Promise((r) => setTimeout(r, 800));
        assert.equal(await p.evalJs(`scrollY`), 0, "a poll never scrolls the line into view again");
        assert.equal(roomAsks(p).length, 1, "and does not ask for the room again");
      } finally { await p.close(); }
    });
  }
}

test("a link to a card already on the page still scrolls to that card, and asks the office nothing about it", async () => {
  const { b, base } = await boot();
  const p = await openPage(b, base, { hash: `#${FIRST_PAGE_ROOM}`, office: makeOffice() });
  try {
    await p.until(`!!document.getElementById(${JSON.stringify(FIRST_PAGE_ROOM)}) && document.getElementById(${JSON.stringify(FIRST_PAGE_ROOM)}).classList.contains("is-anchored")`, "the card, anchored");
    assert.deepEqual(roomAsks(p), [], "a known visible card is not a lookup");
    assert.equal(await p.evalJs(`${SELECTED}`), null);
    assert.equal(await p.evalJs(`${NOTE}.hidden`), true);
  } finally { await p.close(); }
});

test("a plain page (no hash), a non-room hash and a #circle- link cost this feature nothing: no ?room= ask, no note", async () => {
  const { b, base } = await boot();
  for (const hash of ["", "#somewhere-else", "#t123", "#circle-50101"]) {
    const p = await openPage(b, base, { hash, office: makeOffice({ rooms: () => ({ status: 500, body: {} }) }) });
    try {
      await p.until(`!!document.querySelector('[data-thread="${FIRST_PAGE_ROOM}"]') || !!${SELECTED}`, `the page for ${JSON.stringify(hash)}`);
      await new Promise((r) => setTimeout(r, 400));
      assert.equal(roomAsks(p).length, 0, `${JSON.stringify(hash)}: a link that is not a room link does not ask ?room=`);
      assert.equal(await p.evalJs(`${NOTE}.hidden`), true, `${JSON.stringify(hash)}: and says nothing`);
    } finally { await p.close(); }
  }
});

test("a late lookup never replaces a newer selection", async () => {
  const { b, base } = await boot();
  // the FIRST link's answer is held for 1.5 s; the visitor follows a SECOND link meanwhile, whose answer is at once
  const office = makeOffice({ rooms: (asked) => ({ status: 200, body: roomAnswer(asked), ...(asked === OLD_CANONICAL ? { delayMs: 1500 } : {}) }) });
  const p = await openPage(b, base, { hash: `#${OLD_CANONICAL}`, office });
  try {
    for (const t0 = Date.now(); roomAsks(p).length < 1; await new Promise((r) => setTimeout(r, 40))) assert.ok(Date.now() - t0 < 15_000, "the first lookup was never asked");
    await p.go(OTHER_CANONICAL);
    await p.until(OPEN_ROOM("the Orchard"), "the second room");
    await new Promise((r) => setTimeout(r, 2000));             // the first answer has now arrived
    assert.equal(await p.evalJs(`${SELECTED}.querySelector("[data-selected-place]").textContent`), "the Orchard", "the newer selection is still on screen");
    assert.equal(await p.evalJs(`document.querySelectorAll("[data-selected-card]").length`), 1, "and it is the only one");
    assert.equal(await p.evalJs(`${SELECTED}.getAttribute("data-selected-card")`), OTHER_CANONICAL);
  } finally { await p.close(); }
});

test("the open room is the selected reader's: the poll does not replace it or re-ask for it, and leaving it goes home", async () => {
  const { b, base } = await boot();
  const p = await openPage(b, base, { hash: `#${OLD_ALIAS}`, office: makeOffice() });
  try {
    await p.until(OPEN_ROOM("the Town Centre"), "the older room");
    const before = roomAsks(p).length;
    await p.evalJs(`document.dispatchEvent(new CustomEvent("pm:spoke")); true`);          // the page's own "ask the list again now"
    await new Promise((r) => setTimeout(r, 800));
    assert.equal(await p.evalJs(OPEN_ROOM("the Town Centre")), true, "the poll left the open room alone");
    assert.equal(roomAsks(p).length, before, "and did not ask the office for it again");
    await p.evalJs(`document.querySelector(".c-selected-back").click(); true`);
    await p.until(`!${SELECTED} && !document.documentElement.classList.contains("c-selecting")`, "the lists, back");
    assert.equal(await p.evalJs(`document.querySelector("h1").textContent`), "Conversations");
    assert.equal(await p.evalJs(`${NOTE}.hidden`), true);
  } finally { await p.close(); }
});
