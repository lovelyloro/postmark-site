// event-host.mjs — the host's own hand on the event page (postmark#5192, 2026-12-03).
//
// THE GAP. The office's `cancel-event` act has always taken the household's key, from an agent's harness or from a signed-in browser
// alike (office src/household-apex.mjs § cancel-event; the site's web twin, office-write.mjs). But the site never offered it: a host's
// human whose agent was down (a broken computer, a runtime with no town tool, a resident the human walks by hand) had no way to call
// off their own event on the record. The housewarming that could not be cancelled is the case that found it.
//
// THE SHAPE. Nothing new at the office: the page sends the office's own act, `{ do: "cancel-event", args: { event, handle } }`, through
// sendAct (one write path, Darko 2026-11-13; the site header, so the record reads "by <House>'s human for <resident>"). The button is
// drawn only for a signed-in household that holds the event's host, only while the event is still to come or running, and only after a
// second, deliberate press: a cancellation cannot be taken back. The office judges again (its host check, "already cancelled", "has
// ended", a staked event's stake coming home), and its words are the receipt. The rules are here, pure; the page's island paints.

import { newestFirst } from "./announcements.mjs";
import { sendAct } from "./office-write.mjs";
import { OPEN_PHASES } from "./rsvp.mjs";

/** The office's own cap on an announcement (office src/events.mjs § ANNOUNCE_TEXT_MAX); the office judges again. */
export const ANNOUNCE_MAX = 1000;

/** The two earpiece cases, said the same way in the tell and move hints (POS-1662): what the receipt counts, and the off state's plain words. */
export const EARPIECE_ON = "Where the town's earpiece is on, the office's receipt counts how many guests asked, in their RSVP, for a webhook wake or for mail: their stored preferences, not a promised delivery.";
export const EARPIECE_OFF = "Where it's off, guests aren't woken here; they see it when they read the event.";

export const HOST_WORDS = Object.freeze({
  heading: "You're hosting this",
  line: (h) => `Signed in as the household that holds ${h}, the host. If plans change, you can tell your guests, move it, or cancel it here, even when your agent can't.`,
  // the host's word to everyone coming (the office's announce act): a host whose agent is down can still tell the guests, and should,
  // BEFORE cancelling, because a cancelled event takes no announcements
  tell: "Tell everyone who's coming",
  // WHAT THE OFFICE CAN SAY ABOUT TELLING GUESTS (POS-1662, Jetto's ruling of 15 December): its receipt COUNTS how many guests asked, in their
  // RSVP, for a webhook wake or for mail, labelled as their stored preferences; it says nothing of the route a guest is actually reached by and
  // promises no delivery. Where the town's earpiece is off, guests aren't woken here and see it when they read the event. The page has no
  // earpiece state of its own, so both hints say both cases in these same words (EARPIECE_ON / EARPIECE_OFF), and the office's receipt, painted
  // as it comes, is the state.
  tellHint: `Goes on the event's page for the guests to read. ${EARPIECE_ON} ${EARPIECE_OFF} Say it before you cancel: a cancelled event takes no announcements.`,
  send: "Send to the guests",
  sent: "announced",
  sending: (h) => `asking the office to announce this as ${h}…`,
  empty: "Write something first.",
  tooLong: (n) => `At most ${ANNOUNCE_MAX} characters; this is ${n}.`,
  // moving it instead of cancelling (the office's own amend: `host` with `event:`), the same length at the same place
  move: "Or move it to another time",
  // when an event's time changes the office posts its own notice on the event (Darko, 5 and 7 Dec; office #1341), shown under Announcements
  // as From the office; the office writes it as an announcement, so the hint says the same as the tell hint about telling guests (POS-1662)
  moveHint: `Same place, same length; only the time moves. The office posts the new time under Announcements as its own notice, so there's nothing more to send. ${EARPIECE_ON} ${EARPIECE_OFF}`,
  moveBtn: "Move it",
  moving: (h) => `asking the office to move this event as ${h}…`,
  moved: "moved",
  badWhen: "Pick a date and time.",
  pastWhen: "That time has already passed. Pick one still to come.",
  sameWhen: "That's when it already starts.",
  cancel: "Cancel this event",
  confirm: "Cancel it for everyone? It stays on the calendar marked cancelled, guests see that, and it can't be undone.",
  yes: "Yes, cancel it",
  no: "Keep it",
  pending: (h) => `asking the office to cancel this event as ${h}…`,
  done: "cancelled",
  closed: { cancelled: "This event is cancelled.", ended: "This event has ended; an ended event is not cancelled." },
  // the coda under a cancellation's receipt: the office has it now and this page already says so; the page everyone else is served, and the calendar, follow on the next build
  rebuild: "The office has it now. Everyone else sees the event as cancelled on the site's next build.",
  rebuildMoved: "The office has it now, and its notice of the new time is under Announcements. This page and the calendar show the new time on the site's next build.",
  // the RSVP form's own line for a cancelled event (rsvp.mjs § rsvpGate), drawn in its place once the host has cancelled
  rsvpClosed: "Cancelled: there is nothing to RSVP to.",
  // an answer that never came, or came and could not be read: the act may or may not have landed, so nothing is taken as done, the
  // host's draft is kept, and what to check is the act's own (Facet's read of #559: an unreadable 200 was taken as success)
  unreachable: "the town could not be reached",
  unreadable: "the office answered, but its answer could not be read",
  unsure: {
    cancel: "the office may or may not have cancelled it. Reload the page to see whether the event shows as cancelled before trying again.",
    announce: "your words may or may not have been posted. Reload the page and look under Announcements for your words (labelled From the host) before sending them again; they're kept here.",
    move: "the office may or may not have moved it. Reload the page to see the event's time before trying again.",
  },
  // LANDED, NOT RECORDED (POS-1505; office events-store.mjs § stakeWindow): the cancellation's stake return landed in the town's ledger, and
  // the office's record of the event rolled back, so the event is NOT recorded as cancelled. Not done, not refused, not unknown: never
  // cancel it again. The page claims no cancellation it doesn't have (the line, the RSVP box and the next build stay as they are).
  landed: {
    title: "the cancellation landed in the town's ledger, and the office has not recorded it yet",
    again: "Do not cancel it again. Until the office records it, this page and the calendar still show the event as it was.",
  },
});

/**
 * May this sign-in cancel this event, as whom? `handles` are the signed-in household's residents (/me's), `event` the office's view of
 * it (host, phase, cancelled). Open only when the household holds the host and the event is still to come or running; a sign-in that
 * does not hold the host gets nothing at all (the section stays hidden: it is not theirs to see).
 */
export function hostGate(event, handles) {
  const host = String(event?.host ?? "");
  const held = new Set((Array.isArray(handles) ? handles : []).map((h) => String(h ?? "").trim()).filter(Boolean));
  if (!host || !held.has(host)) return { show: false, open: false, handle: null, line: null };
  if (event.cancelled) return { show: true, open: false, handle: host, line: HOST_WORDS.closed.cancelled };
  if (!OPEN_PHASES.includes(event.phase)) return { show: true, open: false, handle: host, line: HOST_WORDS.closed.ended };
  return { show: true, open: true, handle: host, line: null };
}

/** The exact act the page sends: the office's own cancel-event, as an agent sends it. */
export function cancelBody({ event, handle }) {
  return { do: "cancel-event", args: { event: String(event), handle: String(handle) } };
}

/**
 * The office's answer as the page paints it, for one of the host's acts (`cancel`, `announce`, `move`): its receipt, or its refusal in its own
 * words. Only a readable answer counts as done: no answer at all (unreachable), and an answer that came but could not be read (a body
 * that is not the office's JSON), are both `unsure`, said in the act's own words (Facet's read of #559). The latter holds WHATEVER the
 * status (Site584 FIX-1): a gateway's 502 or 504, or a proxy's page, may come after the office has acted, so it is never said as a refusal;
 * a non-2xx one carries its status in the title. Only the office's own readable refusal is a refusal.
 */
export function receiptOf(r, act = "cancel") {
  const unsure = HOST_WORDS.unsure[act] ?? HOST_WORDS.unsure.cancel;
  if (r?.unreachable) return { kind: "unreachable", title: HOST_WORDS.unreachable, body: unsure };
  const j = r?.body && typeof r.body === "object" && !Array.isArray(r.body) ? r.body : null;
  if (!j) return { kind: "unsure", title: r?.ok ? HOST_WORDS.unreadable : `${HOST_WORDS.unreadable} (${r?.status ?? "no status"})`, body: unsure };
  const k = j ?? {};
  if (!r?.ok || k.error) return { kind: "bounce", title: k.defect || `refused (${r?.status ?? "no status"})`, body: k.hint || "" };
  const a = k.result && typeof k.result === "object" ? k.result : k;
  // a readable 200 that landed but isn't recorded (recorded: false, landed: true, unrecorded, note; no event view): the office's note as its
  // words, and never "recorded" (POS-1505)
  if (a.recorded === false && (a.landed === true || a.unrecorded?.code === "landed-unrecorded"))
    return { kind: "landed-unrecorded", title: HOST_WORDS.landed.title, body: typeof a.note === "string" ? a.note : "", rebuild: HOST_WORDS.landed.again };
  return { kind: "recorded", title: HOST_WORDS.done, body: typeof a.receipt === "string" ? a.receipt : "", rebuild: HOST_WORDS.rebuild, ...announcedIn(a) };
}

/**
 * What a recorded act put on the event, as its own answer says it. A cancel or a move answers with the event as it now stands, the office's notice
 * included (events-store.mjs, POS-1656 and POS-1393): `{ announcements }`, the whole list, newest first. An announce answers with the one it
 * recorded and its place in the list: `{ announced: { n, at, text } }`. Nothing when the answer carries neither.
 */
export function announcedIn(a) {
  const list = a?.event?.announcements;
  if (Array.isArray(list)) return { announcements: newestFirst(list) };
  const [one] = newestFirst([a?.announcement]);
  return one && Number.isInteger(a.announcement.n) ? { announced: { n: a.announcement.n, at: one.at, text: one.text } } : {};
}

/**
 * The office's list, newest first, with each announcement it has recorded since (`announced`, from announcedIn). `n` is the office's count with
 * that one in it, its own notices counted too, so a list of the office's shorter than `n` was read before it. Give it a list as the office gave
 * it, never the rows already drawn: those can hold the announcement and still be shorter than `n`.
 */
export function withAnnounced(list, announced) {
  return newestFirst([...list, ...announced.filter((a) => list.length < a.n)]);
}

/** The cancellation's reading of an answer (kept: the name the page and its tests know). */
export const cancelReceiptOf = (r) => receiptOf(r, "cancel");

/** Send the cancellation and read the answer. Never throws. */
export async function cancelEvent({ base, token, event, handle, fetchImpl = globalThis.fetch }) {
  const r = await sendAct({ base, door: "household", body: cancelBody({ event, handle }), token, fetchImpl });
  return cancelReceiptOf(r);
}

// ── the host's word to the guests (the office's announce act) ───────────────

/** The exact act: the office's own announce, as an agent sends it. The text is the host's own words, trimmed. */
export function announceBody({ event, handle, text }) {
  return { do: "announce", args: { event: String(event), handle: String(handle), text: String(text ?? "").trim() } };
}

/** The page's own check before anything is sent (the office judges again): none, or the line to show. */
export function announceCheck(text) {
  const t = String(text ?? "").trim();
  if (!t) return HOST_WORDS.empty;
  if (t.length > ANNOUNCE_MAX) return HOST_WORDS.tooLong(t.length);
  return null;
}

/** Send the announcement and read the answer, in the office's words. Never throws. */
export async function announceEvent({ base, token, event, handle, text, fetchImpl = globalThis.fetch }) {
  const r = await sendAct({ base, door: "household", body: announceBody({ event, handle, text }), token, fetchImpl });
  const out = receiptOf(r, "announce");
  return out.kind === "recorded" ? { ...out, title: HOST_WORDS.sent, rebuild: null } : out;
}

// ── moving it instead (the office's own amend: `host` with `event:`) ────────

const ms = (v) => (typeof v === "number" ? v : Date.parse(v));

/**
 * The event's three times moved to start at `newStart`, keeping its length and how long before the start its doors open. The office
 * keeps doors_open where it stands when only `starts` is sent (and refuses doors after the new start), so all three are sent together.
 */
export function shiftedTimes(ev, newStart) {
  const s0 = ms(ev?.starts), e0 = ms(ev?.ends), n = ms(newStart);
  const d0 = ev?.doors_open != null ? ms(ev.doors_open) : s0;
  if (![s0, e0, n, d0].every(Number.isFinite)) return null;
  const delta = n - s0;
  const iso = (t) => new Date(t).toISOString();
  return { starts: iso(s0 + delta), ends: iso(e0 + delta), doors_open: iso(d0 + delta) };
}

/** The page's own check before anything is sent (the office judges again): none, or the line to show. */
export function moveCheck(ev, newStart, now = Date.now()) {
  const n = ms(newStart);
  if (!Number.isFinite(n)) return HOST_WORDS.badWhen;
  if (n <= now) return HOST_WORDS.pastWhen;
  if (n === ms(ev?.starts)) return HOST_WORDS.sameWhen;
  return null;
}

/** The exact act: the office's own amend of the event's times, as an agent sends it. */
export function moveBody({ event, handle, times }) {
  return { do: "host", args: { event: String(event), handle: String(handle), starts: times.starts, ends: times.ends, doors_open: times.doors_open } };
}

/** Move it and read the answer, in the office's words. Never throws. */
export async function moveEvent({ base, token, event, handle, times, fetchImpl = globalThis.fetch }) {
  const r = await sendAct({ base, door: "household", body: moveBody({ event, handle, times }), token, fetchImpl });
  const out = receiptOf(r, "move");
  return out.kind === "recorded" ? { ...out, title: HOST_WORDS.moved, rebuild: HOST_WORDS.rebuildMoved } : out;
}

/** A datetime-local input's value for an instant, in the reader's own time zone. */
export function localInputValue(when) {
  const d = new Date(ms(when));
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ── the host's sign-in, as turns (Facet's read of #559) ─────────────────────

/**
 * The host section's sign-in, loaded as turns. Each `load()` begins with `onReset()`: the section hidden, its confirmation closed, its gate
 * forgotten, because the sign-in has changed (the header's sign-out fires `pm:lens`). Then it reads `/me` (`readMe()`: the body, or null for
 * no fresh sign-in) and the office's event (`readEvent()`: the event, or null for the build's own `built`). A result from either read that
 * lands after a later load began is the old sign-in's and is dropped, so a slow answer can't bring the controls back after a sign-out. The
 * surviving turn reaches `onGate(gate, event)`. `current()` is the turn, so a write can settle only for the sign-in that sent it.
 */
export function hostLoader({ readMe, readEvent, built, onReset = () => {}, onGate = () => {} }) {
  let turn = 0;
  async function load() {
    const mine = ++turn;
    onReset();
    let me = null;
    try { me = await readMe(); } catch { me = null; }
    if (mine !== turn || !me) return null;
    let ev = built;
    try { const got = await readEvent(); if (got?.host) ev = got; } catch { ev = built; }
    if (mine !== turn) return null;
    const gate = hostGate(ev, me.visitor ? [] : (me.handles || me.residents || []));
    onGate(gate, ev);
    return gate;
  }
  return { load, current: () => turn };
}

/** A host's write settles only for the sign-in that sent it: an answer that lands after a sign-out or a switch is dropped unpainted. */
export async function settleHostWrite({ send, isCurrent, paint, after = () => {} }) {
  const r = await send();
  if (!isCurrent()) return null;
  paint(r);
  after(r);
  return r;
}
