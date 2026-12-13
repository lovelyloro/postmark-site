// year-end-album.test.mjs — the year's-end album book on the Town's corkboard (CORE-173).
//
//   node --test test/year-end-album.test.mjs
//
// Darko, 2026-11-23 19:21 EST (CORE-163/b): "during the duration of the event, we can just have a nice like end of year album book on
// our corkboard on the site that takes you straight to the event and the gallery." The season (CORE-163/c): December 1 to January 6.
// THE FIT: a book, only for the event the build read (never a guessed one) and only inside that event's own posted window, with its
// two ways in (the event's page and its gallery); outside the window, or with no readable event, nothing on the board and no gap.
//
// Every event here is INVENTED (`fixture-host/invented-album`): it exercises the rule, and it is never the production target, Rei's
// event as the Office minted it, `rei/a-little-light-at-year-s-end` (UI-80), which only the production tests name, as a literal. The
// built-page check reads dist-town when it is there.

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { YEAR_END_ALBUM, albumGuardScript, eventWindow, yearEndAlbum } from "../src/lib/year-end-album.mjs";
import { BOARD_ART, BOARD_INK, INK, SPRITES, checkSprite, paintArt } from "../src/lib/civic-art.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8");

const ID = "fixture-host/invented-album";
const CFG = { ...YEAR_END_ALBUM, id: ID };
const EVENT = { id: ID, title: "An Invented Album", starts: "2026-12-01T17:00:00.000Z", ends: "2027-01-06T23:00:00.000Z", cancelled: false };
const cal = (...events) => ({ as_of: null, now: [], coming: events, ended: [] });
const NONE = { past: { events: [] }, evidence: {} };
const IN = Date.parse("2026-12-15T12:00:00Z");
const ms = (s) => Date.parse(s);

// ── the event's own window ────────────────────────────────────────────────

test("the book keeps to its event's own posted start and end, exactly", () => {
  const at = (t, e = EVENT) => yearEndAlbum(cal(e), NONE, t, CFG);
  assert.equal(at(ms(EVENT.starts) - 1), null, "a moment before the event starts: no book");
  assert.ok(at(ms(EVENT.starts)), "as it starts: the book");
  assert.ok(at(ms(EVENT.ends) - 1), "its last moment: still the book");
  assert.equal(at(ms(EVENT.ends)), null, "as it ends: gone");
  assert.ok(at(new Date("2026-12-24T00:00:00Z")), "a Date reads as its instant");
  assert.equal(at(Number.NaN), null);
});

test("a posted window that differs from the ruled season wins: no book outside it, whatever the season says", () => {
  const short = { ...EVENT, starts: "2026-12-03T17:00:00.000Z", ends: "2026-12-20T17:00:00.000Z" };
  const at = (t) => yearEndAlbum(cal(short), NONE, ms(t), CFG);
  assert.equal(at("2026-12-02T12:00:00Z"), null, "December 2, in the season but before the event: no book");
  assert.ok(at("2026-12-10T12:00:00Z"));
  assert.equal(at("2026-12-21T12:00:00Z"), null, "December 21, in the season but after the event: no book");
  const late = { ...EVENT, starts: "2027-01-02T17:00:00.000Z", ends: "2027-01-20T17:00:00.000Z" };
  assert.ok(yearEndAlbum(cal(late), NONE, ms("2027-01-15T12:00:00Z"), CFG), "past January 6 while the event runs: the event decides");
  assert.equal(yearEndAlbum(cal(late), NONE, ms("2027-01-20T17:00:00Z"), CFG), null, "and gone as it ends");
  assert.equal(yearEndAlbum(cal(short), NONE, ms("2026-12-10T12:00:00Z"), CFG).until, ms(short.ends), "the guard expires at the event's end");
});

test("a missing or invalid start or end authorizes no book", () => {
  const bad = [
    { starts: undefined }, { ends: undefined }, { starts: null }, { ends: "" }, { starts: "soon" }, { ends: "not a time" },
    { starts: 1765000000000 }, { ends: "2026-12-01T17:00:00.000Z" }, { starts: EVENT.ends, ends: EVENT.starts },
  ];
  for (const over of bad) {
    const e = { ...EVENT, ...over };
    assert.equal(eventWindow(e), null, `window from ${JSON.stringify(over)}`);
    assert.equal(yearEndAlbum(cal(e), NONE, IN, CFG), null, `book with ${JSON.stringify(over)}`);
  }
  assert.deepEqual(eventWindow(EVENT), { from: ms(EVENT.starts), until: ms(EVENT.ends) });
});

// ── the target ────────────────────────────────────────────────────────────

test("inside its event's window the book goes straight to its event's page and that page's gallery, under the event's own title", () => {
  const book = yearEndAlbum(cal(EVENT), NONE, IN, CFG);
  assert.deepEqual(book, {
    id: ID, title: "An Invented Album",
    href: "/events/fixture-host/invented-album/", gallery: "/events/fixture-host/invented-album/#gallery",
    until: ms(EVENT.ends), art: CFG.art,
  });
  const lasting = yearEndAlbum(cal(), { past: { events: [EVENT] }, evidence: {} }, IN, CFG);
  assert.equal(lasting?.href, book.href, "an event the calendar has let go of is still read from the lasting list");
});

test("the book never guesses: no id, a malformed id, an event the build didn't read, a cancelled or untitled one: no book", () => {
  assert.equal(yearEndAlbum(cal(EVENT), NONE, IN, { ...CFG, id: null }), null, "no id");
  for (const id of ["invented-album", "a/b/c", "", "/x"]) assert.equal(yearEndAlbum(cal({ ...EVENT, id }), NONE, IN, { ...CFG, id }), null, `id ${JSON.stringify(id)}`);
  assert.equal(yearEndAlbum(cal(), NONE, IN, CFG), null, "the build read no such event");
  assert.equal(yearEndAlbum(cal({ ...EVENT, id: "fixture-host/another" }), NONE, IN, CFG), null, "another event is not this one");
  assert.equal(yearEndAlbum({}, {}, IN, CFG), null, "an unread calendar");
  assert.equal(yearEndAlbum(cal({ ...EVENT, cancelled: true }), NONE, IN, CFG), null, "cancelled");
  for (const title of [undefined, null, "", "   ", 7]) assert.equal(yearEndAlbum(cal({ ...EVENT, title }), NONE, IN, CFG), null, `title ${JSON.stringify(title)}`);
});

// UI-80 (Rei, 13 December 2026: "Town minted `rei/a-little-light-at-year-s-end`, not our planned `rei/a-little-light-at-years-end` … I
// recommend using its actual ID for the corkboard and walk"). Until UI-80 this asserted the planned id, which the Office never minted.
// MINTED is a literal, not YEAR_END_ALBUM.id, so the cases below hold the constant to the event the Office carries; its window is the
// one the Office posted (read back at GET /api/calendar, 2026-12-13T04:10Z).
const MINTED = "rei/a-little-light-at-year-s-end";
const PLANNED = "rei/a-little-light-at-years-end";
const REIS = { id: MINTED, title: "A Little Light at Year's End", host: "rei", doors_open: "2026-12-13T05:00:00.000Z",
  starts: "2026-12-13T05:00:00.000Z", ends: "2027-01-07T04:59:00.000Z", cancelled: false };
const IN_REIS = Date.parse("2026-12-20T12:00:00Z");

test("THE PRODUCTION BOOK names Rei's event as the Office minted it, and only that event the build reads opens it", () => {
  assert.equal(YEAR_END_ALBUM.id, MINTED, "the id the Office minted (UI-80), never the planned one");
  assert.ok(Object.isFrozen(YEAR_END_ALBUM));
  assert.equal(yearEndAlbum(cal(EVENT), NONE, IN), null, "an invented event is not the production one");
  assert.equal(yearEndAlbum(cal(), NONE, IN_REIS), null, "until the Office carries Rei's event, no book");
});

test("UI-80: the minted event, inside its posted window, opens the production book to its page and its gallery; the planned id opens nothing", () => {
  assert.deepEqual(yearEndAlbum(cal(REIS), NONE, IN_REIS), {
    id: MINTED, title: "A Little Light at Year's End",
    href: "/events/rei/a-little-light-at-year-s-end/", gallery: "/events/rei/a-little-light-at-year-s-end/#gallery",
    until: Date.parse(REIS.ends), art: ["albumtable"],
  }, "the production book, from the event the Office minted");
  assert.equal(yearEndAlbum(cal({ ...REIS, id: PLANNED }), NONE, IN_REIS), null, "an event under the planned id is another event: no book, no alias");
  assert.equal(yearEndAlbum(cal({ ...REIS, cancelled: true }), NONE, IN_REIS), null, "cancelled");
  assert.equal(yearEndAlbum(cal(REIS), NONE, Date.parse(REIS.starts) - 1), null, "before its posted start");
  assert.ok(yearEndAlbum(cal(REIS), NONE, Date.parse(REIS.starts)), "as its posted start comes");
  assert.equal(yearEndAlbum(cal(REIS), NONE, Date.parse(REIS.ends)), null, "at its posted end");
  assert.equal(yearEndAlbum(cal(REIS), NONE, Date.parse("2027-01-07T04:58:59.999Z"))?.until, Date.parse(REIS.ends), "its last moment, guarded to its end");
});

test("a page built inside the window and read after the event's end drops the book itself", () => {
  const s = albumGuardScript(ms(EVENT.ends));
  assert.match(s, new RegExp(`Date\\.now\\(\\)>=${ms(EVENT.ends)}\\)`));
  assert.match(s, /querySelectorAll\("\[data-year-end-album\]"\)/);
  assert.match(s, /\.remove\(\)/);
  for (const v of [undefined, null, Number.NaN, "2026-12-01"]) assert.throws(() => albumGuardScript(v), /needs the event's end/, `guard from ${v}`);
});

// ── the picture ───────────────────────────────────────────────────────────

test("the book's picture is its own: the album table, a well-formed map in the board's inks, nobody's sprite", () => {
  assert.deepEqual(YEAR_END_ALBUM.art, ["albumtable"]);
  for (const name of YEAR_END_ALBUM.art) {
    assert.deepEqual(checkSprite(name, BOARD_ART[name]), [], `${name} is not a 24×24 map`);
    const inks = new Set(Object.values({ ...INK, ...BOARD_INK }));
    const rects = paintArt(name);
    assert.ok(rects.length > 40, `${name} is nearly empty`);
    for (const r of rects) assert.ok(inks.has(r.fill), `${name} paints ${r.fill}, an ink the board doesn't keep`);
    assert.equal(Object.hasOwn(SPRITES, name), false);
    for (const [other, rows] of Object.entries(BOARD_ART)) if (other !== name) assert.notDeepEqual(rows, BOARD_ART[name], `${name} repeats ${other}`);
  }
});

// ── the board ─────────────────────────────────────────────────────────────

test("PIN the board draws the book from yearEndAlbum alone, as a photo album with its two plain links, and its guard with it", () => {
  const page = read("town", "pages", "bulletin", "index.astro");
  assert.match(page, /const album = yearEndAlbum\(calendar, eventsData\);/, "the build's own calendar and lasting list, the build's clock");
  const li = /\{album && \(\s*<li class="pin-album" data-year-end-album>([\s\S]*?)<\/li>\s*\)\}/.exec(page)?.[1] ?? "";
  assert.ok(li, "the album is not drawn as its own item, only when there is a book");
  assert.match(li, /<a class="album-title" href=\{album\.href\}>\{album\.title\}<\/a>/, "the title, as text, to the event's page");
  assert.match(li, /<a class="album-foot" href=\{album\.gallery\}>/, "the foot to the event's gallery");
  assert.equal((li.match(/<a\b/g) ?? []).length, 2, "two ways in, and no other link");
  assert.doesNotMatch(li, /set:html|data-pin=|data-open=|data-note-open=|target=/, "no markup from a resident's words; not a BOARD_PINS pin, a view, or a new tab");
  assert.doesNotMatch(li, /class="(washi|book-[a-z]+|hanger-[a-z]+|tack|quay|beyond)\b/, "it wears no other card's parts");
  assert.match(li, /class="album-snap"[\s\S]*corner tl[\s\S]*<svg class="px"/, "the album table, mounted in photo corners");
  assert.match(page, /\{album && <Fragment set:html=\{albumGuardScript\(album\.until\)\} \/>\}/, "the guard goes with the book, expiring at its event's end");
  assert.doesNotMatch(li, /December|January/, "no season dates typed on the book: the event's window is the Office's");
  assert.match(page, /\.pin-album \{ width: min\(100%, 21em\);/, "it fits a phone's column");
});

// UI-90 (Darko, 13 December 2026: "the book itself for a little light at year's end isn't clickable on the corkboard"; his ruling of
// 23 November, CORE-163/b: a book "that takes you straight to the event and the gallery"). A TEXT PIN, the weakest instrument: it reads the
// styles that stretch the title's link over the whole book, never a click. The behavioural reader is the click receipt on the pull request
// (real Chromium on a built page, desktop and phone, elementFromPoint at the cover's centre); site CI runs no browser.
test("PIN UI-90: the whole book is the way in: the title's link is stretched over the book, the foot sits above it, the clip lets a click through", () => {
  const page = read("town", "pages", "bulletin", "index.astro");
  const styles = (page.match(/<style[^>]*>([\s\S]*?)<\/style>/g) ?? []).join("\n");
  const css = styles.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(styles.length > css.length && css.includes(".album {"), "the comment strip ate comments, not the rules");
  const rule = (sel) => {
    const literal = sel.replace(/[.*+?^$()|[\]\\{}]/g, (c) => "\\" + c);
    const at = css.split(new RegExp("(?:^|\\n)\\s*" + literal + "\\s*\\{"));
    assert.equal(at.length, 2, `one rule for ${sel} alone`);
    return at[1].slice(0, at[1].indexOf("}"));
  };
  const stretch = rule(".album-title::after");
  assert.match(stretch, /content:\s*""/, "the title's link carries a layer");
  assert.match(stretch, /position:\s*absolute/);
  const inset = /inset:\s*([^;]+);/.exec(stretch)?.[1].trim().split(/\s+/) ?? [];
  assert.equal(inset.length, 4, "the layer names all four edges");
  const [top, right, bottom, left] = inset.map((v) => Number.parseFloat(v));
  assert.ok(top === 0 && left === 0 && right <= 0 && bottom <= 0,
    `the layer fills its containing box, the book, and reaches out only to the pages beside and below the cover (inset ${inset.join(" ")})`);
  const layer = Number(/z-index:\s*(\d+)/.exec(stretch)?.[1]);
  assert.ok(layer >= 1, "the layer lies over the snapshot and the cloth, which are positioned");
  assert.match(rule(".piece"), /position:\s*relative/, "the book (a .piece) is the positioned box the layer fills");
  assert.doesNotMatch(rule(".album-title"), /position:/, "the title itself is NOT positioned, or the layer would cover only the title's line");
  const foot = rule(".album-foot");
  assert.match(foot, /position:\s*relative/, "the foot is positioned");
  assert.ok(Number(/z-index:\s*(\d+)/.exec(foot)?.[1]) > layer, "and above the layer, so it still opens the gallery");
  assert.match(rule(".album-clip"), /pointer-events:\s*none/, "the clip over the book's head lets a click through to the book");
  assert.match(rule(".album-title:focus-visible::after"), /outline:\s*2px solid/, "the keyboard's ring goes round the whole book");
});

const built = join(ROOT, "dist-town", "bulletin", "index.html");
test("BUILT: the board carries the book exactly when the build's own data and clock say so",
  { skip: existsSync(built) ? false : "no built pages (dist-town/)" }, () => {
  const page = readFileSync(built, "utf8");
  const calendar = JSON.parse(read("src", "data", "postmark", "calendar.json"));
  const events = JSON.parse(read("src", "data", "postmark", "events.json"));
  const book = yearEndAlbum(calendar, events, Date.now());
  assert.equal(page.includes("data-year-end-album"), !!book, book ? "the book is missing in its season" : "a book, or its place, outside its season or without its event");
  assert.equal(/class="pin-album/.test(page), !!book);
});
