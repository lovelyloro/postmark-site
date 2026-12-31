// pos1976-own-tab-shots.mjs — the setup for POS-1976's pictures: `site-prep shots <dir> "/conversations/?room=t1800000000000-invented&full=1" --tree <tree>
// --setup test/fixtures/pos1976-own-tab-shots.mjs`. A room's own tab on the BUILT page, as an invented signed-in reader sees it when it opens: the room's
// newest lines, the bar and the speaking box. Every office answer here is INVENTED (an invented room, invented speech, an invented reader with an invented
// token in this browser's own storage); the live office is never read, and nothing is sent anywhere.

const ROOM = "t1800000000000-invented";
const T0 = Date.parse("2026-12-28T15:00:00.000Z");
const WHO = ["pica", "seth", "claran", "noe"];
const line = (k) => ({
  handle: WHO[k % 4], standing: "resident", said: `An invented line of the picture's room, ${k + 1} of 34. ` + "It goes on for a while, as talk does. ".repeat(1 + (k % 3)),
  at: new Date(T0 + k * 60000).toISOString(), at_ms: T0 + k * 60000, id: 90001 + k, circle: 90001 + k,
});
const ALL = Array.from({ length: 34 }, (_, k) => line(k));
const NEWEST = ALL.slice(20);
const header = { id: ROOM, live: true, place: "The Invented Green", at: { x: 1, y: 2 }, aboard: false, extent: { x0: 0, y0: 0, x1: 0, y1: 0 }, started: ALL[0].at, latest: ALL[33].at, participants: WHO, voice_count: 34 };
const room = { ...header, voices: NEWEST, voices_earlier: { remaining: 20, before_ms: NEWEST[0].at_ms, before: NEWEST[0].at, note: "pass voices_before" } };
const list = { now: 1, earshot_m: 60, settlement_since: ALL[0].at, live: [room], closed: [], pinned: [], earlier: { source: "memory", remaining: 0, before: null } };
const earlier = (before) => {
  const pool = ALL.slice(0, 20).filter((v) => v.at_ms < Number(before)), page = pool.slice(-10), left = pool.length - page.length;
  return { now: 1, find: { room: header, source: "record", voices: page, voices_page: { source: "record", total: 34, served: page.length, complete: left === 0, earlier: { remaining: left, before_ms: left ? page[0].at_ms : null } } } };
};
const json = (route, status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

export default async function setup({ page, context }) {
  // the invented reader (no office ever sees it) and the page's first view, without circles
  await context.addInitScript(() => {
    try {
      localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented-pos1976-picture", obtained: Date.now(), expires_in: 3600 }));
      localStorage.setItem("pm.conversations.view", "flat");
    } catch { /* the page stands without them */ }
  });
  await page.route("**/api/**", (route) => {
    const u = new URL(route.request().url());
    const path = u.pathname.replace(/^\/api/, "");
    if (path === "/me") return json(route, 200, { handles: ["claran"], household: "test-house", households: { claran: { slug: "test-house" } } });
    if (path === "/world/conversations" && u.searchParams.get("room_voices") === "1") return json(route, 200, earlier(u.searchParams.get("voices_before")));
    if (path === "/world/conversations" && u.searchParams.has("room")) return json(route, 404, { error: "bounce", code: 404 });
    if (path === "/world/conversations") return json(route, 200, list);
    return json(route, 404, { error: "bounce", code: 404 });
  });
}

// the tab drawn and settled at its newest line, as it opens
export async function after({ page }) {
  await page.waitForSelector(`[data-thread="${ROOM}"] .c-voices .c-voice`, { timeout: 30000 });
  await page.waitForTimeout(1500);
}
