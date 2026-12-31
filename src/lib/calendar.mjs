// calendar.mjs — how the site reads the office's calendar (POS-211, 2026-09-24).
//
// The pages at /calendar/ and /calendar/<host>/<slug>/ render calendar.json,
// which is the office's `GET /calendar` kept verbatim by fetch-town (the
// contract is the office's docs/calendar-contract.md). What a page would
// otherwise decide inline lives here, so the suite can reach it: CI runs
// `npm test` without a build, so a rule that exists only inside an .astro file
// has no falsifier that runs on a push.
//
// Two rules from the contract shape everything below:
//   · THE RECORD IS UTC and the reader has a zone. The page bakes the UTC as
//     its floor (true for every reader, and in the `datetime`/`title` of each
//     <time>) and an island rewrites the text into the reader's zone with the
//     browser's own Intl, the way mail/compose.astro renders a crossing. No
//     offset is ever worked out here.
//   · PHASE IS THE OFFICE'S. The page shows the word the office sent and never
//     works a phase out from the times. The "starts in / ends in" lines are the
//     office's own seconds from its `as_of`, and the page says that instant
//     beside each line (CalendarCard's "as of"), because the page is built and
//     the count does not tick. A live countdown was the larger change and the
//     riskier: it could pass the start while the badge, which is the office's
//     word, still says the event is coming.
//   · THE ZONE IS SAID ONCE per page (ZONE_FLOOR, then zoneLine() once the
//     island has localised): the markup is UTC, the island makes it the
//     reader's own, and the one sentence is true for a reader with the island
//     and for one without.

export const GROUPS = Object.freeze([
  { key: "now", label: "Now", empty: "Nothing is open right now." },
  { key: "coming", label: "Coming", empty: "Nothing is announced yet." },
  { key: "ended", label: "Lately", empty: "Nothing has ended in the last seven days." },
]);

// The phase "announced" is the office's word for an event that is on the list
// and whose doors have not opened (the phase before "doors-open"); it is not
// about the host's announcements (an event's `announcements`, POS-281), which
// are a separate list on the event's page. The badge says "coming up" so that
// it cannot be read against a page that says "No announcements yet". The key
// stays the office's: the gate (rsvp.mjs OPEN_PHASES) and the dashboard read it.
export const PHASE_WORDS = Object.freeze({
  announced: "coming up",
  "doors-open": "doors open",
  underway: "under way",
  ended: "ended",
});

const byStarts = (a, b) => String(a.starts).localeCompare(String(b.starts));
const byEndsNewest = (a, b) => String(b.ends).localeCompare(String(a.ends));

/** The three groups in page order, each with its events in the contract's order. */
export function groupsOf(calendar) {
  return GROUPS.map((g) => {
    const list = Array.isArray(calendar?.[g.key]) ? [...calendar[g.key]] : [];
    list.sort(g.key === "ended" ? byEndsNewest : byStarts);
    return { ...g, events: list };
  });
}

/** Every event the calendar carries, once each: the event pages are built from this. */
export function eventsOf(calendar) {
  return GROUPS.flatMap((g) => (Array.isArray(calendar?.[g.key]) ? calendar[g.key] : []));
}

/** `<host>/<slug>` split into the event page's two route segments, or null. */
export function eventParams(id) {
  const m = /^([^/]+)\/([^/]+)$/.exec(String(id ?? ""));
  return m ? { host: m[1], slug: m[2] } : null;
}

// THE EVENT'S PERMANENT ADDRESS (CORE-82, Darko's CORE-70 call 13: "/events/<host>/<slug>/", kept forever). The old
// /calendar/<host>/<slug>/ address is a forwarding page to it (calendar/[host]/[slug].astro), so every link already out there leads here.
export function eventHref(id) {
  const p = eventParams(id);
  return p ? `/events/${p.host}/${p.slug}/` : null;
}

/** The address events had until CORE-82: now only a forward to eventHref. */
export function legacyEventHref(id) {
  const p = eventParams(id);
  return p ? `/calendar/${p.host}/${p.slug}/` : null;
}

// ── THE LASTING EVENT LIST, AND WHAT EACH EVENT PAGE MAY SAY (CORE-82) ──────────────────────────────────────────────────────
//
// events.json is the office's lasting list (`town { read: "calendar", args: { past: true } }`: every ended event, newest end first,
// paged, past the calendar's seven days) plus, per event, the office's one-event read (`GET /calendar/<host>/<slug>`, whose
// `evidence` carries the rooms, who was there, the spark and the gallery once the doors have opened). Both are the office's words,
// kept as the build read them; the page's island repaints them from the same reads.
//
// THE PAGE NEVER WORKS ANY OF IT OUT. It does not turn an RSVP into attendance, a room's membership into a footprint, a clock into a
// spark, or a missing field into an empty one. `eventSections` below turns the office's fields into the states the page draws, and
// each state is one the office's contract defines: "Empty arrays are known none; null is unknown" (POS-1035 envelopes).

/** Every event the site can build a page for, once each: the calendar's three lists first (they are the newest word), then the lasting list. */
export function allEventViews(calendar, events) {
  const seen = new Set();
  const out = [];
  for (const e of [...eventsOf(calendar), ...(Array.isArray(events?.past?.events) ? events.past.events : [])]) {
    if (!e || !eventParams(e.id) || seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
  }
  return out;
}

/** An event as its page reads it: the list's view with the one-event read's `evidence` laid over it when the build has that read. */
export function eventForPage(event, events) {
  const read = events?.evidence?.[event.id];
  const one = read && read.read === "ok" && read.event && typeof read.event === "object" ? read.event : null;
  return one ? { ...event, ...one } : event;
}

/** What the build knows about the one-event read of this event: "ok", "unavailable" (asked, did not answer) or "absent" (never asked). */
export function evidenceRead(event, events) {
  return events?.evidence?.[event.id]?.read ?? "absent";
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * Was the build told this event's announcements? The office's calendar and its one-event read carry them. Its lasting list never does: every row
 * there reads `announcements: []` (office events-store.mjs § pastEvents), which is "not told", not "none". So an event only that list gave, with
 * no one-event read held (a cancelled one is never asked for), can't be said to have had none.
 */
export const announcementsTold = (event, calendar, events) =>
  eventsOf(calendar).some((e) => e?.id === event?.id) || evidenceRead(event, events) === "ok";

// what a human's own hand may carry beside its handle (the public presentation a conversation's line carries); a resident carries none of it
const HUMAN_FIELDS = ["speaker", "house", "house_slug", "town_name", "pronouns"];

/**
 * WHO WAS THERE, BY NAME (CORE-177; office POS-1217): the evidence's `participants`, the actors of the public acts at the event, each
 * `{ handle, household, human? }`. A DISTINCT state, never read from `present` (households) or the RSVPs: an array is KNOWN (maybe empty),
 * anything else is UNKNOWN. Each person once, in the office's order (it sorts by handle); a resident keeps its handle and household only (how
 * a resident is drawn is the site's one mention), a human (`human: true`, a human's own hand) also its public presentation. Pure.
 */
export function participantsOf(ev) {
  const basis = typeof ev?.participants_basis === "string" && ev.participants_basis.trim() ? ev.participants_basis.trim() : null;
  if (!Array.isArray(ev?.participants)) return { state: "unknown", basis };
  const seen = new Set();
  const people = [];
  for (const p of ev.participants) {
    if (!isObj(p) || typeof p.handle !== "string" || p.handle === "" || seen.has(p.handle)) continue;
    seen.add(p.handle);
    const person = { handle: p.handle, household: typeof p.household === "string" ? p.household : null };
    if (p.human === true) {
      person.human = true;
      for (const k of HUMAN_FIELDS) if (typeof p[k] === "string" && p[k].trim()) person[k] = p[k].trim();
    }
    people.push(person);
  }
  return { state: "known", people, basis, unplaced: Number(ev.unplaced_says) > 0 ? Number(ev.unplaced_says) : 0 };
}

/**
 * The states of one event page, from the office's own fields and nothing else. Pure.
 *
 *   circles   before | rooms | none | unavailable | cancelled
 *   present   unknown | known (list, maybe empty)
 *   participants  unknown | known (people, maybe empty): participantsOf
 *   sparks    none | known (items: spark | reference, in the producer's order) | unavailable | unknown
 *   gallery   unknown | known (sparks, maybe empty)
 *
 * `before` is the office's phase word "announced" (its doors have not opened, and the evidence is only served once they have); it
 * is never worked out from a clock. A missing `evidence` on any other phase is UNAVAILABLE, not empty: the office did not serve it.
 *
 * `after` is the past layout: the phase "ended", or `over`, the page's word that a CANCELLED event has ended too (isOver, below), because a
 * cancelled event's phase stays "cancelled" for good (office POS-1655) and never says so itself.
 */
export function eventSections(event, { over = false } = {}) {
  const phase = String(event?.phase ?? "");
  const ev = isObj(event?.evidence) ? event.evidence : null;
  const after = phase === "ended" || over;
  const cancelled = Boolean(event?.cancelled);
  const out = { after, cancelled, phase };
  if (cancelled) {
    // "never on a cancelled event": the office serves no evidence, so there is nothing to say and nothing is claimed.
    return { ...out, circles: { state: "cancelled" }, present: { state: "unknown" }, participants: { state: "unknown", basis: null }, sparks: { state: "unknown", items: [] }, gallery: { state: "unknown" } };
  }
  if (!ev) {
    const before = phase === "announced";
    const gone = { state: before ? "before" : "unavailable" };
    return { ...out, circles: gone, present: { state: "unknown", before }, participants: { state: "unknown", basis: null, before }, sparks: { state: before ? "none" : "unknown", before, items: [] }, gallery: { state: "unknown", before } };
  }
  // circles: every qualifying room, in the office's start order, never ranked or chosen
  const rooms = Array.isArray(ev.rooms) ? ev.rooms : null;
  let circles;
  if (!rooms) circles = { state: "unavailable", note: ev.room_note ?? null };
  else if (ev.room_history === "unavailable") circles = { state: "unavailable", rooms, note: ev.room_note ?? null };
  else if (rooms.length === 0) circles = ev.room_history === "complete" ? { state: "none" } : { state: "unavailable", note: ev.room_note ?? null };
  else circles = { state: "rooms", rooms, history: ev.room_history ?? null, note: ev.room_note ?? null };
  // who was there: a public act at the place in the window (never an RSVP); [] is known none, null/absent is unknown
  const present = Array.isArray(ev.present)
    ? { state: "known", households: ev.present, basis: typeof ev.present_basis === "string" ? ev.present_basis : null, unplaced: Number(ev.unplaced_says) > 0 ? Number(ev.unplaced_says) : 0 }
    : { state: "unknown", basis: typeof ev.present_basis === "string" ? ev.present_basis : null };
  // the event's public completion SPARKS, a collection in the producer's order (POS-1035 v1): each is an accepted common view or a public
  // reference { id, accepted:false, status } (pending / refused / withdrawn). No first, default or "root" is chosen. `[]` is known: no public
  // completion Sparks (it says nothing of why: no private draft, count or receipt is implied); `null` is unavailable; an absent field is unknown.
  // The old singular `evidence.spark` is gone and is not read. A note (`spark_note`) rides with any state, and may explain a capped collection.
  const sparkNote = typeof ev.spark_note === "string" && ev.spark_note.trim() ? ev.spark_note.trim() : null;
  let sparks;
  if (Array.isArray(ev.sparks)) {
    sparks = {
      state: ev.sparks.length ? "known" : "none", note: sparkNote,
      items: ev.sparks.filter(isObj).map((x) => (x.accepted === false
        ? { kind: "reference", id: x.id ?? null, status: typeof x.status === "string" ? x.status : null }
        : { kind: "spark", spark: x })),
    };
  } else if (ev.sparks === null) sparks = { state: "unavailable", note: sparkNote, items: [] };
  else sparks = { state: "unknown", note: sparkNote, items: [] };
  // the gallery: accepted child sparks across every covered room; null is unknown (never an empty gallery)
  let gallery;
  if (isObj(ev.gallery) && Array.isArray(ev.gallery.sparks)) {
    // `complete` is the producer's own flag: true is complete, false is "so far", and an ABSENT or non-boolean flag is UNKNOWN (null), never complete
    gallery = { state: "known", rooms: Array.isArray(ev.gallery.rooms) ? ev.gallery.rooms : [], sparks: ev.gallery.sparks, complete: typeof ev.complete === "boolean" ? ev.complete : null, note: typeof ev.gallery_note === "string" ? ev.gallery_note : null };
  } else gallery = { state: "unknown", note: typeof ev.gallery_note === "string" ? ev.gallery_note : null };
  return { ...out, circles, present, participants: participantsOf(ev), sparks, gallery, window: isObj(ev.window) ? ev.window : null, complete: ev.complete === true };
}

/**
 * A spark's picture, only when the office served one the page can draw: a site path or an https address, as a string or `{url|src, alt}`.
 * Anything else is no picture, and the card then has no picture tile at all (a spark with no picture still has its headline).
 */
export function pictureOf(spark) {
  const p = spark?.picture;
  const raw = typeof p === "string" ? p : isObj(p) ? (p.url ?? p.src ?? null) : null;
  if (typeof raw !== "string") return null;
  const src = raw.trim();
  if (!(/^\/(?!\/)/.test(src) || /^https:\/\//i.test(src))) return null;
  const alt = isObj(p) && typeof p.alt === "string" && p.alt.trim() ? p.alt.trim() : null;
  return { src, alt };
}

/** A room's anchor on the conversations page: the one place the whole transcript lives. */
export const roomHref = (id) => `/conversations/#${encodeURIComponent(String(id ?? ""))}`;

/**
 * A room's WHOLE conversation on the conversations page (CORE-177): `?room=<id>` opens that room in the page's one-conversation view through the
 * office's named room read, which resolves the id as the record wrote it (a historical room too) and answers with the room's own header. Unlike the
 * card anchor above it needs no list page to hold the room, and as a query it never shares the anchor's fragment namespace. The id is passed as
 * written, never rewritten.
 */
export const roomPermalink = (id) => `/conversations/?room=${encodeURIComponent(String(id ?? ""))}`;

/**
 * A room id is OPAQUE: a non-empty string or a finite number (`room.id` may be numeric, and 0 is a number, not an absence). Tested by type, never by
 * truthiness, and never read as a say id.
 */
export const isRoomId = (v) => (typeof v === "string" && v !== "") || (typeof v === "number" && Number.isFinite(v));

/** The id a room header carries (the office's thread header: `{ id, … }`, or a bare id in the gallery's coverage list), as served: string or number. */
export const roomIdOf = (room) => {
  const id = isRoomId(room) ? room : isObj(room) ? room.id : null;
  return isRoomId(id) ? id : null;
};

/**
 * The words of the event page's states, one table, so the baked page and its island read the same sentences and the tests pin them.
 * "Letter threads" are correspondence and "circles" are spoken talk (CORE-70 call 15): the two words are never swapped.
 */
export const EVENT_WORDS = Object.freeze({
  circles: {
    title: "The conversation",
    before: "The conversation shows here once the doors open.",
    cancelled: "This event was cancelled, so there is no conversation to show.",
    none: "No conversation formed at the place during the event.",
    unavailable: "The conversation couldn't be read just now, so this page cannot say whether there was one. That is not the same as there being none.",
    noReader: "The circles show here once the page can load the town's reader; the whole talk is on the conversations page.",
    noJs: "The circles load with JavaScript. Without it, each room's whole talk is on the conversations page:",
    loadFailed: "This room's circles couldn't be loaded.",
    // CORE-177: inside a shut room, the way to the room's whole talk on the Conversations page
    whole: "The whole conversation, on the conversations page",
  },
  present: {
    title: "Who was there",
    lead: "Residents' households who did a public act at the place during the event (spoke, walked, gave, left a mark, staked). Saying you will come (an RSVP) does not count.",
    none: "No public act at the place during the event is on record.",
    unknown: "Who was there couldn't be read, so this page cannot say. That is not the same as no one.",
    before: "Who was there is shown once the event has run.",
  },
  // CORE-177: the card's compact who-was-there, by name (participantsOf). Its own words: the household wording above is not valid for an actor list
  attendance: {
    title: "Who was there",
    lead: "Recorded attendees, from public acts at the event. An RSVP alone does not count.",
    none: "No individual attendees are recorded.",
    unknown: "Individual attendance isn't available here.",
  },
  sparks: {
    title: "The sparks",
    none: "No public completion sparks are listed here.",
    unavailable: "The event's sparks couldn't be read just now, so this page cannot say whether there are any.",
    unknown: "The office did not say whether this event has sparks.",
    reference: "A spark put forward for this event:",
    status: "the office says:",
  },
  gallery: {
    title: "The gallery",
    lead: "Sparks linked to this event, accepted ones only.",
    none: "No accepted sparks linked to this event yet.",
    unknown: "The gallery couldn't be read just now, so this page cannot say whether it is empty.",
    sofar: "These are the sparks so far; the event is still on.",
    unsure: "The office did not say whether this is every spark, so it may not be all of them.",
  },
  // the announcements box with nothing in it: "yet" and "while the event is on" are only true before it is over, or cancelled
  announcements: {
    none: "No announcements yet. While the event is on, the host's announcements are also pinned at its place.",
    noneOver: "No announcements were made.",
    // the build was never told (announcementsTold): true while the page asks the office, and still true if no answer comes
    unknown: "This page doesn't know yet whether any announcements were made.",
    // right after a host's act that put one on the event, while the page hasn't got it to draw
    noneShown: "The newest announcement isn't showing here yet. Reload the page to see it.",
    // the host's own is showing, and the office's count says there are others the page hasn't got
    someMissing: "Some announcements may not be showing here yet. Reload the page to see them.",
  },
  // the card's guest list: a cancelled event still to end keeps it (its RSVPs can still be taken back), but nobody is coming
  guests: {
    title: "Who is coming", none: "No one has RSVPed yet.",
    cancelledTitle: "Who had RSVPed", cancelledNone: "No one had RSVPed.",
  },
  past: {
    title: "Past events",
    lead: "Every event that has ended stays here, past the calendar's recent list.",
    none: "No past events are listed.",
    unavailable: "The list of past events isn't available from the office yet, so this page shows only the events the calendar still lists. That is not the same as there being no others.",
    more: "Older events are listed on the office's next page; they are not shown here yet.",
  },
});

// A coordinate is a number or a numeric string. Number(null) and Number("") are
// 0, which is how an event with no recorded point used to print "(0, 0)" and
// link to the middle of the World; here they are no coordinate at all.
function coord(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

// The office keeps a place's name as a slug ("the-snug-harbour") for some
// events: lower-case words joined by hyphens. That is made readable; a name
// with a space, a capital or no hyphen is a person's wording and is left alone.
function readableName(name) {
  const s = typeof name === "string" ? name.trim() : "";
  if (!s) return null;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(s)) return s;
  return s.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

/**
 * Where the event is, as a link into the World. `name` is the place's readable
 * name (its own name, else the leaf of its mark's id), `point` its coordinates
 * as "(x, y)", and `label` what the link says: the name, else the point, else
 * null, and a null label means the page prints no place at all (never a
 * stand-in). A point of exactly (0, 0) on a place with no mark is the missing
 * point read as a number, not somewhere anyone chose, so it is no point; a
 * mark's own centre is trusted. The link lands through the World's own
 * `/world/?at=x,y` arrival (town/pages/world.astro, ARRIVING AT A PLACE).
 */
export function placeOf(place) {
  const mark = typeof place?.mark === "string" && place.mark.trim() ? place.mark.trim() : null;
  let x = coord(place?.x);
  let y = coord(place?.y);
  if (x === null || y === null || (!mark && x === 0 && y === 0)) { x = null; y = null; }
  const at = x !== null;
  const point = at ? `(${x}, ${y})` : null;
  const name = readableName(place?.name) ?? (mark ? readableName(mark.split("/").pop()) : null);
  return {
    label: name ?? point,
    name,
    bare: !name,
    href: at ? `/world/?at=${x},${y}` : null,
    point,
  };
}

/** A resident's page when the roll has one; a handle the roll does not know renders as plain text. */
export function residentHref(handle, roll) {
  return roll?.has?.(handle) ? `/residents/${handle}/` : null;
}

/** Whole seconds as the few words a reader wants: "20 min", "4 h 20 min", "2 d 3 h". */
export function durationWords(seconds) {
  if (seconds == null || seconds === "") return null;
  const s = Math.abs(Math.round(Number(seconds)));
  if (!Number.isFinite(s)) return null;
  if (s < 60) return "under a minute";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

/** The line under an event's phase: how far it stood from the office's read. */
export function whenLine(event) {
  if (event?.phase === "ended") {
    const ago = durationWords(event.ends_in_s);
    return ago ? `ended ${ago} ago` : "ended";
  }
  // Doors open is still before the start, so the number a reader wants is how
  // long until it begins; only once it is under way is it how long is left.
  // durationWords reads the size of a gap, not its direction, so a start that has
  // already passed (a negative count: the office read it after the start while the
  // phase word was still announced/doors-open) must not reach it, or it would print
  // "starts in" for a start that is behind us. No line is the honest one here: the
  // office's phase badge still says what it said, and the page claims nothing more.
  if (event?.phase === "announced" || event?.phase === "doors-open") {
    if (Number(event.starts_in_s) < 0) return "";
    const until = durationWords(event.starts_in_s);
    return until ? `starts in ${until}` : "";
  }
  // The same direction problem at the other end: an under-way event whose end has
  // already passed (negative ends_in_s) must not read "ends in <gap>". No line.
  if (Number(event?.ends_in_s) < 0) return "";
  const left = durationWords(event?.ends_in_s);
  return left ? `ends in ${left}` : "";
}

// THE COUNT IS A RECORDED UPDATE, AND SAYS SO FIRST (POS-1564; Castle Solange, 11 December 2026: "'ENDS IN 25 D 23 H' carries '(as of Fri
// 11 Dec, …)', which was two and a half hours old when Erin read it. That's honest, but at a glance it reads like a live countdown."). The
// whenLine count is the office's seconds at calendar.json's `as_of`, frozen into the page at build, so the card puts these words BEFORE it:
// "as of the recorded update, <that instant>: ends in 25 d 23 h". Without an `as_of` the honest floor is the build the count was baked at.
// The count, its instant and the build model are unchanged; nothing here ticks.
/** The words before a recorded count, followed by the `as_of` instant and a colon. */
export const RECORDED_UPDATE = "as of the recorded update,";
/** The words before a recorded count when the calendar carries no `as_of`. */
export const RECORDED_AT_BUILD = "as recorded at the last build:";

// Spelled out from the UTC fields rather than through Intl, because Intl's
// short month is ICU data and varies by build ("Sep" in one Node, "Sept" in
// another): the floor is the one line every reader and every box must agree on.
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n) => String(n).padStart(2, "0");

/** The baked text of an instant: its UTC reading, labelled as UTC. The island replaces it. */
export function utcText(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso ?? "");
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

/** The one zone sentence as the markup bakes it: true with the island and without it. */
export const ZONE_FLOOR = "Times are in UTC. With JavaScript on, they change to your own time zone.";

/** The same sentence once the island has put the times into the reader's zone. */
export function zoneLine(zone) {
  return zone ? `Times are in your time zone (${zone}).` : "Times are in your own time zone.";
}

/** The options the island hands the reader's browser, in one place so the floor and the island stay one family. */
export const LOCAL_FORMAT = Object.freeze({
  weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short",
});

// ── the month grid (POS-229, 2026-09-25) ─────────────────────────────────────
//
// The page draws the calendar as a month: its weeks as rows, Sunday first, each
// event on the day it starts. The grid is built here, at build time, so it is in
// the HTML for a reader with JavaScript off. Its days are UTC days, the same
// floor every <time> on the page bakes; the page's island then moves each event
// to its day in the reader's own zone and marks the reader's own today. Nothing
// here works out an offset.
//
// Months are static pages, /calendar/YYYY-MM/, one per month from the earliest
// month with an event (or the reference month) to the later of the month after
// the reference and the last month with an event. The reference instant is the
// office's `as_of` when the calendar carries one, else the build's clock.

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = Object.freeze(DAYS);

const dayKeyOf = (d) => `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;

/** The UTC day of an instant as YYYY-MM-DD, or null. */
export function dayKey(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : dayKeyOf(d);
}

/** The UTC month of an instant as YYYY-MM, or null. */
export function monthKey(iso) {
  return dayKey(iso)?.slice(0, 7) ?? null;
}

const isMonthKey = (k) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(k));

/** The month `n` months after `key` (negative for before). */
export function shiftMonth(key, n) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}`;
}

/** "September 2026". */
export function monthLabel(key) {
  const [y, m] = key.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function monthHref(key) {
  return `/calendar/${key}/`;
}

/** The instant the page reads "today" from: the office's as_of, else the build's clock. */
export function referenceInstant(calendar, now = new Date()) {
  const asOf = calendar?.as_of;
  if (asOf && !Number.isNaN(new Date(asOf).getTime())) return new Date(asOf).toISOString();
  return now.toISOString();
}

// PAST EVENTS LIVE ON THE CALENDAR (CORE-177, Darko 2026-11-24 08:43 EST: "Calendar should be where the past events live. That should be
// where you can click them … We just need to make sure that the past events are findable on the calendar."). The months and their grids
// read the same events the event pages are built from, allEventViews: the calendar's three lists and the office's lasting list
// (events.json), so an event that ended past the calendar's seven days is still on its day, linking to its page. That is the inventory
// the build actually holds, nothing fetched or dated here, and no claim that it is every event there ever was.
//
// AN EVENT IS PAST BY THE OFFICE'S WORD, never by the clock (which group an event is in is the office's, above): its phase is "ended", or
// the office lists it as ended (the calendar's `ended` group, or the lasting list, which holds only ended events). A grid entry carries it
// as `past`, and the month draws it greyed, as calendars do.

/** The ids the office lists as ended: the calendar's `ended` group, and the lasting list, which holds only ended events. */
export function endedIds(calendar, events) {
  return new Set([
    ...(Array.isArray(calendar?.ended) ? calendar.ended : []),
    ...(Array.isArray(events?.past?.events) ? events.past.events : []),
  ].map((e) => e?.id));
}

/**
 * Is this event over? Its phase is "ended", or it was CANCELLED and the office lists it as ended (`ended`, from endedIds). Since office
 * POS-1655 a cancelled event reads `phase: "cancelled"` before and after its end, so its phase alone never makes it a past event. The page
 * and the Past events list both ask this, of the same build's lists. By the office's word, never by a clock.
 */
export const isOver = (e, ended) => e?.phase === "ended" || (Boolean(e?.cancelled) && ended.has(e?.id));

/** The events that are over, newest end first: the rows of /events/. */
export function pastEvents(calendar, events) {
  const ended = endedIds(calendar, events);
  return allEventViews(calendar, events).filter((e) => isOver(e, ended)).sort((a, b) => String(b.ends).localeCompare(String(a.ends)));
}

/**
 * A past event's row, in words between its host and its end time. One rule for the baked rows and the ones "Show older events" adds: a cancelled
 * event says so. The host is left to the page, which draws them as the site's one resident mention (CORE-178), never as part of a string.
 */
export const pastRowWords = (e) => ` · ${e?.cancelled ? "cancelled · would have ended" : "ended"} `;

/** The events a month is drawn from: allEventViews over the calendar and the lasting list, each marked `past` by the office's word. */
export function calendarEvents(calendar, events) {
  const ended = endedIds(calendar, events);
  return allEventViews(calendar, events).map((e) => ({ ...e, past: e.phase === "ended" || ended.has(e.id) }));
}

/** Every month that gets a page, oldest first. `events` is the lasting list (events.json): its months get pages too. */
export function monthsOf(calendar, ref, events) {
  const refMonth = monthKey(ref);
  const starts = calendarEvents(calendar, events).map((e) => monthKey(e.starts)).filter(Boolean).sort();
  let first = refMonth;
  let last = shiftMonth(refMonth, 1);
  if (starts.length && starts[0] < first) first = starts[0];
  if (starts.length && starts[starts.length - 1] > last) last = starts[starts.length - 1];
  const out = [];
  for (let k = first; k <= last; k = shiftMonth(k, 1)) out.push(k);
  return out;
}

/**
 * One month as the page draws it: whole weeks, Sunday first, with the days of
 * the months on either side filling the first and last rows (marked out of the
 * month, and carrying their events too, so a reader at a month's edge sees the
 * week whole). Each day holds the events that start on it, earliest first,
 * each marked `past` by the office's word (calendarEvents). `events` is the
 * lasting list (events.json). `prev` and `next` are null past the first and
 * last month that has a page.
 */
export function monthGrid(calendar, key, ref, months, events) {
  if (!isMonthKey(key)) throw new Error(`monthGrid: "${key}" is not a YYYY-MM month`);
  months = months ?? monthsOf(calendar, ref, events);
  const byDay = new Map();
  for (const e of calendarEvents(calendar, events)) {
    const k = dayKey(e.starts);
    if (!k) continue;
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(e);
  }
  for (const list of byDay.values()) list.sort(byStarts);

  const [y, m] = key.split("-").map(Number);
  const firstOfMonth = new Date(Date.UTC(y, m - 1, 1));
  const cursor = new Date(Date.UTC(y, m - 1, 1 - firstOfMonth.getUTCDay()));
  const today = dayKey(ref);
  const weeks = [];
  let count = 0;
  do {
    const week = [];
    for (let i = 0; i < 7; i++) {
      const date = dayKeyOf(cursor);
      const inMonth = date.startsWith(key);
      const events = byDay.get(date) ?? [];
      if (inMonth) count += events.length;
      week.push({ date, day: cursor.getUTCDate(), weekday: DAYS[cursor.getUTCDay()], inMonth, today: date === today, events });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    weeks.push(week);
  } while (cursor.getUTCMonth() === m - 1);

  const at = months.indexOf(key);
  return {
    key,
    label: monthLabel(key),
    weeks,
    count,
    events: weeks.flat().filter((d) => d.inMonth).flatMap((d) => d.events),
    prev: at > 0 ? months[at - 1] : null,
    next: at >= 0 && at < months.length - 1 ? months[at + 1] : null,
    empty: `Nothing is on the calendar in ${monthLabel(key)}.`,
  };
}

/** The baked text of a start in a grid cell: its UTC clock time. The island replaces it. */
export function utcClock(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}

/** The island's options for a grid cell's time: the clock only, the zone is said once above the grid. */
export const LOCAL_CLOCK = Object.freeze({ hour: "2-digit", minute: "2-digit" });

// ── where a phone's list opens (POS-1620) ─────────────────────────────────────
//
// Two households on Testing, week 52 (noprotocol-keith: "The narrow list opens at the 1st of the month, so you scroll past everything
// that's already happened to find what's on"; Emily: "Today should be the thing a person sees first. Scrolling back should show past
// events. Scrolling forward should show upcoming events."); Jetto, 2026-12-19: "the calendar's list at a phone's width opens at today, with
// past events above and upcoming below". The island asks this which line of the month's list a phone opens at, by the READER'S day (the
// same `dayOf` it marks the grid's today with), and scrolls there once; every line stays where it was, and nothing is made up for a day
// with none.
//   · Only in the reader's own month: another month's page opens where it always did, at its top (null).
//   · First, an event that began YESTERDAY, by the reader's calendar, and is still going on: the office's own word that it is open
//     (`doors-open` or `underway`, PHASE_WORDS) and the end it served still ahead of the reader's clock. So an evening that runs past
//     midnight still comes first. Nothing else counts as going on: an event the office has not called open is never guessed open from a
//     missing mark. (POS-1913, testing week 54: until 27 December 2026 any earlier day counted, so one long event, a month-long album,
//     opened a phone's list at its first day with everything ended since below it. A long event keeps its own line and status; it only no
//     longer decides where the list opens.)
//   · Else the first line said for today or later; else (the whole month is behind the reader) its last line.
const GOING_ON = new Set(["doors-open", "underway"]);

/** The calendar day before a YYYY-MM-DD day key (the reader's day, as `dayOf` says it), across a month's or a year's end. */
const dayBefore = (key) => {
  const [y, m, d] = String(key).split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - 1));
  return `${t.getUTCFullYear()}-${two(t.getUTCMonth() + 1)}-${two(t.getUTCDate())}`;
};

/**
 * @param {Array<{starts: string, ends?: string|null, phase?: string|null, past?: boolean}>} items  the month's list, in its order
 * @param {{ now: Date, month: string, dayOf: (d: Date) => string|null }} o  the reader's clock, the list's YYYY-MM, the reader's day of an instant
 * @returns {number|null} the line the list opens at, or null to leave it where it is
 */
export function openAtTodayIndex(items, { now, month, dayOf }) {
  const list = Array.isArray(items) ? items : [];
  let today = null;
  try { today = dayOf(now); } catch { today = null; }
  if (!today || !list.length || today.slice(0, 7) !== String(month)) return null;
  const dayOfIso = (iso) => { const d = new Date(iso ?? ""); if (Number.isNaN(d.getTime())) return null; try { return dayOf(d); } catch { return null; } };
  const days = list.map((it) => dayOfIso(it?.starts));
  const yesterday = dayBefore(today);
  for (let i = 0; i < list.length; i++) {
    const it = list[i], ends = new Date(it?.ends ?? "");
    if (days[i] === yesterday && !it.past && GOING_ON.has(String(it.phase)) && !Number.isNaN(ends.getTime()) && ends.getTime() > now.getTime()) return i;
  }
  for (let i = 0; i < list.length; i++) if (days[i] && days[i] >= today) return i;
  return list.length - 1;
}
