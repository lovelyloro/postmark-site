// room-link-capture-setup.mjs: site-prep `shots --setup` module for POS-1429 (an event's room link opens a room the first page does not hold).
// READ-ONLY, INVENTED FIXTURE for the office's public conversations door (`GET /api/world/conversations`), answered on the browser's route layer so the
// REAL built Conversations page (town/pages/conversations/index.astro) is shown at each link the picture names. No sign-in, no resident act, no credential,
// no production read; every request that leaves the preview's origin and is not answered here is aborted by site-prep.
//
//   site-prep shots <out> '/conversations/#t1794898350088-neth' '/conversations/#t1000000000000-nope' --tree <site tree> --setup test/fixtures/room-link-capture-setup.mjs
//
// The scene is the hash the picture's path carries (what a visitor follows):
//   #t1794898350088-neth    an event's link, spelled to the MILLISECOND, to a room OLDER than the first page. The office resolves it to the record's id
//                           (…000), the room the page opens. On the page as it was (main) the same link leaves the visitor on the general Conversations.
//   #t1794898350000-neth    the record's own spelling of the same room
//   #t1000000000000-nope    a room the office does not hold: `find.room` is the id echoed back as a plain string (MEASURED on the live office 2026-12-09 with an
//                           invented id: HTTP 200, history "unavailable", note "no conversation in the record holds it"); the page says it wasn't found
// The speech is the CORE-70 worked example's invented speech (test/fixtures/circles.sample.json); the older room's header (place, participants) is invented too.
import { readFileSync } from "node:fs";

const FX = JSON.parse(readFileSync(new URL("./circles.sample.json", import.meta.url), "utf8"));
const OLD_CANONICAL = "t1794898350000-neth";
const OLD_ALIAS = "t1794898350088-neth";
const FIRST_PAGE_ROOM = "t1794686460000-pica";
const header = (id) => ({ id, live: false, place: "the Town Centre", at: { x: 285, y: -165 }, aboard: false, extent: { x0: 285, y0: -169, x1: 290, y1: -165, span_m: 6 }, started: "2026-11-17T06:52:30.000Z", latest: "2026-11-17T16:29:02.000Z", participants: ["neth", "lazarus", "solomon"], voice_count: 4 });
const canonicalOf = (asked) => (asked === OLD_ALIAS ? OLD_CANONICAL : asked);
const roomAnswer = (asked) => ({ now: 1, earshot_m: 60, settlement_since: "2026-11-14T06:00:00.000Z", find: { room: header(canonicalOf(asked)), history: "complete", source: "record", circles: FX.views.spectator } });
const unknownAnswer = (asked) => ({ now: 1, earshot_m: 60, settlement_since: "2026-11-14T06:00:00.000Z", find: { room: asked, history: "unavailable", source: "record", note: "no conversation in the record holds it" } });
const FLAT = FX.views.flat_lines;
const FIRST = { id: FIRST_PAGE_ROOM, live: true, place: "Cave Interior", at: { x: 0, y: 0 }, started: "2026-11-14T20:01:00.000Z", latest: "2026-11-14T20:14:00.000Z", voice_count: FLAT.length,
  participants: [...new Set(FLAT.map((l) => l.handle))],
  voices: FLAT.map((l) => ({ handle: l.handle, standing: l.standing, said: l.said, at: l.at, at_ms: l.at_ms, ...(l.id ? { id: l.id } : {}), ...(l.reply_to ? { reply_to: l.reply_to } : {}), ...(l.circle ? { circle: l.circle } : {}) })) };
const LIST = { now: 1, earshot_m: 60, settlement_since: "2026-11-14T06:00:00.000Z", live: [FIRST], closed: [], pinned: [], earlier: { source: "memory", remaining: 0, before: null } };
const known = new Set([OLD_CANONICAL, OLD_ALIAS]);

/** Before goto: answer the conversations door (the list, and a `?room=`). */
export default async function setup({ context }) {
  await context.route(/\/api\/world\/conversations(?:\?|$)/, (route) => {
    const u = new URL(route.request().url());
    const room = u.searchParams.get("room");
    const body = room === null ? LIST : known.has(room) ? roomAnswer(room) : unknownAnswer(room);
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  });
}

/** After goto, before the shots: wait for whichever state the page reaches (the open room, the not-found line, or, on the page as it was, the lists), and record it.
 *  It does NOT scroll: the page is photographed where the page itself left the visitor. */
export async function after({ page }) {
  const state = await Promise.race([
    page.waitForSelector("[data-selected-place]", { timeout: 20000 }).then(() => "room-open"),
    page.waitForSelector("[data-room-link-note]:not([hidden])", { timeout: 20000 }).then(() => "note"),
    page.waitForSelector(`[data-thread="${FIRST_PAGE_ROOM}"]`, { timeout: 20000 }).then(() => "lists"),
  ]).catch(() => "none");
  await page.waitForTimeout(1500);                  // let a lookup that follows the first list answer settle: the lists are drawn first
  const facts = await page.evaluate(() => {
    const t = (sel) => (document.querySelector(sel)?.textContent ?? "").replace(/\s+/g, " ").trim();
    return {
      hash: location.hash,
      h1: t(".c-head h1"),
      selecting: document.documentElement.classList.contains("c-selecting"),
      place: t("[data-selected-place]"),
      readerState: document.querySelector("[data-selected-card] [data-circle-reader]")?.dataset.state ?? null,
      note: document.querySelector("[data-room-link-note]")?.hidden === false ? t("[data-room-link-note]") : null,
      firstPageCard: !!document.querySelector("[data-thread]"),
      // WHAT THE VISITOR IS LEFT LOOKING AT: measured as the page left it, before any scroll of the camera's (this module scrolls nothing, ever)
      scrollY: Math.round(window.scrollY), innerHeight: window.innerHeight, innerWidth: window.innerWidth,
      noteBounds: (() => { const n = document.querySelector("[data-room-link-note]"); if (!n || n.hidden) return null; const r = n.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), inView: r.top >= -1 && r.bottom <= window.innerHeight + 1 }; })(),
    };
  });
  console.log("POS1429-FACTS " + JSON.stringify({ firstState: state, ...facts }));
  // no camera scroll: the picture is the frame the page itself left (a page that does not bring its own outcome into view must show that)
}
