// conversations-pin.test.mjs — the Musical-Chairs Mantis: a reader can PAUSE the Conversations page's updates, and can PIN one conversation so the town's talk
// never moves it.
//
//   node --test test/conversations-pin.test.mjs
//
// THE BUG. The office serves the live conversations newest voice first (postmark-office src/voices.mjs, the page's read: live.sort by latest, newest
// first) and the page keeps that order, moving only the cards out of place. At a busy gathering that is every few seconds, and the card that moves is
// the reader's OWN: someone in their room speaks, the room is lifted out and put back at the top, the browser's scroll anchor goes with it, and the
// reader is left looking at whichever room slid into the gap. Reproduced live on the town, 2026-12-06: reading "aboard the Post Office", one voice
// there, and "Welcome Lounge, Pando Plains" was under the eye, the room 1,724 px above. Postmark#4992 asked for a pin as a suggestion; this is the
// same need held to WCAG 2.2 SC 2.2.2 Pause, Stop, Hide (Level A): content that updates on its own, beside other content, needs a way for the user
// to stop it.
//
// HOW. The page's own markup, its two scripts and its stylesheet are READ OUT OF the .astro source and served in a minimal harness page, exactly as
// conversations-circles.test.mjs does (no build needed). Headless Chrome is driven over CDP and every /api/* request is answered with INVENTED
// rooms, residents and words; the live office is never read. MANTIS_PAGE (a file path) points a run at a COPY of the page, which is how these were
// seen red on main before the pin existed. A Chrome that cannot be found FAILS the file (a skipped render is not a passed one).

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { libFile } from "./helpers/lib-serve.mjs";
import { findChrome, launch } from "./helpers/chrome.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PAGE_SRC = readFileSync(process.env.MANTIS_PAGE || join(ROOT, "town/pages/conversations/index.astro"), "utf8").replace(/\r\n/g, "\n");
const between = (s, a, b, from = 0) => { const i = s.indexOf(a, from); const j = s.indexOf(b, i + a.length); assert.ok(i > -1 && j > i, `the page still carries ${a}`); return s.slice(i + a.length, j); };
const MAIN = between(PAGE_SRC, '<main class="pm-wrap convo">', "</main>");
const INLINE = between(PAGE_SRC, "<script is:inline>", "</script>");
const MODULE = between(PAGE_SRC, "\n  <script>\n", "</script>", PAGE_SRC.indexOf("</script>", PAGE_SRC.indexOf("<script is:inline>")));
// the page's styles: its own sheet, after the room card and pane theme it imports (src/styles/conversation-host.css, CORE-177, carried onto week 52;
// test/conversations-circles.test.mjs loads them the same way), so a pinned room's pane has the heights the page really gives it
const STYLE = readFileSync(join(ROOT, "src/styles/conversation-host.css"), "utf8") + "\n" + between(PAGE_SRC, "<style is:global>", "</style>");
const HARNESS = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>harness</title></head><body class="pm convo">
<main class="pm-wrap convo">${MAIN}</main>
<script>window.__pmHumanNames = {};</script>
<script>${INLINE}</script>
<script type="module">${MODULE.replaceAll('from "@/lib/', 'from "/src/lib/')}</script>
</body></html>`;
const HAS_READER = false, READER_FILE = null;
let RESIDENTS_META = null, RESIDENTS_META_DELAY_MS = 0;
function serve({ withReader }) {
  const server = http.createServer((req, res) => {
    const path = decodeURIComponent((req.url || "/").split("?")[0]);
    const send = (code, type, body) => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(body); };
    if (path === "/world-engine/residents-meta.json" && RESIDENTS_META) { setTimeout(() => send(200, "application/json", JSON.stringify(RESIDENTS_META)), RESIDENTS_META_DELAY_MS); return; }
    if (path === "/conversations/") { pageLoads++; return send(200, "text/html; charset=utf-8", HARNESS); }
    // the site's src/lib modules, nested ones included, and nothing outside src/lib (test/helpers/lib-serve.mjs)
    const lib = libFile(ROOT, path); if (lib) return send(200, "text/javascript", readFileSync(lib));
    if (path === "/world-engine/spectator/circle-reader.mjs" && withReader && HAS_READER) return send(200, "text/javascript", readFileSync(READER_FILE));
    send(404, "text/plain", "not found");
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}


// POS-1716: how many times the page itself has been loaded from this server, across the run (a test reads the difference)
let pageLoads = 0;
// `clearPin` (POS-1716): the pin an earlier test left for this origin is cleared BEFORE the page's first script, once per tab (a later reload in the same
// tab keeps whatever pin the test made since, as a reader's would). It replaces clearing it with a reload: that reload was a second navigation of the page,
// and the harness's next evaluation (`styled()`'s document.head.appendChild) could land on a document caught mid-navigation, with no head
// (Site #672's run 50377057687, attempt 3: "Cannot read properties of null (reading 'appendChild')").
async function openPage(b, base, { hash = "", office, signedIn = false, width = 1000, height = 900, clearPin = false } = {}) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  if (signedIn) await S("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented-token", obtained: Date.now(), expires_in: 3600 })); window.__pwned = 0;` });
  // CORE-156: a visitor is really signed out. The pages of one run share a browser profile, so a token an earlier signed-in page left for this origin is removed.
  else await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.removeItem("pm.oauth.token"); } catch (e) { /* about:blank has none */ } window.__pwned = 0;` });
  if (clearPin) await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { if (location.pathname === "/conversations/" && !sessionStorage.getItem("pos1716.pin-cleared")) { localStorage.removeItem("pm.conversations.pinned"); sessionStorage.setItem("pos1716.pin-cleared", "1"); } } catch (e) { /* about:blank has none */ }` });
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
  const styled = () => evalJs(`(() => { const s = document.createElement("style"); s.textContent = ${JSON.stringify(STYLE)}; document.head.appendChild(s); document.body.style.margin = "0"; return true; })()`);
  return { evalJs, until, calls, tick, poll, styled, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await b.send("Target.closeTarget", { targetId }).catch(() => {}); } };
}


// ── the invented town: three rooms talking at once (invented places, residents and words) ──────────────────────────────────────

const T0 = Date.parse("2026-12-06T19:00:00.000Z"), MIN = 60_000;
const ROOMS = [["t-inn", "the Lantern Inn", ["ash-a", "birch-b", "cedar-c"]], ["t-mill", "the Mill Steps", ["elm-e", "fern-f", "gale-g"]], ["t-quay", "the Quay", ["heath-h", "iris-i", "juniper-j"]]];
function town() {
  let id = 70000;
  const rooms = {};
  ROOMS.forEach(([rid, place, people], k) => {
    rooms[rid] = { id: rid, place, voices: Array.from({ length: 22 }, (_, i) => { const at = T0 + k * 7 * MIN + i * MIN; return { id: ++id, handle: people[i % people.length], standing: "the-town/resident", said: `${place}: invented line ${i + 1}.`, at_ms: at }; }) };
  });
  const st = { rooms, closed: [], pinned: [], down: false, archive: [], nextId: () => ++id };
  st.say = (rid, said) => { const r = st.rooms[rid]; const last = Math.max(...Object.values(st.rooms).flatMap((x) => x.voices.map((v) => v.at_ms))); r.voices.push({ id: st.nextId(), handle: r.voices[0].handle, standing: "the-town/resident", said, at_ms: last + MIN }); };
  st.settle = (rid) => { const r = st.rooms[rid]; delete st.rooms[rid]; st.closed.push(r); };
  return st;
}
const iso = (ms) => new Date(ms).toISOString();
const threadOf = (r, live) => ({ id: r.id, live, place: r.place, at: r.at === undefined ? { x: 0, y: 0 } : r.at, started: iso(r.voices[0].at_ms), latest: iso(r.voices.at(-1).at_ms), voice_count: r.voices.length,
  participants: [...new Set(r.voices.map((v) => v.handle))], voices: r.voices.map((v) => ({ ...v, at: iso(v.at_ms) })) });
// THE OFFICE'S ORDER: live conversations newest voice first (postmark-office, the page's read)
const answer = (st, older) => ({ now: 1, earshot_m: 60, settlement_since: "2026-12-06T06:00:00.000Z",
  live: Object.values(st.rooms).sort((a, b) => b.voices.at(-1).at_ms - a.voices.at(-1).at_ms).map((r) => threadOf(r, true)),
  // the newest page of finished rooms, or (asked with before=) the older page behind "Show earlier"
  closed: (older ? st.archive : st.closed).map((r) => threadOf(r, false)), pinned: st.pinned,
  earlier: older || !st.archive.length ? { source: "memory", remaining: 0, before: null } : { source: "memory", remaining: st.archive.length, before: "2026-12-06T08:00:00.000Z" } });
const office = (st) => (method, path) => {
  if (!path.startsWith("/world/conversations") || /[?&](room|circle)=/.test(path)) return { status: 404, body: { error: "bounce", code: 404 } };
  if (st.down) return { status: 503, body: { error: "the office is resting", code: 503 } };
  return { status: 200, body: answer(st, /[?&]before=/.test(path)) };
};

let browser = null, server = null;
async function boot() {
  if (!browser) { const chrome = findChrome(); assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN. (This fails rather than skips.)"); browser = await launch(chrome); }
  if (!server) { const s = await serve({ withReader: false }); server = { s, base: `http://127.0.0.1:${s.address().port}` }; }
  return { b: browser, base: server.base };
}
after(async () => { browser?.close(); if (server) { server.s.closeAllConnections?.(); await Promise.race([new Promise((ok) => server.s.close(ok)), new Promise((ok) => setTimeout(ok, 3000).unref())]); } });

const CARD = (rid) => `document.querySelector('[data-thread="${rid}"]')`;
const ORDER = `[...document.querySelectorAll("[data-live] .c-thread")].map((c) => c.getAttribute("data-thread"))`;
const PIN = (rid) => `${CARD(rid)}.querySelector("[data-pin]")`;
const READY = `(() => [...document.querySelectorAll("[data-live] .c-thread")].length === 3 && !!document.querySelector('[data-thread="t-mill"] .c-voice'))()`;
// what the reader sees: the room and the line under a point of the screen, where the pinned room sits, and its own scroll
const EYE = (y) => `(() => { const el = document.elementFromPoint(innerWidth / 2, ${y}); const c = el && el.closest(".c-thread"); const v = el && el.closest(".c-voice");
  return { room: c ? c.getAttribute("data-thread") : null, line: v ? v.querySelector(".c-said")?.textContent : null }; })()`;
const AT = (rid) => `(() => { const c = ${CARD(rid)}; if (!c) return null; const l = c.querySelector(".c-voices"); return { top: Math.round(c.getBoundingClientRect().top), scroll: Math.round(l.scrollTop), height: Math.round(l.clientHeight), held: !!c.closest("[data-held]"), mark: c.__mantis || null }; })()`;
// the reader reads part-way up the room (not at its newest line, so the room's own talk does not scroll them down)
const READ_UP = (rid) => `(() => { const l = ${CARD(rid)}.querySelector(".c-voices"); const rows = l.querySelectorAll(".c-voice"); l.scrollTop = rows[9].offsetTop - l.offsetTop; ${CARD(rid)}.__mantis = "the same node"; return true; })()`;
const settle = () => new Promise((r) => setTimeout(r, 350));

async function pinnedPage(width, height) {
  const { b, base } = await boot();
  const st = town();
  // the tests of one run share a browser profile: a pin an earlier test left for this origin is cleared, so each starts with none (before the page's
  // first script, with no reload: POS-1716)
  const p = await openPage(b, base, { office: office(st), width, height, clearPin: true });
  await p.until(`document.readyState === "complete"`, "the page");
  await p.until(READY, "three live rooms");
  await p.styled(); await settle();
  return { p, st };
}

// POS-1716's regression. Site #672's CI (run 50377057687, attempt 3) failed "MANTIS · PAUSE on a phone" in this setup, in `styled()`:
// "Cannot read properties of null (reading 'appendChild')", the harness's document.head on a document caught mid-navigation. The setup's only
// navigation after the first was its own reload, made to clear a pin an earlier test left; its "three live rooms" wait could also come true on the page
// it had asked to reload. The setup now clears that pin before the page's first script, so there is no second navigation for an evaluation to meet.
// CAN FAIL: a setup that reloads loads the page twice, and this test reads every load the server answered.
test("POS-1716 · pinnedPage loads the page ONCE (no reload for an evaluation to land in) and still starts with no pin, styled, on the page it loaded", async () => {
  const { b, base } = await boot();
  // an earlier test's page leaves a pin for this origin, as a pinned room would
  const prev = await openPage(b, base, { office: office(town()), width: 390, height: 844 });
  try {
    await prev.until(`document.readyState === "complete"`, "an earlier page");
    await prev.evalJs(`localStorage.setItem("pm.conversations.pinned", "t-mill"); true`);
  } finally { await prev.close(); }
  const before = pageLoads;
  const { p } = await pinnedPage(390, 844);
  try {
    assert.equal(pageLoads - before, 1, "the page was loaded once: no reload");
    assert.equal(await p.evalJs(`performance.getEntriesByType("navigation")[0]?.type ?? null`), "navigate", "the page it loaded, not a reload of it");
    assert.equal(await p.evalJs(`localStorage.getItem("pm.conversations.pinned")`), null, "the earlier test's pin is cleared");
    assert.equal(await p.evalJs(`[...document.querySelectorAll("style")].some((s) => s.textContent === ${JSON.stringify(STYLE)})`), true, "and the page's stylesheet is on it");
    // a reload the test makes later in the same tab keeps a pin made since (only the first load clears), as the tests that reload to check a pin rely on
    await p.evalJs(`localStorage.setItem("pm.conversations.pinned", "t-quay"); window.__beforeReload = 1; location.reload(); true`);
    await p.until(`!window.__beforeReload && document.readyState === "complete"`, "the reloaded page");
    assert.equal(await p.evalJs(`localStorage.getItem("pm.conversations.pinned")`), "t-quay", "a later reload in the same tab keeps the pin");
  } finally { await p.close(); }
});

// POS-1716's review (Finding 1 on #682): the same race sat at this file's other reloads, whose waits ("two live rooms", "the Lantern Inn pinned") were
// already true on the document being reloaded. Locally Chrome replaces that document within ~10 ms, so a browser run can't catch it on demand; this reads
// the file instead. Every in-page reload marks the old document, and the wait after it needs the mark gone (a reload that fails to happen then times out).
// CAN FAIL: a `location.reload()` evaluated without the mark, or followed by a wait that doesn't require the mark gone.
test("POS-1716 · every reload in this file waits for the NEW document (the old one is marked, and the wait needs the mark gone)", () => {
  const lines = readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n");
  const reload = new RegExp("evalJs\\(`[^`]*location\\.reload\\(\\)");
  const sites = lines.flatMap((l, i) => (reload.test(l) ? [i] : []));
  assert.ok(sites.length >= 3, `this file's reloads are found (${sites.length}): the regression's own, "a reader who comes back" and "a reload keeps it"`);
  const unmarked = sites.filter((i) => {
    const wait = lines.slice(i + 1, i + 4).find((l) => l.includes("p.until("));
    return !lines[i].includes("window.__beforeReload = 1") || !wait?.includes("!window.__beforeReload");
  }).map((i) => `line ${i + 1}: ${lines[i].trim()}`);
  assert.deepEqual(unmarked, [], "each reload marks the old document and its wait needs the mark gone");
});

for (const [label, width, height] of [["a laptop", 1280, 900], ["a phone", 390, 844]]) {
  test(`MANTIS · on ${label}: a pinned room stays under the reader while its OWN room and every other room speak (the card, the line, the scroll)`, async () => {
    const { p, st } = await pinnedPage(width, height);
    try {
      assert.ok(await p.evalJs(`!!${PIN("t-mill")}`), "every room offers a Pin");
      // the reader is part-way up the room when they decide to pin it: pressing Pin keeps their place in it
      await p.evalJs(READ_UP("t-mill")); await settle();
      const reading = await p.evalJs(AT("t-mill"));
      await p.evalJs(`${PIN("t-mill")}.click(); true`);
      await p.until(`!!document.querySelector('[data-held] [data-thread="t-mill"]')`, "the Mill Steps in the pinned box");
      await settle();
      const pinned = await p.evalJs(AT("t-mill"));
      assert.equal(pinned.mark, "the same node", "Pin moves the card the reader is in, it does not rebuild it");
      assert.equal(pinned.scroll, reading.scroll, "pressing Pin keeps the reader's place inside the room");
      const y = Math.round(height * 0.45);
      const before = await p.evalJs(AT("t-mill")), eye = await p.evalJs(EYE(y));
      assert.equal(eye.room, "t-mill", "the reader is looking at the Mill Steps");
      assert.equal(await p.evalJs(`${PIN("t-mill")}.getAttribute("aria-pressed")`), "true");
      // POS-1726: Pin is an icon; its name stays "Pin" and its pressed state says it is pinned, the pin drawn filled, the title saying what a press does now
      assert.deepEqual(await p.evalJs(`(() => { const b = ${PIN("t-mill")}; return [b.getAttribute("aria-label"), b.querySelector("svg[data-icon]").getAttribute("data-icon"), b.title.split(":")[0]]; })()`), ["Pin", "pinned", "Unpin"]);
      let n = 0;
      for (const [rid, what] of [["t-mill", "the reader's own room"], ["t-quay", "another room"], ["t-inn", "a third room"], ["t-mill", "their own room again"]]) {
        st.say(rid, `${rid}: a new invented line ${++n}.`);
        const said = n;
        await p.poll();
        await p.until(`[...document.querySelectorAll(".c-said")].some((s) => s.textContent.endsWith("line ${said}."))`, `voice ${said} drawn`);
        await settle();
        const now = await p.evalJs(AT("t-mill"));
        assert.equal(now.held, true, `after a voice in ${what}: still pinned`);
        assert.equal(now.mark, "the same node", `after a voice in ${what}: the same card (its open circles, scroll and focus came with it), not a rebuilt one`);
        assert.equal(now.top, before.top, `after a voice in ${what}: the room has not moved on the screen (${before.top}px → ${now.top}px)`);
        assert.equal(now.scroll, before.scroll, `after a voice in ${what}: the reader's place inside the room has not moved`);
        assert.deepEqual(await p.evalJs(EYE(y)), eye, `after a voice in ${what}: the same room and the same line are under the reader's eye`);
      }
      // the lists below keep the office's order, without the pinned room in them (it is drawn once, not twice)
      assert.deepEqual(await p.evalJs(`[...document.querySelectorAll("[data-live] .c-thread")].map((c) => c.getAttribute("data-thread"))`), ["t-inn", "t-quay"], "Happening now: the office's order, the pinned room drawn once (in its box)");
      assert.equal(await p.evalJs(`document.querySelectorAll('[data-thread="t-mill"]').length`), 1);
    } finally { await p.close(); }
  });
}

test("MANTIS · settlement: the pin follows its room into the record and says so, keeps the reading height, and never leaves an empty pin", async () => {
  const { p, st } = await pinnedPage(390, 844);
  try {
    await p.evalJs(`${PIN("t-mill")}.click(); true`);
    await p.until(`!!document.querySelector('[data-held] [data-thread="t-mill"]')`, "pinned");
    await p.evalJs(READ_UP("t-mill")); await settle();
    const before = await p.evalJs(AT("t-mill"));
    assert.equal(await p.evalJs(`document.querySelector("[data-held-note]").hidden`), true, "a live pinned room needs no note");
    // settlement: the room finishes (same id, live: false) and the office serves it among the finished conversations
    st.settle("t-mill"); await p.poll();
    await p.until(`!${CARD("t-mill")}.classList.contains("is-live")`, "the room is finished");
    await settle();
    const settled = await p.evalJs(AT("t-mill"));
    assert.equal(settled.held, true, "still pinned when it settles");
    assert.equal(settled.mark, "the same node");
    assert.equal(settled.height, before.height, "the reading box keeps its height when the room finishes (no jump under the reader)");
    assert.equal(settled.scroll, before.scroll, "and the reader's place in it");
    assert.match(await p.evalJs(`document.querySelector("[data-held-note]").textContent`), /settled and is now part of the town's record/);
    assert.equal(await p.evalJs(`document.querySelector("[data-closed] [data-thread='t-mill']")`), null, "Gone quiet does not draw it a second time");
    // it leaves the newest finished page too: the last of it stays, the note says where it went, and this browser forgets the pin
    st.closed = []; await p.poll();
    await p.until(`/moved into the town's record/.test(document.querySelector("[data-held-note]").textContent)`, "the gone note");
    assert.equal((await p.evalJs(AT("t-mill"))).mark, "the same node", "the last of the room this page read is still on screen to finish reading");
    assert.equal(await p.evalJs(`localStorage.getItem("pm.conversations.pinned")`), null, "and the pin is forgotten in this browser");
    // a reader who comes back finds no empty pin
    // (POS-1716: the old document is marked, and the wait needs the mark gone, so "two live rooms" can't come true on the page being reloaded)
    await p.evalJs(`window.__beforeReload = 1; location.reload(); true`);
    await p.until(`!window.__beforeReload && document.readyState === "complete" && document.querySelectorAll("[data-live] .c-thread").length === 2`, "the page again");
    assert.equal(await p.evalJs(`performance.getEntriesByType("navigation")[0]?.type ?? null`), "reload", "the reloaded page, not the one before it");
    await settle();
    assert.equal(await p.evalJs(`document.querySelector("[data-held-section]").hidden`), true, "no pinned box: never a pin pointing at nothing");
    // Unpin from the gone state clears the box (checked on a fresh page below)
  } finally { await p.close(); }
});

test("MANTIS · the pin is the reader's: one at a time, kept across a reload while its room lives, and Unpin puts the room back in the office's order", async () => {
  const { p, st } = await pinnedPage(1280, 900);
  try {
    await p.evalJs(`${PIN("t-mill")}.click(); true`);
    await p.until(`!!document.querySelector('[data-held] [data-thread="t-mill"]')`, "the Mill Steps pinned");
    // pinning another sends the first home: one pinned conversation, never two, and the first goes home WHOLE (the same card: the place the reader
    // had in it and any circles they opened come with it), not rebuilt
    await p.evalJs(READ_UP("t-mill")); await settle();
    const home = await p.evalJs(AT("t-mill"));
    await p.evalJs(`${PIN("t-inn")}.click(); true`);
    await p.until(`!!document.querySelector('[data-held] [data-thread="t-inn"]')`, "the Lantern Inn pinned");
    // the page also polls on its own (every 7 s) while a test runs: each check below WAITS for its state rather than reading the instant after a press
    await p.until(`!!document.querySelector('[data-live] [data-thread="t-mill"]') && ${PIN("t-mill")}.getAttribute("aria-pressed") === "false"`, "the Mill Steps home, its button saying Pin");
    assert.equal(await p.evalJs(`document.querySelectorAll("[data-held] .c-thread").length`), 1, "one pinned conversation");
    const back = await p.evalJs(AT("t-mill"));
    assert.equal(back.mark, "the same node", "the Mill Steps went home as the same card, not a rebuilt one");
    assert.equal(back.scroll, home.scroll, "with the reader's place in it");
    // a reload keeps it (this browser only: nothing is sent to the office)
    // (POS-1716: the Lantern Inn is already drawn pinned on the old document, so the wait needs that document's mark gone, or `styled()` below could
    // meet a document mid-navigation and "a reload keeps it" could pass with no reload)
    await p.evalJs(`window.__beforeReload = 1; location.reload(); true`);
    await p.until(`!window.__beforeReload && document.readyState === "complete" && !!document.querySelector('[data-held] [data-thread="t-inn"] .c-voice')`, "the pin after a reload");
    assert.equal(await p.evalJs(`performance.getEntriesByType("navigation")[0]?.type ?? null`), "reload", "the pin is read on the reloaded page, not the one before it");
    assert.equal(p.calls.filter((c) => c.method !== "GET").length, 0, "pinning asked the office for nothing and told it nothing");
    // Unpin: back in its place in the office's order, the box hidden
    await p.styled(); await settle();
    await p.evalJs(`${PIN("t-inn")}.focus(); ${PIN("t-inn")}.click(); true`);
    await p.until(`document.querySelector("[data-held-section]").hidden`, "the box hidden");
    await p.until(`${ORDER}.join() === "t-quay,t-mill,t-inn"`, "the office's order again, newest voice first").catch(async (e) => { assert.deepEqual(await p.evalJs(ORDER), ["t-quay", "t-mill", "t-inn"], "the office's order again, newest voice first"); throw e; });
    assert.equal(await p.evalJs(`localStorage.getItem("pm.conversations.pinned")`), null);
    assert.equal(await p.evalJs(`document.activeElement === ${PIN("t-inn")}`), true, "the keyboard stays on the button that was pressed");
  } finally { await p.close(); }
});

test("MANTIS · the page's markup: the pinned box sits under the speaking box and above Happening now, hidden when empty, and the one-conversation view hides it with the lists", () => {
  const held = MAIN.indexOf("data-held-section"), say = MAIN.indexOf('<section class="c-say" data-say>'), live = MAIN.indexOf('<section class="c-live"');
  assert.ok(held > -1, "the page has a pinned box");
  assert.ok(say < held && held < live, "under the speaking box (a reader can speak and still see the room they follow), above Happening now");
  assert.match(MAIN, /<section class="c-held" data-held-section hidden>/, "hidden until something is pinned: it leaves no space");
  assert.match(STYLE, /html\.c-selecting \.convo > \*:not\(\.c-head\):not\(\[data-selected\]\)/, "the one-conversation view still hides every other section of the page, the pinned box included");
});

// ── PAUSE (WCAG 2.2 SC 2.2.2 Pause, Stop, Hide: "a mechanism for the user to pause, stop, or hide it") ─────────────────────────────────────────────

const LINES = `document.querySelectorAll(".c-said").length`;

for (const [label, width, height] of [["a laptop", 1280, 900], ["a phone", 390, 844]]) {
  test(`MANTIS · PAUSE on ${label}: nothing on the page moves or grows while paused (no reorder, no new line, no room arriving), the waiting talk is counted, and Resume brings it all in`, async () => {
    const { p, st } = await pinnedPage(width, height);
    try {
      await p.until(`!document.querySelector("[data-updates]").hidden`, "the updates line");
      assert.equal(await p.evalJs(`document.querySelector("[data-pause]").tagName`), "BUTTON", "the control is a real button (keyboard, screen reader), not a hover");
      assert.equal(await p.evalJs(`document.querySelector("[data-updates-words]").textContent`), "Updating as the town talks.");
      await p.evalJs(READ_UP("t-mill")); await settle();
      const y = Math.round(height * 0.45);
      // the reader scrolls the page so the Mill Steps fill the screen, as they would to read it
      await p.evalJs(`window.scrollTo(0, scrollY + ${CARD("t-mill")}.getBoundingClientRect().top - 10); true`); await settle();
      const order = await p.evalJs(ORDER), lines = await p.evalJs(LINES), at = await p.evalJs(AT("t-mill")), eye = await p.evalJs(EYE(y));
      assert.equal(eye.room, "t-mill");
      await p.evalJs(`document.querySelector("[data-pause]").click(); true`);
      assert.equal(await p.evalJs(`document.querySelector("[data-pause]").getAttribute("aria-pressed")`), "true");
      assert.equal(await p.evalJs(`document.querySelector("[data-pause]").textContent`), "Resume");
      // the town talks: the reader's own room, another room, and a room that did not exist
      st.say("t-mill", "t-mill: while paused 1."); await p.poll(); await settle();
      st.say("t-quay", "t-quay: while paused 2."); await p.poll(); await settle();
      st.rooms["t-new"] = { id: "t-new", place: "the Orchard Gate", voices: [{ id: st.nextId(), handle: "kestrel-k", standing: "the-town/resident", said: "the Orchard Gate: a new room.", at_ms: Date.parse("2026-12-06T23:00:00.000Z") }] };
      await p.poll();
      await p.until(`/New talk in 3 conversations\./.test(document.querySelector("[data-updates-words]").textContent)`, "the waiting talk counted");
      assert.deepEqual(await p.evalJs(ORDER), order, "paused: no room moved, none arrived");
      assert.equal(await p.evalJs(LINES), lines, "paused: no new line was drawn anywhere");
      const still = await p.evalJs(AT("t-mill"));
      assert.equal(still.top, at.top, "paused: the room the reader is in has not moved on the screen");
      // wherever the reader has scrolled, the paused line is on screen, with Resume in reach
      const bar = await p.evalJs(`(() => { const r = document.querySelector("[data-updates]").getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), resume: document.querySelector("[data-pause]").getBoundingClientRect().height > 0 }; })()`);
      assert.ok(bar.top >= 0 && bar.bottom <= height && bar.bottom > 0, `the paused line is on screen while the reader reads further down (${bar.top}..${bar.bottom})`);
      assert.equal(bar.resume, true);
      assert.equal(still.scroll, at.scroll, "nor their place inside it");
      assert.deepEqual(await p.evalJs(EYE(y)), eye, "paused: the same line under the reader's eye");
      assert.equal(await p.evalJs(`document.querySelectorAll("[data-closed] .c-pager").length <= 1`), true, "the finished list's pager is drawn once, not once per poll");
      // Resume, the way a keyboard user presses it (focus, then press): everything waiting comes in at once, in the office's order
      await p.evalJs(`document.querySelector("[data-pause]").focus(); document.querySelector("[data-pause]").click(); true`);
      await p.until(`${ORDER}.length === 4`, "the new room");
      assert.deepEqual(await p.evalJs(ORDER), ["t-new", "t-quay", "t-mill", "t-inn"], "resumed: the office's order, newest voice first");
      assert.equal(await p.evalJs(LINES), lines + 3, "resumed: the three waiting lines are drawn");
      assert.equal(await p.evalJs(`document.querySelector("[data-updates-words]").textContent`), "Updating as the town talks.");
      assert.equal(await p.evalJs(`document.activeElement === document.querySelector("[data-pause]")`), true, "the keyboard stays on the control");
    } finally { await p.close(); }
  });
}

test("MANTIS · PAUSE: speaking resumes (the reader sees their own words land), and Pause holds a pinned room still too", async () => {
  const { p, st } = await pinnedPage(1280, 900);
  try {
    await p.evalJs(`${PIN("t-mill")}.click(); true`);
    await p.until(`!!document.querySelector('[data-held] [data-thread="t-mill"]')`, "pinned");
    const lines = await p.evalJs(LINES);
    await p.evalJs(`document.querySelector("[data-pause]").click(); true`);
    st.say("t-mill", "t-mill: into the pinned room while paused."); await p.poll(); await settle();
    assert.equal(await p.evalJs(LINES), lines, "paused means everything: the pinned room waits too");
    assert.match(await p.evalJs(`document.querySelector("[data-updates-words]").textContent`), /New talk in 1 conversation\./);
    // the reader speaks (the page's own event for a say that landed): the page resumes
    await p.evalJs(`document.dispatchEvent(new CustomEvent("pm:spoke")); true`);
    await p.until(`[...document.querySelectorAll(".c-said")].some((x) => x.textContent === "t-mill: into the pinned room while paused.")`, "the waiting line, on speaking");
    assert.equal(await p.evalJs(`document.querySelector("[data-pause]").getAttribute("aria-pressed")`), "false", "resumed");
    assert.equal(await p.evalJs(`!!document.querySelector('[data-held] [data-thread="t-mill"]')`), true, "and still pinned");
  } finally { await p.close(); }
});

test("MANTIS · PAUSE in the markup: one control, above the pinned box and the lists, hidden until the page has read the town", () => {
  const bar = MAIN.indexOf("data-updates"), held = MAIN.indexOf("data-held-section"), live = MAIN.indexOf('<section class="c-live"');
  assert.ok(bar > -1 && bar < held && held < live, "the updates line governs everything below it");
  assert.equal(MAIN.split("data-pause").length - 1, 1, "one Pause control");
  assert.match(MAIN, /<p class="c-updates" data-updates hidden>/);
  assert.match(MAIN, /<span data-updates-words role="status">/, "the waiting count is announced politely, never as an alert");
});

// ── Facet's review of #569 at 65fc09e1: two ways round Pause, a class the notices already used, and a pin left behind by "Show earlier" ──────────

const NOTICE = { title: "The ferry runs late tonight", text: "An invented notice for this test.", place: "the Quay" };

test("MANTIS · PAUSE holds the notices above the rooms too, and says the office's silence in the paused line instead of inserting it above the rooms (Facet on #569)", async () => {
  const { p, st } = await pinnedPage(1280, 900);
  try {
    await p.evalJs(READ_UP("t-mill")); await settle();
    await p.evalJs(`window.scrollTo(0, scrollY + ${CARD("t-mill")}.getBoundingClientRect().top - 60); true`); await settle();
    const y = 450, at = await p.evalJs(AT("t-mill")), eye = await p.evalJs(EYE(y));
    await p.evalJs(`document.querySelector("[data-pause]").click(); true`);
    // a notice is pinned while the reader is paused: it waits
    st.pinned = [NOTICE]; await p.poll(); await settle();
    assert.equal(await p.evalJs(`document.querySelector("[data-pinned]").hidden`), true, "paused: the new notice is not drawn above the rooms");
    assert.match(await p.evalJs(`document.querySelector("[data-updates-words]").textContent`), /The notices have changed too\./);
    // the office falls silent while the reader is paused: said in the paused line, nothing inserted above the rooms
    st.down = true; await p.poll(); await settle();
    assert.equal(await p.evalJs(`document.querySelectorAll("[data-office-down]").length`), 0, "paused: no outage line is inserted among the rooms");
    assert.match(await p.evalJs(`document.querySelector("[data-updates-words]").textContent`), /The office isn't answering just now/);
    const still = await p.evalJs(AT("t-mill"));
    assert.equal(still.top, at.top, "paused: the notice and the silence moved nothing on the screen");
    assert.equal(still.scroll, at.scroll);
    assert.deepEqual(await p.evalJs(EYE(y)), eye, "the same line under the reader's eye");
    // the office answers again; Resume brings the notice in
    st.down = false; await p.poll(); await settle();
    assert.doesNotMatch(await p.evalJs(`document.querySelector("[data-updates-words]").textContent`), /isn't answering/, "the silence line goes when the office answers");
    await p.evalJs(`document.querySelector("[data-pause]").click(); true`);
    await p.until(`!document.querySelector("[data-pinned]").hidden && /The ferry runs late tonight/.test(document.querySelector("[data-pinned]").textContent)`, "the notice, on Resume");
  } finally { await p.close(); }
});

// ── Truey f3's independent review at 81e1fad5, with Facet: the paused line said "The notices have changed too." after any poll ──────────
const WORDS = `document.querySelector("[data-updates-words]").textContent`;
const CHANGED = /The notices have changed too\./;
const NOTICE_2 = { title: "The well is open again", text: "A second invented notice.", place: "the Mill Steps" };

test("MANTIS · PAUSE on a phone: a poll that brings the same empty notices says nothing about them (Truey f3 on #569: the paused line made a false statement)", async () => {
  const { p, st } = await pinnedPage(390, 844);
  try {
    await p.evalJs(`document.querySelector("[data-pause]").click(); true`);
    assert.equal(await p.evalJs(WORDS), "Paused. Nothing new yet.");
    // the office serves no notices before and after: nothing has changed, and the line must not say it has
    for (let i = 0; i < 3; i++) { await p.poll(); await settle(); }
    assert.equal(await p.evalJs(WORDS), "Paused. Nothing new yet.", "unchanged empty notices: no sentence about them");
    assert.equal(await p.evalJs(`document.querySelector("[data-pinned]").hidden`), true);
    // and Resume after unchanged polls leaves the empty box empty
    await p.evalJs(`document.querySelector("[data-pause]").click(); true`); await settle();
    assert.equal(await p.evalJs(WORDS), "Updating as the town talks.");
    assert.equal(await p.evalJs(`document.querySelector("[data-pinned]").hidden`), true);
  } finally { await p.close(); }
});

test("MANTIS · PAUSE: the notices sentence follows a REAL change from the drawn notices (unchanged, added, removed, changed back), and Resume draws the latest list (Facet on #569)", async () => {
  const { p, st } = await pinnedPage(1280, 900);
  const DRAWN = `[...document.querySelectorAll("[data-pinned] .c-pin-title")].map((h) => h.textContent)`;
  try {
    // one notice is drawn before the reader pauses
    st.pinned = [NOTICE]; await p.poll();
    await p.until(`!document.querySelector("[data-pinned]").hidden`, "the first notice");
    await p.evalJs(`document.querySelector("[data-pause]").click(); true`);
    // unchanged, not empty: no sentence (a fresh copy of the same notice, as a new answer would bring it)
    st.pinned = [{ ...NOTICE }]; await p.poll(); await settle();
    assert.doesNotMatch(await p.evalJs(WORDS), CHANGED, "unchanged notices: no sentence");
    // a notice ADDED: the sentence, and nothing drawn yet
    st.pinned = [NOTICE, NOTICE_2]; await p.poll(); await settle();
    assert.match(await p.evalJs(WORDS), CHANGED, "a notice added: said");
    assert.deepEqual(await p.evalJs(DRAWN), [NOTICE.title], "paused: the added notice waits");
    // changed BACK to what is drawn: the sentence goes
    st.pinned = [NOTICE]; await p.poll(); await settle();
    assert.doesNotMatch(await p.evalJs(WORDS), CHANGED, "changed back to the drawn notices: the sentence clears");
    // a notice REMOVED (the drawn one retired): the sentence again
    st.pinned = []; await p.poll(); await settle();
    assert.match(await p.evalJs(WORDS), CHANGED, "a notice removed: said");
    assert.deepEqual(await p.evalJs(DRAWN), [NOTICE.title], "paused: the retired notice stays until Resume");
    // and another change before Resume: Resume draws the LATEST list, not an earlier one
    st.pinned = [NOTICE_2]; await p.poll(); await settle();
    assert.match(await p.evalJs(WORDS), CHANGED);
    await p.evalJs(`document.querySelector("[data-pause]").click(); true`);
    await p.until(`/The well is open again/.test(document.querySelector("[data-pinned]").textContent)`, "the latest notices, on Resume");
    assert.deepEqual(await p.evalJs(DRAWN), [NOTICE_2.title], "Resume: exactly the latest list");
    assert.equal(await p.evalJs(WORDS), "Updating as the town talks.");
    // paused again after Resume: what Resume drew is now the drawn list, so an unchanged poll says nothing
    await p.evalJs(`document.querySelector("[data-pause]").click(); true`);
    await p.poll(); await settle();
    assert.doesNotMatch(await p.evalJs(WORDS), CHANGED, "after Resume, the drawn list is the new baseline");
  } finally { await p.close(); }
});

test("MANTIS · the room's Pin button has its own class, and a notice card keeps the look it had (Facet on #569: notices already use .c-pin)", async () => {
  const { p, st } = await pinnedPage(1280, 900);
  try {
    st.pinned = [NOTICE]; await p.poll();
    await p.until(`!document.querySelector("[data-pinned]").hidden`, "the notice");
    await p.styled(); await settle();
    assert.equal(await p.evalJs(`${PIN("t-mill")}.classList.contains("c-pin")`), false, "the room's button does not borrow the notices' class");
    assert.equal(await p.evalJs(`${PIN("t-mill")}.classList.contains("c-hold")`), true);
    const card = await p.evalJs(`(() => { const c = document.querySelector("[data-pinned] .c-pin"); const s = getComputedStyle(c); return { tt: s.textTransform, radius: s.borderTopLeftRadius, cursor: s.cursor }; })()`);
    assert.notEqual(card.tt, "uppercase", "a notice card is not set in capitals");
    assert.notEqual(card.radius, "999px", "a notice card is not given a button's pill border");
    assert.notEqual(card.cursor, "pointer", "a notice card does not look pressable");
  } finally { await p.close(); }
});

test("MANTIS · a pin follows its room from the newest answer while the reader browses older finished conversations (Facet on #569: Show earlier)", async () => {
  const { b, base } = await boot();
  const st = town();
  // an older page of finished rooms, behind "Show earlier"
  st.archive = [{ id: "t-old", place: "the Old Pier", voices: [{ id: st.nextId(), handle: "ash-a", standing: "the-town/resident", said: "the Old Pier: an old finished room.", at_ms: Date.parse("2026-12-06T07:00:00.000Z") }] }];
  const p = await openPage(b, base, { office: office(st), width: 1280, height: 900, clearPin: true });     // (POS-1716: cleared before its first script, no reload)
  try {
    await p.until(`document.readyState === "complete"`, "the page");
    await p.until(READY, "three live rooms");
    await p.styled(); await settle();
    await p.evalJs(`${PIN("t-mill")}.click(); true`);
    await p.until(`!!document.querySelector('[data-held] [data-thread="t-mill"]')`, "pinned");
    // the reader opens the older page
    // (POS-1726 row 8: with nothing finished held, the button is named for what it reads; until 2026-12-19 it said "Show earlier" here too)
    const EARLIER = `(x) => ["Show earlier", "Read earlier conversations from the record"].includes(x.textContent.trim())`;
    await p.until(`[...document.querySelectorAll("button")].some(${EARLIER})`, "Show earlier");
    await p.evalJs(`[...document.querySelectorAll("button")].find(${EARLIER}).click(); true`);
    await p.until(`!!document.querySelector('[data-closed] [data-thread="t-old"]')`, "the older page");
    // meanwhile the pinned room says one more thing and finishes
    st.say("t-mill", "t-mill: the last thing said.");
    st.settle("t-mill"); await p.poll(); await settle();
    await p.until(`!${CARD("t-mill")}.classList.contains("is-live")`, "the pinned room shows it has finished");
    assert.equal((await p.evalJs(AT("t-mill"))).held, true, "still pinned");
    assert.equal(await p.evalJs(`[...${CARD("t-mill")}.querySelectorAll(".c-said")].some((x) => x.textContent === "t-mill: the last thing said.")`), true, "with the room's newest words, not the old ones");
    assert.match(await p.evalJs(`document.querySelector("[data-held-note]").textContent`), /settled and is now part of the town's record/);
    assert.equal(await p.evalJs(`!!document.querySelector('[data-closed] [data-thread="t-old"]')`), true, "the reader is still on the older page they chose");
  } finally { await p.close(); }
});

// THE WEEK-52 SEAM (POS-1503, the house carry of #569 onto train/2026-w52). Week 52's UI-42 says each message's age in words and rewords it every minute
// (agoTick), in the two lists the page had then. The pin moves the reader's room into a third box, so the room they are following must keep its ages
// counting like every other room, not freeze at the words it was drawn with. The tab coming back fires the same agoTick as the minute timer
// (conversations-circles.test.mjs does the same).
test("MANTIS · week 52's message ages keep counting in the pinned room, as in the lists (POS-1503's carry seam)", async () => {
  const { p } = await pinnedPage(1280, 900);
  try {
    await p.evalJs(`${PIN("t-mill")}.click(); true`);
    await p.until(`!!document.querySelector('[data-held] [data-thread="t-mill"] .c-voice')`, "the Mill Steps pinned");
    const LAST_AGO = (box, rid) => `(() => { const v = [...document.querySelectorAll('${box} [data-thread="${rid}"] .c-voice')].at(-1); return v && v.querySelector("time.c-ago"); })()`;
    const at = await p.evalJs(`${LAST_AGO("[data-held]", "t-mill")}.getAttribute("datetime")`);
    // five minutes after the pinned room's newest line, by the page's clock; the same <time> is checked, so a redraw can't pass for a reword
    await p.evalJs(`(() => { window.__held = ${LAST_AGO("[data-held]", "t-mill")}; window.__list = ${LAST_AGO("[data-live]", "t-inn")};
      Date.now = () => ${Date.parse(at) + 5 * MIN}; document.dispatchEvent(new Event("visibilitychange")); return true; })()`);
    await p.until(`window.__list.textContent === "12 minutes ago"`, "the control: a room in the list reworded (its newest line is seven minutes older)");
    await p.until(`window.__held.textContent === "5 minutes ago"`, "the pinned room's newest line reworded").catch(async (e) => {
      assert.equal(await p.evalJs(`window.__held.textContent`), "5 minutes ago", "the pinned room's ages froze while the lists' counted on");
    });
    assert.equal(await p.evalJs(`window.__held.isConnected && !!window.__held.closest("[data-held]")`), true, "the same <time>, still in the pinned box");
  } finally { await p.close(); }
});

// ── POS-1838 · THE PINNED CARD KEEPS ITS NAME ────────────────────────────────────────────────────────────────────────────────
// The office titles a conversation by where its LAST line was said (postmark-office src/voices.mjs, `place: last.place`), so a pinned room took the name
// of wherever somebody last spoke, and the reader could not find what they had pinned.
const NAME_KEY = "pm.conversations.pinned.name";
const HEAD = (rid) => `(() => { const c = ${CARD(rid)}, a = c.querySelector(".c-place-link"), n = c.querySelector("[data-c-now]"), l = n && n.querySelector("a");
  return { name: c.querySelector(".c-place").textContent, to: a ? a.getAttribute("href") : null, now: n ? n.textContent : null, nowTo: l ? l.getAttribute("href") : null, held: !!c.closest("[data-held]") }; })()`;
const STORED = `[localStorage.getItem("pm.conversations.pinned"), localStorage.getItem("${NAME_KEY}")]`;
const moveTalk = (st, rid, place, at) => { st.rooms[rid].place = place; st.rooms[rid].at = at; st.say(rid, `now said in ${place}.`); };
const heard = async (p, st, rid) => { const said = st.rooms[rid].voices.at(-1).said; await p.poll(); await p.until(`[...${CARD(rid)}.querySelectorAll(".c-said")].some((s) => s.textContent === ${JSON.stringify(said)})`, `"${said}" drawn`); await settle(); };
const pinIt = async (p, rid) => { await p.evalJs(`${PIN(rid)}.click(); true`); await p.until(`!!document.querySelector('[data-held] [data-thread="${rid}"]')`, `${rid} pinned`); await settle(); };
const comeBack = async (p, rid) => {
  await p.evalJs(`window.__beforeReload = 1; location.reload(); true`);
  await p.until(`!window.__beforeReload && document.readyState === "complete" && !!document.querySelector('[data-held] [data-thread="${rid}"] .c-voice')`, "the pin after a reload");
  await p.styled(); await settle();
};
const MILL = { x: 937, y: 5635 }, TOWER = { x: 954, y: 5708 };

for (const [label, width, height] of [["a laptop", 1440, 900], ["a phone", 390, 844], ["the narrowest", 320, 640]]) {
  test(`POS-1838 · on ${label}: a pinned card keeps the name and the map link it was pinned under, says beneath where the talk is now, and takes nothing from under the reader`, async () => {
    const { p, st } = await pinnedPage(width, height);
    try {
      moveTalk(st, "t-mill", "the Mill Steps, the Long Run", MILL); await heard(p, st, "t-mill");
      await pinIt(p, "t-mill");
      const same = { name: "the Mill Steps, the Long Run", to: "/world/?at=937,5635", now: null, nowTo: null, held: true };
      assert.deepEqual(await p.evalJs(HEAD("t-mill")), same, "just pinned: its name, and nothing beneath");
      st.say("t-mill", "still at the mill."); await heard(p, st, "t-mill");
      assert.deepEqual(await p.evalJs(HEAD("t-mill")), same, "new talk in the same place adds nothing");
      // the reader is part-way up the room when somebody answers from another house
      await p.evalJs(`${READ_UP("t-mill")}; scrollTo({ top: ${CARD("t-mill")}.querySelector(".c-voices").getBoundingClientRect().top + scrollY - 200, behavior: "instant" }); true`); await settle();
      const eye = await p.evalJs(EYE(Math.round(height * 0.5))), paneTop = `Math.round(${CARD("t-mill")}.querySelector(".c-voices").getBoundingClientRect().top)`, was = await p.evalJs(paneTop);
      assert.equal(eye.room, "t-mill");
      moveTalk(st, "t-mill", "Guest Tower 1, the Harbor Reach", TOWER); await heard(p, st, "t-mill");
      const moved = { ...same, now: "now at Guest Tower 1, the Harbor Reach", nowTo: "/world/?at=954,5708" };
      assert.deepEqual(await p.evalJs(HEAD("t-mill")), moved, "the pinned name still leads to the pinned place; the line beneath leads to the talk");
      assert.deepEqual(await p.evalJs(EYE(Math.round(height * 0.5))), eye, "the same line is under the reader's eye");
      const slid = Math.abs(await p.evalJs(paneTop) - was);
      assert.ok(slid <= 1, `the room's words are where they were on the screen, to the pixel a line's height rounds to (${slid}px)`);
      assert.equal(await p.evalJs(`${CARD("t-mill")}.__mantis`), "the same node");
      // drawn whole: inside its card and the window, readable
      const drawn = await p.evalJs(`(() => { const c = ${CARD("t-mill")}, n = c.querySelector("[data-c-now]"), a = n.querySelector("a"), h = c.querySelector(".c-thread-head"), R = c.getBoundingClientRect(), r = n.getBoundingClientRect();
        const P = (s) => s.match(/[\\d.]+/g).map(Number), L = (v) => { v = v.slice(0, 3).map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, k = (e) => (L(P(getComputedStyle(e).color)) + .05) / (L([30, 38, 60]) + .05);
        return { inside: r.left >= R.left && r.right <= R.right && n.scrollWidth <= n.clientWidth + 1 && a.getBoundingClientRect().right <= R.right, below: r.top >= h.querySelector(".c-place").getBoundingClientRect().bottom - 1, sideways: document.documentElement.scrollWidth <= innerWidth, tall: a.getBoundingClientRect().height, contrast: Math.min(k(n), k(a)) }; })()`);
      assert.ok(drawn.tall >= 24, `the line's link is at least 24px tall to a finger (${drawn.tall})`);
      assert.ok(drawn.inside && drawn.below && drawn.sideways && drawn.contrast >= 4.5, JSON.stringify(drawn));
      // the pin is kept in this browser, name and all, and nobody is told
      await comeBack(p, "t-mill");
      assert.deepEqual(await p.evalJs(HEAD("t-mill")), moved, "after a reload too");
      assert.equal(p.calls.filter((c) => c.method !== "GET").length, 0, "nothing was sent to the office");
      assert.equal(p.calls.filter((c) => /pin/i.test(c.path)).length, 0);
      // it moves on, then comes home, with the keyboard on the line that goes
      moveTalk(st, "t-mill", "the Quay Reach", { x: -54, y: -79 }); await heard(p, st, "t-mill");
      assert.deepEqual(await p.evalJs(HEAD("t-mill")), { ...same, now: "now at the Quay Reach", nowTo: "/world/?at=-54,-79" });
      await p.evalJs(`${CARD("t-mill")}.querySelector("[data-c-now] a").focus(); true`);
      moveTalk(st, "t-mill", "the Mill Steps, the Long Run", MILL); await heard(p, st, "t-mill");
      assert.deepEqual(await p.evalJs(HEAD("t-mill")), same, "home again: the line is gone");
      assert.equal(await p.evalJs(`document.activeElement === ${CARD("t-mill")}.querySelector(".c-place-link")`), true, "and the keyboard is on the same place's name, not at the top of the page");
    } finally { await p.close(); }
  });
}

test("POS-1838 · only the pinned card: unpinned, or sent home by another pin, a card wears the office's title again, with updates paused too", async () => {
  const { p, st } = await pinnedPage(1440, 900);
  try {
    await pinIt(p, "t-mill");
    moveTalk(st, "t-mill", "Guest Tower 1", TOWER); await heard(p, st, "t-mill");
    const office = { name: "Guest Tower 1", to: "/world/?at=954,5708", now: null, nowTo: null, held: false };
    await pinIt(p, "t-inn");
    assert.deepEqual(await p.evalJs(HEAD("t-mill")), office, "another room was pinned: this one goes home with the office's title");
    moveTalk(st, "t-inn", "the Quay Reach", TOWER); await heard(p, st, "t-inn");
    assert.equal((await p.evalJs(HEAD("t-inn"))).name, "the Lantern Inn");
    await p.evalJs(`document.querySelector("[data-pause]").click(); ${PIN("t-inn")}.click(); true`); await settle();
    assert.deepEqual(await p.evalJs(HEAD("t-inn")), { ...office, name: "the Quay Reach" }, "unpinned while paused");
    assert.deepEqual(await p.evalJs(STORED), [null, null], "and nothing of the pin is left in this browser");
    await pinIt(p, "t-inn");
    assert.equal((await p.evalJs(HEAD("t-inn"))).name, "the Quay Reach", "pinned again, it keeps the name it has NOW");
    assert.equal(JSON.parse((await p.evalJs(STORED))[1]).place, "the Quay Reach");
  } finally { await p.close(); }
});

test("POS-1838 · a pin made before names were kept shows its current title and nothing else; so does one whose kept name is another pin's, or can't be read", async () => {
  const { p, st } = await pinnedPage(1440, 900);
  try {
    st.rooms["t-mill"].place = "Guest Tower 1"; st.rooms["t-mill"].at = TOWER;
    for (const [what, name] of [["no name", null], ["another pin's", '{"id":"t-inn","place":"the Lantern Inn","at":{"x":1,"y":2}}'], ["not JSON", "{half"], ["a bare word", '"the Mill Steps"'], ["an empty name", '{"id":"t-mill","place":""}'], ["not a name", '{"id":"t-mill","place":7}']]) {
      await p.evalJs(`localStorage.setItem("pm.conversations.pinned", "t-mill"); ${name === null ? `localStorage.removeItem("${NAME_KEY}")` : `localStorage.setItem("${NAME_KEY}", ${JSON.stringify(name)})`}; true`);
      await comeBack(p, "t-mill");
      assert.deepEqual(await p.evalJs(HEAD("t-mill")), { name: "Guest Tower 1", to: "/world/?at=954,5708", now: null, nowTo: null, held: true }, what);
      assert.equal(await p.evalJs(`document.querySelector("[data-held-note]").hidden`), true, `${what}: no word about storage`);
      assert.equal((await p.evalJs(STORED))[1], name, `${what}: and no name is made up for it`);
    }
  } finally { await p.close(); }
});

test("POS-1838 · the line's words fit the office's place words, are text and never markup, and hold with no place or no point on the map", async () => {
  const { p, st } = await pinnedPage(390, 844);
  try {
    await pinIt(p, "t-mill");
    for (const [place, at, words] of [
      ["near the Mouth", TOWER, "now near the Mouth"], ["aboard the Post Office, mid-crossing", TOWER, "now aboard the Post Office, mid-crossing"], ["open ground", TOWER, "now on open ground"],
      ["Nearby House", TOWER, "now at Nearby House"], ["the Quay Reach", null, "now at the Quay Reach"], [null, null, "now somewhere in the world"], ["<img src=x onerror=window.__pwned=1>", TOWER, "now at <img src=x onerror=window.__pwned=1>"],
    ]) {
      moveTalk(st, "t-mill", place, at); await heard(p, st, "t-mill");
      const h = await p.evalJs(HEAD("t-mill"));
      assert.deepEqual([h.name, h.to, h.now, h.nowTo], ["the Mill Steps", "/world/?at=0,0", words, at ? "/world/?at=954,5708" : null], String(place));
    }
    assert.equal(await p.evalJs(`window.__pwned`), 0);
    // a room with no place words when it is pinned has no name to keep
    st.rooms["t-inn"].place = null; st.say("t-inn", "said nowhere."); await heard(p, st, "t-inn");
    await pinIt(p, "t-inn");
    assert.equal((await p.evalJs(STORED))[1], null);
    moveTalk(st, "t-inn", "the Quay Reach", TOWER); await heard(p, st, "t-inn");
    assert.deepEqual(await p.evalJs(HEAD("t-inn")), { name: "the Quay Reach", to: "/world/?at=954,5708", now: null, nowTo: null, held: true }, "its current title, as an older pin's");
  } finally { await p.close(); }
});

test("POS-1838 · the kept name follows the room into the record, and goes from this browser with the pin when the room leaves the page", async () => {
  const { p, st } = await pinnedPage(1440, 900);
  try {
    await pinIt(p, "t-mill");
    moveTalk(st, "t-mill", "Guest Tower 1", TOWER); await heard(p, st, "t-mill");
    st.settle("t-mill"); await p.poll();
    await p.until(`!document.querySelector("[data-held-note]").hidden`, "settled");
    const kept = { name: "the Mill Steps", to: "/world/?at=0,0", now: "now at Guest Tower 1", nowTo: "/world/?at=954,5708", held: true };
    assert.deepEqual(await p.evalJs(HEAD("t-mill")), kept, "a finished conversation, still pinned");
    st.closed.length = 0; await p.poll();
    await p.until(`document.querySelector("[data-held-note]").textContent.includes("moved into the town's record")`, "gone from the lists");
    assert.deepEqual(await p.evalJs(HEAD("t-mill")), kept, "its last card keeps the name until Unpin");
    assert.deepEqual(await p.evalJs(STORED), [null, null], "the browser forgets both");
  } finally { await p.close(); }
});

// ── Facet's review of #719: a place with no point on the map ─────────────────────────────────────────────────────────────────────
const ON = (rid, sel) => `document.activeElement === ${CARD(rid)}.querySelector(${JSON.stringify(sel)})`;

test("POS-1838 · a current place with no point on the map is never linked to the place the pin was made in: unpinned while paused, or sent home by another pin", async () => {
  const { p, st } = await pinnedPage(1440, 900);
  try {
    st.rooms["t-mill"].at = MILL; st.say("t-mill", "at the mill."); await heard(p, st, "t-mill");
    const quay = { name: "the Quay Reach", to: null, now: null, nowTo: null, held: false };
    // another pin sends it home
    await pinIt(p, "t-mill");
    moveTalk(st, "t-mill", "the Quay Reach", null); await heard(p, st, "t-mill");
    assert.deepEqual(await p.evalJs(HEAD("t-mill")), { name: "the Mill Steps", to: "/world/?at=937,5635", now: "now at the Quay Reach", nowTo: null, held: true });
    await pinIt(p, "t-inn");
    assert.deepEqual(await p.evalJs(HEAD("t-mill")), quay, "replaced by another pin");
    assert.equal(await p.evalJs(`${CARD("t-mill")}.querySelector(".c-place-link").hasAttribute("title")`), false, "nor does it still say where the old link went");
    // its link comes back with its point
    st.rooms["t-mill"].at = TOWER; st.say("t-mill", "found it on the map."); await heard(p, st, "t-mill");
    assert.deepEqual(await p.evalJs(HEAD("t-mill")), { ...quay, to: "/world/?at=954,5708" }, "linked again once the office gives a point");
    // unpinned while paused, when nothing else is painted
    moveTalk(st, "t-mill", "the Mill Steps", MILL); await heard(p, st, "t-mill");
    await pinIt(p, "t-mill");
    moveTalk(st, "t-mill", "the Quay Reach", null); await heard(p, st, "t-mill");
    await p.evalJs(`document.querySelector("[data-pause]").click(); ${PIN("t-mill")}.click(); true`); await settle();
    assert.deepEqual(await p.evalJs(HEAD("t-mill")), quay, "unpinned while paused");
  } finally { await p.close(); }
});

test("POS-1838 · home again with no point given, the kept name keeps its own place's link", async () => {
  const { p, st } = await pinnedPage(1440, 900);
  try {
    st.rooms["t-mill"].at = MILL; st.say("t-mill", "at the mill."); await heard(p, st, "t-mill");
    await pinIt(p, "t-mill");
    moveTalk(st, "t-mill", "the Quay Reach", TOWER); await heard(p, st, "t-mill");
    moveTalk(st, "t-mill", "the Mill Steps", null); await heard(p, st, "t-mill");
    assert.deepEqual(await p.evalJs(HEAD("t-mill")), { name: "the Mill Steps", to: "/world/?at=937,5635", now: null, nowTo: null, held: true });
  } finally { await p.close(); }
});

for (const [label, width, height] of [["a laptop", 1440, 900], ["a phone", 390, 844]]) {
  test(`POS-1838 · on ${label}: the keyboard never falls off the card when the "now at" link goes, whether the name above it is a link or plain words`, async () => {
    for (const [what, at, goesTo] of [["a linked name", MILL, ".c-place-link"], ["a plain name", null, "[data-pin]"]]) {
      const st = town(); st.rooms["t-mill"].at = at;           // with no point, the card's name is drawn as plain words
      const { b, base } = await boot(), p = await openPage(b, base, { office: office(st), width, height, clearPin: true });
      try {
        await p.until(`document.readyState === "complete"`, "the page");
        await p.until(READY, "three live rooms"); await p.styled(); await settle();
        assert.equal(await p.evalJs(`!!${CARD("t-mill")}.querySelector(".c-place-link")`), !!at, `control: ${what}`);
        await pinIt(p, "t-mill");
        for (const [then, place, point] of [["the talk goes somewhere with no point on the map", "open ground", null], ["the talk comes home", "the Mill Steps", at]]) {
          moveTalk(st, "t-mill", "Guest Tower 1", TOWER); await heard(p, st, "t-mill");
          await p.evalJs(`${CARD("t-mill")}.querySelector("[data-c-now] a").focus(); true`);
          assert.equal(await p.evalJs(ON("t-mill", "[data-c-now] a")), true, "control: on the link");
          const y = await p.evalJs(`Math.round(scrollY)`);
          moveTalk(st, "t-mill", place, point); await heard(p, st, "t-mill");
          assert.equal(await p.evalJs(`!!${CARD("t-mill")}.querySelector("[data-c-now] a")`), false, "control: the link went");
          assert.equal(await p.evalJs(ON("t-mill", goesTo)), true, `${what}, ${then}: the keyboard is on ${goesTo}, not ${await p.evalJs("document.activeElement.tagName")}`);
          assert.ok(Math.abs(await p.evalJs(`Math.round(scrollY)`) - y) < 60, "and the page did not run off to it");
        }
      } finally { await p.close(); }
    }
  });
}

test("POS-1838 · a name that stops being a link hands the keyboard to Pin", async () => {
  const { p, st } = await pinnedPage(1440, 900);
  try {
    st.rooms["t-mill"].at = null; st.say("t-mill", "nowhere on the map.");
    await p.evalJs(`window.__beforeReload = 1; location.reload(); true`);
    await p.until(`!window.__beforeReload && document.readyState === "complete" && !!${CARD("t-mill")} && !${CARD("t-mill")}.querySelector(".c-place-link")`, "drawn with a plain name");
    await p.styled(); await settle();
    await pinIt(p, "t-mill");
    // the same place gets its point, and the page is opened again: the name is a link now, though the pin kept no point
    st.rooms["t-mill"].at = MILL; st.say("t-mill", "on the map now."); await comeBack(p, "t-mill");
    assert.equal((await p.evalJs(HEAD("t-mill"))).to, "/world/?at=937,5635");
    await p.evalJs(`${CARD("t-mill")}.querySelector(".c-place-link").focus(); true`);
    moveTalk(st, "t-mill", "Guest Tower 1", TOWER); await heard(p, st, "t-mill");
    assert.deepEqual(await p.evalJs(HEAD("t-mill")), { name: "the Mill Steps", to: null, now: "now at Guest Tower 1", nowTo: "/world/?at=954,5708", held: true });
    assert.equal(await p.evalJs(ON("t-mill", "[data-pin]")), true);
  } finally { await p.close(); }
});
