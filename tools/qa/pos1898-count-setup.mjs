// pos1898-count-setup.mjs — a `site-prep shots --setup` module for POS-1898 (one room, one honest count): the Conversations page with two rooms,
// one whose record is longer than its memory, before and after the first press on its "Show … earlier messages".
//
//   POS1898_SCENE=invented         two INVENTED rooms (invented speech, invented names, no household): room A's memory holds 34 statements and its
//                                  record 54 (served 10 a page); room B's memory and record agree on 24 (served 5 a page). For the pictures.
//   POS1898_SCENE=invented-record  nothing finished in memory, and one invented finished room on the page read further back from the RECORD
//                                  (`earlier.source: "record"`, 54 statements, the newest 14 on the page): the page's "Read earlier conversations from
//                                  the record" is pressed, and the room is shown as that page draws it (Facet's review of site 749: the source belongs to
//                                  the room's data). For a picture of that state.
//   POS1898_SCENE=live             one saved copy of the live public reads (POS1898_INPUT: feed.json, the page's own list ask, and pages/<room>-<before>.json,
//                                  the room's record pages for the cursors the page sends), the same bytes for every sample. For the timing.
//   POS1898_PRESS=1                after the page has drawn, room A's button is pressed once.
//   POS1898_ROOM                   room A's id (the live scene; the invented scenes name their own).
//   POS1898_OUT, POS1898_MODE      when set, one line per shot size is appended to <OUT>/timing.jsonl, labelled with MODE.
//
// EVERY PRESS is a mouse click at a desk and a touch tap on a phone, at the centre of the control (the page is scrolled to it first, programmatically),
// and the element under that centre is checked to be the control or inside it before the press; the check is recorded, and a press that would land
// elsewhere stops the capture. Every request is answered here or by the preview: the poll's version ask (404, so the page reads the list), the list
// (`?closed=`, and `&before=` for a page further back), and a room's earlier page (`?room=…&room_voices=1&voices_before=…`). Each is counted, so a
// count-only read would show. No sign-in, no resident act.

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const T0 = Date.parse("2026-12-20T18:00:00.000Z"), MIN = 60_000;
const INV_A = "t1798000000000-the-invented-yard", INV_B = "t1798000500000-the-invented-quay";
const line = (room, k, n, handle, id) => ({ handle, standing: "resident", said: `An invented line in ${room}, ${k} of ${n}.`, at: new Date(T0 + id * MIN).toISOString(), at_ms: T0 + id * MIN, id: 70000 + id, circle: 70000 + id });
// room A: 54 lines in its record, the newest 14 on the list (its memory says 34: 20 before them); room B: 24, the newest 14 on the list
const A_LINES = Array.from({ length: 54 }, (_, k) => line("the invented yard", k + 1, 54, k % 2 ? "an-invented-heron" : "an-invented-wren", k));
const B_LINES = Array.from({ length: 24 }, (_, k) => line("the invented quay", k + 1, 24, k % 2 ? "an-invented-gull" : "an-invented-tern", 200 + k));
const room = (id, place, lines, count, live = true) => {
  const newest = lines.slice(-14);
  return { id, live, place, at: { x: 0, y: 0 }, started: lines[0].at, latest: newest.at(-1).at, voice_count: count,
    participants: [...new Set(lines.map((l) => l.handle))], voices: newest,
    voices_earlier: { remaining: count - newest.length, before_ms: newest[0].at_ms, before: newest[0].at, note: "pass voices_before" } };
};
const FEED = (live, closed) => ({ now: 1, earshot_m: 60, settlement_since: "2026-12-20T06:00:00.000Z", pinned: [], live, closed, earlier: { source: "memory", remaining: 0, before: null } });
const INVENTED_FEED = FEED([room(INV_A, "The Invented Yard", A_LINES, 34), room(INV_B, "The Invented Quay", B_LINES, 24)], []);
// the page of finished rooms read further back: the record's, and it says so
const RECORD_PAGE = { ...FEED([], [room(INV_A, "The Invented Yard", A_LINES, 54, false)]), earlier: { source: "record", remaining: 0, before: null } };
function inventedPage(roomId, before) {
  const [lines, per, place] = roomId === INV_A ? [A_LINES, 10, "The Invented Yard"] : roomId === INV_B ? [B_LINES, 5, "The Invented Quay"] : [null];
  if (!lines) return null;
  const pool = lines.filter((v) => v.at_ms < Number(before)), page = pool.slice(-per), left = pool.length - page.length;
  return { now: 1, find: { room: { id: roomId, place, voice_count: lines.length }, source: "record", voices: page,
    voices_page: { source: "record", total: lines.length, served: page.length, complete: left === 0, earlier: { remaining: left, before_ms: left ? page[0].at_ms : null } } } };
}

// nothing is read on import (`node --test` loads every module it finds); the settings are read when site-prep calls a hook
function settings() {
  const scene = process.env.POS1898_SCENE;
  if (!["invented", "invented-record", "live"].includes(scene)) throw new Error(`pos1898 setup: POS1898_SCENE is "${scene}", not invented, invented-record or live`);
  const input = scene === "live" ? process.env.POS1898_INPUT : null;
  if (scene === "live" && !input) throw new Error("pos1898 setup: POS1898_INPUT is not set");
  const roomA = scene === "live" ? process.env.POS1898_ROOM : INV_A;
  if (!roomA) throw new Error("pos1898 setup: POS1898_ROOM is not set");
  return { scene, input, roomA, press: process.env.POS1898_PRESS === "1", out: process.env.POS1898_OUT || null, mode: process.env.POS1898_MODE || null };
}
const counts = new WeakMap();
const JSON_TYPE = "application/json; charset=utf-8";
const json = (body) => ({ status: 200, contentType: JSON_TYPE, body: typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body) });

export default async function setup({ page, context }) {
  const s = settings();
  const n = { version: 0, list: 0, older: 0, room: 0, roomIds: [], feedBytes: 0, presses: [] };
  counts.set(page, n);
  const feed = s.scene === "live" ? readFileSync(join(s.input, "feed.json")) : Buffer.from(JSON.stringify(s.scene === "invented" ? INVENTED_FEED : FEED([], [])));
  n.feedBytes = feed.length;
  await page.route((url) => url.pathname.startsWith("/api/world/conversations"), (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/version")) { n.version++; return route.fulfill({ status: 404, contentType: JSON_TYPE, body: JSON.stringify({ error: "bounce", code: 404 }) }); }
    if (url.searchParams.get("room_voices") === "1") {
      n.room++;
      const id = url.searchParams.get("room"), before = url.searchParams.get("voices_before");
      n.roomIds.push(id);
      if (s.scene !== "live") { const body = inventedPage(id, before); return route.fulfill(body ? json(body) : { status: 404, body: "" }); }
      const f = join(s.input, "pages", `${id}-${before}.json`);
      return route.fulfill(existsSync(f) ? json(readFileSync(f)) : { status: 404, body: "" });
    }
    if (url.searchParams.has("before")) { n.older++; return route.fulfill(s.scene === "invented-record" ? json(RECORD_PAGE) : { status: 404, body: "" }); }
    n.list++;
    return route.fulfill(json(feed));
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
  return { words: card?.querySelector("[data-room-earlier-words]")?.textContent ?? null, button: b ? b.textContent : null,
    header: card?.querySelector("[data-c-count]")?.textContent ?? null, rows: card ? card.querySelectorAll(".c-voices .c-voice").length : 0 };
};
const toRoom = (roomA) => {
  const card = [...document.querySelectorAll("[data-thread]")].find((c) => c.getAttribute("data-thread") === roomA);
  card?.querySelector("[data-room-earlier]")?.scrollIntoView({ block: "center", behavior: "instant" });
};
// a control found in the page by `find` (a function source run in the page): brought to the centre, its centre checked, then pressed as a reader would
async function press(page, size, find, what, n) {
  const at = await page.evaluate(`(() => { const el = (${find})(); if (!el) return null; el.scrollIntoView({ block: "center", behavior: "instant" });
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
    return { x, y, inside: !!hit && (hit === el || el.contains(hit)), hit: hit ? hit.tagName + (hit.className ? "." + String(hit.className).split(" ")[0] : "") : null }; })()`);
  if (!at) throw new Error(`pos1898 setup: ${what} is not on the page`);
  n.presses.push({ what, size: String(size), x: Math.round(at.x), y: Math.round(at.y), inside: at.inside, hit: at.hit });
  if (!at.inside) throw new Error(`pos1898 setup: the centre of ${what} (${Math.round(at.x)}, ${Math.round(at.y)}) is ${at.hit}, not the control`);
  if (String(size) === "390") await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
}

export async function after({ page, size }) {
  const s = settings();
  const n = counts.get(page) ?? { presses: [] };
  if (s.scene === "invented-record") {
    await page.waitForFunction(() => [...document.querySelectorAll("[data-closed] .c-pager button")].some((b) => b.textContent === "Read earlier conversations from the record"), null, { timeout: 60_000 });
    await press(page, size, `() => [...document.querySelectorAll("[data-closed] .c-pager button")].find((b) => b.textContent === "Read earlier conversations from the record")`, "Read earlier conversations from the record", n);
  }
  await page.waitForFunction((roomA) => {
    const card = [...document.querySelectorAll("[data-thread]")].find((c) => c.getAttribute("data-thread") === roomA);
    return !!card && !!card.querySelector("[data-room-earlier-words]")?.textContent && !!card.querySelector("[data-room-earlier-more]");
  }, s.roomA, { timeout: 60_000 });
  const wordsAt = await page.evaluate(() => Math.round(globalThis.__p1898.wordsAt));
  const first = await page.evaluate(COUNT, s.roomA);
  await page.evaluate(toRoom, s.roomA);
  let pressMs = null, then = null;
  if (s.press) {
    await page.evaluate(() => { globalThis.__p1898.pressAt = performance.now(); });
    await press(page, size, `() => [...document.querySelectorAll("[data-thread]")].find((c) => c.getAttribute("data-thread") === ${JSON.stringify(s.roomA)})?.querySelector("[data-room-earlier-more]")`, "room A's earlier-messages button", n);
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
    appendFileSync(join(s.out, "timing.jsonl"), JSON.stringify({ mode: s.mode, scene: s.scene, size: String(size), words_drawn_ms: wordsAt, press_to_count_ms: pressMs,
      first, then, presses: n.presses, reads: { version: n.version, list: n.list, older: n.older, room: n.room, room_ids: n.roomIds }, feed_bytes: n.feedBytes, at: new Date().toISOString() }) + "\n");
  }
}
