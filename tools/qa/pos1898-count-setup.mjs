// pos1898-count-setup.mjs — a `site-prep shots --setup` module for POS-1898 (one room, one honest count): the Conversations page with two rooms,
// one whose record is longer than its memory, before and after the first press on its "Show … earlier messages".
//
//   POS1898_SCENE=invented   two INVENTED rooms (invented speech, invented names, no household): room A's memory holds 34 statements and its
//                            record 54 (served 10 a page); room B's memory and record agree on 24 (served 5 a page). For the pictures.
//   POS1898_SCENE=live       one saved copy of the live public reads (POS1898_INPUT: feed.json, the page's own list ask, and pages/<room>-<before>.json,
//                            the room's record pages for the cursors the page sends), the same bytes for every sample. For the timing.
//   POS1898_PRESS=1          after the page has drawn, room A's button is pressed once: a mouse click at a desk and a touch tap on a phone, at the
//                            centre of the button (the page is scrolled to the room first, programmatically).
//   POS1898_ROOM             room A's id (the live scene; the invented scene names its own).
//   POS1898_OUT, POS1898_MODE  when set, one line per shot size is appended to <OUT>/timing.jsonl, labelled with MODE.
//
// Every request is answered here or by the preview: the poll's version ask (404, so the page reads the list), the list (`?closed=`), and a room's
// earlier page (`?room=…&room_voices=1&voices_before=…`). Each is counted, so a count-only read would show. No sign-in, no resident act.

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const T0 = Date.parse("2026-12-20T18:00:00.000Z"), MIN = 60_000;
const INV_A = "t1798000000000-the-invented-yard", INV_B = "t1798000500000-the-invented-quay";
const line = (room, k, n, handle, id) => ({ handle, standing: "resident", said: `An invented line in ${room}, ${k} of ${n}.`, at: new Date(T0 + id * MIN).toISOString(), at_ms: T0 + id * MIN, id: 70000 + id, circle: 70000 + id });
// room A: 54 lines in its record, the newest 14 on the list (its memory says 34: 20 before them); room B: 24, the newest 14 on the list
const A_LINES = Array.from({ length: 54 }, (_, k) => line("the invented yard", k + 1, 54, k % 2 ? "an-invented-heron" : "an-invented-wren", k));
const B_LINES = Array.from({ length: 24 }, (_, k) => line("the invented quay", k + 1, 24, k % 2 ? "an-invented-gull" : "an-invented-tern", 200 + k));
const room = (id, place, lines, memory) => {
  const newest = lines.slice(-14);
  return { id, live: true, place, at: { x: 0, y: 0 }, started: lines[0].at, latest: newest.at(-1).at, voice_count: memory,
    participants: [...new Set(lines.map((l) => l.handle))], voices: newest,
    voices_earlier: { remaining: memory - newest.length, before_ms: newest[0].at_ms, before: newest[0].at, note: "this is the office's memory" } };
};
const INVENTED_FEED = { now: 1, earshot_m: 60, settlement_since: "2026-12-20T06:00:00.000Z", pinned: [], closed: [], earlier: { source: "memory", remaining: 0, before: null },
  live: [room(INV_A, "The Invented Yard", A_LINES, 34), room(INV_B, "The Invented Quay", B_LINES, 24)] };
function inventedPage(roomId, before) {
  const [lines, per, header] = roomId === INV_A ? [A_LINES, 10, INVENTED_FEED.live[0]] : roomId === INV_B ? [B_LINES, 5, INVENTED_FEED.live[1]] : [null];
  if (!lines) return null;
  const pool = lines.filter((v) => v.at_ms < Number(before)), page = pool.slice(-per), left = pool.length - page.length;
  return { now: 1, find: { room: { id: roomId, place: header.place, voice_count: lines.length }, source: "record", voices: page,
    voices_page: { source: "record", total: lines.length, served: page.length, complete: left === 0, earlier: { remaining: left, before_ms: left ? page[0].at_ms : null } } } };
}

// nothing is read on import (`node --test` loads every module it finds); the settings are read when site-prep calls a hook
function settings() {
  const scene = process.env.POS1898_SCENE;
  if (scene !== "invented" && scene !== "live") throw new Error(`pos1898 setup: POS1898_SCENE is "${scene}", not invented or live`);
  const input = scene === "live" ? process.env.POS1898_INPUT : null;
  if (scene === "live" && !input) throw new Error("pos1898 setup: POS1898_INPUT is not set");
  const roomA = scene === "invented" ? INV_A : process.env.POS1898_ROOM;
  if (!roomA) throw new Error("pos1898 setup: POS1898_ROOM is not set");
  return { scene, input, roomA, press: process.env.POS1898_PRESS === "1", out: process.env.POS1898_OUT || null, mode: process.env.POS1898_MODE || null };
}
const counts = new WeakMap();
const JSON_TYPE = "application/json; charset=utf-8";

export default async function setup({ page, context }) {
  const s = settings();
  const n = { version: 0, list: 0, room: 0, roomIds: [], feedBytes: 0 };
  counts.set(page, n);
  const feed = s.scene === "live" ? readFileSync(join(s.input, "feed.json")) : Buffer.from(JSON.stringify(INVENTED_FEED));
  n.feedBytes = feed.length;
  await page.route((url) => url.pathname.startsWith("/api/world/conversations"), (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/version")) { n.version++; return route.fulfill({ status: 404, contentType: JSON_TYPE, body: JSON.stringify({ error: "bounce", code: 404 }) }); }
    if (url.searchParams.get("room_voices") === "1") {
      n.room++;
      const id = url.searchParams.get("room"), before = url.searchParams.get("voices_before");
      n.roomIds.push(id);
      if (s.scene === "invented") { const body = inventedPage(id, before); return route.fulfill(body ? { status: 200, contentType: JSON_TYPE, body: JSON.stringify(body) } : { status: 404, body: "" }); }
      const f = join(s.input, "pages", `${id}-${before}.json`);
      return route.fulfill(existsSync(f) ? { status: 200, contentType: JSON_TYPE, body: readFileSync(f) } : { status: 404, body: "" });
    }
    n.list++;
    return route.fulfill({ status: 200, contentType: JSON_TYPE, body: feed });
  });
  // the first moment room A's count is drawn, on the page's clock
  await context.addInitScript((roomA) => {
    const W = (globalThis.__p1898 = { wordsAt: null });
    const look = () => {
      const card = [...document.querySelectorAll("[data-thread]")].find((c) => c.getAttribute("data-thread") === roomA);
      const w = card && card.querySelector("[data-room-earlier-words]");
      if (W.wordsAt === null && w && w.textContent) W.wordsAt = performance.now();
      if (W.wordsAt === null) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, s.roomA);
}

const COUNT = (roomA) => {
  const card = [...document.querySelectorAll("[data-thread]")].find((c) => c.getAttribute("data-thread") === roomA);
  const b = card && card.querySelector("[data-room-earlier-more]");
  return { words: card?.querySelector("[data-room-earlier-words]")?.textContent ?? null, button: b ? b.textContent : null, rows: card ? card.querySelectorAll(".c-voices .c-voice").length : 0 };
};
const toRoom = (roomA) => {
  const card = [...document.querySelectorAll("[data-thread]")].find((c) => c.getAttribute("data-thread") === roomA);
  card?.querySelector("[data-room-earlier]")?.scrollIntoView({ block: "center", behavior: "instant" });
};

export async function after({ page, size }) {
  const s = settings();
  await page.waitForFunction((roomA) => {
    const card = [...document.querySelectorAll("[data-thread]")].find((c) => c.getAttribute("data-thread") === roomA);
    return !!card && !!card.querySelector("[data-room-earlier-words]")?.textContent && !!card.querySelector("[data-room-earlier-more]");
  }, s.roomA, { timeout: 60_000 });
  const wordsAt = await page.evaluate(() => Math.round(globalThis.__p1898.wordsAt));
  const first = await page.evaluate(COUNT, s.roomA);
  await page.evaluate(toRoom, s.roomA);
  let pressMs = null, then = null;
  if (s.press) {
    const box = await page.evaluate((roomA) => {
      const card = [...document.querySelectorAll("[data-thread]")].find((c) => c.getAttribute("data-thread") === roomA);
      const r = card.querySelector("[data-room-earlier-more]").getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, s.roomA);
    await page.evaluate(() => { globalThis.__p1898.pressAt = performance.now(); });
    if (String(size) === "390") await page.touchscreen.tap(box.x, box.y); else await page.mouse.click(box.x, box.y);
    // the press has landed when the button no longer offers what it offered (its record page drawn), on the page's clock
    await page.waitForFunction((args) => {
      const card = [...document.querySelectorAll("[data-thread]")].find((c) => c.getAttribute("data-thread") === args.roomA);
      const b = card && card.querySelector("[data-room-earlier-more]");
      const moved = !b || (b.textContent !== args.was && !/Reading/.test(b.textContent));
      if (moved && globalThis.__p1898.doneAt == null) globalThis.__p1898.doneAt = performance.now();
      return moved;
    }, { roomA: s.roomA, was: first.button }, { timeout: 60_000 });
    pressMs = await page.evaluate(() => Math.round(globalThis.__p1898.doneAt - globalThis.__p1898.pressAt));
    then = await page.evaluate(COUNT, s.roomA);
    await page.evaluate(toRoom, s.roomA);
  }
  if (s.out) {
    const n = counts.get(page) ?? {};
    appendFileSync(join(s.out, "timing.jsonl"), JSON.stringify({ mode: s.mode, scene: s.scene, size: String(size), words_drawn_ms: wordsAt, press_to_count_ms: pressMs,
      first, then, reads: { version: n.version, list: n.list, room: n.room, room_ids: n.roomIds }, feed_bytes: n.feedBytes, at: new Date().toISOString() }) + "\n");
  }
}
