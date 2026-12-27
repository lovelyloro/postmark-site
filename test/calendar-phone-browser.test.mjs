// calendar-phone-browser.test.mjs — POS-1620: at a phone's width the calendar's list opens at the reader's today, in a real browser.
//
//   run-heavy node --test test/calendar-phone-browser.test.mjs      (a build and a browser: the heavy queue)
//
// THE ASK (noprotocol-keith and Emily, Shard House, week 52 on Testing: "The narrow list opens at the 1st of the month, so you scroll past
// everything that's already happened to find what's on." "Today should be the thing a person sees first. Scrolling back should show past
// events. Scrolling forward should show upcoming events."). Jetto, 2026-12-19: "the calendar's list at a phone's width opens at today, with
// past events above and upcoming below". The rule is calendar.mjs § openAtTodayIndex (its cases: test/calendar.test.mjs); this file holds
// what a reader actually sees.
//
// HOW. The two calendar pages (town/pages/calendar/index.astro and [month].astro) are built with Astro's own programmatic build into a scratch
// folder inside node_modules (as test/event-pages.test.mjs builds its pages), every `@/data/postmark/…` import pointed at a scratch copy of the
// build's data whose calendar.json and events.json are the INVENTED month below: nothing tracked is touched, and the folder is removed after.
// Headless Chrome (test/helpers/chrome.mjs) opens them with the reader's clock FIXED (a Date that starts at the given instant) and the reader's
// zone set by the browser (Emulation.setTimezoneOverride), America/Los_Angeles, where the reader's day is not the UTC day the page bakes.
// Scrolling is the browser's own gesture (Input.synthesizeScrollGesture, touch); nothing is focused or scrolled by the test.
// A Chrome that cannot be found FAILS (a skipped render is not a passed one).
//
// POS-1913 (testing, week 54): the month also holds a LONG event, a month-long album under way since the 6th. Until 27 December 2026 it opened
// the phone's list at its first day, with everything ended since below it; now an event still going on comes first only when it began
// yesterday (the long market below, an evening that runs past midnight, still does). On that build the today-opening tests here fail.
//
// POS1913_SHOT_DIR=<dir> also saves the long-event test's whole frames there (390 and 1440): the issue's before/after pictures come from this
// same build, clock and zone, with only calendar.mjs differing.
//
// EVERY EVENT HERE IS INVENTED (rig-keeper-test's), labelled as such in its invitation.

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, launch } from "./helpers/chrome.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SHOTS = process.env.POS1913_SHOT_DIR || null;

// ── the invented month: December 2026, the office reading it at noon UTC on the 15th ──
const at = (iso, hours) => new Date(Date.parse(iso) + hours * 3600e3).toISOString();
const ev = (slug, title, starts, phase, hours = 2, more = {}) => ({
  id: `rig-keeper-test/${slug}`, title, invitation: "An invented event (POS-1620's phone-calendar fixture).", host: "rig-keeper-test", household: "hh:rig-test",
  place: { mark: null, name: "The Invented Green", x: 1, y: 2 }, doors_open: at(starts, -0.5), starts, ends: at(starts, hours), phase,
  starts_in_s: 0, ends_in_s: 0, rsvps: { total: 0, residents: [] }, revised: 0, cancelled: false, ...more,
});
const PAST = [["01", "1st"], ["03", "3rd"], ["05", "5th"], ["07", "7th"]].map(([d, nth]) => ev(`early-${d}`, `An early December gathering (the ${nth})`, `2026-12-${d}T19:00:00.000Z`, "ended"));
const NOV = ev("november-fair", "A November fair", "2026-11-20T19:00:00.000Z", "ended");
const DEC9 = ev("lantern-mending", "Lantern mending", "2026-12-09T19:00:00.000Z", "ended");
const DEC11 = ev("quiet-reading", "A quiet reading", "2026-12-11T19:00:00.000Z", "ended");
// under way since the 14th (Los Angeles), its served end at 18:00 UTC on the 15th
const GOING = ev("long-market", "The long market", "2026-12-14T22:00:00.000Z", "underway", 20);
// POS-1913: a month-long album, under way since the 6th, its served end on 5 January (21 days 6 hours after the office's read, as its card says)
const ALBUM = ev("winter-album", "The winter album (a month long)", "2026-12-06T18:00:00.000Z", "underway", 24 * 30, { ends_in_s: (21 * 24 + 6) * 3600 });
// 02:30 UTC on the 15th: the evening of the 14th in Los Angeles
const LATE14 = ev("late-supper", "A late supper", "2026-12-15T02:30:00.000Z", "ended");
const TODAY = ev("afternoon-tea", "Afternoon tea on the green", "2026-12-15T21:00:00.000Z", "announced");
const LATER = [["18", "winter-swim", "A winter swim"], ["22", "solstice-walk", "The solstice walk"], ["28", "year-end-dance", "The year's end dance"]]
  .map(([d, slug, title]) => ev(slug, title, `2026-12-${d}T19:00:00.000Z`, "announced"));
const JAN = ev("new-year-breakfast", "New year breakfast", "2027-01-05T17:00:00.000Z", "announced");
const CALENDAR = { as_of: "2026-12-15T12:00:00.000Z", now: [ALBUM, GOING], coming: [TODAY, ...LATER, JAN], ended: [LATE14, DEC11, DEC9], total: 10 };
const EVENTS = { as_of: "2026-12-15T12:00:00.000Z", past: { events: [NOV, ...PAST], next: null, note: null, read: "ok" }, evidence: {} };
const ZONE = "America/Los_Angeles";

let OUT = null, DIST = null, server = null, base = null, browser = null;
before(async () => {
  OUT = mkdtempSync(join(ROOT, "node_modules", ".pos1620-calendar-test-"));
  const pages = join(OUT, "town", "pages", "calendar"), data = join(OUT, "data"), parts = join(OUT, "parts");
  for (const d of [pages, data, parts, join(OUT, "public")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(data, "calendar.json"), JSON.stringify(CALENDAR));
  writeFileSync(join(data, "events.json"), JSON.stringify(EVENTS));
  // the pages (and the panel, which reads the lasting list itself) are COPIED with their two calendar imports pointed at the invented month; every
  // other import, the month's own component under test among them, is the tree's own
  const point = (t) => t.replaceAll('"@/data/postmark/calendar.json"', JSON.stringify(join(data, "calendar.json"))).replaceAll('"@/data/postmark/events.json"', JSON.stringify(join(data, "events.json")))
    .replaceAll('"@/components/CalendarPanel.astro"', JSON.stringify(join(parts, "CalendarPanel.astro")));
  writeFileSync(join(parts, "CalendarPanel.astro"), point(readFileSync(join(ROOT, "src", "components", "CalendarPanel.astro"), "utf8")));
  for (const f of ["index.astro", "[month].astro"]) writeFileSync(join(pages, f), point(readFileSync(join(ROOT, "town", "pages", "calendar", f), "utf8")));
  const { build } = await import("astro");
  await build({
    root: ROOT, configFile: false, srcDir: join(OUT, "town"), outDir: join(OUT, "dist"), publicDir: join(OUT, "public"), site: "https://postmark.town", logLevel: "silent",
    vite: { resolve: { alias: [{ find: "@", replacement: join(ROOT, "src") }] }, logLevel: "silent" },
  });
  DIST = join(OUT, "dist");
});
after(async () => {
  await browser?.close();
  if (server) { server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
  if (OUT) rmSync(OUT, { recursive: true, force: true });   // the scratch folder this file made itself, and nothing else
});

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
async function setup() {
  if (browser) return;
  const chrome = findChrome();
  assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
  server = http.createServer((req, res) => {
    let file = normalize(join(DIST, decodeURIComponent((req.url || "/").split("?")[0])));
    if (!file.startsWith(DIST + sep) && file !== DIST) { res.writeHead(403); return res.end(); }
    try { if (statSync(file).isDirectory()) file = join(file, "index.html"); } catch { /* maybe a file */ }
    if (!existsSync(file)) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("not found"); }
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" }); res.end(readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await launch(chrome);
}

/** A reader at `now` in Los Angeles: a phone (390, touch) unless `desk`. Anything off the local server (the office, fonts elsewhere) is refused. */
async function open(path, { now, desk = false } = {}) {
  const b = browser;
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", desk ? { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false } : { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  if (!desk) await S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await S("Emulation.setTimezoneOverride", { timezoneId: ZONE });
  // the reader's clock: a Date that reads `now` when the page opens and runs on from there
  await S("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const T = ${Date.parse(now)}, R = Date, t0 = R.now();
    class D extends R { constructor(...a) { if (a.length) super(...a); else super(T + (R.now() - t0)); } static now() { return T + (R.now() - t0); } }
    window.Date = D; })();` });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  const listener = (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    (new URL(request.url).origin === base ? S("Fetch.continueRequest", { requestId }) : S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" })).catch(() => {});
  };
  b.listeners.push(listener);
  const loaded = new Promise((ok) => { const l = (m) => { if (m.sessionId === sessionId && m.method === "Page.loadEventFired") { b.listeners.splice(b.listeners.indexOf(l), 1); ok(); } }; b.listeners.push(l); });
  await S("Page.navigate", { url: base + path });
  await loaded;
  const evalJs = async (expression) => { const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`); return r.result.value; };
  // settled: two frames after load and a moment for the island's one look
  await evalJs(`new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => ok(true), 300))))`);
  const swipe = async (yDistance) => { await S("Input.synthesizeScrollGesture", { x: 195, y: 420, yDistance, gestureSourceType: "touch", speed: 3000 }); await evalJs(`new Promise((ok) => setTimeout(() => ok(true), 250))`); };
  // (POS1913_SHOT_DIR only) the window as the reader sees it now
  const shot = async (name) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); const { data } = await S("Page.captureScreenshot", { format: "png" }); writeFileSync(join(SHOTS, `${name}-${desk ? 1440 : 390}.png`), Buffer.from(data, "base64")); };
  return { evalJs, swipe, shot, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await b.send("Target.closeTarget", { targetId }).catch(() => {}); } };
}
// where a list line is on the screen, and what the page shows
const LINE = (id) => `document.querySelector('[data-cal-agenda] [data-cal-item="${id}"]')`;
const seen = (p, id) => p.evalJs(`(() => { const r = ${LINE(id)}.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), onScreen: r.bottom > 0 && r.top < innerHeight }; })()`);
const state = (p) => p.evalJs(`({ y: Math.round(scrollY), focus: document.activeElement === document.body, list: getComputedStyle(document.querySelector("[data-cal-agenda]")).display, grid: getComputedStyle(document.querySelector("[data-cal-grid]")).display,
  zone: document.querySelector("[data-cal-zone]").textContent })`);
// the first list line whose top is on the screen
const firstSeen = (p) => p.evalJs(`[...document.querySelectorAll("[data-cal-agenda] > [data-cal-item]")].find((li) => { const r = li.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; })?.dataset.calItem ?? null`);

for (const path of ["/calendar/", "/calendar/2026-12/"]) {
  test(`POS-1620 · ${path} at 390: the list opens at the reader's TODAY (Los Angeles), the past one swipe up and what's coming below, nothing focused`, async () => {
    await setup();
    // 12:00 on the 15th in Los Angeles (20:00 UTC): the late supper (02:30 UTC on the 15th) was the 14th's; the market's served end has passed
    const p = await open(path, { now: "2026-12-15T20:00:00.000Z" });
    try {
      const s = await state(p);
      assert.equal(s.list, "block", "the phone's list is the view"); assert.equal(s.grid, "none");
      assert.match(s.zone, /your time zone \(PST\)/, "control: the reader is in Los Angeles");
      assert.equal(await firstSeen(p), TODAY.id, "the first line on the screen is today's (the reader's day), not the 1st of the month");
      const t = await seen(p, TODAY.id);
      assert.ok(t.top >= 0 && t.top < 40, `today's line opens at the top of the screen (${t.top}px)`);
      assert.ok(s.y > 0, "the page moved to it");
      assert.equal(s.focus, true, "and nothing was focused");
      assert.ok((await seen(p, LATE14.id)).top < 0, "yesterday evening's supper is above (at most the edge of its card shows in today's small margin)");
      // the past, by the reader's own swipe up
      await p.swipe(700);
      assert.equal((await seen(p, LATE14.id)).onScreen, true, "a swipe up shows the past");
      // and what is coming, by a swipe down
      await p.swipe(-2400);
      assert.equal((await seen(p, LATER[2].id)).onScreen, true, "a swipe down shows what is coming");
      assert.equal((await state(p)).focus, true);
    } finally { await p.close(); }
  });
}

// (POS-1913: until 27 December 2026 this said "an earlier event still going on"; the long market always began yesterday, and keeps its coverage)
test("POS-1620 · an event that began yesterday and is still going on (the office says under way, its served end still ahead) is what the list opens at", async () => {
  await setup();
  // 09:00 on the 15th in Los Angeles: the long market began on the 14th, yesterday, and ends at 18:00 UTC, still ahead
  const p = await open("/calendar/", { now: "2026-12-15T17:00:00.000Z" });
  try {
    assert.equal(await firstSeen(p), GOING.id);
    assert.ok((await seen(p, GOING.id)).top < 40);
  } finally { await p.close(); }
});

test("POS-1620 · a day with nothing on it opens at the next line (nothing made up); another month opens at its top; a desk sees the grid where it was", async () => {
  await setup();
  const empty = await open("/calendar/", { now: "2026-12-12T20:00:00.000Z" });
  try {
    assert.equal(await firstSeen(empty), GOING.id, "the 12th has nothing: the next line, the market on the 14th");
    assert.equal(await empty.evalJs(`document.querySelectorAll("[data-cal-agenda] > li").length`), 13, "every line the month holds, and no other (the album included)");
  } finally { await empty.close(); }
  const other = await open("/calendar/2026-11/", { now: "2026-12-15T20:00:00.000Z" });
  try {
    assert.equal((await state(other)).y, 0, "November's page opens at its top");
  } finally { await other.close(); }
  const desk = await open("/calendar/", { now: "2026-12-15T20:00:00.000Z", desk: true });
  try {
    const s = await state(desk);
    assert.deepEqual([s.y, s.grid, s.list, s.focus], [0, "table", "none", true], "at 1440 the grid, and the page where it opens");
    assert.equal(await desk.evalJs(`document.querySelector('[data-cal-grid] td[data-today]')?.dataset.date`), "2026-12-15", "today marked on the grid, as before");
  } finally { await desk.close(); }
});

test("POS-1913 · a long event under way since the 6th keeps its own line, where it began, and does not decide where the phone's list opens", async () => {
  await setup();
  // 12:00 on the 15th in Los Angeles: the album has been on for nine days and runs to 5 January
  // at a desk (first, so its frame is kept on any build): the grid, where it opens, as before
  const d = await open("/calendar/", { now: "2026-12-15T20:00:00.000Z", desk: true });
  try {
    await d.shot("calendar-long-event");
    assert.equal((await state(d)).y, 0, "a desk's page opens where it always did");
  } finally { await d.close(); }
  // and on a phone
  const p = await open("/calendar/", { now: "2026-12-15T20:00:00.000Z" });
  try {
    await p.shot("calendar-long-event");   // where the reader lands, saved before anything is asserted (so the base build's frame is kept too)
    assert.equal(await firstSeen(p), TODAY.id, "today's line, not the album's 6 December");
    const order = await p.evalJs(`[...document.querySelectorAll("[data-cal-agenda] > [data-cal-item]")].map((li) => li.dataset.calItem)`);
    assert.ok(order.indexOf(ALBUM.id) >= 0 && order.indexOf(ALBUM.id) < order.indexOf(DEC9.id), "the album's line is in the list, at the 6th, before the 9th");
    assert.equal(await p.evalJs(`${LINE(ALBUM.id)}.dataset.phase`), "underway", "and still says it is under way");
    assert.ok((await seen(p, ALBUM.id)).top < 0, "above today, where a swipe back finds it");
  } finally { await p.close(); }
});
