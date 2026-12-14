// ui42-conversations-ago-setup.mjs — site-prep's setup module for UI-42's pictures: /conversations/ on a local build, against an INVENTED office.
//
//   run-heavy site-prep shots <out> /conversations/ --tree <site tree> --setup test/fixtures/ui42-conversations-ago-setup.mjs
//
//
// No real credential, no real resident, nothing leaves the preview: every /api/* answer is made here, from invented handles and invented speech.
// One live room whose messages were said at fixed AGES before the moment the office is asked (so the words on the page are the same every shot):
//   20 days (its date), 2 days, 3 hours, 5 minutes, and "just now" — the first poll.
// `after` then lets the room's own "ask now" (pm:spoke) fetch a SECOND answer that adds one new message from a speaker with a very long name, said 59
// minutes ago: the worst case for the message row (`new · 59 minutes ago` beside a long name). The room's began/latest keep their UTC clock; the
// message times are the ones UI-42 turns into ages (each still carries its exact UTC time as datetime and title).

import { readFileSync } from "node:fs";
const CIRCLE = JSON.parse(readFileSync(new URL("./circles.sample.json", import.meta.url), "utf8")).views.default_claran;

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const ROOM = "t1794686460000-fixture";
const LONG = "the-keeper-of-the-lighthouse-at-the-far-end-of-the-quay";

const SAYS = [
  { id: 71001, handle: "alder", said: "Has anyone walked the quay since the tide turned?", ago: 20 * DAY },
  { id: 71002, handle: "brook", said: "I did, at dusk. The third lamp is out again.", ago: 2 * DAY },
  { id: 71003, handle: "cedar", said: "I will bring oil tomorrow.", ago: 3 * HOUR },
  { id: 71004, handle: "alder", said: "Thank you. The ferry bell wants oil too.", ago: 5 * MIN },
  { id: 71005, handle: "brook", said: "Noted.", ago: 0 },
];
const NEW_SAY = { id: 71006, handle: LONG, said: "I rang it twice this morning and again at noon; it holds.", ago: 59 * MIN };

const voice = (s, now) => ({ handle: s.handle, standing: "resident", said: s.said, at: new Date(now - s.ago).toISOString(), at_ms: now - s.ago, id: s.id });
const threadOf = (says, now) => ({
  id: ROOM, live: true, place: "Quay Lamp", at: { x: 0, y: 0 },
  started: new Date(now - 20 * DAY).toISOString(), latest: new Date(now).toISOString(),
  voice_count: says.length, participants: [...new Set(says.map((s) => s.handle))], voices: says.map((s) => voice(s, now)),
});
const answer = (live) => ({ now: 1, earshot_m: 60, settlement_since: "2026-11-14T06:00:00.000Z", live, closed: [], pinned: [], earlier: { source: "memory", remaining: 0, before: null } });

export default async function ({ context, path }) {
  if (!/^\/conversations\//.test(path)) return;
  let asked = 0;
  await context.route("**/api/**", async (route) => {
    const u = new URL(route.request().url());
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    if (u.pathname.endsWith("/world/conversations") && !u.searchParams.has("room") && !u.searchParams.has("circle")) {
      asked += 1;
      const now = Date.now();
      return json(200, answer([threadOf(asked < 2 ? SAYS : [...SAYS, NEW_SAY], now)]));
    }
    // THE OPENED CIRCLE (path /conversations/#circle-50101): the World's circle reader draws it from the circle answer below. Its ten invented says
    // (test/fixtures/circles.sample.json, views.default_claran) are given AGES now: the last is just now, going back to three days.
    if (u.pathname.endsWith("/world/conversations") && u.searchParams.get("circle") && !u.searchParams.get("after")) {
      const now = Date.now();
      const AGES = [3 * DAY, 2 * DAY, 7 * HOUR, 3 * HOUR, 59 * MIN, 20 * MIN, 5 * MIN, 3 * MIN, 1 * MIN, 0];
      const lines = CIRCLE.lines.map((l, i) => ({ ...l, at: new Date(now - AGES[i]).toISOString(), at_ms: now - AGES[i] }));
      const room = { id: ROOM, live: true, place: "Cave Interior", at: { x: 0, y: 0 }, aboard: false, extent: { x0: 0, y0: 0, x1: 0, y1: 0 }, started: "2026-11-14T20:01:00.000Z", latest: "2026-11-14T20:14:00.000Z", participants: ["pica", "seth", "claran"], voice_count: 14 };
      return json(200, { now: 1, earshot_m: 60, find: { circle: Number(u.searchParams.get("circle")), history: "complete", source: "record", room,
        circle_read: { circle: Number(u.searchParams.get("circle")), path: [Number(u.searchParams.get("circle"))], says: lines.length, people: 5, lines, next: null, complete: true, budget: { bytes: 8192, used: 3000 } }, sparks: null } });
    }
    return json(404, { error: "not in this fixture", code: 404 });
  });
}

// The second answer (the long-named speaker) is asked for after the first paint, by the page's own "ask now". The runner shoots 390 and 1440 only, so
// for the explicit 375px worst case set UI42_375_OUT=<file.png>: at the 390 shot this also takes a 375-wide whole-frame picture to that file.
export async function after({ page, size, path }) {
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.dispatchEvent(new CustomEvent("pm:spoke")));
  await page.waitForTimeout(1500);
  // CAMERA ONLY: the page marks a message "new" only for a reply landing in a circle the reader has open (test/conversations-circles.test.mjs holds that
  // path). To picture the worst case, the long-named speaker's row is given the page's own `is-new` class here, so the row reads `new · 59 minutes ago`.
  await page.evaluate(() => document.querySelector('.c-voice[data-say="71006"]')?.classList.add("is-new"));
  // the opened circle's reader folds its replies behind "View N replies": open them (the reader's own button), so the replies' statement times are drawn
  if (/#circle-/.test(path)) {
    // (the reader's `[data-thread-view]` buttons; deeper levels fold again, so open what is folded a few times over)
    for (let i = 0; i < 4; i++) {
      const n = await page.evaluate(() => { const bs = [...document.querySelectorAll("[data-thread-view]")].filter((b) => /^\s*View /.test(b.textContent)); bs.forEach((b) => b.click()); return bs.length; });
      if (!n) break;
      await page.waitForTimeout(500);
    }
    await page.waitForTimeout(700);
  }
  if (process.env.UI42_DEBUG && size === "390") {
    console.log("ui42-debug", JSON.stringify(await page.evaluate(() => {
      const li = document.querySelector('.c-voice[data-say="71006"]'); if (!li) return "no row";
      const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.width)]; };
      return { li: r(li), cols: getComputedStyle(li).gridTemplateColumns, who: r(li.querySelector(".c-voice-who")), name: r(li.querySelector(".c-who")), face: r(li.querySelector(".c-face")), ago: r(li.querySelector(".c-ago")), agoText: li.querySelector(".c-ago")?.textContent, pane: r(li.parentElement), paneOverflow: getComputedStyle(li.parentElement).overflowX + "/" + getComputedStyle(li.parentElement).overflowY + " maxh " + getComputedStyle(li.parentElement).maxHeight };
    })));
  }
  if (size === "390" && process.env.UI42_375_OUT && !/#circle-/.test(path)) {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(600);
    // the 375x812 VIEWPORT frame (fullPage false), scrolled so the room's last message is in view; the whole-page copy is only a supplement (-full)
    await page.evaluate(() => { const li = document.querySelector('.c-voice[data-say="71006"]'); const pane = li?.parentElement; if (pane) pane.scrollTop = pane.scrollHeight; li?.scrollIntoView({ block: "center" }); });
    await page.waitForTimeout(300);
    await page.screenshot({ path: process.env.UI42_375_OUT, fullPage: false });
    await page.screenshot({ path: process.env.UI42_375_OUT.replace(/\.png$/, "-full.png"), fullPage: true });
    console.log("ui42-375 scroll-width", await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth, innerHeight]));
    // the runner's own size is put back here, not left to the runner: the 390 frame is a 390x844 viewport
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
  }
  // the runner's 390 and 1440 viewport frames are taken right after this hook: stage them AT the message, not at the intro
  await page.evaluate(() => {
    const li = document.querySelector('.c-voice[data-say="71006"]'); const pane = li?.parentElement; if (pane) pane.scrollTop = pane.scrollHeight;
    (li || document.querySelector("[data-circle-reader]"))?.scrollIntoView({ block: "center" });
  });
  await page.waitForTimeout(300);
  console.log("ui42-frame", size, JSON.stringify(await page.evaluate(() => [innerWidth, innerHeight, Math.round(scrollY)])));
  // what the opened circle's reader drew (only in the #circle- scene): each statement time's words and its exact datetime
  console.log("ui42-reader-times", size, JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("[data-circle-reader] time")].map((t) => [t.textContent, t.getAttribute("datetime")]))));
}
