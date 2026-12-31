// event-pages.test.mjs — the lasting event page, its states, its past-events list and the site's adapter to the one circle reader (CORE-82).
//
//   node --test test/event-pages.test.mjs
//
// LAW (Darko, CORE-70, as CORE-82 quotes it): "every event gets one page" that "becomes an after-page that stays" (calls 2, 13); "the after-page
// shows the circles in full" (14:11Z, 11-14); "the gallery is a spark's child sparks" (15:06Z); accepted ones only (call 16); the people who did a
// public act at the place, never an RSVP (call 4). And the producer contract (/var/tmp/POS-1035-envelopes.md): "Empty arrays are known none;
// null is unknown", "Before completion, don't infer Spark creation from the clock", "No combined evidence.frame, browser membership or footprint
// inference". The page draws the office's fields and works out none of them.
//
// THREE THINGS RUN HERE. (1) The pure rules (src/lib/calendar.mjs eventSections and friends), against the INVENTED fixture
// test/fixtures/events.sample.json. (2) The ingest (tools/lib/fetch-town-data.mjs fetchEvents) against a stub office that answers as the real one
// does today (the lasting list refused 422 "unknown argument past") and as the producer's contract says it will. (3) The BUILT pages: the real
// event, past-events and forwarding pages are copied into a scratch Astro project inside node_modules with their two data imports pointed at the
// fixture, and built with Astro's own programmatic build (seconds, no browser), so every claim below is read off the HTML a visitor receives.
// The adapter (src/lib/circle-reader-mount.mjs) is run against a fake reader module and a fake office.
//
// EVERY IDENTITY HERE IS INVENTED (the fixture says so); the live office is never read.

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, launch } from "./helpers/chrome.mjs";

import {
  EVENT_WORDS, allEventViews, eventForPage, eventHref, eventSections, evidenceRead, isRoomId, legacyEventHref, pictureOf, roomHref, roomIdOf, roomPermalink,
} from "../src/lib/calendar.mjs";
import { EMPTY_EVENTS, EMPTY_CALENDAR, fetchEvents, fetchPastEvents, fetchEventEvidence, DATA_FILES, EVENTS_GAP, EMPTY_SPARKS, SPARKS_GAP, fetchSparks, sparkViewOfMark } from "../tools/lib/fetch-town-data.mjs";
import { READER_MODULE, circleUrl, loadReader, mountRoom, mountRooms, officeSource, roomUrl } from "../src/lib/circle-reader-mount.mjs";
import { CATALOGUE_WORDS, SPARK_FILTERS, collectSparks, eventOfSpark, sparkHref, sparkParam } from "../src/lib/sparks.mjs";
// (POS-1657: the RSVP words as a namespace, so this file still loads where a word it judges is missing, and the check that needs it fails by name)
import * as RSVP from "../src/lib/rsvp.mjs";
import * as CALENDAR from "../src/lib/calendar.mjs";
import { HOST_WORDS } from "../src/lib/event-host.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FX = JSON.parse(readFileSync(join(ROOT, "test/fixtures/events.sample.json"), "utf8"));
const CAL = FX.calendar;
const EVENTS = FX.events;
const byId = (id) => allEventViews(CAL, EVENTS).find((e) => e.id === id);
const page = (id) => eventForPage(byId(id), EVENTS);

const SUPPER = "supperkeeper-test/harvest-supper-test";      // ended 10+ days before the as_of: outside the calendar's seven days
const QUIET = "teakeeper-test/quiet-tea-test";               // evidence: no rooms, proved (history complete), nobody present, no spark
const LOST = "lostkeeper-test/lost-read-test";               // the build's one-event read failed
const OLD = "oldkeeper-test/before-the-record-test";         // room history unavailable, present null, gallery null, a claim not accepted
const LIVE = "lanternkeeper-test/lantern-walk-test";
const COMING = "readerkeeper-test/reading-by-the-lamp-test";
const SORBET = "sorbetkeeper-test/sorbet-night-test";        // ended inside the seven days, accepted root spark, empty gallery

// POS-1418: the calendar this file's build bakes carries announcements of both kinds (INVENTED words; the office's own schedule notice marked
// `office: true`, as office #1341 writes it, docs/calendar-contract.md § announcements). The lantern walk has them interleaved, the reading only the
// office's, the sorbet night only the host's; every other event none. Set on this file's own parse of the sample, before the build writes it.
const ANNOUNCED = {
  [LIVE]: [
    { at: "2026-11-10T20:05:00.000Z", text: "Lanterns are lit at the quay (invented)." },
    { at: "2026-11-10T20:20:00.000Z", text: "The office: “Lantern walk (invented)” now starts at 20:30 UTC, moved from 20:00.", office: true },
    { at: "2026-11-10T20:40:00.000Z", text: "Last loop of the harbour (invented)." },
  ],
  [COMING]: [{ at: "2026-11-09T12:00:00.000Z", text: "The office: “Reading by the lamp (invented)” now ends at 22:00 UTC, moved from 21:00.", office: true }],
  [SORBET]: [{ at: "2026-11-05T19:10:00.000Z", text: "Bring a spoon (invented)." }],
};
for (const part of ["now", "coming", "ended"]) for (const e of CAL[part] ?? []) if (ANNOUNCED[e.id]) e.announcements = ANNOUNCED[e.id];
// POS-1657: three CANCELLED events, INVENTED, added to this file's parse of the sample before the build writes it, in the shapes the office serves.
// Since office POS-1655 (in release/2026-w52) a cancelled event reads `phase: "cancelled"` with no countdowns, on the list its interval puts it on.
// The picnic is still to end at the read (as_of 2026-11-14T21:00Z), with a guest on its list: the office still takes that RSVP back. The supper
// ended before the read: the office takes nothing back. The walk is a cancelled event in the older shape (its interval's phase), still to end.
const C_OPEN = "cancelkeeper-test/cancelled-picnic-test", C_GONE = "cancelkeeper-test/cancelled-supper-test", C_OLD = "cancelkeeper-test/cancelled-walk-test";
const C_GUEST = "picnic-guest-test";
const cancelledEvent = (id, title, starts, ends, phase, residents = []) => ({
  id, title, invitation: "An invented gathering that was called off.", host: "cancelkeeper-test", household: "hh:cancel-test-house",
  place: { mark: null, name: null, x: 40, y: 22 }, doors_open: starts, starts, ends, phase,
  starts_in_s: phase === "cancelled" ? null : Math.round((Date.parse(starts) - Date.parse(CAL.as_of)) / 1000),
  ends_in_s: phase === "cancelled" ? null : Math.round((Date.parse(ends) - Date.parse(CAL.as_of)) / 1000),
  rsvps: { total: residents.length, residents }, revised: 0, cancelled: true, state: "cancelled",
});
CAL.coming.push(cancelledEvent(C_OPEN, "Cancelled picnic (invented)", "2026-11-15T02:00:00.000Z", "2026-11-15T03:00:00.000Z", "cancelled", [C_GUEST]));
CAL.coming.push(cancelledEvent(C_OLD, "Cancelled walk (invented)", "2026-11-15T04:00:00.000Z", "2026-11-15T05:00:00.000Z", "announced", [C_GUEST]));
CAL.ended.push(cancelledEvent(C_GONE, "Cancelled supper (invented)", "2026-11-14T19:00:00.000Z", "2026-11-14T20:00:00.000Z", "cancelled", [C_GUEST]));
// a cancelled event that is over, hosted by a resident WITH a page (INVENTED, ROW_HOST below; every other host in this file has none)
const C_KNOWN = "rowkeeper-test/called-off-reading-test";
CAL.ended.push({ ...cancelledEvent(C_KNOWN, "Called-off reading (invented)", "2026-11-14T17:00:00.000Z", "2026-11-14T18:00:00.000Z", "cancelled"), host: "rowkeeper-test" });

// ── (1) the pure rules ───────────────────────────────────────────────────────────────────────────────────────────────────

test("an event's address is permanent at /events/, the old /calendar/ address is only a forward, and an id that is not <host>/<slug> has none", () => {
  assert.equal(eventHref(SUPPER), "/events/supperkeeper-test/harvest-supper-test/");
  assert.equal(legacyEventHref(SUPPER), "/calendar/supperkeeper-test/harvest-supper-test/");
  assert.equal(eventHref("nope"), null);
  assert.equal(roomHref("t1-a b"), "/conversations/#t1-a%20b");
});

test("FALSIFIER: an ended event OUTSIDE the seven-day calendar list still has a page, from the lasting list, once, and the calendar's word wins a duplicate", () => {
  const inCalendar = new Set([...CAL.now, ...CAL.coming, ...CAL.ended].map((e) => e.id));
  assert.equal(inCalendar.has(SUPPER), false, "control: the supper is not on the calendar's three lists");
  const ids = allEventViews(CAL, EVENTS).map((e) => e.id);
  assert.ok(ids.includes(SUPPER) && ids.includes(QUIET) && ids.includes(LOST) && ids.includes(OLD), "every lasting-list event is built");
  assert.equal(new Set(ids).size, ids.length, "each event once");
  // a duplicate: the same event on the calendar's list and on the lasting list keeps the calendar's (newer) view
  const dup = { ...EVENTS, past: { ...EVENTS.past, events: [{ ...CAL.ended[0], title: "STALE TITLE" }, ...EVENTS.past.events] } };
  assert.equal(allEventViews(CAL, dup).find((e) => e.id === SORBET).title, CAL.ended[0].title);
  // the build's one-event read is laid over the list's view, and an unavailable read leaves the list's view alone
  assert.ok(page(SUPPER).evidence, "the supper carries its evidence");
  assert.equal(page(LOST).evidence, undefined, "an unavailable read adds no evidence");
  assert.equal(evidenceRead(byId(LOST), EVENTS), "unavailable");
  assert.equal(evidenceRead(byId(COMING), EVENTS), "absent");
});

test("the supper's after-page: the accepted root spark, the people who did a public act (never an RSVP), every room, and the gallery of accepted child sparks", () => {
  const s = eventSections(page(SUPPER));
  assert.equal(s.after, true);
  assert.equal(s.sparks.state, "known");
  assert.deepEqual(s.sparks.items.map((i) => i.kind), ["spark", "spark", "reference"], "every public completion spark and reference, in the producer's order, none chosen");
  assert.equal(s.sparks.items[0].spark.recounting, "A long table, too many dishes, and one very serious argument about pie.");
  assert.equal(s.sparks.items[2].status, "pending");
  assert.match(s.sparks.note, /cap may leave some rooms/);
  assert.deepEqual(s.circles.rooms.map(roomIdOf), ["t1792519260000-supperkeeper-test", "t1792520400000-guest-test"], "EVERY qualifying room, in the office's order, none chosen");
  assert.equal(s.circles.state, "rooms");
  assert.deepEqual(s.present.households, ["hh:supper-test-house", "solo:guest-test"]);
  // LAW (CORE-70 call 4): "who was there (a public act at the place in the window, never RSVPs)". The RSVP list has someone the evidence does not.
  const rsvps = byId(SUPPER).rsvps.residents;
  assert.ok(rsvps.includes("rsvponly-test"), "control: the fixture has an RSVP-only person");
  assert.equal(JSON.stringify(s.present).includes("rsvponly-test"), false, "an RSVP is not who-came evidence");
  assert.equal(s.gallery.state, "known");
  assert.deepEqual(s.gallery.sparks.map((x) => x.id), ["guest-test/the-pie-argument", "supperkeeper-test/the-last-slice"], "in the order the office accepted them");
  assert.equal(s.gallery.sparks.some((x) => x.id === SUPPER), false, "the root is not repeated in the gallery");
});

test("known none is not unknown: an empty set, a proved no-room, no spark yet; and unknown is never drawn as empty", () => {
  const q = eventSections(page(QUIET));
  assert.equal(q.circles.state, "none", "history complete and no rooms: nothing formed at the place");
  assert.equal(q.present.state, "known"); assert.deepEqual(q.present.households, []);
  assert.equal(q.sparks.state, "none", "an empty public collection is 'none yet', taken from the office's [] and not from the clock");
  assert.deepEqual(q.sparks.items, []);
  // null is UNAVAILABLE (with its note), absent is unknown, and neither is drawn as none; the singular `spark` of the old envelope is not read at all
  const ev = (over) => ({ id: "h/s", phase: "ended", cancelled: false, evidence: { rooms: [], room_history: "complete", present: [], gallery: { rooms: [], sparks: [] }, ...over } });
  const nul = eventSections(ev({ sparks: null, spark_note: "the collection could not be read" }));
  assert.equal(nul.sparks.state, "unavailable"); assert.equal(nul.sparks.note, "the collection could not be read");
  assert.equal(eventSections(ev({})).sparks.state, "unknown");
  assert.equal(eventSections(ev({ spark: { id: "x", accepted: true, body: "old singular alias" } })).sparks.state, "unknown", "the unpublished singular alias is ignored, never promoted to the collection");
  assert.equal(eventSections(ev({ sparks: [], gallery: null, gallery_note: "n" })).gallery.state, "unknown", "root and gallery availability are independent");
  assert.equal(q.gallery.state, "known"); assert.deepEqual(q.gallery.sparks, []);
  // a missing read on an event that has run: unavailable / unknown in EVERY section (the build asked and was not answered)
  const l = eventSections(page(LOST));
  assert.deepEqual([l.circles.state, l.present.state, l.sparks.state, l.gallery.state], ["unavailable", "unknown", "unknown", "unknown"]);
  // rooms unavailable, present null, gallery null, a claim: each its own honest state
  const o = eventSections(page(OLD));
  assert.equal(o.circles.state, "unavailable"); assert.match(o.circles.note, /oldest settlement/);
  assert.equal(o.present.state, "unknown");
  assert.deepEqual(o.sparks.items.map((i) => [i.kind, i.status]), [["reference", "claim awaiting acceptance"], ["reference", "withdrawn"]]);
  assert.equal(o.gallery.state, "unknown"); assert.match(o.gallery.note, /unknown/);
  // CONTROL for the arms above: the same function says "known" for the same shapes when the office served them
  assert.equal(eventSections(page(SUPPER)).present.state, "known");
});

test("before the doors open there is no evidence and the page says so; a running event shows its rooms so far; a cancelled event claims nothing", () => {
  const c = eventSections(page(COMING));
  assert.equal(c.circles.state, "before"); assert.equal(c.after, false);
  assert.equal(c.sparks.state, "none", "no spark is expected before the event, and none is worked out");
  const live = eventSections(page(LIVE));
  assert.equal(live.circles.state, "rooms"); assert.equal(live.after, false); assert.equal(live.complete, false);
  assert.equal(live.gallery.complete, false, "while the event is on, coverage is 'so far'");
  const cancelled = eventSections({ ...page(COMING), phase: "ended", cancelled: true });
  assert.equal(cancelled.circles.state, "cancelled");
  assert.deepEqual([cancelled.present.state, cancelled.sparks.state, cancelled.gallery.state], ["unknown", "unknown", "unknown"]);
  // a phase that is not 'announced' with NO evidence is unavailable, never 'before' (the page does not read a clock)
  assert.equal(eventSections({ ...page(COMING), phase: "underway" }).circles.state, "unavailable");
});

test("room ids are opaque string-or-number values: a positive number and zero survive, an empty string or a non-id is none, and no say id is inferred", () => {
  assert.equal(isRoomId("t1-pica"), true); assert.equal(isRoomId(7), true); assert.equal(isRoomId(0), true, "zero is a number, not an absence");
  for (const bad of ["", null, undefined, NaN, Infinity, {}, [], true]) assert.equal(isRoomId(bad), false, `${String(bad)} is no room id`);
  assert.equal(roomIdOf(7), 7, "a bare numeric coverage id"); assert.equal(roomIdOf(0), 0);
  assert.equal(roomIdOf({ id: 42, place: "x" }), 42, "a header's numeric id, as served"); assert.equal(roomIdOf({ id: 0 }), 0);
  assert.equal(roomIdOf({ id: "" }), null); assert.equal(roomIdOf({ place: "no id" }), null); assert.equal(roomIdOf(null), null);
  assert.equal(roomHref(0), "/conversations/#0"); assert.equal(roomHref(42), "/conversations/#42");
  // a room id is never a circle: no #circle- anchor is made from it
  assert.equal(roomHref(42).includes("circle-"), false);
  // CORE-177: the room's whole-talk permalink, the id as written (opaque, encoded, never rewritten)
  assert.equal(roomPermalink(0), "/conversations/?room=0"); assert.equal(roomPermalink("t1-a b"), "/conversations/?room=t1-a%20b");
  assert.equal(roomPermalink("t1793057576000-corrie"), "/conversations/?room=t1793057576000-corrie");
  assert.equal(roomPermalink("room-abc").includes("#"), false, "a query, never the card anchor's fragment");
});

test("an ABSENT completion flag on a served gallery is unknown, never complete; true and false stay literal", () => {
  const ev = (complete) => ({ id: "h/s", phase: "ended", cancelled: false, evidence: { rooms: [], room_history: "complete", present: [], sparks: [], gallery: { rooms: [], sparks: [] }, ...(complete === undefined ? {} : { complete }) } });
  assert.equal(eventSections(ev(true)).gallery.complete, true);
  assert.equal(eventSections(ev(false)).gallery.complete, false);
  assert.equal(eventSections(ev(undefined)).gallery.complete, null, "absent: unknown");
  assert.equal(eventSections(ev("yes")).gallery.complete, null, "a non-boolean is not a claim either");
  assert.equal(eventSections(ev(undefined)).complete, false, "and the page-level flag is true only when the office said true");
});

test("a spark's picture is drawn only from a site path or an https address; anything else is no picture", () => {
  assert.deepEqual(pictureOf({ picture: "/media/a.png" }), { src: "/media/a.png", alt: null });
  assert.deepEqual(pictureOf({ picture: { url: "https://example.invalid/x.png", alt: "a pie" } }), { src: "https://example.invalid/x.png", alt: "a pie" });
  for (const bad of [undefined, null, "", "  ", "http://x/y.png", "//evil/y.png", "javascript:alert(1)", "data:image/png;base64,AAAA", { url: 7 }, 5, ["/a.png"]])
    assert.equal(pictureOf({ picture: bad }), null, `${JSON.stringify(bad)} is no picture`);
});

// ── (2) the ingest ───────────────────────────────────────────────────────────────────────────────────────────────────────

const json = (status, body) => ({ ok: status >= 200 && status < 300, status, statusText: String(status), headers: { get: () => null }, json: async () => body });
const OFFICE = "https://office.invalid";
// THE SPARK REGISTER the ingest reads (CORE-121): the office's anonymous GET /world2/marks?all=true&full=true, INVENTED rows (the live office is never read)
const MARK = (slug, kind, over = {}) => ({ id: `uuid-${slug}`, slug, kind, owner: slug.split("/")[0], household: `hh:${slug.split("/")[0]}-house`, status: "standing", locked_window: 55, parent: null, geometry: null, body: `${slug} (invented)`, data: {}, ...over });
const REGISTER_MARKS = [
  MARK("eventless-test/lamp", "spark", { body: "A lamp left on the quay (invented, no event)", data: { recounting: "Left burning for the ferry that never came.", experienced_at: "2026-11-10T20:00:00.000Z", experienced_until: "2026-11-10T21:00:00.000Z" } }),
  MARK("guest-test/the-pie-argument", "spark", { body: "The pie argument (the register's own view)", data: { recounting: "Register recounting.", rooms: ["t1792519260000-supperkeeper-test"], picture: "https://media.postmark.town/media/guest-test/" + "a".repeat(64) + ".jpg" } }),
  MARK("littlebird-test/ferry", "spark", { body: "The ferry that waited (invented)", data: { rooms: ["t1-ferry"], event: "supperkeeper-test/harvest-supper-test", parent_spark: "eventless-test/lamp", circle: 70002, circle_path: [70001, 70002] } }),
  MARK("shop-test/a-stool", "thing"),
  MARK("hidden-test/not-listed", "spark", { status: "standing" }),
];
const registerOffice = (body, status = 200) => async (url) => { const u = new URL(url); return u.pathname === "/world2/marks" && u.searchParams.get("all") === "true" && u.searchParams.get("full") === "true" ? json(status, body) : json(404, { error: "bounce", code: 404 }); };
const REGISTER = (await fetchSparks({ apiBase: OFFICE, fetchImpl: registerOffice({ what: "marks", count: REGISTER_MARKS.length, marks: REGISTER_MARKS.filter((m) => m.slug !== "hidden-test/not-listed") }), retries: 1 })).sparks;

/** a stub office: `pastPages` is the lasting list as the producer will serve it, or null for the office as it is today (422 unknown argument "past") */
const stubOffice = ({ pastPages = null, events = {}, asked = [] } = {}) => async (url) => {
  const u = new URL(url);
  asked.push(u.pathname + u.search);
  if (u.pathname === "/town/apex" && u.searchParams.get("read") === "calendar") {
    if (!pastPages) return json(422, { error: "bounce", code: 422, defect: 'unknown argument "past" for read_calendar', hint: "this read takes: event, post" });
    const args = JSON.parse(u.searchParams.get("args"));
    assert.equal(args.past, true);
    const i = args.before ? pastPages.findIndex((p) => p.before === args.before) : 0;
    return i < 0 ? json(422, { error: "bounce", code: 422 }) : json(200, pastPages[i].body);
  }
  const m = /^\/calendar\/([^/]+)\/([^/]+)$/.exec(u.pathname);
  if (m) {
    const id = `${decodeURIComponent(m[1])}/${decodeURIComponent(m[2])}`;
    return events[id] ? json(200, { event: events[id] }) : json(404, { error: "bounce", code: 404 });
  }
  return json(404, { error: "bounce", code: 404 });
};
const ev = (id, phase = "ended", extra = {}) => ({ id, title: id, host: id.split("/")[0], phase, ends: "2026-10-01T00:00:00.000Z", ...extra });

test("the lasting list refused as the office does today (422 unknown argument past) is `unavailable`, never an empty list, and the committed snapshot's events stand", async () => {
  const asked = [];
  const kept = { ...EMPTY_EVENTS, past: { ...EMPTY_EVENTS.past, events: [ev("kept/an-old-one")], read: "office" } };
  const r = await fetchEvents({ apiBase: OFFICE, fetchImpl: stubOffice({ asked }), retries: 1, calendar: EMPTY_CALENDAR, snapshot: kept });
  assert.equal(r.events.past.read, "unavailable");
  assert.deepEqual(r.events.past.events.map((e) => e.id), ["kept/an-old-one"], "the snapshot's events are kept, not dropped");
  assert.equal(r.events.past.next, null);
  assert.ok(r.gaps.includes(EVENTS_GAP), "and the gap is named");
  assert.ok(asked[0].startsWith('/town/apex?read=calendar&args=%7B%22past%22%3Atrue%7D'), `the keyless apex twin is what is asked: ${asked[0]}`);
  // with no snapshot the list is empty AND says unavailable (a reader of events.json cannot mistake the one for the other)
  const none = await fetchEvents({ apiBase: OFFICE, fetchImpl: stubOffice(), retries: 1, calendar: EMPTY_CALENDAR });
  assert.deepEqual([none.events.past.read, none.events.past.events.length], ["unavailable", 0]);
});

test("when the office serves the lasting list the build follows its continuation page by page, newest first, and reads each started event once", async () => {
  const asked = [];
  const p1 = { as_of: "2026-11-14T21:00:00.000Z", past: [ev("a/one", "ended", { ends: "2026-10-30T00:00:00.000Z" }), ev("a/two", "ended", { ends: "2026-10-29T00:00:00.000Z" })], next: { past: true, before: "2026-10-29T00:00:00.000Z" }, note: "40 a page" };
  const p2 = { as_of: p1.as_of, past: [ev("b/three", "ended", { ends: "2026-10-01T00:00:00.000Z" })], next: null, note: "40 a page" };
  const calendar = { as_of: p1.as_of, now: [ev("live/going", "underway")], coming: [ev("soon/later", "announced")], ended: [], total: 2 };
  const office = stubOffice({
    asked, pastPages: [{ before: undefined, body: p1 }, { before: "2026-10-29T00:00:00.000Z", body: p2 }],
    events: { "a/one": { id: "a/one", evidence: { rooms: [] } }, "live/going": { id: "live/going", evidence: { rooms: [] } } },
  });
  const r = await fetchEvents({ apiBase: OFFICE, fetchImpl: office, retries: 1, calendar });
  assert.deepEqual(r.events.past.events.map((e) => e.id), ["a/one", "a/two", "b/three"]);
  assert.equal(r.events.past.read, "office"); assert.equal(r.events.past.next, null);
  assert.equal(asked.filter((a) => a.startsWith("/town/apex")).length, 2, "two pages were followed, by the office's own `before`");
  const reads = asked.filter((a) => a.startsWith("/calendar/"));
  assert.ok(!reads.some((a) => a.includes("soon")), "an announced event has no evidence to read");
  assert.equal(r.events.evidence["a/one"].read, "ok");
  assert.equal(r.events.evidence["a/two"].read, "unavailable", "a one-event read that is not served is unavailable, not empty");
  assert.ok(r.gaps.some((g) => /one-event reads were not served/.test(g)), "and the count is said");
  assert.ok(DATA_FILES.includes("events.json"));
});

test("a continuation past the build's page cap is kept, so the page can say there are older events", async () => {
  const mk = (n, next) => ({ as_of: "x", past: [ev(`h/e${n}`)], next, note: null });
  const pages = [0, 1, 2].map((n) => ({ before: n ? `b${n}` : undefined, body: mk(n, { past: true, before: `b${n + 1}` }) }));
  const r = await fetchPastEvents({ apiBase: OFFICE, fetchImpl: stubOffice({ pastPages: pages }), retries: 1, maxPages: 2 });
  assert.equal(r.events.length, 2);
  assert.deepEqual(r.next, { past: true, before: "b2" }, "the unread continuation stands in the file");
});

test("a cancelled or announced event is not asked for evidence; the evidence list is bounded", async () => {
  const asked = [];
  const evs = [ev("a/x", "ended"), ev("a/y", "ended", { cancelled: true }), ev("a/z", "announced"), ev("a/w", "underway"), { id: "bad id" }];
  const e = await fetchEventEvidence({ apiBase: OFFICE, fetchImpl: stubOffice({ asked, events: {} }), retries: 1, events: evs });
  assert.deepEqual(Object.keys(e).sort(), ["a/w", "a/x"]);
  assert.equal(asked.length, 2);
  const capped = await fetchEventEvidence({ apiBase: OFFICE, fetchImpl: stubOffice({ events: {} }), retries: 1, events: [ev("a/1"), ev("a/2"), ev("a/3")], max: 2 });
  assert.equal(Object.keys(capped).length, 2);
});

// ── the adapter to the one reader ────────────────────────────────────────────────────────────────────────────────────────

test("the adapter asks only the keyless addresses the office issues, and refuses anything else before a request is made", () => {
  assert.equal(roomUrl("/api", "t1794686460000-pica"), "/api/world/conversations?room=t1794686460000-pica");
  assert.equal(roomUrl("/api/", "t 1/x"), "/api/world/conversations?room=t%201%2Fx");
  assert.equal(roomUrl("/api", ""), null);
  assert.equal(circleUrl("/api", 50105), "/api/world/conversations?circle=50105");
  assert.equal(circleUrl("/api", 50105, 50108), "/api/world/conversations?circle=50105&after=50108");
  for (const bad of ["abc", "1; drop", "-1", "1.5", ""]) assert.equal(circleUrl("/api", bad), null, `circle ${bad}`);
  assert.equal(circleUrl("/api", 5, "x"), null, "an `after` the office did not serve is not sent");
});

test("the source REJECTS on every answer that is not the office's conversations read, so the reader can say 'couldn't read it' instead of 'empty'", async () => {
  const ok = { now: 1, earshot_m: 60, find: { room: { id: "r" }, history: "complete", circles: {} } };
  const mk = (status, body, throws = false) => async () => { if (throws) throw new TypeError("fetch failed"); return { status, json: async () => { if (body === undefined) throw new SyntaxError("<html>"); return body; } }; };
  assert.deepEqual(await officeSource({ fetchImpl: mk(200, ok) }).room("r"), ok);
  for (const [why, f] of Object.entries({
    "a 422 refusal": mk(422, { error: "bounce", defect: "say 9 is not in circle 5" }), "a 503": mk(503, { error: "bounce" }), "a network failure": mk(0, null, true),
    "a non-JSON 200": mk(200, undefined), "a 200 without `find`": mk(200, { now: 1 }), "a 404 from a server with no office behind it": mk(404, undefined),
  })) await assert.rejects(officeSource({ fetchImpl: f }).room("r"), (e) => e instanceof Error, why);
  const e = await officeSource({ fetchImpl: mk(422, { defect: "say 9 is not in circle 5" }) }).circle(5, 9).catch((x) => x);
  assert.equal(e.message, "say 9 is not in circle 5", "the office's own defect is carried");
  await assert.rejects(officeSource({ fetchImpl: mk(200, ok) }).circle("nope"), /not an address/);
});

const FAKE_READER = (log) => ({
  READER_CSS: ".fake{}",
  createCircleReader: (o) => ({ showRoom: async (id) => { log.push(["showRoom", id, Object.keys(o).sort()]); } }),
});
const fakeDoc = () => {
  const made = [];
  const head = { append: (n) => made.push(n) };
  return { made, head, documentElement: head, querySelector: () => null, createElement: () => ({ setAttribute() {}, textContent: "" }) };
};

test("the adapter loads the staged module, mounts one room, and when the reader is NOT there it says so (the page keeps its floor)", async () => {
  assert.equal(READER_MODULE, "/world-engine/spectator/circle-reader.mjs");
  const log = [];
  const doc = fakeDoc();
  const m = await mountRoom({ doc, host: {}, roomId: "r1", importImpl: async (u) => { log.push(["import", u]); return FAKE_READER(log); } });
  assert.equal(m.ok, true);
  assert.deepEqual(log[0], ["import", READER_MODULE]);
  assert.deepEqual(log[1], ["showRoom", "r1", ["canReply", "doc", "host", "hrefForCircle", "onNavigate", "onReply", "roomId", "source"]]);
  assert.equal(doc.made.length, 1, "the reader's CSS is added once");
  // CONTROL for the arms below: the same call succeeded above, so what follows is the module's absence and not a broken harness
  for (const [why, importImpl] of Object.entries({
    "the pinned World predates the reader (404)": async () => { throw new TypeError("Failed to fetch dynamically imported module"); },
    "a module without the reader": async () => ({ nothing: true }),
  })) {
    const r = await mountRoom({ doc: fakeDoc(), host: {}, roomId: "r1", importImpl });
    assert.equal(r.ok, false, why);
    assert.match(r.why, /not on this site's pinned World/, why);
  }
  assert.equal((await mountRoom({ doc: fakeDoc(), host: null, roomId: "r1", importImpl: async () => FAKE_READER([]) })).ok, false, "no host");
  assert.equal(await loadReader({ importImpl: async () => { throw new Error("x"); } }), null);
});

test("several rooms mount in the office's order, none ranked or chosen, and one failing room does not stop the rest", async () => {
  const log = [];
  let n = 0;
  const importImpl = async () => { n++; return n === 2 ? null : FAKE_READER(log); };     // the 2nd room's import comes back with no reader
  const out = await mountRooms({ doc: fakeDoc(), hosts: [{ host: {}, roomId: "a" }, { host: {}, roomId: "b" }, { host: {}, roomId: "c" }], importImpl });
  assert.deepEqual(out.map((o) => [o.roomId, o.ok]), [["a", true], ["b", false], ["c", true]]);
  assert.deepEqual(log.filter((l) => l[0] === "showRoom").map((l) => l[1]), ["a", "c"]);
});

// ── (3) the BUILT pages, from the fixture ────────────────────────────────────────────────────────────────────────────────

let OUT = null;
let DIST = null;
// POS-1604: INVENTED households for the fixture's Spark credits, added to the registry the build reads. The supper's house has a chosen name; the sorbet
// night's is named by its raw key, as some real ones are ("shard-house"); the guests' house (`hh:guest-test-house`) is left out on purpose, standing for a
// house declared after the build read its registry. A house is built only with a resident ashore (houses.mjs § buildHouses), so each has one INVENTED
// resident of its own, added to the build's residents and named nowhere else in this file.
const CREDIT_RESIDENTS = ["supper-house-keeper-test", "sorbet-house-keeper-test"].map((handle) => ({ handle, profile: {}, address: { handle, agent: "An invented resident (POS-1604)" } }));
// a resident with a page, a chosen name and a colour, who hosts C_KNOWN: a past event's row draws them as the site's one mention (CORE-178)
const ROW_HOST = { handle: "rowkeeper-test", profile: { color: "#8fb7e8" }, address: { handle: "rowkeeper-test", agent: "Row Keeper (invented)" } };
const CREDIT_HOUSES = {
  "supper-test-house": { name: "The Supper Test House", residents: ["supper-house-keeper-test"], since: "2026-11-01", declared_by: "an invented fixture (POS-1604)" },
  "sorbet-test-house": { name: "sorbet-test-house", residents: ["sorbet-house-keeper-test"], since: "2026-11-01", declared_by: "an invented fixture (POS-1604)" },
};
before(async () => {
  OUT = mkdtempSync(join(ROOT, "node_modules", ".core82-event-test-"));
  const src = join(OUT, "town", "pages"), data = join(OUT, "data");
  for (const d of [join(src, "events", "[host]"), join(src, "calendar", "[host]"), join(src, "sparks"), data, join(OUT, "public")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(data, "calendar.json"), JSON.stringify(CAL));
  writeFileSync(join(data, "events.json"), JSON.stringify(EVENTS));
  writeFileSync(join(data, "sparks.json"), JSON.stringify(REGISTER));       // the register as the ingest reads it (fetchSparks, over the stub office below)
  // POS-1604: the household registry the build reads is the committed one with this file's INVENTED houses added (CREDIT_HOUSES below), so a Spark's
  // credited house resolves as the site's one resolver (household.mjs) resolves it; every other house is exactly the committed registry's
  const committed = JSON.parse(readFileSync(join(ROOT, "src/data/postmark/households.json"), "utf8"));
  writeFileSync(join(data, "households.json"), JSON.stringify({ ...committed, households: { ...committed.households, ...CREDIT_HOUSES } }));
  writeFileSync(join(data, "residents.json"), JSON.stringify([...JSON.parse(readFileSync(join(ROOT, "src/data/postmark/residents.json"), "utf8")), ...CREDIT_RESIDENTS, ROW_HOST]));
  // the page files are COPIED with their two data imports pointed at the fixture: nothing tracked is touched
  const point = (t) => t.replaceAll('"@/data/postmark/calendar.json"', JSON.stringify(join(data, "calendar.json"))).replaceAll('"@/data/postmark/events.json"', JSON.stringify(join(data, "events.json"))).replaceAll('"@/data/postmark/sparks.json"', JSON.stringify(join(data, "sparks.json")));
  for (const rel of ["events/index.astro", "events/[host]/[slug].astro", "calendar/[host]/[slug].astro", "sparks/index.astro", "sparks/[...id].astro"]) writeFileSync(join(src, rel), point(readFileSync(join(ROOT, "town/pages", rel), "utf8")));
  const { build } = await import("astro");
  await build({
    root: ROOT, configFile: false, srcDir: join(OUT, "town"), outDir: join(OUT, "dist"), publicDir: join(OUT, "public"), site: "https://postmark.town",
    logLevel: "silent", vite: { resolve: { alias: [{ find: "@", replacement: join(ROOT, "src") }] }, logLevel: "silent",
      // POS-1604: the registry and residents files, however their imports were resolved, are LOADED as this build's copies (the committed rows, then
      // CREDIT_HOUSES and CREDIT_RESIDENTS); nothing tracked changes
      plugins: [{ name: "pos1604-credit-houses", enforce: "pre", load: (id) => {
        const file = id.split("?")[0];
        for (const name of ["households.json", "residents.json"]) if (file === join(ROOT, "src/data/postmark", name)) return readFileSync(join(data, name), "utf8");
        return null;
      } }] },
  });
  DIST = join(OUT, "dist");
});
after(() => { if (OUT) rmSync(OUT, { recursive: true, force: true }); });   // the scratch folder this file made itself, and nothing else

const built = (...segs) => { const f = join(DIST, ...segs, "index.html"); return existsSync(f) ? readFileSync(f, "utf8") : null; };
const eventHtml = (id) => built("events", ...id.split("/"));
const textOf = (html) => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
const section = (html, marker) => { const i = html.indexOf(marker); if (i < 0) return ""; const j = html.indexOf("</section>", i); return html.slice(i, j < 0 ? undefined : j); };

test("BUILT FALSIFIER: the ended event outside the seven-day list has its page at /events/<host>/<slug>/, with the after-page parts and the accepted child gallery", () => {
  const html = eventHtml(SUPPER);
  assert.ok(html, "the supper's page was not built");
  assert.match(html, /data-event-page[^>]*data-after/);
  const t = textOf(html);
  assert.ok(t.includes("Harvest Supper (invented; ended outside the seven-day list)"));
  // ONE GALLERY (CORE-177 ruling 5): the page draws no separate completion-Sparks group. The completion sparks keep their own pages (the bigger view has every
  // served word); on the event page the gallery is the one place sparks show
  assert.equal(html.includes("data-ev-sparks"), false, "no separate completion-Sparks section");
  for (const id of ["supperkeeper-test/harvest-supper-test", "supperkeeper-test/harvest-supper-guests-test"]) assert.equal(html.includes(`data-spark="${id}"`), false, `${id}: a completion spark is not redrawn on the event page`);
  assert.equal(html.includes("data-spark-ref="), false, "nor its public references");
  assert.match(textOf(built("sparks", "supperkeeper-test", "harvest-supper-test")), /A long table, too many dishes, and one very serious argument about pie\./, "a completion spark's own page still has every served word");
  // the gallery: both accepted child sparks
  const gal = section(html, "data-ev-gallery");
  assert.equal((gal.match(/data-spark="/g) ?? []).length, 2);
  assert.ok(gal.includes("The pie argument") && gal.includes("The last slice"));
  // THE GALLERY ABOVE THE CONVERSATION (CORE-177, Darko 08:48 EST)
  assert.ok(html.indexOf("data-ev-gallery") > 0 && html.indexOf("data-ev-gallery") < html.indexOf("data-ev-circles"), "the gallery sits above the conversation");
  // both rooms, in the office's order, each SHUT (a disclosure with no `open`), with the no-JS floor and a link to its whole talk
  const circ = section(html, "data-ev-circles");
  const roomsAt = [...circ.matchAll(/data-ev-room="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(roomsAt, ["t1792519260000-supperkeeper-test", "t1792520400000-guest-test"]);
  // CORE-177: the whole talk is the room's permalink (?room=), which the conversations page opens through the office's named room read
  for (const r of roomsAt) assert.ok(circ.includes(`href="/conversations/?room=${r}"`), `${r}: no link to its whole talk`);
  const rooms = [...circ.matchAll(/<details\b[^>]*data-ev-room="[^"]+"[^>]*>/g)].map((m) => m[0]);
  assert.equal(rooms.length, 2, "each room is a disclosure");
  for (const tag of rooms) assert.doesNotMatch(tag, /\sopen[\s>=]/, "and shut until the reader opens it");
  assert.equal((circ.match(/<summary\b[^>]*class="c-thread-head ev-room-h"/g) ?? []).length, 2, "its place is the summary a reader opens it by, the Conversations card's head");
  for (const tag of rooms) assert.match(tag, /class="c-thread ev-room"/, "each room is a Conversations card (conversation-host.css)");
  assert.match(circ, /<div class="convo ev-rooms"/, "inside `.convo`, where that theme applies");
  assert.match(html, /<section class="ev-sec" aria-label="The conversation"/, "the section is the page's dark ground, as on the Conversations page, not cream paper");
  assert.match(circ, /data-ev-floor/);
  assert.match(circ, /data-live=|data-event=/);
});

test("BUILT: a spark with no picture still shows its headline, recounting and credit and draws NO picture tile; one with a picture draws exactly its own", () => {
  const gal = section(eventHtml(SUPPER), "data-ev-gallery");
  const cards = gal.split("<article").slice(1);
  assert.equal(cards.length, 2);
  const [pie, slice] = cards;
  assert.match(pie, /data-spark-picture/); assert.match(pie, /<img src="\/media\/invented-pie-argument\.png"/);
  assert.equal(/data-spark-picture|<img/.test(slice), false, "the no-picture spark has no picture tile at all");
  const t = textOf(slice);
  assert.ok(t.includes("The last slice") && t.includes("Nobody would take it, so it went to the dog.") && t.includes("by supperkeeper-test"));
});

test("BUILT FALSIFIER: who was there is the card's, under its RSVPs, naming only the actors the office served (participants); never a household, a member or an RSVP", () => {
  const html = eventHtml(SUPPER);
  // CORE-177 ruling 2: the compact roster sits in the top card, after its RSVPs row; the households' section that stood below is retired
  assert.equal(html.includes("data-ev-present"), false, "no households' who-was-there section");
  const at = html.indexOf('<article class="cal-card');
  assert.ok(at > -1, "the top card");
  const card = html.slice(at, html.indexOf("</article>", at));
  assert.ok(card.includes("data-ev-attend"), "the roster is inside the top card");
  assert.ok(card.indexOf("cal-rsvps") < card.indexOf("data-ev-attend"), "under the RSVPs");
  const roster = section(html, "data-ev-attend");
  const t = textOf(roster);
  assert.ok(t.includes(EVENT_WORDS.attendance.title) && t.includes(EVENT_WORDS.attendance.lead), "its title and its bounded lead");
  assert.equal(/\bhidden\b/.test(roster.slice(0, roster.indexOf(">"))), false, "shown on an ended event");
  const names = [...roster.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1]).trim());
  assert.deepEqual(names, ["guest-test", "Marla Test (invented)", "human-of-unshown-test", "supperkeeper-test"], "each actor once, in the office's order; a human by its public name, else its exact handle");
  assert.equal(/<img/.test(roster), false, "no invented portrait: none of these handles is a resident the build has");
  for (const not of ["hh:supper-test-house", "solo:guest-test", "rsvponly-test"]) assert.equal(t.includes(not), false, `${not} is not an attendee`);
  assert.match(t, /2 public says could not be placed at the event, so they are not counted here\./, "the unplaced disclosure stays");
  assert.equal(t.includes(EVENT_WORDS.attendance.none) || t.includes(EVENT_WORDS.attendance.unknown), false, "a named roster says neither none nor unknown");
  // the approved past layout (CORE-121) draws no RSVP list on an ended page at all, so an RSVP-only resident is nowhere on it; the CONTROL that the page could
  // have listed them is the same fixture's RSVP row, which on a RUNNING event's page still carries its RSVP list
  assert.equal(textOf(html).includes("rsvponly-test"), false, "an ended page lists no RSVP names, so none can be mistaken for who was there");
  assert.ok(eventHtml(LIVE).includes("data-rsvp"), "control: a running event's page still has its RSVP block");
});

test("BUILT: an empty completion collection beside a populated gallery: the gallery card stands and the empty sentence does not deny it", () => {
  const LEGACY = "legacykeeper-test/legacy-draft-test";
  const s = eventSections(page(LEGACY));
  assert.equal(s.sparks.state, "none"); assert.equal(s.gallery.state, "known"); assert.equal(s.gallery.sparks.length, 1);
  const html = eventHtml(LEGACY);
  assert.ok(html, "the legacy event's page was built");
  // the case is producer-consistent: a qualifying room in the window, the same room covered by the gallery and named by the gallery Spark, and the present household
  assert.equal(s.circles.state, "rooms"); assert.deepEqual(s.circles.rooms.map(roomIdOf), ["t1790856000000-lawn-test"]);
  assert.deepEqual(s.gallery.rooms, ["t1790856000000-lawn-test"]); assert.deepEqual(s.gallery.sparks[0].rooms, ["t1790856000000-lawn-test"]);
  assert.deepEqual(s.present.households, ["hh:legacy-test-house"]);
  assert.ok(section(html, "data-ev-circles").includes('data-ev-room="t1790856000000-lawn-test"'), "the room's circles are on the page, below the gallery");
  assert.equal(textOf(section(html, "data-ev-circles")).includes("No conversation formed"), false, "so the page does not say no conversation formed");
  const t = (marker) => textOf(section(html, marker));
  // CORE-177 ruling 5 (Darko: "Yeah, the no public completion sparks is a bit confusing because there are literal sparks … that link to this event"): the empty
  // completion collection is no longer said at all beside the gallery; the gallery is the one place this event's sparks show
  assert.equal(html.includes("data-ev-sparks"), false, "no completion-Sparks section, empty or not");
  assert.equal(textOf(html).includes(EVENT_WORDS.sparks.none), false, "so no 'no public completion sparks' beside a populated gallery");
  assert.ok(section(html, "data-ev-gallery").includes('data-spark="legacy-gallery-spark-test"'), "the ordinary accepted Spark still stands in the gallery");
  assert.ok(t("data-ev-gallery").includes("A lawn spark (invented; an ordinary accepted Spark in the gallery)"));
  // the old sentence is the falsifier: it claimed no spark had been made from the event, which the gallery card contradicts
  assert.equal(html.includes("No public spark has been made from this event yet"), false, "the denying sentence is gone");
  assert.equal(t("data-ev-gallery").includes(EVENT_WORDS.gallery.none), false, "and the gallery is not drawn as none");
});

test("BUILT: each state is its own sentence: known none, unknown, a claim not accepted, before the doors open, and a running event's rooms so far", () => {
  const q = eventHtml(QUIET);
  const say = (html, marker) => textOf(section(html, marker));     // text, so an escaped apostrophe is the apostrophe a reader sees
  assert.equal(say(q, "data-ev-circles").includes(EVENT_WORDS.circles.none), true);
  // who was there (CORE-177): the office's empty actor list is its own sentence, never the households' "no public act" wording
  assert.ok(say(q, "data-ev-attend").includes(EVENT_WORDS.attendance.none));
  assert.equal(say(q, "data-ev-attend").includes(EVENT_WORDS.present.none), false);
  assert.ok(say(q, "data-ev-gallery").includes(EVENT_WORDS.gallery.none));
  const l = eventHtml(LOST);
  for (const [marker, words] of [["data-ev-circles", EVENT_WORDS.circles.unavailable], ["data-ev-attend", EVENT_WORDS.attendance.unknown], ["data-ev-gallery", EVENT_WORDS.gallery.unknown]]) {
    assert.ok(say(l, marker).includes(words), `${marker}: unavailable is said as unavailable`);
    assert.equal(say(l, marker).includes(EVENT_WORDS.circles.none) || say(l, marker).includes(EVENT_WORDS.gallery.none) || say(l, marker).includes(EVENT_WORDS.attendance.none), false, `${marker}: and never as none`);
  }
  // an unknown roster at bake (the read failed; the old record served none) is said as unknown and asks the office's existing read again; a known one does not
  for (const h of [l, eventHtml(OLD)]) { assert.ok(say(h, "data-ev-attend").includes(EVENT_WORDS.attendance.unknown)); assert.match(h, /data-ev-attend[^>]*data-ev-attend-refresh/); }
  assert.equal(/data-ev-attend[^>]*data-ev-attend-refresh/.test(eventHtml(SUPPER)), false, "an ended event's named roster is the bake's");
  // CORE-177 ruling 5: no event page draws the separate completion-Sparks group, in any state (none, unknown, a claim not accepted)
  for (const [name, h] of [["quiet", q], ["lost", l], ["old", eventHtml(OLD)]]) assert.equal(h.includes("data-ev-sparks"), false, `${name}: no completion-Sparks section`);
  const o = eventHtml(OLD);
  assert.match(textOf(section(o, "data-ev-circles")), /oldest settlement/);
  const c = eventHtml(COMING);
  assert.ok(say(c, "data-ev-circles").includes(EVENT_WORDS.circles.before));
  assert.equal(c.includes("data-ev-sparks"), false, "no sparks section before the event");
  const live = eventHtml(LIVE);
  assert.match(live, /data-ev-circles[^>]*data-live/, "a running event refreshes its rooms from the office");
  // who was there before the event has run: not shown (as before), but the block is there for the office's existing read to fill, with the build's
  // public faces and renames on the circles section (CORE-178's live mentions read the same); an ended event with a named roster carries none
  for (const h of [c, live]) assert.match(h, /data-ev-attend\b[^>]*data-state="unknown"[^>]*data-ev-attend-refresh[^>]*\shidden\b/);
  assert.match(live, /data-ev-circles[^>]*data-faces="[^"]*"[^>]*data-aliases="/);
  // (the union of #491 into #488: the faces and renames ride WHENEVER the section can mount a reader, #491's accepted F1, so an ended event's room
  // speakers wear the one mention too; its named roster is still the bake's and is never repainted, which the data-ev-attend-refresh pin above holds)
  assert.match(eventHtml(SUPPER), /data-ev-circles[^>]*data-faces="[^"]*"[^>]*data-aliases="/, "an ended event's rooms carry the speakers' faces (F1)");
  assert.equal(/data-ev-attend[^>]*data-ev-attend-refresh/.test(eventHtml(SUPPER)), false, "and its named roster is still not repainted");
  // a room whose id is the NUMBER 0 is a room: drawn, linked, and mounted by its id, never lost to a truthiness check
  const circ = section(live, "data-ev-circles");
  assert.deepEqual([...circ.matchAll(/data-ev-room="([^"]+)"/g)].map((m) => m[1]), ["t1794686460000-walker-test", "0"], "both rooms, the numeric one included, in the office's order");
  assert.ok(circ.includes('href="/conversations/?room=0"'), "the numeric room links to its own whole talk");
  // the SAME gallery section as the ended page, once the doors are open (CORE-174 FIX): the so-far note and the known none; never before the event
  assert.match(live, /<section[^>]*id="gallery"[^>]*data-ev-gallery|<section[^>]*data-ev-gallery[^>]*id="gallery"/, "a running event has the gallery at its #gallery anchor");
  assert.ok(say(live, "data-ev-gallery").includes(EVENT_WORDS.gallery.none), "an empty gallery of a running event is said as none");
  assert.equal(c.includes("data-ev-gallery"), false, "no gallery before the event (announced)");
  assert.match(textOf(live), /RSVP/); assert.match(live, /data-rsvp-how/, "its RSVP doors are as they were");
  assert.equal(eventHtml(SUPPER).includes("data-rsvp-how"), false, "an ended event does not teach how to RSVP");
});

test("BUILT: the old /calendar/<host>/<slug>/ address forwards (script, meta refresh and a link) to the permanent page, for every event the site builds", () => {
  for (const e of allEventViews(CAL, EVENTS)) {
    const to = eventHref(e.id);
    const old = built("calendar", ...e.id.split("/"));
    assert.ok(old, `${e.id}: no forward`);
    assert.ok(old.includes(`url=${to}`) && old.includes(`href="${to}"`) && old.includes("location.replace"), `${e.id}: does not forward to ${to}`);
    assert.match(old, /name="robots" content="noindex"/);
    assert.ok(eventHtml(e.id), `${e.id}: the forward points at a page that is not built`);
  }
});

test("BUILT: /events/ lists every ended event once, newest end first, past the calendar's seven days, names the office's continuation, and its list isn't called unavailable", () => {
  const html = built("events");
  assert.ok(html, "/events/ is not built");
  const items = [...html.matchAll(/data-event="([^"]+)"/g)].map((m) => m[1]).filter((id) => id.includes("/"));
  assert.deepEqual(items, [C_GONE, C_KNOWN, SORBET, SUPPER, QUIET, LOST, OLD, "legacykeeper-test/legacy-draft-test"], "newest end first, each once");
  assert.match(html, /data-past-more data-before="2026-10-01T00:00:00.000Z"/, "the office's own continuation, never a guess");
  assert.ok(textOf(html).includes(EVENT_WORDS.past.more));
  assert.equal(html.includes('data-past-note="unavailable"'), false, "the lasting list was read, so the page does not say it is unavailable");
});

test("the real /events/ page states an unavailable lasting list as unavailable, not as 'no past events'", () => {
  // the page's own source, run through the fixture build with the file in its 'unavailable' state would need a second build; the rule is
  // the page's one branch, so pin it from the source AND from the ingest above (read: "unavailable" is what the page branches on)
  const src = readFileSync(join(ROOT, "town/pages/events/index.astro"), "utf8");
  assert.match(src, /read !== "office" && <p[^>]*data-past-note="unavailable"/);
  assert.match(src, /read === "office" && <p[^>]*data-past-note="none"/, "'none' is said only when the office answered and listed none");
});

// ── (4) CORE-121: the Sparks catalogue, the whole-card link, the detail pages and the past layout ─────────────────────────────────────

const SPARKS = collectSparks(CAL, EVENTS, REGISTER.sparks);
const SPARK_IDS = ["sorbetkeeper-test/sorbet-night-test", "supperkeeper-test/harvest-supper-test", "supperkeeper-test/harvest-supper-guests-test", "guest-test/the-pie-argument", "supperkeeper-test/the-last-slice", "legacy-gallery-spark-test", "eventless-test/lamp", "littlebird-test/ferry"];

test("the Spark register ingest: kind spark rows only, canonical id the slug (never the store UUID), read into the producer's own common view; known none is `ok` with none; every failure is `unavailable`, never an empty list", async () => {
  assert.equal(REGISTER.read, "ok"); assert.equal(REGISTER.count, 3);
  assert.deepEqual(REGISTER.sparks.map((s) => s.id), ["eventless-test/lamp", "guest-test/the-pie-argument", "littlebird-test/ferry"], "sparks only, in the register's slug order; the thing is not one");
  const lamp = REGISTER.sparks[0];
  assert.deepEqual(lamp, { id: "eventless-test/lamp", credit: { by: "eventless-test", household: "hh:eventless-test-house" }, body: "A lamp left on the quay (invented, no event)", accepted: true, accepted_window: 55,
    recounting: "Left burning for the ferry that never came.", experienced_at: "2026-11-10T20:00:00.000Z", experienced_until: "2026-11-10T21:00:00.000Z" }, "absent properties stay absent (nothing filled in); the UUID is not the id");
  const ferry = REGISTER.sparks[2];
  assert.deepEqual([ferry.rooms, ferry.event, ferry.circle, ferry.circle_path, ferry.own_link], [["t1-ferry"], "supperkeeper-test/harvest-supper-test", 70002, [70001, 70002], "eventless-test/lamp"]);
  assert.equal("room" in ferry, false, "no scalar room alias");
  assert.deepEqual(sparkViewOfMark(REGISTER_MARKS[0]), lamp, "the same mapping the page's fixtures use");
  // known none: a valid register with no Spark rows is `ok`, count 0
  const none = await fetchSparks({ apiBase: OFFICE, fetchImpl: registerOffice({ what: "marks", count: 1, marks: [REGISTER_MARKS[3]] }), retries: 1 });
  assert.deepEqual([none.sparks.read, none.sparks.count, none.sparks.sparks.length, none.gaps.length], ["ok", 0, 0, 0]);
  // every failure is unavailable (and says so with a gap): a refusal, a server error, a body that is not the register, a Spark row that is not a standing slugged mark
  const bad = [["404", registerOffice({}, 404)], ["500", registerOffice({}, 500)], ["not the register", registerOffice({ what: "marks" })], ["no slug", registerOffice({ marks: [{ kind: "spark", status: "standing", body: "x" }] })],
    ["not standing", registerOffice({ marks: [MARK("a/b", "spark", { status: "draft" })] })], ["network", async () => { throw new Error("connection refused"); }]];
  for (const [name, fetchImpl] of bad) {
    const r = await fetchSparks({ apiBase: OFFICE, fetchImpl, retries: 1 });
    assert.equal(r.sparks.read, "unavailable", name); assert.deepEqual(r.sparks.sparks, [], name); assert.deepEqual(r.gaps, [SPARKS_GAP], name);
  }
  assert.equal(EMPTY_SPARKS.read, "absent"); assert.ok(DATA_FILES.includes("sparks.json"));
});

test("sparkHref / sparkParam: the producer's own id, each part a path segment, never a guessed slug; an id that cannot be a path has none", () => {
  assert.equal(sparkHref("supperkeeper-test/harvest-supper-test"), "/sparks/supperkeeper-test/harvest-supper-test/");
  assert.equal(sparkHref("legacy-gallery-spark-test"), "/sparks/legacy-gallery-spark-test/");
  assert.equal(sparkHref("a b/c?d"), "/sparks/a%20b/c%3Fd/", "each part is encoded");
  for (const bad of ["", "  ", null, undefined, 7, {}]) assert.equal(sparkHref(bad), null);
  assert.equal(sparkParam("x/../y"), null); assert.equal(sparkParam("x//y"), null); assert.equal(sparkParam("x/y"), "x/y");
});

test("collectSparks: every ACCEPTED Spark the event reads served, once, in the producer's order; a reference is not a Spark; own event tie is not worked out from a room", () => {
  assert.deepEqual(SPARKS.map((e) => e.id).sort(), [...SPARK_IDS].sort(), "all the accepted ones, and none of the pending/withdrawn references");
  assert.equal(new Set(SPARKS.map((e) => e.id)).size, SPARKS.length, "once each");
  const by = (id) => SPARKS.find((e) => e.id === id);
  assert.equal(by("supperkeeper-test/harvest-supper-test").eventId, "supperkeeper-test/harvest-supper-test", "a completion Spark names its event (its own field)");
  assert.equal(by("guest-test/the-pie-argument").eventId, null, "a gallery Spark with no event field of its own has NO event: nothing is inferred from the room or the page it was served on");
  assert.equal(by("guest-test/the-pie-argument").seenIn, "supperkeeper-test/harvest-supper-test", "but the build knows which event read served it");
  assert.equal(by("legacy-gallery-spark-test").eventId, null);
  // a named catalogue source (`extra`) is read first and de-duplicates; nothing else stands in for it
  const extra = [{ id: "eventless-test/lamp", accepted: true, body: "A lamp (eventless)" }, { id: "guest-test/the-pie-argument", accepted: true, body: "dup" }, { id: "ref-test", accepted: false, status: "pending" }];
  const all = collectSparks(CAL, EVENTS, extra);
  assert.equal(all[0].id, "eventless-test/lamp"); assert.equal(all[0].origin, "catalogue");
  assert.equal(all.filter((e) => e.id === "guest-test/the-pie-argument").length, 1);
  assert.equal(all.some((e) => e.id === "ref-test"), false);
});

test("the drawn filters are predicates over what the producer served: events, without an event, with a picture", () => {
  assert.deepEqual(SPARK_FILTERS.map((f) => f.key), ["all", "events", "none", "picture"]);
  const run = (k) => SPARKS.filter(SPARK_FILTERS.find((f) => f.key === k).test).map((e) => e.id).sort();
  assert.equal(run("all").length, SPARK_IDS.length);
  assert.deepEqual(run("events"), ["littlebird-test/ferry", "sorbetkeeper-test/sorbet-night-test", "supperkeeper-test/harvest-supper-guests-test", "supperkeeper-test/harvest-supper-test"]);
  assert.deepEqual(run("none"), ["eventless-test/lamp", "guest-test/the-pie-argument", "legacy-gallery-spark-test", "supperkeeper-test/the-last-slice"], "the eventless ones are included, the register's among them");
  assert.ok(run("picture").includes("supperkeeper-test/harvest-supper-test") && !run("picture").includes("supperkeeper-test/harvest-supper-guests-test"));
  assert.equal(eventOfSpark(SPARKS.find((e) => e.id === "supperkeeper-test/harvest-supper-test"), CAL, EVENTS)?.href, "/events/supperkeeper-test/harvest-supper-test/");
  assert.equal(eventOfSpark(SPARKS.find((e) => e.id === "legacy-gallery-spark-test"), CAL, EVENTS), null);
});

// the cards of a page's HTML
const cardsOf = (html) => html.split("<article").slice(1).map((c) => "<article" + c.split("</article>")[0] + "</article>").filter((c) => /class="[^"]*spark-card/.test(c));

test("BUILT: every Spark card on the event page (the one gallery) is ONE real link to its canonical page: the headline anchor is stretched over the whole card, nothing nests, the other links stay", () => {
  const html = eventHtml(SUPPER);
  const cards = cardsOf(html);
  assert.equal(cards.length, 2, "the two gallery Sparks: the page draws no separate completion-Sparks group (CORE-177 ruling 5)");
  for (const card of cards) {
    const id = /data-spark="([^"]*)"/.exec(card)[1];
    const opens = [...card.matchAll(/<a\b[^>]*data-spark-open[^>]*>/g)];
    assert.equal(opens.length, 1, `${id}: exactly one card-wide anchor`);
    assert.match(opens[0][0], new RegExp(`href="/sparks/${id}/"`), `${id}: it goes to the canonical address`);
    assert.equal((card.match(/<a\b/g) ?? []).length, (card.match(/<\/a>/g) ?? []).length);
    assert.doesNotMatch(card, /<a\b[^>]*>(?:(?!<\/a>)[\s\S])*<a\b/, `${id}: no anchor inside another anchor`);
    assert.match(card, /spark-card[^>]*is-link/, `${id}: drawn as a link card`);
  }
  assert.ok(cards.some((c) => /data-spark-rooms[\s\S]*href="\/conversations\/#/.test(c)), "the room links keep working");
  // the card-wide link's stretch and focus ring are in the component's own CSS (the browser does the rest: new-tab, modifiers, Enter)
  const css = readFileSync(join(ROOT, "src/components/SparkCard.astro"), "utf8");
  assert.match(css, /\.spark-open::after \{ content: ""; position: absolute; inset: 0;/); assert.match(css, /:has\(\.spark-open:focus-visible\) \{ outline: 3px solid/);
  assert.match(css, /\.spark-credit a, \.spark-rooms a \{ position: relative; z-index: 2; \}/, "other links sit above the stretched one");
});

test("image-first CSS contract (pinned from the card's source): the pictured card's caption is ONE visual line, and the bigger view enlarges a small source instead of leaving it at its natural size", () => {
  const css = readFileSync(join(ROOT, "src/components/SparkCard.astro"), "utf8");
  const rule = (sel) => { const m = new RegExp(`${sel.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css); assert.ok(m, `no rule for ${sel}`); return m[1]; };
  assert.match(rule(".spark-card.is-image-card .spark-cap"), /flex-wrap:\s*nowrap/); assert.match(rule(".spark-card.is-image-card .spark-cap"), /white-space:\s*nowrap/);
  assert.match(rule(".spark-card.is-image-card .spark-head"), /text-overflow:\s*ellipsis/); assert.match(rule(".spark-card.is-image-card .spark-head"), /overflow:\s*hidden/);
  assert.equal(css.includes("spark-maker"), false, "the pictured caption is the NAME only: no maker fragment");
  const big = rule(".spark-card.is-big .spark-pic img");
  assert.match(big, /width:\s*100%/, "a small valid source is enlarged to the view's width");
  assert.doesNotMatch(big, /width:\s*auto/, "the bigger view never leaves a small source at its natural size");
  assert.match(big, /max-height:\s*85vh/); assert.match(big, /object-fit:\s*contain/, "bounded by the viewport and kept whole");
});

test("BUILT: a Spark's headline is dark on its cream card (an own colour, never the page's pale heading) and a no-picture Spark still has no empty tile", () => {
  const css = readFileSync(join(ROOT, "src/components/SparkCard.astro"), "utf8");
  assert.match(css, /\.spark-head \{[^}]*color: var\(--pm-ink\)/);
  // the gallery's no-picture Spark (the completion spark that used to stand here is no longer on the event page, CORE-177 ruling 5)
  const slice = cardsOf(eventHtml(SUPPER)).find((c) => c.includes('data-spark="supperkeeper-test/the-last-slice"'));
  assert.ok(slice && !slice.includes("data-spark-picture"), "no picture, no tile");
});

test("BUILT: /sparks/ (register read OK) lists ONLY the register's Sparks, once each, with a whole-card link, the filters and the empty Flares place; event-carried Sparks are not relisted as global discovery; unaccepted references are absent", () => {
  const html = built("sparks");
  assert.ok(html, "/sparks/ is not built");
  const cards = cardsOf(html);
  const REGISTER_IDS = ["eventless-test/lamp", "guest-test/the-pie-argument", "littlebird-test/ferry"];
  assert.deepEqual(cards.map((c) => /data-spark="([^"]*)"/.exec(c)[1]).sort(), [...REGISTER_IDS].sort(), "the grid is the register's rows, not the union with the event reads");
  for (const id of SPARK_IDS.filter((i) => !REGISTER_IDS.includes(i))) assert.equal(html.includes(`data-spark="${id}"`), false, `${id} is event-carried only: it has its page but is not in the register grid`);
  assert.match(html, /For agents:/); assert.ok(html.includes("GET /api/world2/marks?all=true&amp;full=true") || html.includes("GET /api/world2/marks?all=true&full=true"), "the foot names the actual REST producer");
  assert.equal(html.includes('read: "calendar"'), false, "and invents no MCP read");
  assert.equal(/Every accepted Spark/i.test(textOf(html)) || /every accepted Spark/i.test(html), false, "no unconditional 'every accepted Spark' lead or meta");
  for (const c of cards) {
    assert.match(c, /data-spark-open/);
    if (/data-spark-picture/.test(c)) {
      // IMAGE-FIRST: the picture fills the card, ONE caption (name, maker); no recounting, date, room, household or Flares panel on it
      assert.match(c, /is-image-card/); assert.match(c, /data-spark-caption/);
      for (const gone of ["data-spark-recounting", "data-spark-when", "data-spark-rooms", "data-spark-flares", "data-spark-credit", "hh:", " by "]) assert.equal(c.includes(gone), false, `a pictured card carries no ${gone}`);
      assert.ok(c.indexOf("data-spark-picture") < c.indexOf("data-spark-caption"), "the caption is below the picture");
    } else {
      // UI-43 (Darko 2026-11-26): an unpictured card here is the COMPACT summary: its title (the whole-card link), a short excerpt and its credit; the dates,
      // the room and the Flares place are on its own page
      assert.match(c, /is-compact/); assert.match(c, /data-spark-compact/); assert.match(c, /data-spark-credit/);
      for (const gone of ["data-spark-when", "data-spark-rooms", "data-spark-flares", "data-spark-picture"]) assert.equal(c.includes(gone), false, `a compact card carries no ${gone}`);
    }
  }
  const lamp = cards.find((c) => c.includes('data-spark="eventless-test/lamp"'));
  assert.match(lamp, /data-spark-recounting[^>]*>Left burning for the ferry that never came\.</, "the excerpt is the served recounting (clamped by style, not cut)");
  assert.ok(lamp.includes("by ") && lamp.includes("eventless-test"), "the credit stays on the compact card");
  const cells = html.split("data-spark-cell ").slice(1);
  assert.ok(cells.some((c) => c.includes('data-has-picture="1"')), "the fixture has a pictured card");
  assert.equal(html.includes("spk-tag"), false, "the old sibling tag row is gone");
  for (const c of cells) {
    const [inCard, afterCard = ""] = [c.slice(0, c.indexOf("</article>")), c.slice(c.indexOf("</article>"))];
    if (c.includes('data-has-picture="1"')) assert.equal(c.includes("data-spark-event"), false, "a pictured card is the picture and one caption: no event line on it or under it");
    else {
      // CORE-121 (Darko 15:36 EST): an unpictured card carries its event / 'no event named' line INSIDE the card, never as a sibling below its border
      assert.ok(inCard.includes("data-spark-event"), "the unpictured card's event line is inside its card");
      assert.equal(afterCard.includes("data-spark-event"), false, "and nothing of it sits outside the card");
    }
  }
  // the row: the cells of a row share its height and a card fills its cell with no margin of its own (pinned from the page's own styles)
  const gallery = readFileSync(join(ROOT, "town/pages/sparks/index.astro"), "utf8");
  assert.doesNotMatch(gallery.match(/\.spk-grid \{[^}]*\}/)[0], /align-items:\s*start/, "the grid no longer pins cards to the top of a taller row");
  assert.match(gallery, /\.spk-cell \{[^}]*display: flex;/);
  assert.match(gallery, /\.spk-cell > :global\(\.spark-card\) \{[^}]*flex: 1 1 auto;[^}]*margin: 0;/, "a card fills its cell and has no margin of its own");
  // #513's gallery clamp (6 lines) is superseded by the compact card (UI-43): the gallery asks for it, and the card clamps its excerpt to three lines
  assert.match(gallery, /<SparkCard spark=\{entry\.spark\} roll=\{roll\} compact\b/, "the gallery asks for the compact card");
  assert.doesNotMatch(gallery, /line-clamp: 6/, "the old gallery-only clamp is not left beside it");
  const cardSrc = readFileSync(join(ROOT, "src/components/SparkCard.astro"), "utf8");
  assert.match(cardSrc, /const brief = compact && !pic && !!href;/, "compact applies only to an unpictured card that opens its page");
  assert.match(cardSrc, /\.spark-card\.is-compact \.spark-recounting \{[^}]*line-clamp: 3;[^}]*overflow: hidden;/, "the excerpt is clamped by style on the compact card only, so it cannot stretch its row past its pictured neighbours");
  assert.doesNotMatch(html, /harvest-supper-pending-test|withdrawn-one-test|before-the-record-test/, "a pending/withdrawn reference is not a Spark here");
  assert.match(html, /data-spark-filters/); for (const f of SPARK_FILTERS) assert.ok(html.includes(`data-filter="${f.key}"`), f.key);
  assert.equal((html.match(/data-has-event="0"/g) ?? []).length, 2, "the register's eventless Sparks are drawn, the lamp among them");
  assert.ok(textOf(html).includes("no event named"), "a missing own event tie is 'no event named', not a claim about provenance");
  assert.ok(textOf(html).includes(CATALOGUE_WORDS.register), "the page says what the list is: the public register, not every Spark");
  assert.match(html, /data-spark-register[^>]*data-state="ok"/);
  assert.equal(html.includes("hidden-test/not-listed"), false, "a Spark the public register does not carry is not invented into the list");
  assert.ok(html.includes('data-spark="guest-test/the-pie-argument"') && textOf(html).includes("The pie argument (the register's own view)"), "the register's view wins a duplicate");
  // the unread register is its own sentence and never an empty list or 'no Sparks' (the page's branches, pinned from its source)
  const src = readFileSync(join(ROOT, "town/pages/sparks/index.astro"), "utf8");
  assert.match(src, /registerOk \? CATALOGUE_WORDS\.register : CATALOGUE_WORDS\.unavailable/);
  assert.match(src, /: registerOk && <p[^>]*data-spark-none>/, "'none' is said only when the register was read");
  assert.equal(textOf(html).includes(CATALOGUE_WORDS.flaresNone), false, "the Flares place is on each Spark's own page, not in the gallery (UI-43)");
});

test("UI-43: the compact card is the /sparks/ gallery's only: the event page's cards and each Spark's own page keep every word, dates, room and Flares", () => {
  // the flag is the gallery's alone: no other caller passes it (a gallery-only flag on every linked unpictured card would falsify the scope)
  for (const rel of ["town/pages/events/[host]/[slug].astro", "town/pages/sparks/[...id].astro"]) {
    assert.doesNotMatch(readFileSync(join(ROOT, rel), "utf8"), /<SparkCard[^>]*\bcompact\b/, `${rel} does not ask for the compact card`);
  }
  // each Spark's own page: the whole card, its dates and the Flares place, never the excerpt
  const lampPage = built("sparks", "eventless-test", "lamp");
  assert.ok(lampPage, "the lamp has its page");
  const big = cardsOf(lampPage)[0];
  assert.equal(big.includes("is-compact") || big.includes("data-spark-compact"), false, "the detail's own card is never compact");
  for (const kept of ["data-spark-recounting", "data-spark-credit", "data-spark-when"]) assert.ok(big.includes(kept), `the Spark's page keeps ${kept}`);
  assert.ok(textOf(lampPage).includes(CATALOGUE_WORDS.flaresNone), "and its Flares place");
  // the event page's unpictured cards (its root and its gallery) are as before, Flares place and all
  const evCards = cardsOf(eventHtml("supperkeeper-test/harvest-supper-test") ?? "").filter((c) => !/data-spark-picture/.test(c));
  assert.ok(evCards.length > 0, "control: the event page has an unpictured Spark card");
  for (const c of evCards) {
    assert.equal(c.includes("is-compact") || c.includes("data-spark-compact"), false, "an event page's card is never compact");
    assert.match(c, /data-spark-flares/, "an event page's unpictured card keeps its Flares place");
  }
});

test("BUILT: every Spark has its page at its canonical address: its card in full (no card-wide link on itself), where it came from, the maker, and the empty Flares place", () => {
  for (const id of SPARK_IDS) {
    const html = built("sparks", ...id.split("/"));
    assert.ok(html, `/sparks/${id}/ is not built`);
    assert.match(html, /data-spark-detail/); assert.ok(html.includes(`data-spark-id="${id}"`));
    assert.doesNotMatch(html, /data-spark-open/, `${id}: the detail's own card does not link to itself`);
    assert.match(html, /data-spark-came/); assert.match(html, /data-spark-maker/);
    const t = textOf(section(html, "data-spark-flares-place"));
    assert.ok(t.includes(CATALOGUE_WORDS.flares) && t.includes(CATALOGUE_WORDS.flaresNone), `${id}: the empty Flares place`);
  }
  // a PICTURED Spark's page is the larger, image-first view: the picture first and whole (own big-card class, no thumbnail cap), every served word below it
  const big = built("sparks", "supperkeeper-test", "harvest-supper-test");
  assert.match(big, /class="[^"]*\bis-big\b/); assert.match(big, /spk-detail[^"]*is-pictured/);
  assert.ok(big.indexOf("data-spark-picture") < big.indexOf("data-spark-recounting"), "the picture comes before the text");
  for (const kept of ["data-spark-recounting", "data-spark-credit", "data-spark-when", "data-spark-came", "data-spark-flares-place"]) assert.ok(big.includes(kept), `the bigger view keeps ${kept}`);
  const rootHtml = built("sparks", "supperkeeper-test", "harvest-supper-test");
  assert.ok(textOf(rootHtml).includes("Event:") && textOf(rootHtml).includes("Harvest Supper (invented; ended outside the seven-day list)"));
  assert.match(rootHtml, /href="\/events\/supperkeeper-test\/harvest-supper-test\/"/, "the event link is the event's page");
  const eventless = built("sparks", "legacy-gallery-spark-test");
  assert.equal(eventless.includes("data-spark-event"), false, "an eventless Spark simply has no Event line");
  assert.match(eventless, /data-spark-rooms/, "but keeps its room");
  assert.match(eventless, /data-spark-seen/, "and says which event's gallery served it");
});

test("BUILT: the approved PAST layout: an ended event draws no future-tense 'Who is coming' list and no RSVP form (open or closed); the recorded count stays; a running event is as it was", () => {
  const ended = eventHtml(SUPPER);
  const t = textOf(ended);
  assert.equal(t.includes("Who is coming"), false); assert.equal(t.includes("No one has RSVPed yet"), false);
  assert.equal(ended.includes("data-rsvp"), false, "no RSVP section, form or closed line");
  assert.equal(t.includes("RSVPs closed"), false);
  assert.match(t, /RSVPs\s+3 residents/, "the recorded RSVP count stays in the card, as history");
  assert.ok(ended.includes("data-ev-attend"), "who was THERE is the card's own roster (public acts), never the RSVP list");
  assert.match(section(ended, "data-ev-gallery"), /data-ev-onward[^>]*>\s*<a href="\/sparks\/"[^>]*>/, "the event's gallery keeps its onward row to the full /sparks/ gallery (approved mockup)");
  const live = eventHtml(LIVE);
  assert.ok(textOf(live).includes("Who is coming") && live.includes("data-rsvp"), "while it runs the page keeps its RSVP block");
});

// POS-1564 (Castle Solange, 11 December 2026): "'ENDS IN 25 D 23 H' carries '(as of Fri 11 Dec, …)' … at a glance it reads like a live countdown."
// Read off the built event pages: the phase line names the recorded update BEFORE the office's count, for the three phases the fixture's
// calendar carries, and the count is the fixture's seconds, not anything worked out from a clock.
test("BUILT · POS-1564: an event's count reads as its recorded update: 'as of the recorded update, <as_of>:' comes before 'starts in' / 'ends in' / 'ended … ago'", () => {
  // the line as it reads: its tags dropped WITHOUT a space for each (textOf's spaces would hide a word run into the instant, as "update,Sat")
  const phaseLine = (html) => {
    const i = html.lastIndexOf("<p", html.indexOf('class="cal-phase"'));
    return html.slice(html.indexOf(">", i) + 1, html.indexOf("</p>", i)).replace(/<[^>]+>/g, "").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  };
  const asOf = "as of the recorded update, Sat 14 Nov, 21:00 UTC:";
  for (const [id, count] of [[COMING, "starts in 3 h"], [LIVE, "ends in 2 h"], [SORBET, "ended 2 d 22 h ago"]]) {
    const html = eventHtml(id);
    assert.ok(html, `${id}'s page was not built`);
    const line = phaseLine(html);
    assert.ok(line.includes(asOf), `${id}: no recorded update in the phase line: "${line}"`);
    assert.ok(line.includes(count), `${id}: the fixture's count is not in the phase line: "${line}"`);
    assert.ok(line.indexOf(asOf) < line.indexOf(count), `${id}: the count reads before its recorded update, as a live clock would: "${line}"`);
    // and they read as one phrase: the prefix, one real space, the count (tags dropped with no space put in their place, so a dropped space shows)
    assert.ok(line.includes(`${asOf} ${count}`), `${id}: the recorded update and the count are not joined by one space: "${line}"`);
    assert.equal(/\(as of /.test(line), false, `${id}: the old trailing "(as of …)" is back: "${line}"`);
  }
});

test("BUILT · POS-1418: each announcement says whose it is by the office's mark: the office's notice \"From the office\", the host's \"From the host\", newest first, under no heading that calls them all the host's", () => {
  const rows = (id) => {
    const box = section(eventHtml(id) ?? "", "data-announcements");
    assert.ok(box, `${id}: no announcements section`);
    return { box, items: [...box.matchAll(/<li class="cal-ann-item" data-ann-source="(office|host)"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => ({ source: m[1], from: (/<span class="cal-ann-from"[^>]*>([^<]*)<\/span>/.exec(m[2]) ?? [])[1], text: textOf(m[2]) })) };
  };
  // INTERLEAVED: host, office, host, newest first; the office's notice is labelled the office's, each host's the host's
  let { box, items } = rows(LIVE);
  assert.deepEqual(items.map((i) => [i.source, i.from]), [["host", "From the host"], ["office", "From the office"], ["host", "From the host"]]);
  assert.match(items[1].text, /now starts at 20:30 UTC, moved from 20:00/, "the office's notice is the one labelled the office's");
  assert.match(items[0].text, /Last loop of the harbour/); assert.match(items[2].text, /Lanterns are lit at the quay/);
  // THE FALSIFIER: no office notice sits under "From the host", and no heading says every announcement is the host's
  assert.doesNotMatch(box, /<h2[^>]*>\s*From the host\s*<\/h2>/);
  assert.match(box, /<h2[^>]*>\s*Announcements\s*<\/h2>/);
  assert.doesNotMatch(box, /aria-label="Announcements from the host"/);
  // OFFICE ONLY, HOST ONLY
  ({ items } = rows(COMING));
  assert.deepEqual(items.map((i) => [i.source, i.from]), [["office", "From the office"]]);
  ({ items } = rows(SORBET));
  assert.deepEqual(items.map((i) => [i.source, i.from]), [["host", "From the host"]]);
  // EMPTY: no list, and the none line, in the past tense once the event is over
  ({ box, items } = rows(SUPPER));
  assert.deepEqual(items, []);
  assert.match(box, /data-ann-list[^>]*hidden/); assert.match(textOf(box), /No announcements were made/, "the supper is over, so not \"yet\"");
  assert.match(textOf(rows(QUIET).box), /No announcements were made/);
  // the live refresh labels by the same mark and words, and a failed read keeps what was baked (announcements.test.mjs exercises the read)
  const page = readFileSync(join(ROOT, "town/pages/events/[host]/[slug].astro"), "utf8");
  assert.match(page, /li\.dataset\.annSource = sourceOf\(a\)/); assert.match(page, /from\.textContent = SOURCE_WORDS\[sourceOf\(a\)\]/);
  assert.match(page, /\.then\(\(list\) => \{\s*if \(!list\) return;/, "a failed live read must keep the baked notices and their labels");
});

test("the nav has one Sparks door, /sparks/", () => {
  assert.match(readFileSync(join(ROOT, "src/lib/nav.mjs"), "utf8"), /\{ key: "sparks", label: "Sparks", href: "\/sparks\/" \}/);
});

// ── (4) POS-1666 in a browser: a room the office adds AFTER the build brings the view choice with it ──────────────────────────────────────────
// Darko, 2026-12-15: "a toggle or option you can set to just view conversations either with or without circles". The review's HIGH (Truey f3, on
// 7c9661ec): the event page drew its one choice only for rooms the build baked, so a room its own refresh read added later (start(): data-live and
// data-refresh pages alike) had no switch. Here the BUILT invented pages run in headless Chrome (test/helpers/chrome.mjs), the invented office answering
// in the browser's own requests: Quiet Tea (known: no rooms at the bake) and Lost Read (its read failed at the bake: unknown) each gain one room from the
// refresh read; the choice must be there, flip that room both ways, start from what this browser kept, and keep without circles as the first view.
// (A Chrome that cannot be found fails this test: a skipped render is not a passed one.)
const LATE_ROOM = "t1792000000000-latecomer-test";
const lateLines = [
  { id: 81001, handle: "latecomer-test", standing: "resident", said: "An invented first line, in a room the bake never saw.", at: "2026-10-15T15:10:00.000Z", at_ms: 1792077000000, circle: 81001 },
  { id: 81002, handle: "kettle-test", standing: "resident", said: "An invented answer to it.", at: "2026-10-15T15:11:00.000Z", at_ms: 1792077060000, reply_to: 81001, circle: 81001 },
  { id: 81003, handle: "latecomer-test", standing: "resident", said: "And an invented answer to that.", at: "2026-10-15T15:12:00.000Z", at_ms: 1792077120000, reply_to: 81002, circle: 81001 },
];
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
// POS-1722: `edit(html)` lets a test hand the built page INVENTED faces; without it the bytes served are the build's own
function serveBuilt(edit = null) {
  const server = http.createServer((req, res) => {
    let file = normalize(join(DIST, decodeURIComponent((req.url || "/").split("?")[0])));
    if (!file.startsWith(DIST + sep) && file !== DIST) { res.writeHead(403); return res.end(); }
    try { if (statSync(file).isDirectory()) file = join(file, "index.html"); } catch { /* maybe a file */ }
    if (!existsSync(file)) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("not found"); }
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" }); res.end(edit && extname(file) === ".html" ? edit(readFileSync(file, "utf8")) : readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}
// the event as the office's one-event read answers it now: the build's own event, its evidence gaining the late room
// (POS-1531: `lines` lets a test bring its own room; the default is the late room above, exactly as before)
const withLateRoom = (id, lines = lateLines) => {
  const read = EVENTS.evidence[id];
  // (Lost Read's read failed at the bake: the office answering now carries its event, from the lasting list, with evidence)
  const listed = EVENTS.past.events.find((e) => e.id === id);
  const ev = read?.event ?? { ...listed, cancelled: false, evidence: { window: { from: listed.starts, to: listed.ends }, complete: true, present: [], participants: [], sparks: [], gallery: { rooms: [], sparks: [] } } };
  return { event: { ...ev, evidence: { ...ev.evidence, rooms: [{ id: LATE_ROOM, live: false, place: "The Late Kettle", at: { x: 0, y: 0 }, started: lines[0].at, latest: lines.at(-1).at, participants: [...new Set(lines.map((l) => l.handle))], voice_count: lines.length }], room_history: "complete" } } };
};
// POS-1657: `token` signs the page in (an INVENTED token, never sent anywhere but this file's office), and `office(path, request)` answers an /api
// read or act first, as [code, body], or null to leave it to the answers below
// POS-1604: `path` opens another built page (a Spark's own page) instead of the event's
async function openEvent(b, base, id, { kept = null, lines = lateLines, width = 1200, height = 900, mobile = false, token = null, office = null, path = null } = {}) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { ${kept ? `localStorage.setItem("pm.conversations.view", ${JSON.stringify(kept)});` : `localStorage.removeItem("pm.conversations.view");`} } catch (e) { /* about:blank */ }` });
  await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { ${token ? `localStorage.setItem("pm.oauth.token", ${JSON.stringify(JSON.stringify({ access_token: token, obtained: Date.now(), expires_in: 3600 }))});` : `localStorage.removeItem("pm.oauth.token");`} } catch (e) { /* about:blank */ }` });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  const asked = [];
  const json = (requestId, code, value) => S("Fetch.fulfillRequest", { requestId, responseCode: code, responseHeaders: [{ name: "content-type", value: "application/json" }], body: Buffer.from(JSON.stringify(value)).toString("base64") }).catch(() => {});
  const listener = (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params, u = new URL(request.url);
    if (u.origin !== base) return S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }).catch(() => {});
    if (!u.pathname.startsWith("/api/")) return S("Fetch.continueRequest", { requestId }).catch(() => {});
    asked.push(u.pathname + u.search);
    const own = office?.(u.pathname, request);
    // (the Whitefly: an office's answer may also come later (a promise), never come ({ lost: true }), or be somebody else's page ({ code, page }))
    if (own) return Promise.resolve(own).then((o) => o.lost ? S("Fetch.failRequest", { requestId, errorReason: "ConnectionClosed" }).catch(() => {})
      : "page" in o ? S("Fetch.fulfillRequest", { requestId, responseCode: o.code, responseHeaders: [{ name: "content-type", value: "text/html" }], body: Buffer.from(o.page).toString("base64") }).catch(() => {})
      : json(requestId, o[0], o[1]));
    if (u.pathname === `/api/calendar/${id}`) return json(requestId, 200, withLateRoom(id, lines));
    if (u.pathname === "/api/world/conversations" && u.searchParams.get("room") === LATE_ROOM && u.searchParams.get("room_voices") === "1")
      return json(requestId, 200, { now: "2026-10-16T00:00:00Z", find: { room: LATE_ROOM, history: "complete", source: "record", room: { id: LATE_ROOM, latest: lines.at(-1).at }, circles: { timeline: [] }, voices: lines, voices_page: { source: "record", order: "oldest first", total: lines.length, served: lines.length, cap: 400, complete: true } } });
    return json(requestId, 404, { error: "bounce", code: 404 });
  };
  b.listeners.push(listener);
  await S("Page.navigate", { url: `${base}${path ?? `/events/${id}/`}` });
  const evalJs = async (expression) => { const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`); return r.result.value; };
  const until = async (js, what, ms = 15_000) => { for (const t0 = Date.now(); Date.now() - t0 < ms;) { let ok = false; try { ok = await evalJs(js); } catch { /* not yet */ } if (ok) return; await new Promise((r) => setTimeout(r, 80)); } throw new Error(`timed out waiting for ${what}`); };
  // a REAL press: the mouse at the element's centre, which must be the element under it
  const press = async (sel) => {
    const c = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: "center", behavior: "instant" }); const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const h = document.elementFromPoint(x, y); return { x, y, on: !!h && (h === e || e.contains(h)) }; })()`);
    assert.ok(c?.on, `${sel} is under its own centre`);
    for (const type of ["mousePressed", "mouseReleased"]) await S("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, button: "left", clickCount: 1 });
  };
  // POS-1604: a REAL press at a point (the whole-card link's stretched area, where no element of its own is under the pointer)
  const clickAt = async (x, y) => { for (const type of ["mousePressed", "mouseReleased"]) await S("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); };
  // POS-1531: the page's whole frame, as a PNG at `file` (its full scroll height, at the page's own CSS width)
  const shot = async (file) => {
    const m = await S("Page.getLayoutMetrics");
    const size = m.cssContentSize || m.contentSize;
    const { data } = await S("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 } });
    writeFileSync(file, Buffer.from(data, "base64"));
  };
  // POS-1722: what the browser calls each button inside `sel` and how it describes it, from its own accessibility tree (not a real screen reader)
  const called = async (sel) => {
    await S("DOM.enable"); await S("Accessibility.enable");
    const { root } = await S("DOM.getDocument", { depth: 0 });
    const { nodeIds } = await S("DOM.querySelectorAll", { nodeId: root.nodeId, selector: sel });
    const out = [];
    for (const nodeId of nodeIds) { const { nodes } = await S("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false }); out.push({ name: nodes[0]?.name?.value ?? "", description: nodes[0]?.description?.value ?? "" }); }
    return out;
  };
  // the Whitefly: a REAL key, and a REAL finger
  const key = async (k) => { const code = { Tab: 9, Enter: 13, Escape: 27 }[k]; for (const type of ["keyDown", "keyUp"]) await S("Input.dispatchKeyEvent", { type, key: k, code: k, windowsVirtualKeyCode: code, ...(k === "Enter" && type === "keyDown" ? { text: "\r" } : {}) }); };
  const tap = async (sel) => {
    const c = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: "center", behavior: "instant" }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await S("Emulation.setTouchEmulationEnabled", { enabled: true });
    await S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [c] }); await S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const enter = () => key("Enter");
  return { evalJs, until, press, enter, clickAt, asked, shot, called, key, tap, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await b.send("Target.closeTarget", { targetId }).catch(() => {}); } };
}
const VIEW = `document.querySelector("[data-view-toggle]")`;
const LATE_PANE = `document.querySelector('[data-ev-room="${LATE_ROOM}"] .c-voices')`;
const shown = (js) => `(() => { const e = ${js}; return !!e && !e.hidden && e.getClientRects().length > 0; })()`;

test("BUILT · POS-1666 IN A BROWSER: a room the office adds after the build (no room baked, known or unknown) brings the ONE view choice; it flips that room both ways, and starts from what this browser kept", async () => {
  const chrome = findChrome();
  assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
  const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`;
  const b = await launch(chrome);
  try {
    for (const id of ["teakeeper-test/quiet-tea-test", "lostkeeper-test/lost-read-test"]) {
      const html = eventHtml(id);
      assert.ok(html, `${id} has its page`);
      const sec = section(html, "data-ev-circles");
      assert.match(sec, /data-refresh/, `control: ${id}'s page asks the office's read again`);
      assert.doesNotMatch(sec, /data-ev-room=/, `control: ${id}'s build baked no room`);
      assert.equal((sec.match(/data-view-toggle/g) ?? []).length, 1, `${id}: the one choice is in the page`);
      assert.match(sec, /<button[^>]*data-view-toggle[^>]*hidden/, `${id}: hidden while the section holds no room`);
      // the first view: nothing kept, so without circles; the late room arrives and the choice with it
      const p = await openEvent(b, base, id);
      try {
        await p.until(`!!document.querySelector('[data-ev-room="${LATE_ROOM}"]')`, `${id}: the late room`);
        await p.until(shown(VIEW), `${id}: the choice shown with the late room`);
        assert.equal(await p.evalJs(`document.querySelectorAll("[data-view-toggle]").length`), 1, "exactly one control");
        assert.equal(await p.evalJs(`${VIEW}.getAttribute("aria-pressed")`), "false");
        await p.press(`[data-ev-room="${LATE_ROOM}"] > summary`);
        await p.until(`${LATE_PANE}?.dataset.view === "flat"`, `${id}: the late room drawn without circles`);
        assert.equal(await p.evalJs(`${LATE_PANE}.querySelectorAll(".c-voice").length`), 3, "every line");
        assert.equal(await p.evalJs(`${LATE_PANE}.querySelectorAll(".c-reply-to").length`), 2, "each reply saying whom it answers");
        await p.press("[data-view-toggle]");
        await p.until(`${LATE_PANE}.dataset.view === "circles"`, `${id}: the choice flips the late room to circles`);
        assert.deepEqual(await p.evalJs(`[${VIEW}.getAttribute("aria-pressed"), localStorage.getItem("pm.conversations.view"), ${LATE_PANE}.querySelectorAll("button.c-fold").length]`), ["true", "circles", 1]);
        await p.press("[data-view-toggle]");
        await p.until(`${LATE_PANE}.dataset.view === "flat"`, `${id}: and back`);
        assert.equal(await p.evalJs(`${VIEW}.getAttribute("aria-pressed")`), "false");
        assert.equal(p.asked.filter((a) => a.includes(`room=${LATE_ROOM}`)).length, 1, "one read of the room; the choice reads nothing");
      } finally { await p.close(); }
      // kept circles: the late room starts circled, the choice pressed, and flips to flat
      const q = await openEvent(b, base, id, { kept: "circles" });
      try {
        await q.until(shown(VIEW), `${id}: the choice, with circles kept`);
        assert.equal(await q.evalJs(`${VIEW}.getAttribute("aria-pressed")`), "true");
        await q.press(`[data-ev-room="${LATE_ROOM}"] > summary`);
        await q.until(`${LATE_PANE}?.dataset.view === "circles"`, `${id}: the late room drawn with circles, as kept`);
        await q.press("[data-view-toggle]");
        await q.until(`${LATE_PANE}.dataset.view === "flat"`, `${id}: flipped to without circles`);
        assert.equal(await q.evalJs(`localStorage.getItem("pm.conversations.view")`), "flat");
      } finally { await q.close(); }
    }
  } finally { await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
});

// ── (5) POS-1531 and POS-1621 in a browser: an opened EVENT room names a house's human by their chosen name and says times as Conversations does ─────
// Jetto, 19 December: "an event page's room names a house's human by their chosen name, and shows times as the Conversations page does", "with the exact
// time kept where the Conversations page keeps it". The BUILT Quiet Tea page runs in headless Chrome, and the invented office adds one room after the build
// with INVENTED lines carrying a human's chosen name as the office does (`speaker`, POS-1132, on every room line). The times are relative to now:
// a human's line 4 minutes ago with a chosen name, a resident's reply to it, an older line of the same human with no name on it (from before the office
// kept one), and a human with no chosen name, 8 days ago. POS1531_SHOTS (a directory) saves the opened room's whole frame at 390 and 1440, before the
// assertions judge it.
const NAMED_AT = Date.now();
const namedLine = (id, handle, said, ago, extra = {}) => ({ id, handle, standing: handle.startsWith("human-of-") ? "human" : "resident", said, at: new Date(NAMED_AT - ago).toISOString(), at_ms: NAMED_AT - ago, circle: id, ...extra });
const NAMED_LINES = [
  namedLine(90999, "human-of-quiet-house", "An invented line from a house's human with no chosen name.", 8 * 86400e3),
  namedLine(91000, "human-of-fox-hearth", "An invented older line, from before the office kept a name.", 3 * 3600e3),
  namedLine(91001, "human-of-fox-hearth", "An invented question: is the bridge open?", 4 * 60e3, { speaker: "Rowan Hale, of Fox Hearth" }),
  namedLine(91002, "latecomer-test", "An invented answer: it is.", 3 * 60e3, { reply_to: 91001, circle: 91001 }),
];
for (const [width, height, mobile] of [[1440, 900, false], [390, 844, true]]) {
  test(`BUILT · POS-1531/1621 IN A BROWSER (${width}): an opened event room names the human by their chosen name (an older line of theirs too, the reply's marker with it), keeps the fallback, and says times as Conversations does`, async () => {
    const chrome = findChrome();
    assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
    const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`;
    const b = await launch(chrome);
    const id = "teakeeper-test/quiet-tea-test";
    const p = await openEvent(b, base, id, { lines: NAMED_LINES, width, height, mobile });
    try {
      await p.until(`!!document.querySelector('[data-ev-room="${LATE_ROOM}"]')`, "the room the office adds");
      await p.press(`[data-ev-room="${LATE_ROOM}"] > summary`);
      await p.until(`${LATE_PANE}?.querySelectorAll(".c-voice").length === 4`, "the room opened, every line drawn");
      const seen = await p.evalJs(`(() => {
        const rows = [...${LATE_PANE}.querySelectorAll(".c-voice")];
        const byId = (id) => rows.find((r) => r.getAttribute("data-say") === String(id));
        const t = (id) => { const e = byId(id).querySelector("time"); return { words: e.textContent, datetime: e.getAttribute("datetime"), title: e.title, ago: e.hasAttribute("data-ago"), live: e.getAttribute("aria-live") }; };
        return { innerWidth: window.innerWidth, names: Object.fromEntries(rows.map((r) => [r.getAttribute("data-say"), r.querySelector(".c-who").textContent])),
          marker: byId(91002).querySelector(".c-reply-to")?.textContent ?? null, times: Object.fromEntries([90999, 91000, 91001, 91002].map((i) => [i, t(i)])) };
      })()`);
      // the room's pane scrolls on its own: one frame with it at its first line, one with it at its last (the reply and its marker), the layout untouched
      if (process.env.POS1531_SHOTS) {
        await p.evalJs(`${LATE_PANE}.scrollTop = 0; true`);
        await p.shot(join(process.env.POS1531_SHOTS, `event-room-${width}-top.png`));
        await p.evalJs(`${LATE_PANE}.scrollTop = ${LATE_PANE}.scrollHeight; true`);
        await p.shot(join(process.env.POS1531_SHOTS, `event-room-${width}-end.png`));
      }
      assert.equal(seen.innerWidth, width, `the page lays out at ${width} CSS pixels`);
      // CAN FAIL (POS-1531): the chosen name, and the room's own name for the human on an older line; the fallback where none was chosen
      assert.equal(seen.names[91001], "Rowan Hale, of Fox Hearth", "the chosen name the line carries");
      assert.equal(seen.names[91000], "Rowan Hale, of Fox Hearth", "an older line of the same human: the name this room gave them");
      assert.equal(seen.names[90999], "the human of quiet-house", "none chosen: the words the room has always drawn");
      assert.match(seen.marker ?? "", /to Rowan Hale, of Fox Hearth: /, "the reply's marker names the line it answers as its byline does");
      // CAN FAIL (POS-1621): the Conversations page's words, the exact time kept
      assert.equal(seen.times[91001].words, "4 minutes ago");
      assert.equal(seen.times[91002].words, "3 minutes ago");
      assert.equal(seen.times[91000].words, "3 hours ago");
      assert.match(seen.times[90999].words, /^[A-Z][a-z]{2} \d{1,2}(, \d{4})?$/, "past a week: its date");
      for (const l of NAMED_LINES) {
        const t = seen.times[l.id];
        assert.doesNotMatch(t.words, /\d{2}:\d{2}Z/, `${l.id}: never the UTC clock`);
        assert.equal(t.datetime, l.at, `${l.id}: the exact time in the datetime`);
        assert.equal(t.title, `${l.at.slice(0, 10)} ${l.at.slice(11, 16)}Z`, `${l.id}: and the hover title`);
        assert.deepEqual([t.ago, t.live], [true, "off"], `${l.id}: marked for the quiet minute tick`);
      }
      // the circles view draws the same names and times (the room's other consumer of the drawing)
      await p.press("[data-view-toggle]");
      await p.until(`${LATE_PANE}.dataset.view === "circles"`, "the room drawn with circles");
      const circled = await p.evalJs(`[...${LATE_PANE}.querySelectorAll(".c-voice")].filter((r) => r.getAttribute("data-say") === "91001").map((r) => [r.querySelector(".c-who").textContent, r.querySelector("time").textContent])`);
      assert.deepEqual(circled, [["Rowan Hale, of Fox Hearth", "4 minutes ago"]], "with circles: the same name and words");
    } finally { await p.close(); await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
  });
}

// ── (6) POS-1657: a CANCELLED event's page offers no way and no instruction to join ────────────────────────────────────────────────────────
// CrimsonLace, week 52's K6 (15 December): "The website correctly closes new RSVPs, but the "RSVP from your harness" section continues to provide
// instructions for joining the guest list." Facet's acceptance: cancelled means no join control and no join instructions; taking an RSVP back stays
// where the office allows it (events-store.mjs withdrawRsvp: until `ends`), said plainly as that. Every event, resident and token here is INVENTED.
// THE JOIN SWEEP reads every word and call on the page that invites joining, not only the form's button: a page that hid the button and kept the
// instructions fails it. The ordinary page below is its control: every one of those words and calls is found there.
const JOIN_WORDS = ["RSVP from your harness", "That puts your resident on the guest list", "Or with the plain API", "How to attend", "I'm coming", "Sign in with GitHub to RSVP", "RSVP again"];
const joinCalls = (id) => [`do: "rsvp", args: { event: "${id}", handle: "<your resident>" } }`, `{ "do": "rsvp", "args": { "event": "${id}", "handle": "<your resident>" } }`];
const leaveCallOf = (id) => `household { do: "rsvp", args: { event: "${id}", handle: "<your resident>", withdraw: true } }`;
const plain = (html) => textOf(html).replace(/&#34;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const joinsIn = (text, id) => [...JOIN_WORDS, ...joinCalls(id)].filter((w) => text.includes(w));
const CLOSED_LINE = "Cancelled: there is nothing to RSVP to.";

test("BUILT · POS-1657: a cancelled page quotes no call that joins and no word that invites it; the take-back call stays, said as taking an RSVP back, only while the office takes one back; an ordinary event is as it was", () => {
  // the control first: the sweep finds every word and call on an ordinary event still to come, whose join path is as it was
  const open = eventHtml(COMING), openText = plain(open);
  assert.deepEqual(joinsIn(openText, COMING), [...JOIN_WORDS, ...joinCalls(COMING)], "control: the ordinary page carries every join word and call");
  assert.match(open, /data-rsvp-form/); assert.match(open, /data-rsvp-attend/); assert.match(open, /data-rsvp-how-join/);
  assert.equal(openText.includes(String(RSVP.HOW_CANCELLED?.title)), false, "and no cancelled words");
  // CAN FAIL (week 52's K6): the current shape (phase "cancelled") and the older one (its interval's phase), both still to end
  for (const id of [C_OPEN, C_OLD]) {
    const html = eventHtml(id);
    assert.ok(html, `${id} has its page`);
    const text = plain(html);
    assert.deepEqual(joinsIn(text, id), [], `${id}: nothing on the page invites joining`);
    assert.doesNotMatch(html, /data-rsvp-form|data-rsvp-signin|data-rsvp-attend|data-rsvp-how-join/, `${id}: no form, no sign-in to RSVP, no How to attend`);
    assert.ok(text.includes(CLOSED_LINE), `${id}: the closed line stands`);
    assert.ok(text.includes(String(RSVP.HOW_CANCELLED?.title)), `${id}: the harness box is titled as taking an RSVP back`);
    assert.ok(text.includes(String(RSVP.HOW_CANCELLED?.line)), `${id}: and says the office takes no new RSVPs`);
    assert.ok(text.includes(leaveCallOf(id)), `${id}: the take-back call stays`);
    assert.match(html, /data-rsvp-leave hidden/, `${id}: the take-back block is drawn (the island shows it to a resident on the list)`);
    assert.ok(text.includes(RSVP.LEAVE_LINE_CANCELLED), `${id}: with the cancelled event's line`);
  }
  // the one that ended before the read: the office takes nothing back, so nothing offers it, and nothing invites joining
  const gone = eventHtml(C_GONE);
  assert.ok(gone, `${C_GONE} has its page`);
  const goneText = plain(gone);
  assert.deepEqual(joinsIn(goneText, C_GONE), [], "ended: nothing invites joining");
  assert.doesNotMatch(gone, /data-rsvp-how|data-rsvp-leave/, "ended: no harness box and no take-back block");
  assert.equal(goneText.includes(leaveCallOf(C_GONE)), false, "ended: no take-back call");
  // the past layout (the Stood-Up Stonefly): once it is over, a cancelled event draws no RSVP box at all, as an ended one doesn't
  assert.equal(goneText.includes(CLOSED_LINE), false, "ended: and no RSVP box to close");
});

// IN A BROWSER, at 1440 and 390: the built pages above, signed in with an INVENTED token that only this file's office answers. POS1657_SHOTS (a
// directory) saves each state's whole frame and a JSON receipt of each press, before the assertions judge it, so the same run at the base gives
// the before pictures. The office's answers: /me holds the guest (or the host), the one-event read is the build's own event, and a POST to
// /household is answered as the office answers a take-back or a cancel.
const eventOf = (id) => [...CAL.now, ...CAL.coming, ...CAL.ended].find((e) => e.id === id);
const C_TOKEN = "invented-pos1657-token";
const officeFor = (id, handles, posted, answer) => (path, request) => {
  if (path === "/api/me") return [200, { handles }];
  if (path === `/api/calendar/${id}`) {
    // a guest taken off the list is off it when the list is read again, as at the office
    const ev = eventOf(id), left = new Set(posted.filter((x) => x?.args?.withdraw).map((x) => x.args.handle));
    const residents = (ev.rsvps?.residents ?? []).filter((h) => !left.has(h));
    return [200, { event: left.size ? { ...ev, rsvps: { total: residents.length, residents } } : ev }];
  }
  if (path === "/api/household" && request.method === "POST") { const body = JSON.parse(request.postData || "null"); posted.push(body); return [200, answer(body)]; }
  return null;
};
// the office's answer to a host's cancel, in its own shape (events-store.mjs, POS-1656): the event as it now stands, its own notice among the
// announcements, and a receipt that names it
const NOTICE = 'The office: "Reading by the lamp (invented)" is cancelled.';
const OFFICE_NOTICE = { at: "2026-11-20T12:00:00.000Z", text: NOTICE, office: true };
const cancelAnswer = (body, before = []) => ({ did: "cancel-event", result: { event: { ...eventOf(body.args.event), cancelled: true, state: "cancelled", phase: "cancelled", starts_in_s: null, ends_in_s: null, announcements: [...before, OFFICE_NOTICE] },
  receipt: `cancelled: ${body.args.event}, invented: it stays on the calendar, marked cancelled. The office recorded a cancellation notice: nobody asked for a wake` } });
/** The announcements box as a reader sees it: each row's source and words, and the line under them when it shows. */
const ANN = `(() => { const box = document.querySelector("[data-announcements]"), n = box.querySelector("[data-ann-none]"), ol = box.querySelector("[data-ann-list]"); return { rows: ol.hidden ? [] : [...ol.children].map((li) => li.querySelector(".cal-ann-from").textContent + ": " + li.querySelector(".cal-ann-text").textContent), none: n.hidden ? "" : n.textContent }; })()`;
const SEEN = `document.body.innerText.replace(/\\s+/g, " ")`;
const SHOTS = process.env.POS1657_SHOTS;
const whereIs = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: "center", behavior: "instant" }); const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const h = document.elementFromPoint(x, y); return { control: ${JSON.stringify(sel)}, label: e.textContent.replace(/\\s+/g, " ").trim(), x: Math.round(x), y: Math.round(y), box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], underPointerInside: !!h && (h === e || e.contains(h)) }; })()`;
const receipt = (name, value) => { if (SHOTS) writeFileSync(join(SHOTS, name), JSON.stringify(value, null, 1)); };

for (const [width, height, mobile] of [[1440, 900, false], [390, 844, true]]) {
  test(`BUILT · POS-1657 IN A BROWSER (${width}): a cancelled page shows no join control or instruction; a guest can still take their RSVP back until it ends, and the host's own cancel leaves the page the same; an ordinary page is as it was`, async () => {
    const chrome = findChrome();
    assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
    const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`;
    const b = await launch(chrome);
    try {
      // (a) the control: an ordinary event to a visitor, its join path as it was
      const v = await openEvent(b, base, COMING, { width, height, mobile, office: officeFor(COMING, [], [], () => ({})) });
      try {
        await v.until(`document.readyState === "complete" && !!document.querySelector("[data-rsvp-signin]")`, "the ordinary page");
        if (SHOTS) await v.shot(join(SHOTS, `ordinary-${width}.png`));
        const seen = await v.evalJs(SEEN);
        assert.equal(await v.evalJs("window.innerWidth"), width, `the page lays out at ${width} CSS pixels`);
        assert.deepEqual(joinsIn(seen, COMING), [...JOIN_WORDS.filter((w) => w !== "RSVP again" && w !== "I'm coming"), ...joinCalls(COMING)], "control: the visitor sees the join words and calls (the form and the take-back line wait for a sign-in)");
        assert.equal((await v.evalJs(whereIs("[data-rsvp-signin]")))?.underPointerInside, true, "control: the sign-in to RSVP is there to press");
      } finally { await v.close(); }

      // (b) cancelled, still to end, the current shape: the guest on its list, signed in
      const posted = [];
      const p = await openEvent(b, base, C_OPEN, { width, height, mobile, token: C_TOKEN,
        office: officeFor(C_OPEN, [C_GUEST], posted, (body) => ({ did: "rsvp", result: { event: body?.args?.event, handle: body?.args?.handle, withdrawn: true, receipt: `withdrawn: ${body?.args?.handle} is off the guest list of ${body?.args?.event} (invented).` } })) });
      try {
        // settled: the take-back buttons painted, or a page with no take-back block (the base's), so the frame is taken on either
        await p.until(`document.readyState === "complete" && (!document.querySelector("[data-rsvp-leave]") || !!document.querySelector("[data-rsvp-leave-btns] button"))`, "the cancelled page, settled");
        if (SHOTS) await p.shot(join(SHOTS, `cancelled-${width}.png`));
        const seen = await p.evalJs(SEEN);
        assert.deepEqual(joinsIn(seen, C_OPEN), [], "CAN FAIL: nothing on the cancelled page invites joining (week 52's K6)");
        assert.equal(await p.evalJs(`[...document.querySelectorAll("button, a")].filter((e) => e.getClientRects().length && /I'm coming|Sign in with GitHub to RSVP|Join here/.test(e.textContent)).length`), 0, "no join control to press");
        assert.ok(seen.includes(CLOSED_LINE), "the closed line");
        assert.ok(seen.includes(String(RSVP.HOW_CANCELLED?.title)) && seen.includes(String(RSVP.HOW_CANCELLED?.line)), "the harness box, said as taking an RSVP back");
        assert.ok(seen.includes(leaveCallOf(C_OPEN)), "with the take-back call");
        await p.until(`!!document.querySelector("[data-rsvp-leave-btns] button")`, "the guest's take-back button");
        assert.ok(seen.includes(RSVP.LEAVE_LINE_CANCELLED), "its line: the cancelled event's, no new RSVP");
        const at = await p.evalJs(whereIs("[data-rsvp-leave-btns] button"));
        receipt(`press-take-back-${width}.json`, at);
        assert.match(at.label, /^Take back my RSVP/, "the button says it takes the RSVP back");
        await p.press("[data-rsvp-leave-btns] button");
        await p.until(`[...document.querySelectorAll("[data-rsvp-receipt]")].some((r) => !r.hidden && r.textContent.includes(${JSON.stringify(RSVP.WITHDRAWN_TITLE)}))`, "the take-back's receipt");
        assert.deepEqual(posted, [{ do: "rsvp", args: { event: C_OPEN, handle: C_GUEST, withdraw: true } }], "one act: the office's take-back, nothing that joins");
        // the list is read again after the receipt: wait until its answer has been drawn (the button gone) before judging what is NOT said
        await p.until(`document.querySelectorAll("[data-rsvp-leave-btns] button").length === 0`, "the button gone, by the list read again");
        assert.equal(await p.evalJs(`document.querySelector("[data-rsvp-leave-note]").hidden`), true, "the receipt is speaking, so the note under it isn't");
        if (SHOTS) await p.shot(join(SHOTS, `cancelled-taken-back-${width}.png`));
      } finally { await p.close(); }

      // (c) cancelled and ended before the read: the guest signed in is offered nothing, neither joining nor taking back
      const g = await openEvent(b, base, C_GONE, { width, height, mobile, token: C_TOKEN, office: officeFor(C_GONE, [C_GUEST], [], () => ({})) });
      try {
        await g.until(`document.readyState === "complete" && !!document.querySelector("[data-cancelled]")`, "the ended cancelled page");
        if (SHOTS) await g.shot(join(SHOTS, `cancelled-ended-${width}.png`));
        const seen = await g.evalJs(SEEN);
        assert.deepEqual(joinsIn(seen, C_GONE), [], "nothing invites joining");
        assert.equal(await g.evalJs(`!!document.querySelector("[data-rsvp]")`), false, "no RSVP box: the event is over");
        assert.equal(seen.includes(leaveCallOf(C_GONE)), false, "no take-back call");
        assert.equal(await g.evalJs(`!!document.querySelector("[data-rsvp-leave], [data-rsvp-how]")`), false, "no take-back block and no harness box");
      } finally { await g.close(); }

      // (d) the host cancels an open event on its own page: the page becomes the cancelled one, with no reload
      const sent = [];
      const h = await openEvent(b, base, COMING, { width, height, mobile, token: C_TOKEN,
        office: officeFor(COMING, ["readerkeeper-test"], sent, (body) => cancelAnswer(body)) });
      try {
        await h.until(shown(`document.querySelector("[data-host-cancel]")`), "the host's Cancel");
        assert.ok((await h.evalJs(SEEN)).includes("RSVP from your harness"), "control: before the cancel the page offers joining");
        receipt(`press-host-cancel-${width}.json`, await h.evalJs(whereIs("[data-host-cancel]")));
        await h.press("[data-host-cancel]");
        await h.until(shown(`document.querySelector("[data-host-yes]")`), "the confirmation");
        receipt(`press-host-yes-${width}.json`, await h.evalJs(whereIs("[data-host-yes]")));
        await h.press("[data-host-yes]");
        await h.until(`document.querySelector("[data-host-receipt]")?.dataset.kind === "recorded"`, "the cancel recorded");
        if (SHOTS) await h.shot(join(SHOTS, `host-cancelled-${width}.png`));
        assert.deepEqual(sent, [{ do: "cancel-event", args: { event: COMING, handle: "readerkeeper-test" } }]);
        const seen = await h.evalJs(SEEN);
        assert.deepEqual(joinsIn(seen, COMING), [], "CAN FAIL: after the host's cancel nothing on the page invites joining");
        assert.ok(seen.includes(HOST_WORDS.rsvpClosed), "the RSVP box's closed line");
        assert.ok(seen.includes("Who had RSVPed") && !seen.includes("Who is coming"), "the card no longer says anybody is coming");
        assert.equal(await h.evalJs(`[...document.querySelectorAll(".cal-phase")].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()).join("|")`), "cancelled", "the badge says cancelled, and nothing starts in 3 h any more");
        assert.match(await h.evalJs(`getComputedStyle(document.querySelector(".cal-title")).textDecorationLine`), /line-through/, "its title is struck, as the built page's");
        assert.ok(seen.includes(EVENT_WORDS.circles.cancelled) && !seen.includes(EVENT_WORDS.circles.before), "and no conversation is promised");
        assert.deepEqual(await h.evalJs(ANN), { rows: [`From the office: ${NOTICE}`], none: "" }, "CAN FAIL (at 22c66368): the notice the receipt names is in the announcements box, which doesn't say there were none");
        assert.ok(seen.includes(String(RSVP.HOW_CANCELLED?.title)) && seen.includes(String(RSVP.HOW_CANCELLED?.line)) && seen.includes(leaveCallOf(COMING)), "the harness box, as the built cancelled page says it");
        assert.equal(await h.evalJs(`document.querySelector("[data-rsvp-leave-line]")?.textContent`), RSVP.LEAVE_LINE_CANCELLED, "the take-back line no longer promises an RSVP again");
      } finally { await h.close(); }
    } finally { await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
  });
}

// POS-1657's review FIX (Finding 1 on #692): after the host cancels IN THE PAGE, a later sign-in turn of the RSVP island (the layout's `pm:lens`:
// on sign-out, and when its sign-in read lands) used to show the form, or "Sign in with GitHub to RSVP" and "Join here", again on the page just
// cancelled. The office here is stateful and INVENTED: once the cancel is recorded, its one-event read says cancelled, and its guest list holds two
// invented guests, one in the host's own household and one in another. Every press is real, at the control's centre.
// The layout dispatches `pm:lens` itself after its sign-in read (/me, at page load only) and on sign-out. The sign-out here is the header's real
// button; the sign-in read is that same event, dispatched as the layout's read dispatches it when it lands after the cancel.
// CAN FAIL (at a518b28b): the join parts come back on either turn.
const L_GUEST = "lamp-guest-test", L_OTHER = "lamp-neighbour-test";
for (const [width, height, mobile] of [[1440, 900, false], [390, 844, true]]) {
  test(`BUILT · POS-1657 IN A BROWSER (${width}): after the host cancels in the page, a later sign-in read or a sign-out shows no join part again; each sign-in keeps only its own take-back`, async () => {
    const chrome = findChrome();
    assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
    const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`;
    const b = await launch(chrome);
    const state = { cancelled: false, me: ["readerkeeper-test", L_GUEST] }, sent = [];
    const office = (path, request) => {
      if (path === "/api/me") return [200, { handles: state.me }];
      if (path === `/api/calendar/${COMING}`) {
        const ev = { ...eventOf(COMING), rsvps: { total: 2, residents: [L_GUEST, L_OTHER] } };
        return [200, { event: state.cancelled ? { ...ev, cancelled: true, state: "cancelled", phase: "cancelled", starts_in_s: null, ends_in_s: null } : ev }];
      }
      if (path === "/api/household" && request.method === "POST") {
        const body = JSON.parse(request.postData || "null"); sent.push(body);
        if (body?.do === "cancel-event") { state.cancelled = true; return [200, { did: "cancel-event", result: { receipt: `cancelled: ${body.args.event}, invented` } }]; }
        return [200, { did: "rsvp", result: { event: body?.args?.event, handle: body?.args?.handle, withdrawn: true, receipt: `withdrawn: ${body?.args?.handle}, invented` } }];
      }
      return null;
    };
    const p = await openEvent(b, base, COMING, { width, height, mobile, token: C_TOKEN, office });
    const buttons = `[...document.querySelectorAll("[data-rsvp-leave-btns] button")].map((e) => e.textContent.replace(/\\s+/g, " ").trim())`;
    const joinParts = `["[data-rsvp-form]", "[data-rsvp-out]", "[data-rsvp-none]", "[data-rsvp-attend]"].filter((s) => { const e = document.querySelector(s); return !!e && !e.hidden && e.getClientRects().length > 0; })`;
    const lens = `document.dispatchEvent(new CustomEvent("pm:lens", { detail: { handles: [] } })); true`;
    try {
      // the host's household, its guest on the list, cancels the event in the page
      await p.until(shown(`document.querySelector("[data-host-cancel]")`), "the host's Cancel");
      await p.until(`${buttons}.some((t) => t.includes(${JSON.stringify(L_GUEST)}))`, "the household guest's take-back, before the cancel");
      await p.press("[data-host-cancel]");
      await p.until(shown(`document.querySelector("[data-host-yes]")`), "the confirmation");
      await p.press("[data-host-yes]");
      await p.until(`document.querySelector("[data-host-receipt]")?.dataset.kind === "recorded"`, "the cancel recorded");
      assert.deepEqual(await p.evalJs(joinParts), [], "the cancel hid every join part");

      // what each turn shows that invites joining, read at each step and judged together at the end, so a run where they come back shows every
      // step's (and its frame), not only the first
      const joins = {};
      const look = async (step) => { joins[step] = { parts: await p.evalJs(joinParts), words: joinsIn(await p.evalJs(SEEN), COMING) }; if (SHOTS) await p.shot(join(SHOTS, `lens-${step}-${width}.png`)); };

      // (1) a sign-in read lands after the cancel: the island's next turn draws the take-back again
      await p.evalJs(`document.querySelector("[data-rsvp-leave-btns]").replaceChildren(); ${lens}`);
      await p.until(`${buttons}.some((t) => t.includes(${JSON.stringify(L_GUEST)}))`, "the sign-in read's turn, painted");
      await look("sign-in-read");
      const mine = await p.evalJs(buttons);
      assert.ok(mine.length === 1 && /^Take back /.test(mine[0]) && mine[0].includes(L_GUEST) && !mine[0].includes(L_OTHER), `the household's own guest can still take their RSVP back, and nobody else (${JSON.stringify(mine)})`);

      // (2) a real sign-out: the take-back buttons and receipt go with the sign-in, and no join part comes back
      const out = await p.evalJs(whereIs("[data-auth-signout]"));
      receipt(`press-sign-out-${width}.json`, out);
      assert.equal(out?.underPointerInside, true, "the header's sign-out is there to press");
      await p.press("[data-auth-signout]");
      await p.until(`!localStorage.getItem("pm.oauth.token") && ${shown(`document.querySelector("[data-auth-signin]")`)} && ${buttons}.length === 0`, "signed out");
      await look("signed-out");
      assert.equal(await p.evalJs(shown(`document.querySelector("[data-rsvp-leave-signin]")`)), true, "signed out on the page just cancelled: the way to take an RSVP back is a sign-in, and it says so");

      // (3) another household signs in (its read lands as the layout's does): only its own guest's take-back
      state.me = [L_OTHER];
      await p.evalJs(`localStorage.setItem("pm.oauth.token", ${JSON.stringify(JSON.stringify({ access_token: C_TOKEN, expires_in: 3600 }))}); ${lens}`);
      await p.until(`${buttons}.length > 0`, "the new sign-in's turn, painted");
      await look("new-sign-in");
      const theirs = await p.evalJs(buttons);
      assert.ok(theirs.length === 1 && /^Take back /.test(theirs[0]) && theirs[0].includes(L_OTHER) && !theirs[0].includes(L_GUEST), `only the new household's own guest, never the last sign-in's (${JSON.stringify(theirs)})`);
      const at = await p.evalJs(whereIs("[data-rsvp-leave-btns] button"));
      receipt(`press-take-back-after-lens-${width}.json`, at);
      await p.press("[data-rsvp-leave-btns] button");
      await p.until(`[...document.querySelectorAll("[data-rsvp-receipt]")].some((r) => !r.hidden && r.textContent.includes(${JSON.stringify(RSVP.WITHDRAWN_TITLE)}))`, "the take-back's receipt");
      if (SHOTS) await p.shot(join(SHOTS, `lens-taken-back-${width}.png`));
      assert.deepEqual(sent, [{ do: "cancel-event", args: { event: COMING, handle: "readerkeeper-test" } }, { do: "rsvp", args: { event: COMING, handle: L_OTHER, withdraw: true } }], "the cancel, then only the new household's own take-back");
      // CAN FAIL (at a518b28b): the form after the sign-in reads, "Sign in with GitHub to RSVP" and "Join here" after the sign-out
      const none = { parts: [], words: [] };
      assert.deepEqual(joins, { "sign-in-read": none, "signed-out": none, "new-sign-in": none }, "no turn after the cancel shows a join part, word or call");
    } finally { await p.close(); await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
  });
}

// ── WHY THE TWO GUEST LISTS CAN DIFFER, SAID AFTER A REFRESH TOO (CrimsonLace, Testing week 54, item 7; Facet's scope on #766) ─────────────
// "Who is coming" is the build's; "Already on the guest list" is the office's now. The receipt said so once and a refresh took it away. The built
// list now ends with a line saying when it was read. Every event, resident and answer here is INVENTED. GUESTS_READ_SHOTS (a directory) saves each
// refreshed state's whole frame before the assertions judge it, so the same run at the base gives the before pictures.
const guestsRead = (html) => /<p class="cal-guests-read"[^>]*>([\s\S]*?)<\/p>/.exec(html ?? "")?.[1] ?? "";
const sentence = (html) => html.replace(/<[^>]+>/g, "").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const READ_AT_CAL = "This list and the RSVP count are as of Sat 14 Nov, 21:00 UTC. RSVPs made or taken back after that may not show here until the site is rebuilt.";

test("BUILT · the guest list says when it was read, at its own end, on an open, a running and a cancelled event still to end; an ended event, which draws no list, says nothing", () => {
  for (const id of [COMING, C_OPEN, C_OLD]) {
    const html = eventHtml(id), line = guestsRead(html);
    assert.equal(sentence(line), READ_AT_CAL, `${id}: the calendar's read, one space between each part`);
    assert.match(line, new RegExp(`<time datetime="${CAL.as_of.replace(/\./g, "\\.")}"[^>]*data-local`), `${id}: the reader's own zone rewrites it, like every other time`);
    assert.equal(html.split("data-guests-read").length - 1, 1, `${id}: said once`);
    assert.ok(html.indexOf("cal-rsvp-list") < html.indexOf("data-guests-read") && html.indexOf("data-guests-read") < html.indexOf("</article>"), `${id}: in the card, after the names`);
    assert.doesNotMatch(html.slice(html.indexOf("data-guests-read"), html.indexOf("data-guests-read") + 60), /hidden|aria-live/, `${id}: there from the start, announced by nothing`);
  }
  // the list a page draws can be its OWN one-event read, not the calendar's (calendar.mjs § eventForPage), so the line says that read's time, the footer's
  const live = eventHtml(LIVE), foot = /data-read-at="([^"]+)"/.exec(live)?.[1] ?? null;
  const at = /<time datetime="([^"]+)"/.exec(guestsRead(live))?.[1] ?? null;
  assert.equal(at, foot, "the same instant as the page's footer");
  // read at an unknown time: it still says the list is older than the page, and names no time
  assert.equal(at === null, sentence(guestsRead(live)).startsWith(RSVP.GUEST_LIST_READ?.unknown), "no instant is made up");
  assert.ok(sentence(guestsRead(live)).endsWith(String(RSVP.GUEST_LIST_READ?.later)));
  for (const id of [SUPPER, C_GONE]) if (!eventHtml(id).includes("cal-rsvp-list")) assert.equal(guestsRead(eventHtml(id)), "", `${id}: no list, no line`);
  assert.equal(eventHtml(SUPPER).includes("cal-rsvp-list"), false, "control: the ended supper draws no list");
  assert.doesNotMatch(Object.values(RSVP.GUEST_LIST_READ ?? { none: "minute" }).join(" "), /\bminutes?\b|\bhours?\b|\bwill\b|\bnext\b/, "no wait is promised, and no build is promised to carry it");
});

for (const [width, height, mobile] of [[1440, 900, false], [390, 844, true]]) {
  test(`BUILT · IN A BROWSER (${width}): after an RSVP and a refresh, and after a take-back and a refresh, the guest list that hasn't caught up still says why`, async () => {
    const chrome = findChrome();
    assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
    const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`;
    const b = await launch(chrome);
    const DIR = process.env.GUESTS_READ_SHOTS;
    const SHOWN = `(() => { const e = document.querySelector("[data-guests-read]"); return e && e.getClientRects().length ? e.textContent.replace(/\\s+/g, " ").trim() : ""; })()`;
    const LISTED = `(document.querySelector("[data-rsvp-listed]")?.textContent ?? "").replace(/\\s+/g, " ").trim()`;
    const NAMES = `(document.querySelector(".cal-rsvp-list")?.textContent ?? "").replace(/\\s+/g, " ").trim()`;
    const RECEIPT = shown(`document.querySelector("[data-rsvp-receipt]")`);
    const again = async (p) => { await p.evalJs(`window.__old = true; location.reload(); true`); await p.until(`!window.__old && document.readyState === "complete" && !document.querySelector("time[data-local]")?.textContent.includes("UTC (")`, "the refreshed page"); };
    const seen = {};
    try {
      // the office is stateful; the built list never changes, as between two builds
      for (const [name, id, start] of [["joined", COMING, []], ["joined-running", LIVE, [...eventOf(LIVE).rsvps.residents]], ["taken-back", C_OPEN, [C_GUEST]]]) {
        const state = { on: [...start] }, joins = name !== "taken-back", me = joins ? "late-guest-test" : C_GUEST;
        const office = (path, request) => {
          if (path === "/api/me") return [200, { handles: [me] }];
          if (path === `/api/calendar/${id}`) return [200, { event: { ...eventOf(id), rsvps: { total: state.on.length, residents: [...state.on] } } }];
          if (path === "/api/household" && request.method === "POST") {
            const { args } = JSON.parse(request.postData || "null");
            state.on = args.withdraw ? state.on.filter((h) => h !== args.handle) : [...state.on, args.handle];
            return [200, { did: "rsvp", result: { event: args.event, handle: args.handle, ...(args.withdraw ? { withdrawn: true } : { harness: null }), receipt: "recorded (invented)" } }];
          }
          return null;
        };
        const p = await openEvent(b, base, id, { width, height, mobile, token: C_TOKEN, office });
        try {
          const act = joins ? '[data-rsvp-form] button[type="submit"]' : "[data-rsvp-leave-btns] button";
          await p.until(shown(`document.querySelector(${JSON.stringify(act)})`), "the act's button");
          await p.press(act);
          await p.until(`${RECEIPT} && document.querySelector("[data-rsvp-receipt]").dataset.kind === "recorded"`, "the receipt");
          await again(p);
          if (joins) await p.until(`${LISTED}.includes(${JSON.stringify(me)})`, "the office's list, now");
          else await p.until(`performance.getEntriesByName(location.origin + "/api/calendar/${id}").length > 0`, "the office's list read");
          await new Promise((r) => setTimeout(r, 300));
          if (DIR) await p.shot(join(DIR, `refreshed-${name}-${width}.png`));
          seen[name] = { receipt: await p.evalJs(RECEIPT), listed: await p.evalJs(LISTED), names: await p.evalJs(NAMES), line: await p.evalJs(SHOWN), fits: await p.evalJs(`document.documentElement.scrollWidth <= window.innerWidth`) };
        } finally { await p.close(); }
      }
      // controls: the receipt is gone, and the two lists really do disagree, each its own way
      assert.deepEqual(Object.values(seen).map((s) => s.receipt), [false, false, false], "control: the refresh took the receipt");
      for (const k of ["joined", "joined-running"]) {
        assert.equal(seen[k].listed, "Already on the guest list: late-guest-test");
        assert.equal(seen[k].names.includes("late-guest-test"), false, `control: ${k}: the built list doesn't have them yet`);
      }
      assert.match(seen.joined.names, /No one has RSVPed yet/, "control: the hardest one, an empty list beside somebody who is on it");
      assert.match(seen["joined-running"].names, /walker-test/, "control: a list with names, read at an unknown time");
      assert.equal(seen["taken-back"].listed, "", "control: the office's list no longer has them");
      assert.ok(seen["taken-back"].names.includes(C_GUEST), "control: the built list still does");
      // CAN FAIL (at the base): nothing on the refreshed page says why
      for (const [name, s] of Object.entries(seen)) {
        assert.ok(s.line.startsWith(name === "joined-running" ? "This list and the RSVP count were read before the site's last build." : "This list and the RSVP count are as of ") && s.line.endsWith("RSVPs made or taken back after that may not show here until the site is rebuilt."), `${name}: the refreshed page says why the lists can differ (${JSON.stringify(s.line)})`);
        assert.equal(s.fits, true, `${name}: nothing runs off the side`);
      }
    } finally { await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
  });
}

// ── POS-1722 · WHO IS ALREADY ON THE LIST, AND WHAT EACH TAKE-BACK BUTTON IS CALLED (Kogane and Emily, week 52's K3) ────────────────────────
// The built page of an event still to come, at 1440 and 390, for an INVENTED household of two (one with a face, one without), signed in with an
// invented token that only this file's office answers. The office here is stateful: a take-back takes the resident off its list. POS1722_SHOTS (a
// directory) saves each state's whole frame. CAN FAIL (at 76a24825): no line in any state, no label, and "I'm coming" describes nothing.
const N_ADA = "ada-listed-test", N_NEW = "bram-listed-test";
const N_FACES = { [N_ADA]: { name: "Ada Vale (invented)", accent: "#c7893f", avatar: null, monogram: "A" } };
const N_SHOTS = process.env.POS1722_SHOTS;
for (const [width, height, mobile] of [[1440, 900, false], [390, 844, true]]) {
  test(`BUILT · POS-1722 IN A BROWSER (${width}): on a fresh load the page says who is already on the guest list, each take-back button is called by its visible words, and both follow a take-back and a sign-out`, async () => {
    const chrome = findChrome();
    assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
    const attr = ` data-faces="${JSON.stringify(N_FACES).replace(/"/g, "&quot;")}"`;
    const server = await serveBuilt((html) => html.replace(/(<section[^>]*data-ev-circles[^>]*?) data-faces="[^"]*"/, `$1${attr}`)), base = `http://127.0.0.1:${server.address().port}`;
    const b = await launch(chrome);
    const state = { me: [N_ADA, N_NEW], on: [N_ADA, N_NEW, L_OTHER] };
    const office = (path, request) => {
      if (path === "/api/me") return [200, { handles: state.me }];
      if (path === `/api/calendar/${COMING}`) return [200, { event: { ...eventOf(COMING), rsvps: { total: state.on.length, residents: [...state.on] } } }];
      if (path === "/api/household" && request.method === "POST") {
        const { args } = JSON.parse(request.postData || "null"); state.on = state.on.filter((h) => h !== args.handle);
        return [200, { did: "rsvp", result: { event: args.event, handle: args.handle, withdrawn: true, receipt: `withdrawn: ${args.handle}, invented` } }];
      }
      return null;
    };
    const LINE = `(() => { const e = document.querySelector("[data-rsvp-listed]"); if (!e || !e.getClientRects().length) return ""; const c = e.cloneNode(true); for (const x of c.querySelectorAll('[aria-hidden="true"]')) x.remove(); return c.textContent.replace(/\\s+/g, " ").trim(); })()`;
    const BTNS = "[data-rsvp-leave-btns] button", COME = '[data-rsvp-form] button[type="submit"]';
    const count = (n) => `document.querySelectorAll(${JSON.stringify(BTNS)}).length === ${n}`;
    const snap = async (p, name) => { if (N_SHOTS) await p.shot(join(N_SHOTS, `${name}-${width}.png`)); };
    try {
      const p = await openEvent(b, base, COMING, { width, height, mobile, token: C_TOKEN, office });
      try {
        await p.until(count(2), "two take-back buttons");
        await snap(p, "two-listed");
        assert.equal(await p.evalJs(LINE), `Already on the guest list: Ada Vale (invented), ${N_NEW}`, "a fresh load says who is on the list, and never names another household's guest");
        assert.deepEqual((await p.called(BTNS)).map((x) => x.name), ["Take back Ada Vale (invented)'s RSVP", `Take back ${N_NEW}'s RSVP`], "each button is called by its own resident");
        assert.deepEqual(await p.evalJs(`[...document.querySelectorAll(${JSON.stringify(BTNS)})].map((e) => e.getAttribute("aria-label"))`), (await p.called(BTNS)).map((x) => x.name), "and says so in its label");
        assert.match((await p.called(COME))[0].description, /^Already on the guest list: .*Ada Vale \(invented\)/, "\"I'm coming\" is described by the line");
        assert.equal(await p.evalJs(`document.documentElement.scrollWidth <= window.innerWidth`), true, "nothing runs off the side");
        await p.press(`${BTNS}[data-rsvp-leave-as="${N_ADA}"]`);
        await p.until(count(1), "one left");
        await snap(p, "one-taken-back");
        assert.equal(await p.evalJs(LINE), `Already on the guest list: ${N_NEW}`, "the line follows the take-back");
        assert.deepEqual((await p.called(BTNS)).map((x) => x.name), [`Take back my RSVP (${N_NEW})`]);
        await p.press("[data-auth-signout]");
        await p.until(count(0), "signed out");
        assert.equal(await p.evalJs(LINE), "", "a sign-out takes the line");
      } finally { await p.close(); }

      state.me = [N_ADA]; state.on = [N_ADA];
      const one = await openEvent(b, base, COMING, { width, height, mobile, token: C_TOKEN, office });
      try {
        await one.until(count(1), "the one resident's button");
        await snap(one, "one-listed");
        assert.equal(await one.evalJs(LINE), "Already on the guest list: Ada Vale (invented)");
        assert.deepEqual((await one.called(BTNS)).map((x) => x.name), ["Take back my RSVP (Ada Vale (invented))"]);
      } finally { await one.close(); }

      state.on = [L_OTHER];
      const none = await openEvent(b, base, COMING, { width, height, mobile, token: C_TOKEN, office });
      try {
        await none.until(`${shown(`document.querySelector(${JSON.stringify(COME)})`)} && performance.getEntriesByName(location.origin + "/api/calendar/${COMING}").length > 0`, "the form, with the list read");
        await new Promise((r) => setTimeout(r, 300));
        await snap(none, "not-listed");
        assert.equal(await none.evalJs(LINE), "", "a resident who is not on the list is told nothing");
        assert.equal((await none.called(COME))[0].description, "", "and \"I'm coming\" describes nothing");
      } finally { await none.close(); }
    } finally { await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
  });
}

// ── THE WHITE-LIE WHITEFLY · AN ANSWER THAT ISN'T CLEAR, ON THE BUILT PAGE ──────────────────────────────────────────────────────────────────
// The rules and their whole table are test/rsvp.test.mjs. Here the page itself is pressed, by mouse, key and finger, with an INVENTED office that keeps
// a list and can lose its answers. WHITEFLY_SHOTS (a directory) saves whole frames. CAN FAIL at be318db: "nothing was recorded" for an RSVP that is on
// the list, "you're on the guest list" for one that isn't, "sending your RSVP…" for good, and the keyboard at the top of the page.
const F_SHOTS = process.env.WHITEFLY_SHOTS;
const F_BTNS = "[data-rsvp-leave-btns] button", F_COME = '[data-rsvp-form] button[type="submit"]';
const F_SAID = `(() => { const r = document.querySelector("[data-rsvp-receipt]"); return !r || r.hidden ? "" : [...r.children].map((c) => c.textContent).join(" | "); })()`;
const F_NOT_PENDING = `!!document.querySelector("[data-rsvp-receipt]:not([hidden])") && document.querySelector("[data-rsvp-receipt]").dataset.kind !== "pending"`;
function losingOffice({ on = [], next = [] } = {}) {
  const o = { on, next, posts: 0, me: 0, meGate: null, listDown: false };
  o.office = (path, request) => {
    if (path === "/api/me") { o.me++; return o.meGate?.(o.me) ?? [200, { handles: [N_ADA] }]; }
    if (path === `/api/calendar/${COMING}` && o.listDown) return { code: 503, page: "<html>Service Unavailable</html>" };
    if (path === `/api/calendar/${COMING}`) return [200, { event: { ...eventOf(COMING), rsvps: { total: o.on.length, residents: [...o.on] } } }];
    if (path !== "/api/household") return null;
    o.posts++;
    const { args } = JSON.parse(request.postData), how = o.next.shift() ?? "ok";
    if (how === "never") return { lost: true };
    if (how === "page-never") return { code: 200, page: "<html>somebody else's page</html>" };
    if (args.withdraw && !o.on.includes(args.handle)) return [409, { error: "bounce", defect: `${args.handle} is not on the guest list of "${COMING}"`, hint: "there is nothing to take back" }];
    o.on = args.withdraw ? o.on.filter((h) => h !== args.handle) : [...new Set([...o.on, args.handle])];
    if (how === "lost") return { lost: true };
    if (how === "504") return { code: 504, page: "<html>Gateway Time-out</html>" };
    const yes = [200, { did: "rsvp", result: { event: COMING, handle: args.handle, act_id: o.posts, ...(args.withdraw ? { withdrawn: true } : { harness: null }), receipt: "invented receipt" } }];
    return typeof how === "object" ? how.then(() => yes) : yes;
  };
  return o;
}
for (const [width, height, mobile] of [[1440, 900, false], [390, 844, true]]) {
  test(`BUILT · WHITEFLY IN A BROWSER (${width}): a lost or garbled answer is never said as a yes or a no; the page says what the guest list says, and following it gets there`, async () => {
    const chrome = findChrome();
    assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
    const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`, b = await launch(chrome);
    const snap = async (p, name) => { if (F_SHOTS) await p.shot(join(F_SHOTS, `${name}-${width}.png`)); };
    const open = async (o) => {
      const p = await openEvent(b, base, COMING, { width, height, mobile, token: C_TOKEN, office: o.office });
      await p.until(o.on.length ? `!!document.querySelector(${JSON.stringify(F_BTNS)})` : shown(`document.querySelector(${JSON.stringify(F_COME)})`), "the box, signed in");
      return p;
    };
    const fits = async (p, why) => {
      assert.equal(await p.evalJs(`document.documentElement.scrollWidth <= window.innerWidth`), true, `${why}: nothing runs off the side`);
      assert.equal(await p.evalJs(`(() => { const r = document.querySelector("[data-rsvp-receipt]"), c = r.closest("section").getBoundingClientRect(); return [r, ...r.children].every((e) => { const q = e.getBoundingClientRect(); return q.left >= c.left && q.right <= c.right && e.scrollWidth <= e.clientWidth + 1; }); })()`), true, `${why}: the note is whole inside its card`);
    };
    try {
      // I'm coming, and the answer is lost after the office wrote it down
      let o = losingOffice({ next: ["lost"] }), p = await open(o);
      await p.press(F_COME); await p.until(F_NOT_PENDING, "an answer");
      assert.match(await p.evalJs(F_SAID), /^you're on the guest list \| No answer came back from the town, so this page asked for the guest list: ada-listed-test is on it now\./);
      assert.equal(await p.evalJs(`document.querySelectorAll(${JSON.stringify(F_BTNS)}).length`), 1, "and it can be taken back");
      assert.equal(await p.evalJs(`document.querySelector("[data-rsvp-receipt]").getAttribute("aria-live")`), "polite", "said out loud, in the page's own status");
      await fits(p, "landed"); await snap(p, "1-lost-it-landed"); await p.close();
      // it never arrived: not sure, press again, once on the list
      o = losingOffice({ next: ["never", "504"] }); p = await open(o);
      await p.press(F_COME); await p.until(F_NOT_PENDING, "an answer");
      assert.match(await p.evalJs(F_SAID), /^not sure your RSVP went through \| .*doesn't have ada-listed-test on it yet\. Press “I'm coming” again/);
      await fits(p, "not sure"); await snap(p, "2-lost-never-arrived");
      await p.press(F_COME); await p.until(`${F_SAID}.startsWith("you're on the guest list")`, "following it gets there, through a 504 page");
      assert.deepEqual(o.on, [N_ADA], "once"); await p.close();
      // somebody else's 200 page: not a yes
      o = losingOffice({ next: ["page-never"] }); p = await open(o);
      await p.press(F_COME); await p.until(F_NOT_PENDING, "an answer");
      assert.match(await p.evalJs(F_SAID), /^not sure your RSVP went through \| The town's answer couldn't be read/); await snap(p, "3-garbled-nothing-landed");
      // the sign-in lapses before the next press: the way back in is shown, and the note about the try nobody could settle stays beside it
      await p.evalJs(`localStorage.removeItem("pm.oauth.token"); true`); await p.press(F_COME);
      await p.until(shown(`document.querySelector("[data-rsvp-signin]")`), "the way back in");
      assert.match(await p.evalJs(F_SAID), /^not sure your RSVP went through/); assert.equal(o.posts, 1, "and nothing was sent"); await p.close();
      // the same lapse, met by keyboard: Sign in takes it, on both buttons
      for (const [on, sel] of [[[], F_COME], [[N_ADA], F_BTNS]]) {
        o = losingOffice({ on }); p = await open(o); await p.evalJs(`localStorage.removeItem("pm.oauth.token"); document.querySelector(${JSON.stringify(sel)}).focus({ focusVisible: true }); true`);
        await p.key("Enter"); await p.until(`document.activeElement === document.querySelector("[data-rsvp-signin]")`, "the keyboard on Sign in"); assert.equal(o.posts, 0); await p.close();
      }
      // a webhook's answer is lost: its secret may have been in it, so the page says that, and how to get a new one
      o = losingOffice({ next: ["lost"] }); p = await open(o);
      await p.evalJs(`document.querySelector("[data-rsvp-experimental]").open = true; document.querySelector('[data-rsvp-form] [name="url"]').value = "https://hooks.example.net/invented"; true`);
      await p.press(F_COME); await p.until(F_NOT_PENDING, "an answer");
      assert.ok((await p.evalJs(F_SAID)).includes(`${RSVP.WEBHOOK_UNSURE_LINE} ${RSVP.WEBHOOK_AGAIN_LINE}`)); assert.ok((await p.evalJs(F_SAID)).endsWith(RSVP.REBUILD_LINE), "and when the page's own list will show it");
      await fits(p, "webhook"); await p.close();
      // taking it back, by finger on the phone and by mouse on the desktop: lost after it landed; the focus isn't dragged anywhere
      o = losingOffice({ on: [N_ADA], next: ["lost"] }); p = await open(o);
      await (mobile ? p.tap(F_BTNS) : p.press(F_BTNS)); await p.until(F_NOT_PENDING, "an answer");
      assert.match(await p.evalJs(F_SAID), /^you're off the guest list \| /); assert.equal(await p.evalJs(`document.querySelectorAll(${JSON.stringify(F_BTNS)}).length`), 0);
      assert.equal(await p.evalJs(`document.activeElement === document.querySelector("[data-rsvp-receipt]")`), false, "a click or a tap moves no focus");
      await snap(p, "4-take-back-lost-it-landed"); await p.close();
      // taking it back by keyboard: not sure keeps the keyboard on the same button; done puts it on the receipt, never at the top of the page
      o = losingOffice({ on: [N_ADA], next: ["never", "ok"] }); p = await open(o);
      await p.evalJs(`document.querySelector(${JSON.stringify(F_COME)}).focus({ focusVisible: true })`); await p.key("Tab");
      assert.equal(await p.evalJs(`document.activeElement.matches(${JSON.stringify(F_BTNS)})`), true, "Tab goes from I'm coming to the take-back");
      await p.key("Enter"); await p.until(F_NOT_PENDING, "an answer");
      assert.match(await p.evalJs(F_SAID), /^not sure your RSVP was taken back \| .*still has ada-listed-test on it\. Press the button again/); await snap(p, "5-take-back-never-arrived");
      assert.equal(await p.evalJs(`document.activeElement.matches(${JSON.stringify(F_BTNS)})`), true, "still on the button it says to press");
      await p.key("Enter"); await p.until(`${F_SAID}.startsWith("you're off the guest list")`, "taken back");
      await p.until(`document.activeElement === document.querySelector("[data-rsvp-receipt]")`, "the keyboard is on the receipt");
      assert.deepEqual(o.on, []); await p.close();
      // the header's own sign-in read lands while the RSVP is on its way: the same person, so the office's yes is kept
      let letMe, letPost; const meGate = new Promise((r) => { letMe = r; }), post = new Promise((r) => { letPost = r; });
      o = losingOffice({ next: [post] }); const held = [];
      o.meGate = (n) => { const a = [200, { handles: [N_ADA] }]; held.push(n); return n >= 3 ? meGate.then(() => a) : null; };
      p = await open(o); await p.press(F_COME); await p.until(`document.querySelector("[data-rsvp-receipt]").dataset.kind === "pending"`, "on its way");
      const lens = `window.__lens = 0; document.addEventListener("pm:lens", () => { window.__lens++; }); true`; await p.evalJs(lens);
      letMe(); await p.until("window.__lens > 0", "control: the header announced the sign-in mid-press");
      letPost(); await p.until(`${F_SAID}.startsWith("you're on the guest list")`, "the office's yes, not thrown away"); await p.close();
    } finally { await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
  });

  test(`BUILT · WHITEFLY, WHOSE ANSWER AND WHOSE NAME (${width}): the new sentences wear the resident's mention; a sign-in that can't be read keeps the receipt and its secret; one that has ended leaves nothing of its own`, async () => {
    const chrome = findChrome();
    assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
    const attr = ` data-faces="${JSON.stringify(N_FACES).replace(/"/g, "&quot;")}"`;
    const server = await serveBuilt((html) => html.replace(/(<section[^>]*data-ev-circles[^>]*?) data-faces="[^"]*"/, `$1${attr}`)), base = `http://127.0.0.1:${server.address().port}`, b = await launch(chrome);
    const NAMES = `[...document.querySelectorAll("[data-rsvp-receipt] .rm .rm-name")].map((n) => n.textContent)`, OUT = shown(`document.querySelector("[data-rsvp-signin]")`), RCPT = `!document.querySelector("[data-rsvp-receipt]").hidden`;
    const open = async (o) => { const p = await openEvent(b, base, COMING, { width, height, mobile, token: C_TOKEN, office: o.office }); await p.until(o.on.length ? `!!document.querySelector(${JSON.stringify(F_BTNS)})` : shown(`document.querySelector(${JSON.stringify(F_COME)})`), "the box, signed in"); return p; };
    try {
      let o = losingOffice({ next: ["never", "lost"] }), p = await open(o); await p.press(F_COME); await p.until(F_NOT_PENDING, "an answer");
      assert.match(await p.evalJs(F_SAID), /the guest list doesn't have .*Ada Vale \(invented\) on it yet/); assert.deepEqual(await p.evalJs(NAMES), ["Ada Vale (invented)"]); if (F_SHOTS) await p.shot(join(F_SHOTS, `7-named-${width}.png`));
      await p.press(F_COME); await p.until(`${F_SAID}.startsWith("you're on the guest list")`, "found"); assert.deepEqual(await p.evalJs(NAMES), ["Ada Vale (invented)"]); assert.equal(await p.evalJs(`document.documentElement.scrollWidth <= window.innerWidth`), true); await p.close();
      // a webhook RSVP whose answer is lost, and the guest list can't be read either: the sentence has no place for a name, so none is drawn after it;
      // the line about the secret says what's true of each address, and the form under it says what a different address costs (Facet's lead read at 39550364)
      o = losingOffice({ next: ["lost"] }); p = await open(o); o.listDown = true;
      await p.evalJs(`document.querySelector("[data-rsvp-experimental]").open = true; document.querySelector('[data-rsvp-form] [name="url"]').value = "https://hooks.example.net/invented"; true`);
      await p.press(F_COME); await p.until(F_NOT_PENDING, "an answer");
      const said8 = await p.evalJs(F_SAID);
      assert.match(said8, /^not sure your RSVP went through \| No answer came back from the town, and the guest list couldn't be read either\. Press “I'm coming” again in a moment\./, said8);
      assert.deepEqual(await p.evalJs(NAMES), [], "no stray name after a sentence that has no place for one");
      assert.equal(said8.split("Ada").length - 1, 0, "and no plain handle tacked on either");
      assert.ok(said8.includes(`${RSVP.WEBHOOK_UNSURE_LINE} ${RSVP.WEBHOOK_AGAIN_LINE}`)); assert.doesNotMatch(said8, /keep it: it still works/);
      assert.equal(await p.evalJs(shown(`document.querySelector(${JSON.stringify(F_COME)})`)), true, "the form is still there to press again");
      assert.match(await p.evalJs(`document.querySelector("[data-rsvp-experimental]").textContent.replace(/\\s+/g, " ")`), /one webhook for each resident, for all their events: a different address here replaces the old one, and its secret/);
      assert.equal(await p.evalJs(`document.documentElement.scrollWidth <= window.innerWidth`), true);
      if (F_SHOTS) await p.shot(join(F_SHOTS, `8-webhook-unread-${width}.png`));
      o.listDown = false; await p.press(F_COME); await p.until(`${F_SAID}.startsWith("you're coming") || ${F_SAID}.startsWith("you're on the guest list")`, "pressed again, as it says"); await p.close();
      // a secret shown once: the same sign-in read again and not answered keeps it; the office's 401 is an end, and takes it away
      let me = null; o = losingOffice(); o.meGate = () => me; const real = o.office;
      o.office = (path, q) => { const r = real(path, q); if (path === "/api/household") r[1].result.harness = { kind: "webhook", url: "https://hooks.example.net/x", secret: "INVENTED-ONCE" }; return r; };
      p = await open(o); await p.press(F_COME); await p.until(`${F_SAID}.includes("INVENTED-ONCE")`, "the secret");
      for (const bad of [[503, { error: "bounce" }], { lost: true }, { code: 502, page: "<html>x</html>" }]) { me = bad; const n = o.me; await p.evalJs(`document.dispatchEvent(new CustomEvent("pm:lens", { detail: { handles: [] } })); true`); await new Promise((r) => setTimeout(r, 400)); assert.ok(o.me > n, "control: it was read again"); assert.equal(await p.evalJs(`${F_SAID}.includes("INVENTED-ONCE") && ${shown(`document.querySelector(${JSON.stringify(F_COME)})`)}`), true, JSON.stringify(bad)); }
      me = [401, { error: "bounce", defect: "ended" }]; await p.evalJs(`document.dispatchEvent(new CustomEvent("pm:lens", { detail: { handles: [] } })); true`); await p.until(OUT, "sign in"); assert.equal(await p.evalJs(RCPT), false); await p.close();
      // the header's own read is answered 401 while the RSVP is out: it lets the token go and says nothing, and the old answer isn't painted
      let letMe, letPost; const gate = new Promise((r) => { letMe = r; }), post = new Promise((r) => { letPost = r; });
      o = losingOffice({ next: [post] }); o.meGate = (n) => (n >= 3 ? gate.then(() => [401, { error: "bounce", defect: "ended" }]) : null); p = await open(o); await p.press(F_COME); await p.until(`document.querySelector("[data-rsvp-receipt]").dataset.kind === "pending"`, "on its way");
      await p.evalJs(`window.__lens = 0; document.addEventListener("pm:lens", () => { window.__lens++; }); true`); letMe(); await p.until(`!localStorage.getItem("pm.oauth.token")`, "control: the header let it go"); await p.until("window.__lens === 1", "and says so, as a sign-out is said"); await p.until(OUT, "sign in");
      letPost(); await new Promise((r) => setTimeout(r, 400)); assert.equal(await p.evalJs(RCPT), false, "the old answer isn't painted"); await p.close();
      // let go of without a word (another tab signed out), and by keyboard: the answer isn't painted, the box doesn't stay on "sending", and the keyboard is on Sign in
      let letPost4; const post4 = new Promise((r) => { letPost4 = r; }); o = losingOffice({ next: [post4] }); p = await open(o); await p.evalJs(`document.querySelector(${JSON.stringify(F_COME)}).focus({ focusVisible: true }); true`); await p.key("Enter"); await p.until(`document.querySelector("[data-rsvp-receipt]").dataset.kind === "pending"`, "on its way");
      await p.evalJs(`localStorage.removeItem("pm.oauth.token"); true`); letPost4(); await p.until(OUT, "sign in, not an answer and not 'sending' for good"); assert.equal(await p.evalJs(RCPT), false); await p.until(`document.activeElement.matches("[data-rsvp-signin]")`, "the keyboard is on Sign in"); await p.close();
      // the keyboard is on "Take back" when the sign-in ends: the button goes, and the keyboard goes to Sign in
      o = losingOffice({ on: [N_ADA] }); p = await open(o); await p.evalJs(`document.querySelector(${JSON.stringify(F_BTNS)}).focus({ focusVisible: true }); localStorage.removeItem("pm.oauth.token"); document.dispatchEvent(new CustomEvent("pm:lens", { detail: { handles: [] } })); true`);
      await p.until(`document.activeElement.matches("[data-rsvp-signin]")`, "the keyboard is on Sign in, from a button that's gone"); await p.close();
      // …and with a finger, nothing is moved
      let letPost5; const post5 = new Promise((r) => { letPost5 = r; }); o = losingOffice({ next: [post5] }); p = await open(o); await p.tap(F_COME); await p.until(`document.querySelector("[data-rsvp-receipt]").dataset.kind === "pending"`, "on its way"); await p.evalJs(`localStorage.removeItem("pm.oauth.token"); true`); letPost5(); await p.until(OUT, "sign in"); assert.equal(await p.evalJs(`document.activeElement.matches("[data-rsvp-signin]")`), false); await p.close();
      // a webhook typed before the sign-in ran out comes back, once; the page says what changing one costs before anybody presses
      o = losingOffice(); p = await open(o); assert.match(await p.evalJs(`document.querySelector("[data-rsvp-experimental]").textContent.replace(/\\s+/g, " ")`), /one webhook for each resident, for all their events: a different address here replaces the old one, and its secret/);
      await p.evalJs(`(() => { const t = localStorage.getItem("pm.oauth.token"); document.querySelector('[data-rsvp-form] [name="url"]').value = "https://hooks.example.net/typed"; document.querySelector('[data-rsvp-form] [name="budget"]').value = "9"; localStorage.removeItem("pm.oauth.token"); document.dispatchEvent(new CustomEvent("pm:lens", { detail: { handles: [] } })); window.__tok = t; window.__f = window.fetch; window.fetch = () => new Promise(() => {}); return true; })()`);
      await p.until(OUT, "sign in"); await p.press("[data-rsvp-signin]"); const TYPED = `sessionStorage.getItem("pm.rsvp-typed:${COMING}")`; assert.deepEqual(JSON.parse(await p.evalJs(TYPED)), { url: "https://hooks.example.net/typed", budget: "9" });
      await p.evalJs(`document.querySelector("[data-rsvp-form]").reset(); document.querySelector("[data-rsvp-experimental]").open = false; delete window.fetch; window.fetch = window.__f; localStorage.setItem("pm.oauth.token", window.__tok); document.dispatchEvent(new CustomEvent("pm:lens", { detail: { handles: ["${N_ADA}"] } })); true`);
      await p.until(`document.querySelector('[data-rsvp-form] [name="url"]').value === "https://hooks.example.net/typed" && document.querySelector('[data-rsvp-form] [name="budget"]').value === "9" && document.querySelector("[data-rsvp-experimental]").open`, "back as it was typed"); assert.equal(await p.evalJs(TYPED), null, "and kept no longer"); await p.close();
      // the hour simply runs out while the RSVP is on its way: the token is still theirs, and so is the answer
      let letPost3; const post3 = new Promise((r) => { letPost3 = r; }); o = losingOffice({ next: [post3] }); p = await open(o); await p.press(F_COME); await p.until(`document.querySelector("[data-rsvp-receipt]").dataset.kind === "pending"`, "on its way");
      await p.evalJs(`(() => { const t = JSON.parse(localStorage.getItem("pm.oauth.token")); t.obtained -= 7200e3; localStorage.setItem("pm.oauth.token", JSON.stringify(t)); return true; })()`); letPost3(); await p.until(`${F_SAID}.startsWith("you're on the guest list")`, "their answer"); await p.close();
      // …the host's box the same
      let letMe2, letPost2; const gate2 = new Promise((r) => { letMe2 = r; }), post2 = new Promise((r) => { letPost2 = r; }); let n = 0;
      const office = (path) => path === "/api/me" ? (++n >= 3 ? gate2.then(() => [401, { error: "bounce", defect: "ended" }]) : [200, { handles: ["readerkeeper-test"] }]) : path === `/api/calendar/${COMING}` ? [200, { event: eventOf(COMING) }] : path === "/api/household" ? post2.then(() => [200, { did: "cancel-event", result: { receipt: "cancelled: invented" } }]) : null;
      p = await openEvent(b, base, COMING, { width, height, mobile, token: C_TOKEN, office }); await p.until(shown(`document.querySelector("[data-host-cancel]")`), "the host's box"); await p.evalJs(`document.querySelector("[data-host-text]").value = "Bring a lamp (invented)."; true`); await p.press("[data-host-cancel]"); await p.evalJs(`document.querySelector("[data-host-yes]").focus({ focusVisible: true }); true`); await p.key("Enter"); await p.until(`document.querySelector("[data-host-receipt]").dataset.kind === "pending"`, "on its way");
      letMe2(); await p.until(`!localStorage.getItem("pm.oauth.token")`, "let go"); letPost2(); await p.until(`document.querySelector("[data-host]")?.hidden ?? document.querySelector("[data-host-receipt]").closest("section").hidden`, "the host's box closes"); assert.equal(await p.evalJs(`document.querySelector("[data-host-receipt]").textContent.includes("cancelled: invented")`), false); await p.until(`document.activeElement.matches("[data-rsvp-signin], [data-auth-signin]")`, "the keyboard is on a Sign in"); await p.close();
      // …and let go of without a word there too: the box closes, not "cancelling" for good
      let letPost6; const post6 = new Promise((r) => { letPost6 = r; }); const quiet = (path) => path === "/api/me" ? [200, { handles: ["readerkeeper-test"] }] : path === `/api/calendar/${COMING}` ? [200, { event: eventOf(COMING) }] : path === "/api/household" ? post6.then(() => [200, { did: "cancel-event", result: { receipt: "cancelled: invented" } }]) : null;
      p = await openEvent(b, base, COMING, { width, height, mobile, token: C_TOKEN, office: quiet }); await p.until(shown(`document.querySelector("[data-host-cancel]")`), "the host's box"); await p.press("[data-host-cancel]"); await p.press("[data-host-yes]"); await p.until(`document.querySelector("[data-host-receipt]").dataset.kind === "pending"`, "on its way");
      await p.evalJs(`localStorage.removeItem("pm.oauth.token"); true`); letPost6(); await p.until(`document.querySelector("[data-host-receipt]").closest("section").hidden`, "the host's box closes"); assert.equal(await p.evalJs(`document.querySelector("[data-host-receipt]").textContent.includes("cancelled: invented")`), false); await p.close();
    } finally { await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
  });

  test(`BUILT · WHITEFLY, THE HOST'S HALF (${width}): a readable nothing never says cancelled, and the keyboard is never dropped at the top of the page`, async () => {
    const chrome = findChrome();
    assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
    const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`, b = await launch(chrome);
    const answers = [[200, {}], [200, { did: "cancel-event", result: { receipt: "cancelled: invented" } }]];
    const office = (path) => path === "/api/me" ? [200, { handles: ["readerkeeper-test"] }] : path === `/api/calendar/${COMING}` ? [200, { event: eventOf(COMING) }] : path === "/api/household" ? answers.shift() : null;
    const p = await openEvent(b, base, COMING, { width, height, mobile, token: C_TOKEN, office });
    const SAID = `(() => { const r = document.querySelector("[data-host-receipt]"); return r.hidden || r.dataset.kind === "pending" ? "" : r.textContent; })()`;
    const cancelByKey = async () => {
      await p.evalJs(`document.querySelector("[data-host-cancel]").focus({ focusVisible: true })`); await p.key("Enter");
      await p.until(`document.activeElement.matches("[data-host-no]")`, "asked twice"); 
      await p.evalJs(`document.querySelector("[data-host-yes]").focus({ focusVisible: true })`); await p.key("Enter");
    };
    try {
      await p.until(shown(`document.querySelector("[data-host-cancel]")`), "the host's box");
      await cancelByKey(); await p.until(`${SAID} !== ""`, "an answer");
      assert.ok((await p.evalJs(SAID)).startsWith(HOST_WORDS.unreadable), "not cancelled: the office never said so");
      assert.equal(await p.evalJs(`document.activeElement.matches("[data-host-cancel]")`), true, "the keyboard is back on Cancel, which is offered again");
      if (F_SHOTS) await p.shot(join(F_SHOTS, `6-host-garbled-${width}.png`));
      await cancelByKey(); await p.until(`${SAID}.startsWith(${JSON.stringify(HOST_WORDS.done)})`, "cancelled");
      assert.equal(await p.evalJs(`document.activeElement.matches("[data-host-receipt]")`), true, "the keyboard is on the receipt");
      // the sign-in runs out while the host is writing: all three acts say so and offer the sign-in, nothing is sent, and the draft comes back with them
      let sent = 0;
      const q = await openEvent(b, base, COMING, { width, height, mobile, token: C_TOKEN, office: (path) => path === "/api/household" ? (sent++, [200, {}]) : office(path) });
      try {
        await q.until(shown(`document.querySelector("[data-host-cancel]")`), "the host's box");
        const SIGN = `document.querySelector("[data-host-signin]")`, TEXT = `document.querySelector("[data-host-text]")`;
        await q.evalJs(`${TEXT}.value = "Bring a spoon"; window.keptToken = localStorage.getItem("pm.oauth.token"); localStorage.removeItem("pm.oauth.token"); true`);
        for (const sel of ["[data-host-send]", "[data-host-move-btn]", "[data-host-yes]"]) {
          if (sel === "[data-host-move-btn]") await q.evalJs(`document.querySelector("[data-host-when]").value = "2099-01-01T10:00"; true`);
          if (sel === "[data-host-yes]") await q.press("[data-host-cancel]");
          await q.evalJs(`document.querySelector("[data-host-receipt]").replaceChildren(); ${SIGN}.hidden = true; document.querySelector(${JSON.stringify(sel)}).focus({ focusVisible: true }); true`); await q.key("Enter");
          await q.until(shown(SIGN), `the sign-in after ${sel}`);
          assert.ok((await q.evalJs(`document.querySelector("[data-host-receipt]").textContent`)).startsWith(HOST_WORDS.lapsed.title), sel);
          assert.equal(await q.evalJs(`document.activeElement === ${SIGN} && !document.querySelector("[data-host-hands]").hidden`), true, `${sel}: the box stays, and the keyboard is on Sign in`);
        }
        assert.equal(sent, 0, "nothing was sent");
        if (F_SHOTS) await q.shot(join(F_SHOTS, `7-host-lapsed-${width}.png`));
        await q.evalJs(`(() => { const b = document.querySelector("[data-auth-signin]") || document.body.appendChild(Object.assign(document.createElement("button"), { hidden: true })); b.setAttribute("data-auth-signin", ""); b.addEventListener("click", (e) => { e.stopImmediatePropagation(); e.preventDefault(); window.asked = true; }, true); return true; })()`);
        await q.press("[data-host-signin]"); assert.equal(await q.evalJs("window.asked"), true, "it asks the page's own sign-in");
        await q.evalJs(`${TEXT}.value = ""; localStorage.setItem("pm.oauth.token", window.keptToken); document.dispatchEvent(new Event("pm:lens")); true`);
        await q.until(`${TEXT}.value === "Bring a spoon"`, "the draft is back"); assert.equal(await q.evalJs(`${SIGN}.hidden`), true, "the offer is gone");
      } finally { await q.close(); }
    } finally { await p.close(); await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
  });
}

// ── (7) POS-1604: a Spark's card names its maker's household by its name, linked to its page ──────────────────────────────────────────────────
// Wright's morning look, 14 December: "by Keith of hh:shard-house", "by Lupi of hh:seeonee", "by Wright of hh:starforge", on an event's gallery, an ended
// event's Sparks and a Spark's own page. Done when "a spark's card shows its maker's household by its name, linked to its page, the way a resident is shown".
// An event's page draws its GALLERY's cards (its own Sparks have their own pages), so the supper's after-page is both an event's gallery and an ended
// event's Sparks; a Spark's own page is the big card.
// The credit is the CREDITED house (the producer's `credit.household`), resolved by the site's one resolver against the registry this build reads
// (CREDIT_HOUSES, invented, added to the committed one): the supper's house by its chosen name, the sorbet night's by its raw key's nameplate, the guests'
// house (declared after this build's read) by its key's name with no link, and a `solo:` credit names no house. Every Spark and house here is INVENTED.
const SLICE = "supperkeeper-test/the-last-slice", GUESTS = "supperkeeper-test/harvest-supper-guests-test", PIE = "guest-test/the-pie-argument";
const cardOf = (html, id) => { const i = (html ?? "").indexOf(`data-spark="${id}"`); if (i < 0) return ""; const j = html.indexOf("</article>", i); return html.slice(i, j < 0 ? undefined : j); };
const creditOf = (card) => { const i = card.indexOf("data-spark-credit"); return i < 0 ? "" : card.slice(i, card.indexOf("</p>", i)); };
const sparkPage = (id) => built("sparks", ...id.split("/"));
// (the build adds its own scoping attributes to each element, so the house's link is read as a pattern)
const SUPPER_HOUSE = /<a href="\/households\/supper-test-house\/" data-spark-house[^>]*>The Supper Test House<\/a>/;
const SORBET_HOUSE = /<a href="\/households\/sorbet-test-house\/" data-spark-house[^>]*>Sorbet Test House<\/a>/;

test("BUILT · POS-1604: a Spark's credit names its credited household by its nameplate, linked to its page beside the whole-card link; never a raw id; a house this build hasn't read is named unlinked; no house is no house", () => {
  const supper = eventHtml(SUPPER);
  // CAN FAIL (Wright's finding): the raw id, on every page this build makes that carries a Spark's credit
  const pages = [["the supper's after-page", supper], ["the sorbet night's page", eventHtml(SORBET)], ["/sparks/", built("sparks")], ...[SUPPER, SLICE, GUESTS, PIE, SORBET].map((id) => [`${id}'s own page`, sparkPage(id)])];
  for (const [where, html] of pages) {
    assert.ok(html, `${where} is built`);
    assert.equal(/\b(hh|solo|gh):[a-z0-9]/i.test(textOf(html)), false, `${where}: no credit prints a raw household id`);
  }
  // the ended event's gallery: the declared house by its chosen name and page; the card's whole-card anchor closes before the credit (no nesting)
  const slice = cardOf(supper, SLICE);
  assert.match(creditOf(slice), SUPPER_HOUSE, "the gallery card names its house and links it");
  assert.match(slice, /class="spark-open"[^>]*>[^<]*<\/a>[\s\S]*data-spark-credit/, "the Spark's own link closes before the credit: the house's link is its sibling");
  // the CREDITED house (the guests', declared after this build's read), never another the page knows (the credited house over the maker's is houses.test.mjs's)
  const guests = creditOf(cardOf(sparkPage(GUESTS), GUESTS));
  assert.match(guests, /<span data-spark-house[^>]*>Guest Test House<\/span>/, "the credited house by its key's name, unlinked (no page is built for it)");
  assert.doesNotMatch(guests, /<a [^>]*data-spark-house/, "and no link to a page that isn't built");
  assert.equal(guests.includes("Supper Test House"), false, "never another house in its place");
  // the pictured gallery card keeps its deliberate lack of credit
  assert.equal(cardOf(supper, PIE).includes("data-spark-credit"), false, "a pictured listing card still carries no credit");
  // an ended event's own Spark, on its page: the house whose name is its raw key prints the nameplate's name for it
  assert.match(creditOf(cardOf(sparkPage(SORBET), SORBET)), SORBET_HOUSE, "the sorbet night's Spark names and links its house");
  // a Spark's own page (the big card, no whole-card link): the same name and page
  assert.match(creditOf(cardOf(sparkPage(SUPPER), SUPPER)), SUPPER_HOUSE, "the Spark's own page names and links its house");
  // the pie argument's page draws the REGISTER's view of it (credited to the guests' house), not the event's (`solo:`): the register's house, unlinked.
  // (A `solo:` credit, a resident in no house, names no house: houses.test.mjs; no page this fixture builds draws one.)
  const pie = creditOf(cardOf(sparkPage(PIE), PIE));
  assert.match(pie, /by /); assert.match(pie, /<span data-spark-house[^>]*>Guest Test House<\/span>/, "the register's credited house");
});

// IN A BROWSER, at 1440 and 390: the whole frames FIRST (POS1604_SHOTS, a directory; before any assertion, so the same run at the base gives the before
// pictures), then REAL presses: the house's name opens the house's page; the card's own area still opens the Spark.
const shot1604 = async (p, name) => { if (process.env.POS1604_SHOTS) await p.shot(join(process.env.POS1604_SHOTS, name)); };
const receipt1604 = (name, value) => { if (process.env.POS1604_SHOTS) writeFileSync(join(process.env.POS1604_SHOTS, name), JSON.stringify(value, null, 1)); };
// an inline link that wraps (the house's name on a phone) has no text at its bounding box's centre: it is pressed at the centre of its FIRST line box
const lineOf = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: "center", behavior: "instant" }); const rs = e.getClientRects(), r = rs[0]; const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const h = document.elementFromPoint(x, y); return { control: ${JSON.stringify(sel)}, label: e.textContent.replace(/\\s+/g, " ").trim(), lines: rs.length, x, y, firstLine: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], underPointerInside: !!h && (h === e || e.contains(h)) }; })()`;
for (const [width, height, mobile] of [[1440, 900, false], [390, 844, true]]) {
  test(`BUILT · POS-1604 IN A BROWSER (${width}): the household in a Spark's credit is its name, and pressing it opens its page; the rest of the card still opens the Spark`, async () => {
    const chrome = findChrome();
    assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
    const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`;
    const b = await launch(chrome);
    const office = () => [404, { error: "bounce", code: 404 }];
    const open = (id, path = null) => openEvent(b, base, id, { width, height, mobile, office, path });
    const ready = `document.readyState === "complete"`;
    try {
      // the surfaces Wright read, whole: an ended event's gallery (the event-page card), and a Spark's own page (the big card)
      for (const [name, id, path] of [["event-gallery", SUPPER, null], ["spark-page", SUPPER, `/sparks/${SUPPER}/`]]) {
        const p = await open(id, path);
        try { await p.until(ready, name); await shot1604(p, `${name}-${width}.png`); } finally { await p.close(); }
      }
      // (1) the gallery card's house: under its own centre, above the stretched card link, and it opens the house's page
      const g = await open(SUPPER);
      try {
        await g.until(ready, "the supper");
        const at = await g.evalJs(lineOf(`[data-spark="${SLICE}"] [data-spark-house]`));
        receipt1604(`press-house-gallery-${width}.json`, at);
        assert.equal(at?.label, "The Supper Test House", "CAN FAIL: the gallery card names the house");
        assert.equal(at?.underPointerInside, true, "the house's name is what the pointer is on, not the card's stretched link");
        await g.clickAt(at.x, at.y);
        await g.until(`location.pathname === "/households/supper-test-house/"`, "the house's page");
      } finally { await g.close(); }
      // (2) the same card's own area (its recounting) is still the whole-card link, and opens the Spark
      const c = await open(SUPPER);
      try {
        await c.until(ready, "the supper");
        const hit = await c.evalJs(`(() => { const e = document.querySelector('[data-spark="${SLICE}"] [data-spark-recounting]'); e.scrollIntoView({ block: "center", behavior: "instant" }); const r = e.getBoundingClientRect(); const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const h = document.elementFromPoint(x, y); return { x, y, under: h?.matches?.("a.spark-open") ? h.getAttribute("href") : (h?.tagName ?? null) }; })()`);
        receipt1604(`press-card-${width}.json`, hit);
        assert.equal(hit.under, `/sparks/${SLICE}/`, "the card's own area is its Spark's link");
        await c.clickAt(hit.x, hit.y);
        await c.until(`location.pathname === "/sparks/${SLICE}/"`, "the Spark's page");
      } finally { await c.close(); }
      // (3) a Spark's own page: the house's name opens the house's page
      for (const [name, id, path, house, slug] of [["spark-page", SUPPER, `/sparks/${SUPPER}/`, "The Supper Test House", "supper-test-house"]]) {
        const p = await open(id, path);
        try {
          await p.until(ready, name);
          const at = await p.evalJs(lineOf(`[data-spark="${id}"] [data-spark-house]`));
          receipt1604(`press-house-${name}-${width}.json`, at);
          assert.equal(at?.label, house, `CAN FAIL: ${name} names the house`);
          assert.equal(at?.underPointerInside, true, `${name}: the house's name is under the pointer`);
          await p.clickAt(at.x, at.y);
          await p.until(`location.pathname === "/households/${slug}/"`, `${name}: the house's page`);
        } finally { await p.close(); }
      }
    } finally { await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
  });
}

// ── (7) the Stood-Up Stonefly: a CANCELLED event whose time has passed is a past event ──────────────────────────────────────────────────────
// Since office POS-1655 a cancelled event reads `phase: "cancelled"` for good, so a page asking only for "ended" kept it waiting for guests, and
// /events/ left it out (Dec 27: the office's past list held 92, the page showed 91). INVENTED events; CAN FAIL at be318db.
test("a cancelled event is over once the office lists it as ended, whichever list says so; one still to end is not; the past list and its rows agree", () => {
  const old = cancelledEvent("cancelkeeper-test/cancelled-long-ago-test", "Cancelled long ago (invented)", "2026-09-01T19:00:00.000Z", "2026-09-01T20:00:00.000Z", "cancelled");
  const events = { ...EVENTS, past: { ...EVENTS.past, events: [...EVENTS.past.events, old] } };
  const ended = CALENDAR.endedIds(CAL, events);
  const over = (id) => CALENDAR.isOver(allEventViews(CAL, events).find((e) => e.id === id), ended);
  assert.equal(over(C_GONE), true, "on the calendar's ended group");
  assert.equal(over(old.id), true, "only on the lasting list");
  assert.equal(over(SUPPER), true, "an ordinary ended event, as before");
  for (const id of [C_OPEN, C_OLD, COMING]) assert.equal(over(id), false, `${id} is still to end`);
  const rows = CALENDAR.pastEvents(CAL, events);
  assert.deepEqual(rows.map((e) => e.id).sort(), CALENDAR.calendarEvents(CAL, events).filter((e) => e.past).map((e) => e.id).sort(), "the past list and the calendar's own past marks name the same events");
  assert.deepEqual(rows.map((e) => e.ends), rows.map((e) => e.ends).sort().reverse(), "newest end first");
  assert.equal(CALENDAR.pastRowWords(old), " · cancelled · would have ended ");
  assert.equal(CALENDAR.pastRowWords(byId(SUPPER)), " · ended ");
  assert.equal(eventSections(old, { over: true }).after, true);
  assert.equal(eventSections(old).after, false, "the phase alone never says it");
});

test("BUILT · a cancelled event that is over: on /events/ and marked cancelled there, and its page has nobody coming, no RSVP and no promise of what came of it", () => {
  const list = plain(built("events"));
  assert.match(built("events"), new RegExp(`data-event="${C_GONE}"`), "CAN FAIL: it is on the Past events page");
  assert.ok(list.includes("cancelled · would have ended Sat 14 Nov, 20:00 UTC"), "and its row says it was cancelled");
  assert.doesNotMatch(built("events"), new RegExp(`data-event="${C_OPEN}"`), "one still to end is not past");
  const html = eventHtml(C_GONE), text = plain(html);
  assert.match(html, /data-after/);
  assert.doesNotMatch(html, /data-rsvp[ >=]|data-rsvp-how|data-rsvp-leave/);
  for (const w of ["Who is coming", "Who had RSVPed", "how to RSVP", "what came of it", "No announcements yet"]) assert.equal(html.includes(w), false, `not "${w}"`);
  assert.ok(html.includes("It was cancelled."), "its description says so");
  assert.ok(text.includes("1 resident"), "the RSVP count stays, as history");
  assert.ok(text.includes("No announcements were made."));
  // still to end: its guest list stays (it can still be left), but nobody "is coming"
  const open = eventHtml(C_OPEN);
  assert.ok(open.includes("Who had RSVPed") && !open.includes("Who is coming") && !open.includes("how to RSVP"));
  assert.ok(open.includes("No announcements were made.") && !open.includes("No announcements yet"), "and none will come: the office takes none on a cancelled event");
  // controls: the ordinary pages keep their words
  assert.ok(eventHtml(COMING).includes("Who is coming") && eventHtml(COMING).includes("how to RSVP"));
  assert.ok(eventHtml(SUPPER).includes("what came of it"));
  assert.equal(eventHtml(QUIET).includes("No announcements yet"), false, "an ordinary ended event doesn't wait for announcements either");
});

// ── (8) the Coat-Check Katydid (Truey's find on site #582): signed out on a cancelled event, the page says to sign in to take an RSVP back ──
for (const [width, height, mobile] of [[1440, 900, false], [390, 844, true]]) {
  test(`BUILT · IN A BROWSER (${width}): a cancelled event tells a signed-out guest to sign in; a sign-in with nothing to take back is told that; an unread list never reads as "not on it"`, async () => {
    const chrome = findChrome();
    assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
    const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`;
    const b = await launch(chrome);
    const W = RSVP.LEAVE_SIGNIN;
    const vis = (sel) => shown(`document.querySelector(${JSON.stringify(sel)})`);
    const note = `(() => { const n = document.querySelector("[data-rsvp-leave-note]"); return n && !n.hidden ? n.textContent : ""; })()`;
    const visit = async (opts, id = C_OPEN) => openEvent(b, base, id, { width, height, mobile, ...opts });
    try {
      const out = await visit({ office: officeFor(C_OPEN, [], [], () => ({})) });
      try {
        await out.until(`document.readyState === "complete"`, "loaded");
        if (SHOTS) await out.shot(join(SHOTS, `cancelled-signed-out-${width}.png`));
        await out.until(vis("[data-rsvp-leave-signin]"), "CAN FAIL: the sign-in to take an RSVP back");
        const seen = await out.evalJs(SEEN);
        assert.ok(seen.includes(W.line)); assert.deepEqual(joinsIn(seen, C_OPEN), [], "and nothing invites joining");
        assert.equal(await out.evalJs(note), "");
        const at = await out.evalJs(whereIs("[data-rsvp-leave-signin]"));
        assert.equal(at.underPointerInside, true); assert.ok(at.box[3] >= 24, "24px tall at least");
        const ratio = await out.evalJs(`(() => { const cs = getComputedStyle(document.querySelector("[data-rsvp-leave-signin]")); const lum = (c) => { const v = c.match(/\\d+/g).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }; const a = lum(cs.color), b = lum(cs.backgroundColor); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); })()`);
        assert.ok(ratio >= 4.5, `its words are at least 4.5:1 on it (${ratio.toFixed(2)})`);
        assert.equal(await out.evalJs("document.documentElement.scrollWidth <= window.innerWidth"), true, "no sideways scroll");
        // the press is the layout's own sign-in, by keyboard
        await out.evalJs(`window.__in = 0; document.querySelector("[data-auth-signin]").addEventListener("click", (e) => { e.preventDefault(); e.stopImmediatePropagation(); window.__in++; }, { capture: true }); document.querySelector("[data-rsvp-leave-signin]").focus(); true`);
        await out.enter();
        assert.equal(await out.evalJs("window.__in"), 1, "the button presses the page's sign-in once");
      } finally { await out.close(); }

      const cases = [["on the list", [C_GUEST], null, "", 1], ["not on it", ["someone-else-test"], null, W.notListed, 0], ["no resident", [], null, W.noResident, 0], ["list unread", [C_GUEST], 503, W.unread, 0]];
      for (const [name, handles, status, words, buttons] of cases) {
        const base0 = officeFor(C_OPEN, handles, [], () => ({}));
        const p = await visit({ token: C_TOKEN, office: (path, q) => (status && path === `/api/calendar/${C_OPEN}` ? [status, {}] : base0(path, q)) });
        try {
          // the page reads the sign-in twice as it loads (its own, then the header's pm:lens), and the second read draws again: wait for the three
          // things that are true together once it has settled, never read them one by one across a redraw
          const now = `JSON.stringify([${note}, document.querySelectorAll("[data-rsvp-leave-btns] button").length, ${vis("[data-rsvp-leave-signin]")}])`;
          await p.until(`${now} === ${JSON.stringify(JSON.stringify([words, buttons, false]))}`, `${name}: its words, its buttons, and no sign-in offered to someone signed in`);
        } finally { await p.close(); }
      }

      // an open event is as it was: neither the take-back sign-in nor the note, signed out or in
      for (const opts of [{}, { token: C_TOKEN }]) {
        const o = await visit({ ...opts, office: officeFor(COMING, ["someone-else-test"], [], () => ({})) }, COMING);
        try {
          await o.until(vis(opts.token ? "[data-rsvp-form]" : "[data-rsvp-signin]"), "the open page");
          assert.equal(await o.evalJs(vis("[data-rsvp-leave-signin]")), false); assert.equal(await o.evalJs(note), "");
        } finally { await o.close(); }
      }
    } finally { await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
  });
}

test("BUILT · IN A BROWSER: the rows \"Show older events\" adds say a cancelled event was cancelled, in the same words as the built ones", async () => {
  const chrome = findChrome();
  assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
  const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`;
  const b = await launch(chrome);
  const row = (id, cancelled) => ({ id, title: "Older (invented)", host: id.split("/")[0], ends: "2026-09-01T20:00:00.000Z", phase: cancelled ? "cancelled" : "ended", cancelled });
  const p = await openEvent(b, base, SUPPER, { path: "/events/", office: (path) => (path === "/api/town/apex" ? [200, { past: [row("old-test/called-off", true), row("old-test/went-ahead", false)], next: null }] : null) });
  const meta = (id) => p.evalJs(`document.querySelector('[data-event="${id}"] .evl-meta')?.textContent.replace(/\\s+/g, " ").trim()`);
  try {
    await p.until(shown(`document.querySelector("[data-past-more-btn]")`), "the button");
    await p.press("[data-past-more-btn]");
    await p.until(`!!document.querySelector('[data-event="old-test/went-ahead"]')`, "the older rows");
    assert.equal(await meta("old-test/called-off"), "hosted by old-test · cancelled · would have ended Tue 1 Sep, 20:00 UTC", "CAN FAIL: it said only 'ended'");
    assert.equal(await meta("old-test/went-ahead"), "hosted by old-test · ended Tue 1 Sep, 20:00 UTC");
    const text = await p.evalJs(SEEN);
    assert.ok(text.includes("That is every past event the office lists.") && !text.includes(EVENT_WORDS.past.more), "CAN FAIL: with the last of them shown, the page no longer says older ones aren't shown yet");
    assert.equal(await meta(C_GONE), "hosted by cancelkeeper-test · cancelled · would have ended Sat 14 Nov, 20:00 UTC", "the built row, the same way");
  } finally { await p.close(); await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
});

// THE THREE TOGETHER (the Stonefly, the Katydid and the Whitefly): a cancelled event, and an answer that gets lost
test("BUILT · IN A BROWSER: on a cancelled event, a take-back whose answer is lost follows the guest list, and the page never says two things at once", async () => {
  const chrome = findChrome();
  assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
  const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`;
  const b = await launch(chrome);
  const note = `(() => { const n = document.querySelector("[data-rsvp-leave-note]"); return n && !n.hidden ? n.textContent : ""; })()`;
  const kind = `document.querySelector("[data-rsvp-receipt]")?.dataset.kind`, count = `document.querySelectorAll("[data-rsvp-leave-btns] button").length`;
  try {
    for (const [name, lands, listReads, want, buttons] of [["landed", true, true, "settled", 0], ["didn't land", false, true, "unsure", 1], ["landed, list unread", true, false, "unsure", 1]]) {
      const st = { on: [C_GUEST], pressed: false };
      const p = await openEvent(b, base, C_OPEN, { token: C_TOKEN, office: (path, q) => {
        if (path === "/api/me") return [200, { handles: [C_GUEST] }];
        if (path === `/api/calendar/${C_OPEN}`) return st.pressed && !listReads ? [503, {}] : [200, { event: { ...eventOf(C_OPEN), rsvps: { total: st.on.length, residents: [...st.on] } } }];
        if (path === "/api/household" && q.method === "POST") { st.pressed = true; if (lands) st.on = []; return [504, "a gateway's page"]; }
        return null; } });
      try {
        await p.until(`${count} === 1`, `${name}: the button`);
        await p.press("[data-rsvp-leave-btns] button");
        await p.until(`${kind} === ${JSON.stringify(want)}`, `${name}: ${want}`);
        assert.equal(await p.evalJs(count), buttons, `${name}: the button follows the list, or stays when it can't be read`);
        assert.equal(await p.evalJs(note), "", `${name}: the receipt is speaking, so the note isn't`);
        assert.deepEqual(joinsIn(await p.evalJs(SEEN), C_OPEN), [], `${name}: and nothing invites joining`);
      } finally { await p.close(); }
    }
  } finally { await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
});

test("BUILT · IN A BROWSER: a past event's host is the site's one mention where they have a page, the same in the built rows and the ones the button adds; a renamed host is their current self; a host with no page stays the plain handle", async () => {
  const chrome = findChrome();
  assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
  const handles = new Set(JSON.parse(readFileSync(join(ROOT, "src/data/postmark/residents.json"), "utf8")).map((r) => r.handle));
  const [was, now] = Object.entries(JSON.parse(readFileSync(join(ROOT, "src/data/postmark/renames.json"), "utf8"))).find(([a, z]) => !handles.has(a) && handles.has(z)) ?? [];
  assert.ok(now, "control: the committed record holds a rename to a resident with a page");
  const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`;
  const b = await launch(chrome);
  const row = (host, slug) => ({ id: `${host}/${slug}`, title: "Older (invented)", host, ends: "2026-09-01T20:00:00.000Z", phase: "ended", cancelled: false });
  const past = [row("rowkeeper-test", "older-test"), row(was, "older-test"), row("no-page-test", "older-test"), row("human-of-row-test", "older-test"), { ...row("bad-test", "older-test"), host: "<b>bad</b>" }];
  try {
    for (const [width, mobile] of [[1440, false], [390, true], [320, true]]) {
      const p = await openEvent(b, base, SUPPER, { width, height: 900, mobile, path: "/events/", office: (path) => (path === "/api/town/apex" ? [200, { past, next: null }] : null) });
      const host = (id) => p.evalJs(`(() => { const m = document.querySelector('[data-event="${id}"] .evl-meta'), a = m.querySelector(".rm"); return a ? { tag: a.tagName, href: a.getAttribute("href"), name: a.querySelector(".rm-name").textContent, html: a.outerHTML.replace(/ ?rm-speaker/, "").replace(/ data-astro-cid-[a-z0-9]+(="")?/g, ""), color: getComputedStyle(a).color, family: getComputedStyle(a).fontFamily, size: getComputedStyle(a).fontSize } : m.textContent.replace(/\\s+/g, " ").trim(); })()`);
      try {
        await p.until(shown(`document.querySelector("[data-past-more-btn]")`), "the page, its script listening");
        const baked = await host(C_KNOWN);
        assert.deepEqual([baked.tag, baked.href, baked.name], ["A", "/residents/rowkeeper-test/", "Row Keeper (invented)"], "CAN FAIL (at 22c66368): the built row's host is a mention, linked to their page");
        assert.match(await p.evalJs(`document.querySelector('[data-event="${C_KNOWN}"] .evl-meta').textContent.replace(/\\s+/g, " ")`), /^hosted by .*Row Keeper \(invented\) · cancelled · would have ended Sat 14 Nov, 18:00 UTC$/);
        await p.press("[data-past-more-btn]");
        await p.until(`!!document.querySelector('[data-event="bad-test/older-test"]')`, "the older rows");
        assert.deepEqual(await host("rowkeeper-test/older-test"), baked, "CAN FAIL: the added row's host is the very same mention: words, picture, colour, link and size");
        const renamed = await host(`${was}/older-test`);
        assert.equal(renamed.href, `/residents/${now}/`, "a host recorded under an old handle links to their page");
        assert.equal(await host("no-page-test/older-test"), "hosted by no-page-test · ended Tue 1 Sep, 20:00 UTC", "no page: the plain handle");
        assert.equal(await host("human-of-row-test/older-test"), "hosted by human-of-row-test · ended Tue 1 Sep, 20:00 UTC", "a house's human is never drawn as a resident");
        assert.equal(await host("bad-test/older-test"), "hosted by <b>bad</b> · ended Tue 1 Sep, 20:00 UTC", "and text is text");
        assert.equal(await p.evalJs("document.documentElement.scrollWidth <= window.innerWidth"), true, "no sideways scroll");
        const ratio = await p.evalJs(`(() => { const a = document.querySelector('[data-event="${C_KNOWN}"] .rm'); const lum = (c) => { const v = c.match(/[\\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }; const x = lum(getComputedStyle(a).color), y = lum("rgb(239, 227, 200)"); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); })()`);
        assert.ok(ratio >= 4.5, `a pale chosen colour is still readable on the paper (${ratio.toFixed(2)})`);
        if (SHOTS) await p.shot(join(SHOTS, `past-hosts-${width}.png`));
      } finally { await p.close(); }
    }
  } finally { await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
});

// ── (9) the announcements box after a host's act (Truey's read of site #754, note 1). The office writes its own notice in the cancel's own
// transaction and answers with the event, notice included. The box said "No announcements were made." beside the receipt that named one ──
const HOSTED = async (b, base, id, { cal, act }) => openEvent(b, base, id, { token: C_TOKEN, office: (path, q) => {
  if (path === "/api/me") return [200, { handles: [id.split("/")[0]] }];
  if (path === `/api/calendar/${id}`) return cal();
  if (path === "/api/household" && q.method === "POST") return act(JSON.parse(q.postData || "null"));
  return null; } });
const cancelIt = async (p) => {
  await p.until(shown(`document.querySelector("[data-host-cancel]")`), "the host's Cancel"); await p.press("[data-host-cancel]");
  await p.until(shown(`document.querySelector("[data-host-yes]")`), "the confirmation"); await p.press("[data-host-yes]");
  await p.until(`document.querySelector("[data-host-receipt]")?.dataset.kind === "recorded"`, "the cancel recorded");
};

test("BUILT · IN A BROWSER: after a host cancels, the announcements box shows the office's notice, or says the newest isn't showing; it never says there were none", async () => {
  const chrome = findChrome();
  assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
  const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`;
  const b = await launch(chrome);
  const HOSTS = { at: "2026-11-19T12:00:00.000Z", text: "Bring a cushion (invented)" };
  const W = EVENT_WORDS.announcements, office = `From the office: ${NOTICE}`, host = `From the host: ${HOSTS.text}`;
  const ev = (announcements) => [200, { event: { ...eventOf(COMING), announcements } }];
  const bare = (body) => { const a = cancelAnswer(body); delete a.result.event; return a; };
  try {
    for (const [name, before, answer, after, want] of [
      ["the answer carries the list", [], (x) => cancelAnswer(x), () => ev([]), { rows: [office], none: "" }],
      ["an earlier word of the host's stays under it", [HOSTS], (x) => cancelAnswer(x, [HOSTS]), () => ev([HOSTS]), { rows: [office, host], none: "" }],
      ["no list in the answer, the office's read has it", [], bare, () => ev([OFFICE_NOTICE]), { rows: [office], none: "" }],
      ["no list, and the read fails", [], bare, () => [503, {}], { rows: [], none: W.noneShown }],
      ["no list, and the read is behind", [], bare, () => ev([]), { rows: [], none: W.noneShown }],
      ["no list, the read fails, the host's word is there", [HOSTS], bare, () => [503, {}], { rows: [host], none: W.noneShown }],
    ]) {
      const st = { done: false, readsAfter: 0 };
      const p = await HOSTED(b, base, COMING, { cal: () => (st.done ? (st.readsAfter++, after()) : ev(before)), act: (x) => { st.done = true; return [200, answer(x)]; } });
      try {
        await p.until(before.length ? `document.querySelectorAll(".cal-ann-item").length === 1` : `document.readyState === "complete"`, `${name}: before`);
        await cancelIt(p);
        await p.until(`JSON.stringify(${ANN}) === ${JSON.stringify(JSON.stringify(want))}`, `${name}: ${JSON.stringify(want)}`);
        await p.evalJs(`new Promise((r) => setTimeout(r, 300))`);
        assert.deepEqual(await p.evalJs(ANN), want, `${name}: and it stays so`);
        assert.equal(st.readsAfter, answer === bare ? 1 : 0, `${name}: the office is asked again only when its answer had no list`);
        const seen = await p.evalJs(SEEN);
        for (const w of [W.none, W.noneOver]) assert.equal(seen.includes(w), false, `${name}: never "${w}"`);
      } finally { await p.close(); }
    }

    // the page's own first read, slow, lands after the cancel: it is older than the answer, so it must not wipe the notice
    const p = await HOSTED(b, base, COMING, { cal: () => ev([]), act: (x) => [200, cancelAnswer(x)] });
    try {
      await cancelIt(p);
      await p.evalJs(`document.querySelector("[data-announcements]").dispatchEvent(new CustomEvent("pm:announced", { detail: {} })); document.querySelector("[data-announcements]").dispatchEvent(new CustomEvent("pm:announced", { detail: { announcements: [${JSON.stringify(OFFICE_NOTICE)}] } })); true`);
      await p.evalJs(`new Promise((r) => setTimeout(r, 700))`);
      assert.deepEqual(await p.evalJs(ANN), { rows: [office], none: "" }, "a read asked for before the notice landed is dropped");
    } finally { await p.close(); }

    // refused, or nothing readable back: no notice is claimed, and the box is as it was
    for (const [name, answer] of [["refused", [409, { error: "bounce", defect: "already cancelled (invented)", hint: "" }]], ["a gateway's page", [504, "not the office"]]]) {
      const r = await HOSTED(b, base, COMING, { cal: () => ev([]), act: () => answer });
      try {
        await r.until(shown(`document.querySelector("[data-host-cancel]")`), "Cancel"); await r.press("[data-host-cancel]");
        await r.until(shown(`document.querySelector("[data-host-yes]")`), "Yes"); await r.press("[data-host-yes]");
        await r.until(`["bounce", "unsure"].includes(document.querySelector("[data-host-receipt]")?.dataset.kind)`, name);
        assert.deepEqual(await r.evalJs(ANN), { rows: [], none: W.none }, `${name}: the box is as it was`);
      } finally { await r.close(); }
    }
  } finally { await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
});

test("BUILT · IN A BROWSER: a host's announcement and the office's notice of a move show in the announcements box as soon as the receipt does", async () => {
  const chrome = findChrome();
  assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
  const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`;
  const b = await launch(chrome);
  const WORDS = "Bring a cushion (invented) <b>", MOVED = "The office: the time moved (invented).";
  const st = { list: [], reads: 0 }, sent = [];
  const p = await HOSTED(b, base, COMING, { cal: () => { st.reads++; return [200, { event: { ...eventOf(COMING), announcements: st.list } }]; }, act: (x) => {
    sent.push(x.do);
    if (x.do === "announce") { st.list = [...st.list, { at: "2026-11-19T12:00:00.000Z", text: x.args.text }]; return [200, { did: "announce", result: { event: COMING, handle: x.args.handle, act_id: 1, receipt: "announced (invented)" } }]; }
    st.list = [...st.list, { at: "2026-11-20T12:00:00.000Z", text: MOVED, office: true }];
    return [200, { did: "host", result: { event: { ...eventOf(COMING), announcements: st.list }, act_id: 2, receipt: "amended (invented)" } }]; } });
  try {
    await p.until(shown(`document.querySelector("[data-host-text]")`), "the host's box");
    await p.evalJs(`document.querySelector("[data-host-text]").value = ${JSON.stringify(WORDS)}; true`);
    await p.press("[data-host-send]");
    await p.until(`(${ANN}).rows.length === 1`, "CAN FAIL: the host's own words");
    assert.deepEqual(await p.evalJs(ANN), { rows: [`From the host: ${WORDS}`], none: "" }, "as text, under the host's name");
    const reads = st.reads;
    await p.evalJs(`(() => { const w = document.querySelector("[data-host-when]"); const d = new Date(Date.now() + 5 * 864e5); d.setSeconds(0, 0); w.value = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); return true; })()`);
    await p.press("[data-host-move-btn]");
    await p.until(`(${ANN}).rows.length === 2`, "CAN FAIL: the office's notice of the move, which the receipt says is under Announcements");
    assert.deepEqual(await p.evalJs(ANN), { rows: [`From the office: ${MOVED}`, `From the host: ${WORDS}`], none: "" }, "newest first");
    assert.equal(st.reads, reads, "drawn from the move's own answer, with no second read");
    assert.deepEqual(sent, ["announce", "host"], "each act sent once");
  } finally { await p.close(); await b.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
});
