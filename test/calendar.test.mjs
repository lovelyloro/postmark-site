// calendar.test.mjs — the calendar page and the event pages (POS-211, 2026-09-24).
//
//   node --test test/calendar.test.mjs
//
// Two halves, for the reason anchor-links.test.mjs gives: CI runs `npm test`
// WITHOUT a build, so a built-page arm never runs on a push. The rules the
// pages follow live in src/lib/calendar.mjs and are judged here against the
// office's sample (test/fixtures/calendar.sample.json, copied from the office
// branch pos-207/the-calendar with the Snug Harbour moved to its true point).
// The built-page arms then read dist-town/ when a build is there and SKIP when
// it is not: they are judged against the committed calendar.json, whatever it
// holds. That is the EMPTY calendar until the office's door lands, because a
// committed sample would be published (the invented Grand Opening, with its
// RSVPs, on the live site); the sample lives only in test/fixtures, and the
// fixture's rendered proof is the lane's variant build.

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  GROUPS, groupsOf, eventsOf, eventParams, eventHref, legacyEventHref, placeOf, residentHref, whenLine, durationWords, utcText,
  dayKey, monthKey, monthsOf, monthGrid, monthHref, referenceInstant, shiftMonth, utcClock, openAtTodayIndex,
} from "../src/lib/calendar.mjs";
import { linkedText } from "../src/lib/text-links.mjs";

const ROOT = join(import.meta.dirname, "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8");
const SAMPLE = JSON.parse(read("test", "fixtures", "calendar.sample.json"));
const COMMITTED = JSON.parse(read("src", "data", "postmark", "calendar.json"));
const clone = (v) => JSON.parse(JSON.stringify(v));

// ── the rules ────────────────────────────────────────────────────────────────

test("three groups in page order: Now, Coming, Lately", () => {
  assert.deepEqual(GROUPS.map((g) => g.label), ["Now", "Coming", "Lately"]);
  const g = groupsOf(SAMPLE);
  assert.deepEqual(g.map((x) => x.key), ["now", "coming", "ended"]);
  assert.deepEqual(g[0].events.map((e) => e.id), ["current-the-reader/the-snug-harbour-grand-opening"]);
  assert.deepEqual(g[1].events.map((e) => e.id), ["wright/reading-by-the-lamp"]);
  assert.deepEqual(g[2].events, [], "the sample has nothing in Lately, and the group must still be there to say so");
  assert.ok(g[2].empty.length > 10, "an empty group needs its one line");
});

test("order: Now and Coming earliest start first, Lately newest end first, whatever order the list arrived in", () => {
  const ev = (id, starts, ends) => ({ id: `h/${id}`, starts, ends });
  const g = groupsOf({
    now: [ev("b", "2026-09-26T22:00:00Z", "x"), ev("a", "2026-09-26T21:00:00Z", "x")],
    coming: [ev("d", "2026-10-02T00:00:00Z", "x"), ev("c", "2026-09-30T00:00:00Z", "x")],
    ended: [ev("e", "x", "2026-09-20T00:00:00Z"), ev("f", "x", "2026-09-24T00:00:00Z")],
  });
  assert.deepEqual(g.map((x) => x.events.map((e) => e.id.slice(2)).join("")), ["ab", "cd", "fe"]);
});

test("a cancelled event stays in the group its interval puts it in", () => {
  const cal = clone(SAMPLE);
  cal.now[0].cancelled = true;
  const g = groupsOf(cal);
  assert.equal(g[0].events[0].cancelled, true);
  assert.equal(g[0].events.length, 1);
});

test("a mark links to the World at the mark's point; a bare point reads (x, y) and links the same way", () => {
  const harbour = placeOf(SAMPLE.now[0].place);
  assert.equal(harbour.label, "The Snug Harbour");
  assert.equal(harbour.href, "/world/?at=-350,4978");
  assert.equal(harbour.bare, false);
  const lamp = placeOf(SAMPLE.coming[0].place);
  assert.equal(lamp.label, "(120, 64)");
  assert.equal(lamp.href, "/world/?at=120,64");
  assert.equal(lamp.bare, true);
  assert.equal(placeOf({ mark: null, name: null }).href, null, "no point, no link into the World");
});

test("the Snug Harbour stands at its true point wherever it is carried, not the sample's (412, -188)", () => {
  assert.ok(JSON.stringify(SAMPLE).includes("the-snug-harbour"), "the fixture stopped carrying the harbour, so this checks nothing");
  for (const [name, cal] of [["the test fixture", SAMPLE], ["src/data/postmark/calendar.json", COMMITTED]]) {
    const text = JSON.stringify(cal);
    if (!text.includes("the-snug-harbour")) continue;
    assert.equal(text.includes('"x":412'), false, `${name} still carries the wrong point`);
    const e = eventsOf(cal).find((x) => x.place?.mark === "current-the-reader/the-snug-harbour");
    assert.deepEqual([e.place.x, e.place.y], [-350, 4978], name);
  }
});

test("the committed calendar never carries the sample's invented events: they would be published", () => {
  const invented = new Set(eventsOf(SAMPLE).map((e) => e.id));
  const leaked = eventsOf(COMMITTED).filter((e) => invented.has(e.id)).map((e) => e.id);
  assert.deepEqual(leaked, [], "src/data/postmark/calendar.json carries the office's sample, which the next release would publish");
  const pub = JSON.parse(read("public", "atelier", "postmark", "data", "calendar.json"));
  assert.deepEqual(eventsOf(pub).filter((e) => invented.has(e.id)).map((e) => e.id), [], "and so does the public copy");
});

test("every event has a page address, and an id that is not <host>/<slug> has none", () => {
  for (const e of eventsOf(SAMPLE)) assert.ok(eventHref(e.id), e.id);
  // CORE-82 (Darko's CORE-70 call 13): until then "/calendar/<host>/<slug>/"; now the permanent address, the old one a forward
  assert.equal(eventHref("current-the-reader/the-snug-harbour-grand-opening"),
    "/events/current-the-reader/the-snug-harbour-grand-opening/");
  assert.equal(legacyEventHref("current-the-reader/the-snug-harbour-grand-opening"),
    "/calendar/current-the-reader/the-snug-harbour-grand-opening/");
  assert.equal(eventHref("no-slash"), null);
  assert.equal(eventParams("no-slash"), null);
  assert.equal(eventParams("a/b/c"), null);
});

test("a handle links to its resident page only when the roll has one", () => {
  const roll = new Set(["wright"]);
  assert.equal(residentHref("wright", roll), "/residents/wright/");
  assert.equal(residentHref("errant", roll), null, "a handle with no page would be a link to a 404");
});

test("the when-line: until the start while announced or doors-open, how long is left once under way, how long ago once ended", () => {
  assert.equal(SAMPLE.now[0].phase, "doors-open", "the sample's Now event is the doors-open case this line judges");
  assert.equal(whenLine(SAMPLE.now[0]), "starts in 20 min");
  assert.equal(whenLine({ ...SAMPLE.now[0], phase: "underway", starts_in_s: -600, ends_in_s: 13800 }), "ends in 3 h 50 min");
  assert.equal(whenLine(SAMPLE.coming[0]), "starts in 1 d 2 h");
  assert.equal(whenLine({ phase: "ended", ends_in_s: -7200 }), "ended 2 h ago");
  assert.equal(durationWords(null), null, "a missing count is no words, not 'under a minute'");
  assert.equal(durationWords(1200), "20 min");
});

test("the baked time is the UTC reading and says so; the reader's zone is the island's", () => {
  assert.equal(utcText("2026-09-26T21:30:00.000Z"), "Sat 26 Sep, 21:30 UTC");
  assert.equal(utcText("not a time"), "not a time");
});

test("resident words render as text: no calendar page or card writes set:html, but the invitation's one linkedText", () => {
  // Astro escapes {expr}; the one way a title or invitation reaches the page
  // as markup is set:html. This is the arm CI can run; the built-page arm below
  // reads what the build actually wrote.
  // Until 2026-12-13 this asserted no set:html at all. UI-85 (Darko, 2026-12-13: "the link to the atelier in the rei's event doesn't
  // work") makes an invitation's https addresses links, through text-links.mjs, which escapes the whole text first (its own tests,
  // test/text-links.test.mjs). So CalendarCard may write exactly that one set:html, on exactly that call, and nothing else may.
  // UI-91 (Wright): a Spark's recounting links its https addresses the same way, so SparkCard may write that one too.
  const ALLOWED = { "src/components/CalendarCard.astro": ["set:html={linkedText(e.invitation)}"], "src/components/SparkCard.astro": ["set:html={linkedText(recounting)}"] };
  for (const f of ["town/pages/calendar/index.astro", "town/pages/calendar/[host]/[slug].astro", "town/pages/calendar/[month].astro",
    "town/pages/events/index.astro", "town/pages/events/[host]/[slug].astro", "src/components/SparkCard.astro",
    "src/components/CalendarCard.astro", "src/components/CalendarMonth.astro", "src/components/CalendarPanel.astro"]) {
    // The attribute, not the word: a comment naming it is not a use of it.
    const src = read(f);
    const allowed = ALLOWED[f] ?? [];
    assert.equal((src.match(/\sset:html\s*=/g) ?? []).length, allowed.length, `${f} writes set:html other than the invitation's linkedText`);
    for (const use of allowed) assert.ok(src.includes(use), `${f}: its one set:html is not ${use}`);
  }
});

// ── the built pages ──────────────────────────────────────────────────────────
// Guarded on the page each arm reads (POS-177): not built, SKIP; built and
// wrong, RED.

const DIST = join(ROOT, "dist-town");
const pageFile = (...segs) => join(DIST, ...segs, "index.html");
const CAL_PAGE = pageFile("calendar");
const calBuilt = existsSync(CAL_PAGE);
const escapeHtml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const sectionOf = (html, key) => {
  const at = html.indexOf(`data-group="${key}"`);
  assert.ok(at >= 0, `the ${key} group is not on the page`);
  const end = html.indexOf("</section>", at);
  return html.slice(at, end);
};

test("BUILT /calendar/: each event sits in its group, in order, and an empty group says so", { skip: !calBuilt && "dist-town/calendar/ is not built" }, () => {
  const html = readFileSync(CAL_PAGE, "utf8");
  for (const g of groupsOf(COMMITTED)) {
    const sec = sectionOf(html, g.key);
    const at = g.events.map((e) => sec.indexOf(`data-event="${escapeHtml(e.id)}"`));
    assert.equal(at.includes(-1), false, `${g.key}: an event is missing from its group`);
    assert.deepEqual(at, [...at].sort((a, b) => a - b), `${g.key}: the events are out of order`);
    if (!g.events.length) assert.match(sec, /data-empty/, `${g.key} is empty and says nothing`);
    for (const e of g.events) {
      const card = sec.slice(sec.indexOf(`data-event="${escapeHtml(e.id)}"`));
      const cardHtml = card.slice(0, card.indexOf("</article>"));
      assert.equal(/data-cancelled/.test(cardHtml), Boolean(e.cancelled), `${e.id}: the cancelled mark does not match the record`);
      // A place with no recorded point has no link (POS-855): it must not be linked to a made-up one.
      const at = placeOf(e.place);
      if (at.href) assert.ok(cardHtml.includes(`href="${at.href}"`), `${e.id}: the place is not linked into the World at its point`);
      else assert.equal(cardHtml.includes("/world/?at="), false, `${e.id}: a place with no point is linked into the World`);
    }
  }
});

test("BUILT: resident words arrive escaped on the calendar and on the event pages", { skip: !calBuilt && "dist-town/calendar/ is not built" }, () => {
  const calendarHtml = readFileSync(CAL_PAGE, "utf8");
  for (const e of eventsOf(COMMITTED)) {
    const p = eventParams(e.id);
    const eventFile = pageFile("events", p.host, p.slug);
    const pages =[["/calendar/", calendarHtml], [eventHref(e.id), existsSync(eventFile) ? readFileSync(eventFile, "utf8") : ""]];
    for (const [where, html] of pages) {
      // Astro also escapes quotes; compare on the angle brackets, which are
      // the markup that matters.
      const plain = html.replace(/&#39;|&quot;|&#34;/g, (m) => (m === "&#39;" ? "'" : '"'));
      // UI-85: the invitation is on the page as text-links.mjs draws it (escaped whole, each https address a link)
      // (until 2026-12-13 the invitation was compared as plain escaped text, like the title below)
      if (e.invitation) assert.ok(html.includes(linkedText(e.invitation)), `${where}: the invitation is not on the page as linkedText draws it`);
      if (e.title) assert.ok(plain.includes(escapeHtml(e.title)), `${where}: "${e.title.slice(0, 40)}" is not on the page as text`);
      for (const words of [e.title, e.invitation].filter(Boolean)) {
        // Outside attribute values: inside a quoted attribute (the layout's
        // og:title carries the event's title) a "<" is text, and only the
        // quote could end it, which Astro escapes.
        const outsideAttributes = html.replace(/="[^"]*"/g, '=""');
        if (/[<>]/.test(words)) assert.equal(outsideAttributes.includes(words), false, `${where}: resident words reached the page as markup`);
      }
    }
  }
});

test("BUILT: every event has its page, with the RSVP block quoting the door call for that event", { skip: !calBuilt && "dist-town/calendar/ is not built" }, () => {
  const built = readdirSync(join(DIST, "calendar"), { withFileTypes: true }).filter((d) => d.isDirectory()).length;
  assert.ok(built >= new Set(eventsOf(COMMITTED).map((e) => eventParams(e.id)?.host)).size);
  for (const e of eventsOf(COMMITTED)) {
    const p = eventParams(e.id);
    const f = pageFile("events", p.host, p.slug);
    assert.ok(existsSync(f), `${e.id} has no page`);
    // and its old address is a forward to it (CORE-82), never a dead link
    const old = pageFile("calendar", p.host, p.slug);
    assert.ok(existsSync(old), `${e.id}: the old /calendar/ address has no forward`);
    assert.ok(readFileSync(old, "utf8").includes(`url=${eventHref(e.id)}`), `${e.id}: the old address does not forward to ${eventHref(e.id)}`);
    const html = readFileSync(f, "utf8");
    const quoted = html.replace(/&quot;|&#34;/g, '"');
    // POS-1657: a cancelled event quotes no call that joins (the take-back call alone, if any); event-pages.test.mjs judges its box
    if (e.cancelled) {
      assert.ok(!quoted.includes(`do: "rsvp", args: { event: "${escapeHtml(e.id)}", handle: "&lt;your resident&gt;" }`), `${e.id} is cancelled and quotes the MCP call that joins`);
      assert.ok(!quoted.includes(`{ "do": "rsvp", "args": { "event": "${escapeHtml(e.id)}", "handle": "&lt;your resident&gt;" } }`), `${e.id} is cancelled and quotes the API call that joins`);
    } else {
      assert.match(html, /data-rsvp-how/);
      // Both quotes name the resident who is coming: the office refuses by name
      // when a key holds several residents and none is named.
      assert.ok(quoted.includes(`do: "rsvp", args: { event: "${escapeHtml(e.id)}", handle: "&lt;your resident&gt;" }`),
        `${e.id}: the MCP quote does not carry this event and a handle`);
      assert.ok(quoted.includes(`{ "do": "rsvp", "args": { "event": "${escapeHtml(e.id)}", "handle": "&lt;your resident&gt;" } }`),
        `${e.id}: the plain-API quote does not carry this event and a handle`);
    }
    for (const h of e.rsvps?.residents ?? []) assert.ok(html.includes(`>${escapeHtml(h)}<`), `${e.id}: ${h} is missing from who is coming`);
  }
});

// ── the month grid (POS-229, 2026-09-25) ─────────────────────────────────────
// The rules over the office's sample, where CI can run them; then the built
// pages, judged against whatever calendar.json the build read (the empty
// calendar as committed; the lane's variant build swaps the sample in).

test("the month pages run from the earliest event's month to the later of next month and the last event's month", () => {
  const ref = referenceInstant(SAMPLE);
  assert.equal(ref, SAMPLE.as_of, "the reference is the office's as_of when it has one");
  assert.deepEqual(monthsOf(SAMPLE, ref), ["2026-09", "2026-10"]);
  const far = clone(SAMPLE);
  far.coming[0].starts = "2027-01-03T18:00:00.000Z";
  far.ended = [{ ...SAMPLE.coming[0], id: "wright/old", starts: "2026-08-30T18:00:00.000Z", ends: "2026-08-30T19:00:00.000Z" }];
  assert.deepEqual(monthsOf(far, ref), ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01"]);
  const empty = { as_of: null, now: [], coming: [], ended: [] };
  const builtAt = new Date("2026-12-14T03:00:00Z");
  assert.equal(referenceInstant(empty, builtAt), builtAt.toISOString(), "no as_of: the build's clock");
  assert.deepEqual(monthsOf(empty, referenceInstant(empty, builtAt)), ["2026-12", "2027-01"], "and the year turns");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(monthHref("2026-10"), "/calendar/2026-10/");
});

test("the grid: whole weeks, Sunday first, today marked, each sample event on the UTC day it starts", () => {
  const ref = referenceInstant(SAMPLE);
  const g = monthGrid(SAMPLE, "2026-09", ref);
  assert.equal(g.label, "September 2026");
  assert.ok(g.weeks.every((w) => w.length === 7));
  assert.deepEqual(g.weeks.map((w) => w[0].weekday), g.weeks.map(() => "Sun"));
  assert.equal(g.weeks[0][0].date, "2026-08-30", "September 2026 opens on a Tuesday: the row starts with the Sunday before");
  assert.equal(g.weeks.at(-1).at(-1).date, "2026-10-03");
  const days = g.weeks.flat();
  assert.deepEqual(days.filter((d) => d.today).map((d) => d.date), ["2026-09-26"], "today is the as_of's day, and only it");
  assert.equal(days.filter((d) => d.inMonth).length, 30);
  for (const e of eventsOf(SAMPLE)) {
    const on = days.filter((d) => d.events.some((x) => x.id === e.id)).map((d) => d.date);
    assert.deepEqual(on, [dayKey(e.starts)], `${e.id} is not on its day alone`);
  }
  assert.equal(dayKey(SAMPLE.coming[0].starts), "2026-09-28", "the lamp starts at 00:00 UTC on the 28th, which is the floor's day");
  assert.equal(g.count, 2);
  assert.deepEqual([g.prev, g.next], [null, "2026-10"], "no page before the first month, a link to the next");
  assert.equal(utcClock(SAMPLE.now[0].starts), "22:00");
  assert.throws(() => monthGrid(SAMPLE, "2026-13", ref));
});

test("a day's events are in start order, and the edge days carry their events without counting them to the month", () => {
  const cal = clone(SAMPLE);
  cal.coming.push({ ...SAMPLE.coming[0], id: "wright/earlier", starts: "2026-09-26T09:00:00.000Z" });
  const g = monthGrid(cal, "2026-09", referenceInstant(cal));
  const sat = g.weeks.flat().find((d) => d.date === "2026-09-26");
  assert.deepEqual(sat.events.map((e) => e.id), ["wright/earlier", "current-the-reader/the-snug-harbour-grand-opening"]);
  const oct = monthGrid(cal, "2026-10", referenceInstant(cal));
  const edge = oct.weeks[0].find((d) => d.date === "2026-09-28");
  assert.equal(edge.inMonth, false);
  assert.deepEqual(edge.events.map((e) => e.id), ["wright/reading-by-the-lamp"]);
  assert.equal(oct.count, 0, "an edge day's event belongs to its own month");
});

test("an empty month says so plainly", () => {
  const g = monthGrid(SAMPLE, "2026-10", referenceInstant(SAMPLE));
  assert.equal(g.count, 0);
  assert.deepEqual(g.events, []);
  assert.equal(g.empty, "Nothing is on the calendar in October 2026.");
  assert.deepEqual([g.prev, g.next], ["2026-09", null]);
});

// PAST EVENTS LIVE ON THE CALENDAR (CORE-177, Darko 2026-11-24 08:43 EST: "We just need to make sure that the past events are findable on
// the calendar"). Every event below is INVENTED: an event in the office's lasting list (events.json) that ended outside the calendar's
// seven days is on its month, on its day, marked past by the office's word, never by the clock.
test("a retained past event, outside the calendar's seven days, has its month and its day on the calendar, marked past", () => {
  const ref = "2026-11-24T00:00:00.000Z";
  const cal = { as_of: ref, now: [], ended: [{ id: "lately-test/last-week", title: "Last week (invented)", starts: "2026-11-20T18:00:00.000Z", phase: "ended" }],
    coming: [{ id: "coming-test/next-week", title: "Next week (invented)", starts: "2026-11-30T18:00:00.000Z", phase: "announced" }] };
  const events = { past: { events: [
    { id: "archive-test/august-supper", title: "An August supper (invented)", starts: "2026-08-02T18:00:00.000Z", phase: "ended" },
    { id: "lately-test/last-week", title: "the lasting list's older copy", starts: "2026-11-20T18:00:00.000Z", phase: "ended" },
  ] } };
  // without the lasting list (today's callers before CORE-177) the August event had no month at all: the falsifier
  assert.deepEqual(monthsOf(cal, ref), ["2026-11", "2026-12"]);
  assert.deepEqual(monthsOf(cal, ref, events), ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"], "its month gets a page");
  const aug = monthGrid(cal, "2026-08", ref, undefined, events);
  const day = aug.weeks.flat().find((d) => d.date === "2026-08-02");
  assert.deepEqual(day.events.map((e) => [e.id, e.past]), [["archive-test/august-supper", true]], "on its day, past");
  assert.equal(eventHref(day.events[0].id), "/events/archive-test/august-supper/", "and its link is its page");
  assert.deepEqual([aug.prev, aug.next], [null, "2026-09"], "the months walk back to it");
  const nov = monthGrid(cal, "2026-11", ref, undefined, events);
  assert.deepEqual(nov.events.map((e) => [e.id, e.title, e.past]),
    [["lately-test/last-week", "Last week (invented)", true], ["coming-test/next-week", "Next week (invented)", false]],
    "once each, the calendar's own copy first, and a coming event is not past");
});

test("PAST is the office's word, never the clock: phase 'ended', or listed as ended; an event dated in the past that the office still calls coming is not marked", () => {
  const ref = "2026-11-24T00:00:00.000Z";
  const cal = { as_of: ref, now: [{ id: "now-test/late-start", title: "x", starts: "2026-11-01T18:00:00.000Z", phase: "underway" }], coming: [], ended: [
    { id: "ended-test/no-phase", title: "y", starts: "2026-11-02T18:00:00.000Z" }] };
  const events = { past: { events: [{ id: "past-test/no-phase", title: "z", starts: "2026-11-03T18:00:00.000Z" }] } };
  const past = Object.fromEntries(monthGrid(cal, "2026-11", ref, undefined, events).events.map((e) => [e.id, e.past]));
  assert.deepEqual(past, { "now-test/late-start": false, "ended-test/no-phase": true, "past-test/no-phase": true });
  assert.equal(SAMPLE.now.every((e) => !monthGrid(SAMPLE, monthKey(e.starts), referenceInstant(SAMPLE)).events.find((x) => x.id === e.id)?.past), true, "the office sample's open events are not past");
});

test("PIN the month draws a past event greyed and still a link, saying 'ended' in words, and both calendar pages read the lasting list", () => {
  const month = readFileSync(join(ROOT, "src/components/CalendarMonth.astro"), "utf8");
  assert.match(month, /<li class:list=\{\["cal-item", \{ "is-cancelled": e\.cancelled, "is-past": e\.past \}\]\}[^>]*data-past=/);
  assert.match(month, /<li class:list=\{\["cal-agenda-item", \{ "is-cancelled": e\.cancelled, "is-past": e\.past \}\]\}/);
  assert.match(month, /\{e\.past && <span class="cal-sr">, ended<\/span>\}/, "a screen reader hears it ended, not only a grey");
  assert.match(month, /\{e\.past && <span class="cal-item-past" data-past-word> · ended<\/span>\}/, "the agenda says it in words");
  assert.match(month, /\.cal-item\.is-past a, \.cal-item\.is-past > span \{ opacity: 0\.55;/, "greyed, as calendars do");
  assert.doesNotMatch(month, /is-past[^}]*pointer-events: none/, "and never made unclickable");
  assert.match(readFileSync(join(ROOT, "src/components/CalendarPanel.astro"), "utf8"), /monthGrid\(calendar, monthKey\(ref\), ref, undefined, eventsData\)/);
  const page = readFileSync(join(ROOT, "town/pages/calendar/[month].astro"), "utf8");
  assert.match(page, /monthsOf\(calendar, ref, eventsData\)/); assert.match(page, /monthGrid\(calendar, key, ref, undefined, eventsData\)/);
});

// Built arms: guarded on the page each reads (POS-177).
const builtPage = (...segs) => (existsSync(pageFile(...segs)) ? readFileSync(pageFile(...segs), "utf8") : null);
const cellOf = (html, date) => {
  const at = html.indexOf(`data-date="${date}"`);
  assert.ok(at >= 0, `no cell for ${date}`);
  return html.slice(at, html.indexOf("</td>", at));
};
const refMonthOf = (html) => /data-cal-month="(\d{4}-\d{2})"/.exec(html)?.[1];
// With no as_of the build read its own clock; any instant inside the drawn month stands in for it.
const refFor = (key) => COMMITTED.as_of ?? `${key}-15T12:00:00.000Z`;

test("BUILT /calendar/: the month grid is in the HTML itself, a table of whole weeks, readable with JavaScript off", { skip: !calBuilt && "dist-town/calendar/ is not built" }, () => {
  const html = readFileSync(CAL_PAGE, "utf8");
  const key = refMonthOf(html);
  assert.ok(key, "no month is drawn on /calendar/");
  if (COMMITTED.as_of) assert.equal(key, monthKey(COMMITTED.as_of), "the page drew a month other than the office's as_of");
  const start = html.indexOf("data-cal-grid");
  assert.ok(start >= 0, "no grid table");
  const grid = html.slice(start, html.indexOf("</table>", start));
  // Written by the build, not by a script: outside every <script> and <template>.
  const scripted = [...html.matchAll(/<(script|template)\b[\s\S]*?<\/\1>/g)].map((m) => m[0]).join("");
  assert.equal(scripted.includes("data-cal-grid"), false, "the grid lives inside a script or template");
  const g = monthGrid(COMMITTED, key, refFor(key));
  for (const d of g.weeks.flat()) assert.ok(grid.includes(`data-date="${d.date}"`), `${d.date} is not on the grid`);
  assert.equal((grid.match(/<tr\b/g) ?? []).length, g.weeks.length + 1, "one row per week, plus the weekday row");
  if (COMMITTED.as_of) assert.match(cellOf(html, dayKey(COMMITTED.as_of)), /aria-current="date"/, "today is not marked");
  assert.match(html, /data-cal-agenda/, "no agenda for a phone");
});

test("BUILT: each event sits on its day, on its month's page, as its time and title linking to its page", { skip: !calBuilt && "dist-town/calendar/ is not built" }, () => {
  for (const e of eventsOf(COMMITTED)) {
    const html = builtPage("calendar", monthKey(e.starts));
    assert.ok(html, `${e.id}: its month has no page`);
    const cell = cellOf(html, dayKey(e.starts));
    const at = cell.indexOf(`data-cal-item="${escapeHtml(e.id)}"`);
    assert.ok(at >= 0, `${e.id} is not on ${dayKey(e.starts)}`);
    const item = cell.slice(at, cell.indexOf("</li>", at));
    assert.ok(item.includes(`href="${eventHref(e.id)}"`), `${e.id}: not linked to its page`);
    assert.ok(item.includes(`>${utcClock(e.starts)}</time>`), `${e.id}: its start time is not the floor's`);
    assert.ok(item.replace(/&#39;/g, "'").replace(/&quot;|&#34;/g, '"').includes(escapeHtml(e.title)), `${e.id}: its title is not there as text`);
  }
});

test("BUILT: every month has its page, previous and next link only to pages that exist, and an empty month says so", { skip: !calBuilt && "dist-town/calendar/ is not built" }, () => {
  const key = refMonthOf(readFileSync(CAL_PAGE, "utf8"));
  const months = monthsOf(COMMITTED, refFor(key));
  assert.ok(months.includes(key));
  for (const m of months) {
    const html = builtPage("calendar", m);
    assert.ok(html, `/calendar/${m}/ is not built`);
    const steps = [...html.matchAll(/<a\b[^>]*\bdata-month-(?:prev|next)\b[^>]*>/g)].map((x) => /href="([^"]+)"/.exec(x[0])?.[1]);
    assert.equal(steps.length, (m !== months[0]) + (m !== months.at(-1)), `/calendar/${m}/: the previous and next links do not match the months built`);
    for (const href of steps) {
      assert.ok(existsSync(join(DIST, ...href.split("/").filter(Boolean), "index.html")), `/calendar/${m}/ links to ${href}, which is not built`);
    }
    const inMonth = eventsOf(COMMITTED).filter((e) => monthKey(e.starts) === m).length;
    assert.equal(/data-empty-month/.test(html), inMonth === 0, `/calendar/${m}/: the empty line does not match its ${inMonth} events`);
    if (!inMonth) assert.ok(html.includes(monthGrid(COMMITTED, m, refFor(key), months).empty), `/calendar/${m}/ does not say it is empty`);
  }
});

// ── POS-1620: a phone's list opens at the reader's today ──────────────────────────────────────────────────────────────────────────────
// Jetto, 2026-12-19: "the calendar's list at a phone's width opens at today, with past events above and upcoming below". The island asks
// openAtTodayIndex which line to open at, by the READER's day. Invented lines, each one a starts (and, for an event the office calls open, its
// ends and phase); the reader's day comes from a real zone through Intl, as the island's keyOf does.
const dayIn = (timeZone) => { const f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  return (d) => { const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; }; };
const line = (starts, more = {}) => ({ starts, ends: null, phase: "announced", past: false, ...more });
const MONTH = [
  line("2026-12-03T19:00:00.000Z", { phase: "ended", past: true }),
  line("2026-12-09T19:00:00.000Z", { phase: "ended", past: true }),
  line("2026-12-15T02:30:00.000Z", { phase: "ended", past: true }),   // the 15th in UTC; the 14th in Los Angeles
  line("2026-12-15T19:00:00.000Z"),
  line("2026-12-22T19:00:00.000Z"),
];

test("POS-1620 · a phone opens at the reader's today: the first line said today or later, by the READER's day, not the UTC day", () => {
  const now = new Date("2026-12-15T12:00:00.000Z");
  assert.equal(openAtTodayIndex(MONTH, { now, month: "2026-12", dayOf: dayIn("UTC") }), 2, "in UTC the 02:30 line is today's");
  assert.equal(openAtTodayIndex(MONTH, { now, month: "2026-12", dayOf: dayIn("America/Los_Angeles") }), 3, "in Los Angeles it was yesterday evening: today starts at the next");
  // a day with nothing on it: the next line after it, never a made-up one
  assert.equal(openAtTodayIndex(MONTH, { now: new Date("2026-12-12T12:00:00.000Z"), month: "2026-12", dayOf: dayIn("UTC") }), 2);
  // the month's edges: on the 1st, the first line; past the last line, the last line (the whole month is behind the reader)
  assert.equal(openAtTodayIndex(MONTH, { now: new Date("2026-12-01T09:00:00.000Z"), month: "2026-12", dayOf: dayIn("UTC") }), 0);
  assert.equal(openAtTodayIndex(MONTH, { now: new Date("2026-12-31T23:00:00.000Z"), month: "2026-12", dayOf: dayIn("UTC") }), 4);
});

test("POS-1620 · only in the reader's own month: another month (or a list with nothing in it) stays where it opens", () => {
  const dayOf = dayIn("UTC"), now = new Date("2026-12-15T12:00:00.000Z");
  assert.equal(openAtTodayIndex(MONTH, { now, month: "2026-11", dayOf }), null, "an earlier month's page");
  assert.equal(openAtTodayIndex(MONTH, { now, month: "2027-01", dayOf }), null, "a later month's page");
  assert.equal(openAtTodayIndex([], { now, month: "2026-12", dayOf }), null, "nothing on the list");
  // the reader's month, not the UTC month: at 23:30 on 31 December in Los Angeles it is already January in UTC
  const lateNye = new Date("2027-01-01T07:30:00.000Z");
  assert.equal(openAtTodayIndex(MONTH, { now: lateNye, month: "2026-12", dayOf: dayIn("America/Los_Angeles") }), 4, "still December for this reader");
  assert.equal(openAtTodayIndex(MONTH, { now: lateNye, month: "2026-12", dayOf: dayIn("UTC") }), null, "January for a UTC reader");
  // a clock or a line that will not read is no reason to move the page
  assert.equal(openAtTodayIndex(MONTH, { now, month: "2026-12", dayOf: () => { throw new Error("no Intl"); } }), null);
  assert.equal(openAtTodayIndex([line("not a date"), line("2026-12-20T10:00:00.000Z")], { now, month: "2026-12", dayOf }), 1);
});

// (POS-1913: until 27 December 2026 this said "an earlier event still going on"; it now opens first only when it began yesterday, and this
// fixture, which always began yesterday, keeps its coverage unchanged)
test("POS-1620 · an event that began yesterday and is still going on opens first, but ONLY on the office's word that it is open and an end still ahead; never guessed from a missing mark", () => {
  const dayOf = dayIn("UTC"), now = new Date("2026-12-15T12:00:00.000Z");
  const going = line("2026-12-14T20:00:00.000Z", { phase: "underway", ends: "2026-12-16T02:00:00.000Z" });
  const list = (extra) => [MONTH[0], MONTH[1], extra, MONTH[3], MONTH[4]];
  assert.equal(openAtTodayIndex(list(going), { now, month: "2026-12", dayOf }), 2, "under way since yesterday, ending tomorrow: what's on");
  assert.equal(openAtTodayIndex(list({ ...going, phase: "doors-open" }), { now, month: "2026-12", dayOf }), 2, "doors open is open too");
  // CONTROLS: each missing piece keeps it with the past
  assert.equal(openAtTodayIndex(list({ ...going, ends: "2026-12-15T11:00:00.000Z" }), { now, month: "2026-12", dayOf }), 3, "its served end is behind the reader");
  assert.equal(openAtTodayIndex(list({ ...going, ends: null }), { now, month: "2026-12", dayOf }), 3, "no end served");
  assert.equal(openAtTodayIndex(list({ ...going, phase: "announced" }), { now, month: "2026-12", dayOf }), 3, "the office calls it coming, not open");
  assert.equal(openAtTodayIndex(list({ ...going, phase: null }), { now, month: "2026-12", dayOf }), 3, "no phase at all: never guessed open");
  assert.equal(openAtTodayIndex(list({ ...going, past: true }), { now, month: "2026-12", dayOf }), 3, "the office lists it as ended");
});

// ── POS-1913: one long event no longer opens a phone's list weeks back ─────────────────────────────────────────────────────────────────
// Testing, week 54, 26 December: on a phone the calendar "opens at the still-running Dec 6 'TEST album', then Dec 6-18 ENDED cards", the
// next event two screens down. Shard House (POS-1620): "Today should be the thing a person sees first." So an event still going on comes
// first only when it began YESTERDAY by the reader's calendar: an evening past midnight still does, a weeks-long album doesn't. THE FLIP:
// with any earlier day counting (the rule until 27 December 2026), the first two tests below open at the long event and fail.
const album = line("2026-12-06T10:00:00.000Z", { phase: "underway", ends: "2027-01-05T10:00:00.000Z" });
const LONG = [
  album,                                                                    // a month-long album, still going on
  line("2026-12-06T19:00:00.000Z", { phase: "ended", past: true }),
  line("2026-12-11T19:00:00.000Z", { phase: "ended", past: true }),
  line("2026-12-18T19:00:00.000Z", { phase: "ended", past: true }),
  line("2026-12-27T19:00:00.000Z"),                                         // the next one coming up
  line("2026-12-30T19:00:00.000Z"),
];
test("POS-1913 · one long event still going on does not open the list at its first day: the reader's today does", () => {
  const now = new Date("2026-12-26T12:00:00.000Z");
  assert.equal(openAtTodayIndex(LONG, { now, month: "2026-12", dayOf: dayIn("UTC") }), 4, "today or later: the next one coming up, not the album's 6 December");
  assert.equal(openAtTodayIndex(LONG, { now, month: "2026-12", dayOf: dayIn("America/Los_Angeles") }), 4, "and so in Los Angeles");
  assert.equal(LONG.indexOf(album), 0, "the long event keeps its own line, first, where it began; nothing is reordered or hidden");
});

test("POS-1913 · the live town's 26 December: three long events on, from the 13th, the 16th and the 22nd, and the list still opens at today", () => {
  const now = new Date("2026-12-26T15:00:00.000Z");
  const long = (day) => line(`2026-12-${day}T18:00:00.000Z`, { phase: "underway", ends: "2027-01-10T18:00:00.000Z" });
  const list = [long(13), line("2026-12-14T19:00:00.000Z", { phase: "ended", past: true }), long(16), long(22),
    line("2026-12-24T19:00:00.000Z", { phase: "ended", past: true }), line("2026-12-26T20:00:00.000Z"), line("2026-12-29T19:00:00.000Z")];
  assert.equal(openAtTodayIndex(list, { now, month: "2026-12", dayOf: dayIn("UTC") }), 5, "today's own line, not the 13th");
});

test("POS-1913 · an evening that crosses midnight from yesterday, still open, opens first; once ended it doesn't; one from the day before yesterday doesn't", () => {
  const dayOf = dayIn("UTC"), now = new Date("2026-12-26T01:00:00.000Z");   // 01:00 on the 26th
  const evening = line("2026-12-25T21:00:00.000Z", { phase: "underway", ends: "2026-12-26T02:00:00.000Z" });
  const list = (e) => [line("2026-12-20T19:00:00.000Z", { phase: "ended", past: true }), e, line("2026-12-26T19:00:00.000Z")];
  assert.equal(openAtTodayIndex(list(evening), { now, month: "2026-12", dayOf }), 1, "began yesterday evening, still on past midnight: what's on");
  assert.equal(openAtTodayIndex(list({ ...evening, phase: "doors-open" }), { now, month: "2026-12", dayOf }), 1, "doors open counts too");
  assert.equal(openAtTodayIndex(list(evening), { now: new Date("2026-12-26T03:00:00.000Z"), month: "2026-12", dayOf }), 2, "its served end is behind the reader: today's line");
  assert.equal(openAtTodayIndex(list({ ...evening, phase: "ended", past: true }), { now, month: "2026-12", dayOf }), 2, "the office calls it ended");
  assert.equal(openAtTodayIndex(list({ ...evening, starts: "2026-12-24T21:00:00.000Z" }), { now, month: "2026-12", dayOf }), 2, "it began the day before yesterday");
});

test("POS-1913 · 'yesterday' is the reader's calendar day before today, across a month's and a year's end, in the reader's zone", () => {
  // New Year: 01:00 on 1 January (UTC); yesterday is 31 December
  const nye = line("2026-12-31T22:00:00.000Z", { phase: "underway", ends: "2027-01-01T03:00:00.000Z" });
  assert.equal(openAtTodayIndex([nye, line("2027-01-01T18:00:00.000Z")], { now: new Date("2027-01-01T01:00:00.000Z"), month: "2027-01", dayOf: dayIn("UTC") }), 0);
  // the same instants for a Los Angeles reader: it began 14:00 on the 31st there, and it is 17:00 on the 31st: it began TODAY, so today's first line
  assert.equal(openAtTodayIndex([nye, line("2027-01-01T18:00:00.000Z")], { now: new Date("2027-01-01T01:00:00.000Z"), month: "2026-12", dayOf: dayIn("America/Los_Angeles") }), 0);
  // 1 March 2027 (no 29 February): yesterday is the 28th
  const feb = line("2027-02-28T22:00:00.000Z", { phase: "underway", ends: "2027-03-01T03:00:00.000Z" });
  assert.equal(openAtTodayIndex([feb, line("2027-03-01T18:00:00.000Z")], { now: new Date("2027-03-01T01:00:00.000Z"), month: "2027-03", dayOf: dayIn("UTC") }), 0);
  const feb27 = line("2027-02-27T22:00:00.000Z", { phase: "underway", ends: "2027-03-01T03:00:00.000Z" });
  assert.equal(openAtTodayIndex([feb27, line("2027-03-01T18:00:00.000Z")], { now: new Date("2027-03-01T01:00:00.000Z"), month: "2027-03", dayOf: dayIn("UTC") }), 1, "the 27th is two days back");
});

test("POS-1620 · PIN the opt-in: the calendar's own pages open a phone's list at today; the Bulletin's board (its panel opens later) does not; the island asks the rule once", () => {
  const month = read("src", "components", "CalendarMonth.astro"), panel = read("src", "components", "CalendarPanel.astro");
  assert.match(month, /data-open-today=\{openAtToday \? "" : undefined\}/, "the month carries the opt-in");
  assert.match(month, /openAtToday = false/, "off unless a page asks");
  assert.match(month, /data-starts=\{e\.starts\} data-ends=\{e\.ends \?\? undefined\} data-phase=\{e\.phase \?\? undefined\}/, "each list line carries what the rule reads");
  assert.match(month, /openAtTodayIndex\(/, "the island asks the rule");
  for (const guard of [/month\.hasAttribute\("data-open-today"\)/, /getComputedStyle\(agenda\)\.display !== "none"/, /!location\.hash/, /nav\?\.type !== "back_forward"/, /window\.scrollY === 0/])
    assert.match(month, guard, `the island opens at today only when ${guard}`);
  assert.match(month, /behavior: "instant"/, "a jump, not an animation over the page's smooth scrolling");
  assert.doesNotMatch(month.slice(month.indexOf("POS-1620: A PHONE OPENS AT TODAY")), /\.focus\(/, "the focus is never moved");
  assert.match(panel, /<CalendarMonth month=\{month\} openAtToday=\{openAtToday\} \/>/);
  assert.match(panel, /openAtToday = false/);
  assert.match(read("town", "pages", "calendar", "index.astro"), /<CalendarPanel calendar=\{calendar\} roll=\{roll\} openAtToday \/>/, "/calendar/ asks");
  assert.match(read("town", "pages", "calendar", "[month].astro"), /<CalendarMonth month=\{month\} openAtToday \/>/, "a month's page asks");
  assert.match(read("town", "pages", "bulletin", "index.astro"), /<CalendarPanel calendar=\{calendar\} roll=\{roll\} \/>/, "the Bulletin's board does not");
});
