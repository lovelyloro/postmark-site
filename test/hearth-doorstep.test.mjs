// hearth-doorstep.test.mjs — UI-55 / UI-59: THE HOUSE'S DOORSTEP AS FIVE HEARTH PARTS, FROM ONE MODEL OF THE OFFICE'S POS-1311 PROJECTION. Pure: no
// browser, no network (reads.mjs is imported with a stubbed fetch; the other source files are read as text).
//
//   node --test test/hearth-doorstep.test.mjs
//
// Darko, 2026-12-01: "the doorstep is currently a strict subset of all of the information that is potentially available in the household hearth"
// has to become true, "without any separate scripting". WHAT THIS HOLDS, each a falsifier from UI-55's brief, Truey's review and Facet's FIX 1:
//   (1) the five parts are slots a template can place with no script; quests and doorstep are public with a house-only half, nearby and here are private;
//   (2) one model from the ONE house read the page already makes, asked with POS-1311's `&doorstep=true` only by a design that places a doorstep part;
//       no read of its own, and the old dashboard's read is unchanged;
//   (3) the town once and Needs-you once, however many residents; private rows only for a house viewer, only for the residents the office says it
//       served (the entitled scope), in the house's order; not_ashore and unavailable said; a visitor sees the town only;
//   (4) a read that did not answer, an office that does not serve the doorstep, a source it could not read, and an answer that is there and empty are
//       all different; a field it did not carry is unknown; authored words are kept whole; destinations come from ids, never titles;
//   (5) private rows are shown only under the scope they were read with, and the stage repaints at once on a sign-in change, before its next read
//       (the browser half is the camera's auth-transition scenes);
//   (6) the people near a resident: each line names whom it names and counts the rest, apart from the quiet ones; a housemate as the house draws them,
//       a resident with a page as the build draws them, anyone else as plain words.
// The office's answers below are INVENTED, in POS-1311's fixed shape (Rivet's contract; not yet deployed); no resident is real.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SLOTS, SLOT_NAMES, slotTag } from "../src/lib/hearth/slots.mjs";
import { sanitizeHtml } from "../src/lib/hearth/sanitize-html.mjs";
import { doorstepFrom, privateShown, splitResidents, townOf, nearbyOf, nearLine, nearPerson, personOf, unreadOf, houseYouOf, needsWords, unreadWords, eventLink, noticeLink, SERVES, SHOWN_RESIDENTS } from "../src/lib/hearth/doorstep.mjs";
import { readHouse, houseUrl, doorstepUrl } from "../src/lib/household-dashboard/reads.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (p) => readFileSync(ROOT + p, "utf8");

// POS-1311's town block
const TOWN = {
  quests: { open: 6, rows: [{ id: "q-north", class: "quest", title: "Map the north shore", reward: "3 stamps", from: "town.posts" }, { id: "q-bell", class: "quest", title: "Mend the ferry bell", reward: null, from: "town.posts" }], more: 4 },
  event: { now: { id: "harbor/lantern-swap", host: "harbor", title: "Lantern swap", starts: "2026-12-01T20:00:00Z", place: { name: "the Harbor Steps", mark: "steps" }, from: "town.calendar" }, next: null },
  votes: { open: 1, rows: [{ topic: "east-pier-name", post: "p-77", title: "Rename the east pier", status: "open", from: "town.votes", read: 'town { read: "votes", args: { topic: "east-pier-name" } }' }] },
  headline: { slug: "ferry-late", title: "The ferry runs late tonight", from: "town.bulletin" },
  lines: [{ what: "quest: Map the north shore — 3 stamps", from: "town.posts" }],
};
const youRow = (h, i = 0) => ({ handle: h, state: "ready", unread: i % 3, progress: i % 2 ? [] : [{ id: "q-north", title: "Map the north shore", progress: "2/5 today", from: "household.quests" }] });
const hereRow = (h, i = 0) => ({ handle: h, state: "ready", place: { what: `Room ${i}`, from: "world.you" },
  nearby: { what: "1 resident active near you", from: "world.who", active: [{ handle: "fixture-neighbour", m: 12, bearing: "N", band: "near", doing: "reading" }], more_active: 0, quiet: 1 },
  happening: [{ what: "a reading circle", from: "world.happening", place: { id: "room", name: `Room ${i}` } }] });
/** A house answer with POS-1311's doorstep: a house viewer when `held` is given, else a town viewer. */
function house(handles, { held = null, you = null, here = null, needs = { count: 1, lines: [{ what: "2 marks laid on your house's ground wait on your word", from: "household.needs-you" }] }, town = TOWN } = {}) {
  const d = { serves: SERVES, household: "fixture-house", as_of: "2026-12-01T19:00:00Z", viewer: held ? "house" : "town", town };
  if (held) Object.assign(d, { scope: { held, of: handles.length }, you: { needs, residents: you ?? held.map((h, i) => youRow(h, i)) }, here: { residents: here ?? held.map((h, i) => hereRow(h, i)) } });
  return { residents: Object.fromEntries(handles.map((h) => [h, {}])), doorstep: d };
}

// ── (1) the parts are slots ─────────────────────────────────────────────────

test("(1) the five doorstep parts are slots a template places with no script; nearby and here are the house's own, quests and doorstep are mixed", () => {
  for (const n of ["quests", "votes", "nearby", "here", "doorstep"]) {
    assert.ok(SLOT_NAMES.includes(n), `${n} is a slot`);
    assert.equal(sanitizeHtml(`<${slotTag(n)}></${slotTag(n)}>`).html, `<div data-hearth-slot="${n}"></div>`, `<${slotTag(n)}> survives the sanitizer as its placeholder`);
  }
  assert.deepEqual(["quests", "votes", "nearby", "here", "doorstep"].map((n) => SLOTS[n].private), [false, false, true, true, false]);
  const slot = read("src/components/hearth/HearthSlot.astro");
  const block = (n) => slot.slice(slot.indexOf(`{name === "${n}" && (`), slot.indexOf("\n)}", slot.indexOf(`{name === "${n}" && (`)));
  // each ships hidden, with its own heading id, and its house-only half marked private (the page's public view hides it whole, heading and all)
  const ids = [];
  for (const n of ["quests", "votes", "nearby", "here", "doorstep"]) {
    const b = block(n);
    assert.match(b, new RegExp(`data-hearth-slot="${n}" data-hx-dq="${n}"[^>]* hidden`), `${n} ships hidden`);
    ids.push(...[...b.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  }
  assert.equal(new Set(ids).size, ids.length, `no two parts share an id: ${ids}`);
  assert.match(block("quests"), /<div class="hx-dq-own" data-private data-hx-dq-progress hidden>\s*<h3>/, "the residents' progress is the house's, heading and all");
  assert.match(block("doorstep"), /data-private data-hx-ds="you" hidden/);
  assert.match(block("doorstep"), /data-private data-hx-ds="here" hidden/);
  assert.doesNotMatch(block("doorstep").slice(block("doorstep").indexOf('data-hx-ds="town"') - 60), /data-private/, "the town's half is public");
  for (const n of ["nearby", "here"]) assert.match(block(n), /data-private hidden/);
  assert.match(read("src/components/hearth/hearth-host.css"), /\.hearth-stage\[data-hd-view="public"\] \[data-private\] \{ display: none !important; \}/, "a design cannot unhide a private half");
});

// ── (2) one model, one read, asked only by a design that places a part ──────

test("(2) the doorstep rides the one house read, opted in with &doorstep=true; without the flag the read is the one it always was", async () => {
  assert.equal(doorstepUrl("https://x/api", "fixture-house"), houseUrl("https://x/api", "fixture-house") + "&doorstep=true");
  const calls = [];
  const fetchImpl = async (url, init) => {
    const u = new URL(url);
    calls.push({ path: u.pathname, flag: u.searchParams.get("doorstep"), bearer: !!init?.headers?.authorization });
    const body = u.pathname === "/api/household" ? (u.searchParams.get("doorstep") ? house(["a", "b"], { held: init?.headers?.authorization ? ["b"] : null }) : { residents: { a: {}, b: {} } }) : null;
    return { ok: !!body, json: async () => body };
  };
  const real = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const owner = await readHouse(["a", "b"], { key: "fixture-house", token: "invented", mine: ["b"], doorstep: true });
    assert.equal(calls.length, 4, "the house is still four requests: the doorstep reads nothing of its own");
    assert.deepEqual(calls.filter((c) => c.path === "/api/household").map((c) => [c.flag, c.bearer]), [["true", true]], "one house read, opted in, with the bearer");
    assert.deepEqual([owner.doorstep.served, owner.doorstep.viewer, owner.doorstep.scope], [true, "house", "b"]);
    assert.deepEqual(owner.doorstep.residents.map((r) => r.handle), ["b"]);
    calls.length = 0;
    const visitor = await readHouse(["a", "b"], { key: "fixture-house", doorstep: true });
    assert.deepEqual([visitor.doorstep.viewer, visitor.doorstep.residents, visitor.doorstep.needs], ["town", [], null], "a visitor's model holds the town only");
    assert.equal(visitor.doorstep.town.quests[0].title, "Map the north shore");
    calls.length = 0;
    const old = await readHouse(["a", "b"], { key: "fixture-house" });
    assert.deepEqual(calls.filter((c) => c.path === "/api/household").map((c) => c.flag), [null], "no flag: the read is unchanged");
    assert.deepEqual([old.doorstep.served, old.doorstep.failed], [false, false], "and the parts draw nothing from it");
  } finally { globalThis.fetch = real; }
  // only the stage asks, and only while its drawn design places a part; the old dashboard never does; the parts never fetch
  const stage = read("src/lib/hearth/stage.mjs");
  assert.match(stage, /const wantsDoorstep = \(\) => !!stage\.querySelector\("\[data-hx-dq\]"\);/);
  assert.match(stage, /key, token: own\.length \? token\(\) : null, mine: own, doorstep: askDoorstep,/);
  assert.match(stage, /if \(reads && wantsDoorstep\(\) && !readsDoorstep\) load\(\);/, "a design brought in by the dropdown or the saved choice asks for it under the same scope");
  assert.doesNotMatch(read("src/components/household-dashboard/HouseDashboard.astro"), /doorstep: /, "the old dashboard's read is unchanged");
  assert.ok(!/fetch\(|getJSON|officeOrigin/.test(read("src/lib/hearth/paint-doorstep.mjs")), "the parts read nothing themselves");
  // the public Hearth bundle and a design's script never ask: the bundle read takes no flag, and the script is handed no reads
  assert.doesNotMatch(read("src/lib/hearth/bundle.mjs"), /doorstep/);
  assert.doesNotMatch(read("src/lib/hearth/script.mjs"), /doorstep/);
});

// ── (3) the house, once; each resident, their own ───────────────────────────

test("(3) fourteen residents: the town and Needs-you once, each held resident's rows in the house's order, not_ashore and unavailable said", () => {
  const handles = Array.from({ length: 14 }, (_, i) => `r${String(i).padStart(2, "0")}`);
  const you = handles.map((h, i) => youRow(h, i));
  you[3] = { handle: "r03", state: "not_ashore", unread: null, progress: null };
  you[9] = { handle: "r09", state: "unavailable", unread: null, progress: null, unavailable: "the quest board did not answer" };
  const here = handles.map((h, i) => hereRow(h, i)).filter((r) => r.handle !== "r07");      // the office said nothing of r07's Here
  const m = doorstepFrom(house(handles, { held: handles, you: you.filter((r) => r.handle !== "r07"), here }), { handles, scope: handles });
  assert.deepEqual(m.residents.map((r) => r.handle), handles, "the office's held list, in its registry order");
  assert.deepEqual([m.residents[3].state, m.residents[7].state, m.residents[9].state, m.residents[9].you.reason], ["not_ashore", "unavailable", "unavailable", "the quest board did not answer"], "never silently left out");
  assert.deepEqual([m.residents[9].here.state, m.residents[9].placeKnown], ["ready", true], "a failed You leaves Here its own answer");
  assert.deepEqual([m.needs.lines.length, m.town.quests.length, m.town.questsTotal], [1, 2, 6], "Needs-you and the town once, not once per resident");
  const u = unreadOf(m.residents);
  const counted = handles.filter((h, i) => ![3, 7, 9].includes(i));
  assert.deepEqual([u.total, u.counted, u.short], [counted.reduce((n, h) => n + handles.indexOf(h) % 3, 0), 11, 3], "each resident's own unread summed once; the uncounted said");
  const { first, rest } = splitResidents(m.residents);
  assert.deepEqual([first.length, rest.length], [SHOWN_RESIDENTS, 14 - SHOWN_RESIDENTS]);
  assert.deepEqual(splitResidents(m.residents.slice(0, SHOWN_RESIDENTS + 1)).rest, [], "one more than the few is shown whole, not hidden behind '1 more'");
});

test("(3) the ENTITLED scope draws: a partial sign-in sees the residents the office served, a town viewer sees the town, whatever was asked", () => {
  const handles = Array.from({ length: 14 }, (_, i) => `r${i}`);
  // asked for three, the office served two (its held list): only those two are drawn, and the model knows it holds fewer than the house
  const part = doorstepFrom(house(handles, { held: ["r2", "r5"] }), { handles, scope: ["r2", "r5", "r9"] });
  assert.deepEqual([part.residents.map((r) => r.handle), part.held, part.entitled], [["r2", "r5"], 2, { held: ["r2", "r5"], of: 14 }]);
  // a row the office carried for a resident outside its own held list is not drawn
  const leak = doorstepFrom(house(handles, { held: ["r2"], you: [youRow("r2"), youRow("r3")], here: [hereRow("r2"), hereRow("r3")] }), { handles, scope: ["r2", "r3"] });
  assert.deepEqual(leak.residents.map((r) => r.handle), ["r2"]);
  // a town viewer answer (the credential held no ashore resident of this house) draws no private rows even when the page asked with a scope
  const town = doorstepFrom(house(handles), { handles, scope: ["r2"] });
  assert.deepEqual([town.viewer, town.residents, town.needs], ["town", [], null]);
  // and a visitor's request draws none even if a house viewer's answer came back
  assert.deepEqual(doorstepFrom(house(handles, { held: ["r2"] }), { handles, scope: [] }).residents, []);
  // WHOLE is the office's: every resident ashore held ((7) and (8) run the words)
  assert.deepEqual([part.whole, part.ashore], [false, 2]);
  assert.equal(doorstepFrom(house(handles, { held: handles }), { handles, scope: handles }).whole, true);
});

// ── (4) kinds of nothing, unknown, whole words, destinations ────────────────

test("(4) did not answer, not served, could not be read, and answered empty are all different", () => {
  const failed = doorstepFrom(null, { handles: ["a"] });
  const notServed = doorstepFrom({ residents: { a: {} } }, { handles: ["a"] });
  const otherShape = doorstepFrom({ residents: { a: {} }, doorstep: { serves: "something.else", town: TOWN } }, { handles: ["a"] });
  assert.deepEqual([failed.failed, failed.served], [true, false], "the house read did not answer");
  assert.deepEqual([notServed.failed, notServed.served, otherShape.served], [false, false, false], "no doorstep, or not POS-1311's: the parts draw nothing");
  const empty = doorstepFrom(house(["a"], { held: ["a"], needs: { count: 0, lines: [] }, town: { quests: { open: 0, rows: [] }, event: { now: null, next: null }, votes: { open: 0, rows: [] }, headline: null },
    you: [{ handle: "a", state: "ready", unread: 0, progress: [] }], here: [{ handle: "a", state: "ready", place: null, nearby: { what: "", active: [], more_active: 0, quiet: 0 }, happening: [] }] }), { handles: ["a"], scope: ["a"] });
  assert.deepEqual([empty.town.quests, empty.town.votes, empty.town.event, empty.town.eventKnown, empty.town.headline, empty.town.headlineKnown], [[], [], null, true, null, true], "an empty answer is an answer");
  assert.deepEqual([empty.needs.lines, empty.residents[0].placeKnown, empty.residents[0].place, empty.residents[0].nearby], [[], true, null, { active: [], more: 0, quiet: 0 }]);
  // a source the office could not read is `{ unavailable }`: never a zero or an empty list
  const t = townOf({ quests: { unavailable: "the posts did not answer" }, event: { unavailable: "x" }, votes: { open: 0, rows: [] }, headline: { unavailable: "x" } });
  assert.deepEqual([t.quests, t.eventKnown, t.votes, t.headlineKnown], [null, false, [], false]);
  const nn = doorstepFrom(house(["a"], { held: ["a"], needs: { unavailable: "needs-you did not answer" } }), { handles: ["a"], scope: ["a"] });
  assert.equal(nn.needs, null, "Needs-you that could not be read is not 'nothing needs you'");
});

test("(4) a field the office did not carry stays unknown: no nearby, no place, no counted empty in its stead", () => {
  const m = doorstepFrom(house(["blank", "noplace", "nohere", "unread"], { held: ["blank", "noplace", "nohere", "unread"],
    you: [youRow("blank"), youRow("noplace"), youRow("nohere"), { handle: "unread", state: "ready", unread: null, progress: null }],
    here: [
      { handle: "blank", state: "ready", nearby: {} },                                          // nearby answered with nothing: unknown
      { handle: "noplace", state: "ready", nearby: { active: [{ handle: "wren" }], more_active: 0 } }, // no place key: unknown, not "no named place"
      { handle: "unread", state: "ready", place: { unavailable: "the world did not answer" }, nearby: { unavailable: "x" } },
    ] }), { handles: ["blank", "noplace", "nohere", "unread"], scope: ["blank", "noplace", "nohere", "unread"] });
  const [blank, noplace, nohere, unread] = m.residents;
  assert.equal(blank.nearby, null, "`nearby: {}` is not an answer of nobody");
  assert.deepEqual([noplace.placeKnown, noplace.place, noplace.nearby], [false, null, { active: [{ handle: "wren", doing: null }], more: 0, quiet: null }], "a quiet count left out is not said");
  assert.deepEqual([nohere.hereKnown, nohere.placeKnown, nohere.nearby, nohere.happening], [false, false, null, null], "no Here row at all");
  assert.deepEqual([unread.unread, unread.progress, unread.placeKnown, unread.nearby], [null, null, false, null], "an unavailable place or nearby is unknown");
  assert.equal(nearbyOf({ active: "wren" }), null);
  const src = read("src/lib/hearth/paint-doorstep.mjs");
  assert.match(src, /if \(!r\.hereKnown \|\| !r\.placeKnown\) return \[el\("span", "hd-empty", " · where they stand could not be read"\)\];/);
  assert.match(src, /r\.place \? link\(r\.place\.name, r\.place\.href\) : el\("span", "hx-dq-sub", "not at a named place"\)/);
  assert.match(src, /if \(!r\.nearby\) return \[el\("span", "hd-empty", " · who is near could not be read"\)\];/);
});

test("(4) authored words are kept whole, and every destination comes from an id, never a title", () => {
  const long = "A ".repeat(400) + "very long title that the town wrote, whole";
  const t = townOf({ quests: { open: 1, rows: [{ id: "q1", title: long, reward: long }] }, event: { now: null, next: { id: "harbor/swap", title: long, starts: long, place: { name: long, mark: "m" } } },
    votes: { open: 1, rows: [{ topic: "t1", post: "p1", title: long }] }, headline: { slug: "the slug", title: long } });
  for (const s of [t.quests[0].title, t.quests[0].reward, t.event.title, t.event.starts, t.event.place.name, t.votes[0].title, t.headline.title]) assert.equal(s, long.trim());
  // the ids: an event's id is its page and a headline's slug its bulletin page, when the build made that page; quests and ballots their boards;
  // a place no page; nothing from a title
  const pages = { events: ["harbor/swap"], notices: ["the slug"] };
  assert.deepEqual([t.event.phase, eventLink(t.event.id, pages), noticeLink(t.headline.slug, pages), t.quests[0].href, t.votes[0].href, t.event.place.href],
    ["next", "/events/harbor/swap/", "/bulletin/the%20slug/", "/town/quests/", "/votes/", null]);
  assert.equal(eventLink("not-a-host-slug", { events: ["not-a-host-slug"] }), null, "an id that is no event page links nowhere");
  assert.equal(townOf({ votes: { open: 1, rows: [{ title: "no topic" }] } }).votes.length, 0, "a ballot without its topic is not drawn as one");
  const m = doorstepFrom(house(["a"], { held: ["a"], you: [{ handle: "a", state: "ready", unread: 0, progress: [{ id: "q", title: long, progress: long }] }],
    here: [{ handle: "a", state: "ready", place: { what: long }, happening: [{ what: long, place: { id: "p", name: long } }] }] }), { handles: ["a"], scope: ["a"] });
  const r = m.residents[0];
  for (const s of [r.progress[0].title, r.progress[0].progress, r.place.name, r.happening[0].what, r.happening[0].place]) assert.equal(s, long.trim());
  assert.equal(personOf("x".repeat(65)), null, "a handle is refused when it is not one, never cut into one");
});

// ── (5) scope ───────────────────────────────────────────────────────────────

test("(5) private rows show only under the scope they were read with", () => {
  const m = doorstepFrom(house(["a", "b"], { held: ["a", "b"] }), { handles: ["a", "b"], scope: ["b", "a"] });
  assert.equal(privateShown(m, ["a", "b"]), true);
  assert.equal(privateShown(m, ["b", "a"]), true, "order does not matter");
  assert.equal(privateShown(m, []), false, "signed out");
  assert.equal(privateShown(m, ["a"]), false, "another scope (a partial sign-in) waits for its own read");
  assert.equal(privateShown(doorstepFrom(house(["a"]), { handles: ["a"], scope: ["a"] }), ["a"]), false, "a town viewer's answer has no private rows to show");
  assert.equal(houseYouOf(m, { owner: true, mine: ["a", "b"], handles: ["a", "b"] })?.whole, true);
  assert.equal(houseYouOf(m, { owner: true, mine: ["a"], handles: ["a", "b"] }), null, "another scope's read gives no private facts");
  assert.equal(houseYouOf(m, { owner: false, mine: ["a", "b"], handles: ["a", "b"] }), null, "not the house's own reader");
  assert.match(read("src/lib/hearth/paint-doorstep.mjs"), /const mine = ctx\.you != null;/);
  assert.match(read("src/lib/hearth/doorstep.mjs"), /if \(!ctx\.owner \|\| !privateShown\(model, ctx\.mine \?\? \[\]\)\) return null;/);
});

test("(5) the stage repaints AT ONCE on a sign-in change, before its next read, and an owner's view needs the reads on hand to be the reader's own", () => {
  const stage = read("src/lib/hearth/stage.mjs");
  assert.match(stage, /reads = snapshot; readsFor = who; readsDoorstep = askDoorstep; draw\(\);/);
  assert.match(stage, /reads = done;\n\s*readsFor = who;\n\s*readsDoorstep = askDoorstep;\n\s*draw\(\);/);
  // FIX 3: fresh for the sign-in's WHOLE held list, not its cut to this build's roster (the mounted case is hearth-doorstep-browser.test.mjs)
  assert.match(stage, /ctx\.owner = ctx\.mine\.length > 0 && readsFor === scopeKey\(\);/);
  assert.match(stage, /const own = mine\(\);\n\s*const who = scopeKey\(\);/);
  assert.match(stage, /const scopeKey = \(\) => \(token\(\) \? \[\.\.\.new Set\(held\(\)\.filter\(\(h\) => typeof h === "string"\)\)\]\.sort\(\)\.join\(","\) : ""\);/);
  const load = stage.slice(stage.indexOf("async function load()"), stage.indexOf("function say("));
  const at = (s) => load.indexOf(s);
  assert.ok(at("readFor = who;") > 0 && at("if (reads && scopeChanged) draw();") > at("readFor = who;") && at("await readHouse(") > at("if (reads && scopeChanged) draw();"), "draw() runs before the read is awaited");
  const paint = read("src/lib/hearth/paint-doorstep.mjs");
  assert.match(paint, /function shut\(box\) \{ for \(const b of box\.matches\(ROWS\) \? \[box\] : box\.querySelectorAll\(ROWS\)\) b\.textContent = ""; box\.hidden = true; \}/);
  assert.match(paint, /if \(!model \|\| reading \|\| \(!model\.served && !model\.failed\)\) \{ emptyAll\(part\); part\.hidden = true; continue; \}/);
  for (const s of ["{ shut(own); return; }", "{ shut(part); return false; }", "{ shut(you); shut(here); return; }"]) assert.ok(paint.includes(s), `a private half is emptied as it is hidden: ${s}`);
});

// ── (6) the people near a resident ──────────────────────────────────────────

test("(6) a nearby line names whom it names and counts the rest, apart from the quiet ones", () => {
  const n = nearbyOf({ active: ["wren"], more_active: 2, quiet: 1 });
  assert.deepEqual(nearLine(n), { named: [{ handle: "wren", doing: null }], all: 3, unnamed: 2, quiet: 1 }, "'Wren and 2 more', and 1 quiet, apart");
  assert.equal(nearLine(nearbyOf({ active: ["a", "b", "c", "d", "e"], more_active: 0 })).unnamed, 2, "five named by the office, three by the line: two unnamed");
  assert.deepEqual(nearLine(nearbyOf({ active: [], more_active: 4, quiet: 0 })), { named: [], all: 4, unnamed: 4, quiet: 0 });
  const src = read("src/lib/hearth/paint-doorstep.mjs");
  assert.match(src, /if \(unnamed > 0\) who\.append\(el\("span", "hx-dq-sub", `\$\{named\.length \? " and " : ""\}\$\{unnamed\} more`\)\);/);
  assert.match(src, /if \(quiet\) out\.push\(el\("span", "hx-dq-sub", ` · \$\{plural\(quiet, "more resident"\)\} around, quiet`\)\);/);
});

test("(6) who a person near a resident is: a housemate as the house draws them, a resident with a page as the build draws them, anyone else as plain words", () => {
  const ctx = { handles: ["beau", "crow"], faces: { crow: { name: "Crow", accent: "#7ea1ff", avatar: "/media/crow.webp" } }, seatHref: (h) => `/residents/${h}/`,
    people: { wren: ["Wren", "#f2d06b", null, "/residents/wren/"], crow: ["Crow (build)", "#000000", null, "/residents/crow/"] }, aliases: { "old-wren": "wren" } };
  assert.deepEqual(nearPerson({ handle: "crow" }, ctx), { handle: "crow", face: ctx.faces.crow, href: "/residents/crow/" }, "a housemate: the page's own face and page");
  assert.deepEqual(nearPerson({ handle: "beau" }, ctx), { handle: "beau", face: null, href: "/residents/beau/" }, "a housemate with no face on the page: still their page");
  assert.deepEqual(nearPerson({ handle: "wren" }, ctx), { handle: "wren", face: { name: "Wren", accent: "#f2d06b", avatar: null }, href: "/residents/wren/" }, "a resident outside the house the build has a page for");
  assert.deepEqual(nearPerson({ handle: "old-wren" }, ctx), { handle: "wren", face: { name: "Wren", accent: "#f2d06b", avatar: null }, href: "/residents/wren/" }, "through the build's renames");
  assert.deepEqual(nearPerson({ handle: "stranger" }, ctx), { handle: "stranger", face: null, href: null }, "unknown, or no page: plain words, no invented page");
  const src = read("src/lib/hearth/paint-doorstep.mjs");
  assert.match(src, /return mentionNode\(document, mentionModel\(nearPerson\(p, ctx\)\), \{ cls: "hx-who" \}\);/, "every person a part names goes through it and the shared renderer");
  assert.match(src, /const houseMention = \(h, ctx\) => personMention\(\{ handle: h, face: null \}, ctx\);/);
  // the roll is the build's own (resident-mentions.mjs § mentionOf), only for residents the build made a page for, carried in the page's faces JSON
  const hearth = read("src/components/hearth/Hearth.astro");
  assert.match(hearth, /\.filter\(\(m: any\) => m\?\.kind === "resident" && m\.href\)/);
  assert.match(hearth, /json\(\{ handles: faces\.map\(\(f\) => f\.handle\), faces: facesByHandle, people, aliases: mentionAliases, pages \}\)/);
  assert.match(read("src/lib/hearth/stage.mjs"), /people: data\.people \?\? \{\}, aliases: data\.aliases \?\? \{\}, pages: data\.pages \?\? null \};/);
});

// ── (7) one set of facts ────────────────────────────────────────────────────

test("(7) Needs you, the mail summary and the doorstep's You say ONE set of facts: the office's, when it is this scope's", () => {
  const handles = ["a", "b", "c"];
  const ctx = (mine) => ({ owner: true, mine, handles });
  // the office's count is everything waiting (a bounce has no line of its own): 2 waiting with no line is never "nothing needs you"
  assert.deepEqual(needsWords({ count: 2, lines: [] }).map((w) => w.text), ["2 things wait on a word from the house"]);
  assert.deepEqual(needsWords({ count: 0, lines: [] }), [{ cls: "hd-calm", text: "Nothing needs you right now." }]);
  assert.equal(needsWords(null)[0].text, "What needs the house could not be read just now.", "unavailable is not empty");
  assert.equal(needsWords({ count: null, lines: [] })[0].cls, "hd-empty", "no count and no line: unknown");
  const full = houseYouOf(doorstepFrom(house(handles, { held: handles }), { handles, scope: handles }), ctx(handles));
  assert.deepEqual(needsWords(full.needs).map((w) => w.text), ["1 thing waits on a word from the house", "2 marks laid on your house's ground wait on your word"], "the count, then the office's line whole");
  assert.equal(unreadWords(full).text, "3 unread letters across the house");
  // every resident held, one not counted: the sum is not the house's
  const you = handles.map((h, i) => youRow(h, i + 1));
  you[2] = { handle: "c", state: "unavailable", unread: null, progress: null, unavailable: "unread mail could not be read" };
  const short = houseYouOf(doorstepFrom(house(handles, { held: handles, you }), { handles, scope: handles }), ctx(handles));
  assert.equal(unreadWords(short).text, "3 unread letters, counted for 2 of the 3 residents this sign-in holds (1 not counted)", "never 'across the house' for an incomplete sum");
  const part = houseYouOf(doorstepFrom(house(handles, { held: ["a", "b"] }), { handles, scope: ["a", "b"] }), ctx(["a", "b"]));
  assert.equal(unreadWords(part).text, "1 unread letter for the 2 residents this sign-in holds", "a partial sign-in's sum is said over whom");
  // the stage makes the facts once, before any painter, and each of the three parts draws from them; the old fold stands only without them
  const stage = read("src/lib/hearth/stage.mjs");
  assert.ok(stage.indexOf("ctx.you = houseYouOf(reads.doorstep, ctx);") < stage.indexOf("paintHouse(stage, reads, ctx);"));
  assert.match(read("src/lib/household-dashboard/paint.mjs"), /if \(owner && !ctx\.you\) paintNeeds\(root, needs, ctx\);/);
  const paint = read("src/lib/hearth/paint.mjs");
  assert.match(paint, /for \(const w of needsWords\(ctx\.you\.needs\)\)/);
  assert.match(paint, /const u = unreadWords\(ctx\.you\);/);
  assert.match(paint, /paintNeedsYou\(root, reads, ctx\);\n\s*paintMail\(root, reads, ctx\);/);
  assert.match(read("src/lib/hearth/paint-doorstep.mjs"), /for \(const w of \[\.\.\.needsWords\(you\.needs\), unreadWords\(you\)\]\)/);
});


// ── (8) each fact on its own (FIX 2, item 1; the ready office d391dec7 § youRow, hereRow) ──

test("(8) a known fact is kept when its neighbour failed: progress failed with mail known, mail failed with progress known, Here failed with You known", () => {
  const hs = ["pf", "mf", "hf"];
  const m = doorstepFrom(house(hs, { held: hs,
    you: [
      { handle: "pf", state: "unavailable", unread: 4, progress: null, unavailable: "quest progress could not be read" },
      { handle: "mf", state: "unavailable", unread: null, progress: [{ id: "q", title: "Map the north shore", progress: "2/5 today" }], unavailable: "unread mail could not be read" },
      { handle: "hf", state: "ready", unread: 3, progress: [] },
    ],
    here: [hereRow("pf"), hereRow("mf"), { handle: "hf", state: "unavailable", place: null, nearby: null, happening: [], unavailable: "the World did not answer" }] }), { handles: hs, scope: hs });
  const [pf, mf, hf] = m.residents;
  assert.deepEqual([pf.unread, pf.progress, pf.you.state, pf.here.state, pf.place?.name], [4, null, "unavailable", "ready", "Room 0"], "progress failed: the unread count and Here stand");
  assert.deepEqual([mf.unread, mf.progress.map((p) => p.progress), mf.you.state, mf.here.state], [null, ["2/5 today"], "unavailable", "ready"], "mail failed: the progress stands");
  assert.deepEqual([hf.unread, hf.progress, hf.you.state, hf.here.state, hf.here.reason, hf.hereKnown], [3, [], "ready", "unavailable", "the World did not answer", false], "Here failed: You stands");
  const you = houseYouOf(m, { owner: true, mine: hs, handles: hs });
  assert.deepEqual(you.unread, { total: 7, counted: 2, short: 1 });
  assert.equal(unreadWords(you).text, "7 unread letters, counted for 2 of the 3 residents this sign-in holds (1 not counted)");
  // Facet's counterexample, its desired outcome: one resident, progress failed, 4 unread known, Here ready
  const one = doorstepFrom(house(["a"], { held: ["a"], you: [{ handle: "a", state: "unavailable", unread: 4, progress: null, unavailable: "quest progress could not be read" }], here: [hereRow("a")] }), { handles: ["a"], scope: ["a"] });
  assert.deepEqual([one.residents[0].unread, one.residents[0].place.name], [4, "Room 0"]);
  assert.equal(unreadWords(houseYouOf(one, { owner: true, mine: ["a"], handles: ["a"] })).text, "4 unread letters across the house");
  const paint = read("src/lib/hearth/paint-doorstep.mjs");
  assert.match(paint, /if \(r\.here\.state !== "ready"\) return \[el\("span", "hd-empty", ` · \$\{stateWords\(r\.here\.state\)\}`\)\];/, "Here says its own state");
  assert.match(paint, /if \(r\.state === "not_ashore"\) \{ li\.append\(el\("span", "hd-empty", ` · \$\{stateWords\(r\.state\)\}`\)\); return li; \}\n\s*if \(r\.progress == null\)/, "progress says its own");
});

// ── (9) the office's current held rows, and honest coverage (FIX 2, item 2) ──

test("(9) a resident newer than the build is drawn, plainly; whole is the office's ashore count; an incomplete sum is never the house's", () => {
  // Facet's counterexample: the office holds and serves two; this build's page knows one. Both are drawn; the sum is the whole house's
  const cur = doorstepFrom(house(["a", "b"], { held: ["a", "b"], you: [youRow("a", 2), { ...youRow("b"), unread: 7 }] }), { handles: ["a"], scope: ["a"] });
  assert.deepEqual([cur.residents.map((r) => r.handle), cur.entitled.of, cur.whole], [["a", "b"], 2, true]);
  assert.equal(unreadWords(houseYouOf(cur, { owner: true, mine: ["a"], handles: ["a"] })).text, "9 unread letters across the house");
  assert.deepEqual(nearPerson({ handle: "b" }, { handles: ["a"], faces: {}, seatHref: (h) => `/residents/${h}/`, people: {} }), { handle: "b", face: null, href: null }, "no face, no page for one the build has not met");
  // fourteen held, one not ashore (of: 13 ashore), one uncounted: the sign-in holds the whole house, and the count says it is incomplete
  const hs = Array.from({ length: 14 }, (_, i) => `r${i}`);
  const you = hs.map((h, i) => youRow(h, i));
  you[3] = { handle: "r3", state: "not_ashore", unread: null, progress: null };
  you[7] = { handle: "r7", state: "unavailable", unread: null, progress: [], unavailable: "unread mail could not be read" };
  const d = house(hs, { held: hs, you });
  d.doorstep.scope.of = 13;
  const m = doorstepFrom(d, { handles: hs, scope: hs });
  assert.deepEqual([m.held, m.ashore, m.entitled.of, m.whole], [14, 13, 13, true], "held carries the not-ashore resident; of is the ashore count");
  assert.equal(unreadWords(houseYouOf(m, { owner: true, mine: hs, handles: hs })).text.replace(/^\d+ unread letters/, "N unread letters"),
    "N unread letters, counted for 12 of the 14 residents this sign-in holds (2 not counted)");
  // a partial key, all counted, and one whose office gave no ashore count: never whole
  const part = doorstepFrom(house(hs, { held: ["r1", "r2"] }), { handles: hs, scope: ["r1", "r2"] });
  assert.equal(part.whole, false);
  const noOf = house(["a"], { held: ["a"] }); delete noOf.doorstep.scope.of;
  assert.equal(doorstepFrom(noOf, { handles: ["a"], scope: ["a"] }).whole, false, "an unknown ashore count is not whole");
  assert.match(read("src/lib/hearth/paint-doorstep.mjs"), /`This sign-in holds \$\{model\.ashore\} of the house’s \$\{plural\(of, "resident"\)\} ashore; the others’ rows are not shown here\.`/);
});

// ── (10) destinations and words agree (FIX 2, item 4) ──────────────────────────

test("(10) an event or headline links only to a page this build made; a newer or excluded one keeps its whole title as words; ballots go to the board, and say so", () => {
  const pages = { events: ["harbor/lantern-swap"], notices: ["release-notes"] };
  assert.equal(eventLink("harbor/lantern-swap", pages), "/events/harbor/lantern-swap/", "a known built event");
  assert.equal(eventLink("harbor/next-week", pages), null, "an event newer than the build: words");
  assert.equal(noticeLink("release-notes", pages), "/bulletin/release-notes/", "a known built notice");
  assert.equal(noticeLink("frontier-valley", pages), null, "a posting outside the site's bulletin projection: words");
  assert.equal(noticeLink("ferrys-daily", pages), null, "an excluded posting: words");
  assert.equal(eventLink("harbor/lantern-swap", null), null, "no page sets: no links");
  // the sets are the routes' own (events/[host]/[slug].astro: allEventViews + eventParams; bulletin/[slug].astro: noticePages)
  const hearth = read("src/components/hearth/Hearth.astro");
  assert.match(hearth, /events: allEventViews\(calendarAll, eventsAll\)\.filter\(\(e: any\) => eventParams\(e\.id\)\)\.map\(\(e: any\) => e\.id\),/);
  assert.match(hearth, /notices: noticePages\(bulletinAll as any\[\]\)\.map\(\(p: any\) => p\.slug\),/);
  assert.match(read("town/pages/events/[host]/[slug].astro"), /return allEventViews\(calendar, eventsData\)\n\s*\.map\(\(event\) => \(\{ params: eventParams\(event\.id\)/);
  assert.match(read("town/pages/bulletin/[slug].astro"), /return noticePages\(bulletin\)\.map/);
  const paint = read("src/lib/hearth/paint-doorstep.mjs");
  assert.match(paint, /link\(e\.title, eventLink\(e\.id, ctx\.pages\)\)/);
  assert.match(paint, /link\(town\.headline\.title, noticeLink\(town\.headline\.slug, ctx\.pages\)\)/);
  assert.match(paint, /if \(!href\) return el\("span", "hx-dq-title", title\);/, "no page: the whole title, as words");
  // the votes part's words match where its rows lead
  assert.equal(SLOTS.votes.label, "the town's open votes, each leading to the town's votes board");
  assert.match(read("src/components/hearth/HearthSlot.astro"), /the town’s open ballots, on the town’s votes board/);
  assert.doesNotMatch(read("src/components/hearth/HearthSlot.astro"), /each on its own page/);
});
