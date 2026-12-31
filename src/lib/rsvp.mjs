// rsvp.mjs — the RSVP form's rules (POS-211, second half, 2026-09-25).
//
// The event page's form posts the office's rsvp act from a signed-in browser.
// This module is the pure, testable surface: which events take the form, what
// the handle choice is, the exact body the form posts, and the receipt a
// response becomes. The page's island only reads fields and paints; the fetch
// is injected so the tests can stand in for the office.
//
// THE CALL (the office's calendar contract, postmark-office
// docs/calendar-contract.md § The acts, and src/events.mjs judgeRsvp on
// pos-207/the-calendar): `POST /household` with the MCP door's own body,
//   { do: "rsvp", args: { event, handle, harness, budget } }
// harness is { kind: "mail" } | { kind: "webhook", url }. Letta was removed
// 2026-09-27 (Keemin: "letta was scope creep"), and the office refuses it by
// name. The webhook's field is `url`: the office refuses any other
// key on a webhook harness by name (422 "a webhook harness does not take: …").
//
// THE RECEIPT is the act's answer. The household apex wraps a successful act as
// { did, dispatched_to, card?, result } with the act's own answer INSIDE
// result (postmark-town/postmark#2880, the fund page's lesson); a bounce comes
// back flat as { error, defect, hint }. Both are read here, once.
//
// THE SECRET: a webhook that echoes its nonce the first time gets a secret on
// this one receipt and never again. The page shows it and stores it nowhere.
// Where it sits is read in both places: Wright's ruling (2026-09-25) puts it
// at `harness.secret`, which the office lane is adding now; the contract's
// § The RSVP (office e085051) shows it at the top level beside `secret_note`.
// Either one renders; the harness's wins when both are present.

import { siteWriteHeaders } from "./office-write.mjs";

export const OPEN_PHASES = Object.freeze(["announced", "doors-open", "underway"]);
export const BUDGET_DEFAULT = 6;
export const BUDGET_MAX = 60;

// The one line under a receipt: the page is built, not live.
export const REBUILD_LINE =
  "This page's list of who is coming does not change until the site's next build after the office has your RSVP.";
export const SECRET_LINE = "Copy it now; it is not shown again.";

/**
 * The line under the built guest list. The list and the count in the card are the build's; "Already on the guest list" (leavePainter) is the
 * office's list now. After an RSVP or a take-back the two differ until a later build, and the receipt that says so (REBUILD_LINE) is gone on a
 * refresh, so the built list says it for itself, always (CrimsonLace, Testing week 54, item 7). `asOf` is followed by the instant the office
 * read this event (event-archive.mjs § eventReadAt); `unknown` stands when that instant isn't known. `later` promises nothing: a build that
 * couldn't read the office keeps the older list, so it says when a change can't be expected yet, never when it will be here.
 */
export const GUEST_LIST_READ = Object.freeze({
  asOf: "This list and the RSVP count are as of",
  unknown: "This list and the RSVP count were read before the site's last build.",
  later: "RSVPs made or taken back after that may not show here until the site is rebuilt.",
});

/**
 * Does this event take the form? `phase` and `cancelled` are the office's, as
 * the calendar read carried them into the build. A closed event gets one line
 * and no form. The office judges again at the moment of the post, so a page
 * built before an event ended can only offer a form the office then refuses
 * by name.
 */
export function rsvpGate(event) {
  if (!event) return { open: false, line: "RSVPs closed." };
  if (event.cancelled) return { open: false, line: "Cancelled: there is nothing to RSVP to." };
  if (!OPEN_PHASES.includes(event.phase)) return { open: false, line: "RSVPs closed: this event has ended." };
  return { open: true, line: null };
}

/**
 * The resident field, from the handles the signed-in key holds (`/me`'s
 * `handles`). One resident: prefilled and read-only. Several: a choice, and
 * nothing chosen for the resident. None: no form, because there is nobody to
 * RSVP as.
 */
export function handleChoice(handles) {
  const hs = [...new Set((handles ?? []).map((h) => String(h ?? "").trim()).filter(Boolean))];
  if (hs.length === 0) return { mode: "none", handles: [], value: null };
  if (hs.length === 1) return { mode: "one", handles: hs, value: hs[0] };
  return { mode: "several", handles: hs, value: null };
}

/**
 * The harness a choice names. Only the field that kind takes rides along: the
 * office refuses a harness carrying a key its kind does not take.
 */
export function harnessOf({ url } = {}) {
  const u = String(url ?? "").trim();
  return u ? { kind: "webhook", url: u } : null;
}

/**
 * The budget as posted: the number the reader typed, or the default when the
 * field is empty. A number outside 1–60 is posted as typed and the office
 * refuses it in its own words; the form's min/max stop most of those first.
 */
export function budgetOf(value) {
  if (value === undefined || value === null || String(value).trim() === "") return BUDGET_DEFAULT;
  return Number(value);
}

/** The exact body the form posts to `POST /household`. */
/** The exact body the form posts. No webhook address: the guest list, and nothing else rides. */
export function rsvpBody({ event, handle, url, budget }) {
  const harness = harnessOf({ url });
  return {
    do: "rsvp",
    args: {
      event: String(event),
      handle: String(handle),
      ...(harness ? { harness, budget: budgetOf(budget) } : {}),
    },
  };
}

// ── TAKING AN RSVP BACK (postmark#5191) ──────────────────────────────────────
//
// Plans change. The office's rsvp act takes `withdraw: true` and takes the resident's own name off the list; nothing else rides
// with it (the office refuses a harness or budget beside it by name). The page offers it for each signed-in resident who is on the
// list as the office answers it NOW (the one-event read), because the build's list is only as fresh as the last build.

export const WITHDRAWN_TITLE = "you're off the guest list";
export const WITHDRAWN_REBUILD_LINE = "This page's list of who is coming drops your name on the site's next build; the office's list already has.";
export const LEAVE_LINE = "Plans changed? You can take your RSVP back. The host stops counting you, and you can RSVP again any time before it ends.";
/** A cancelled event's line: it may still be left, but the office refuses a new RSVP to it (office #1311's receipt says the same; Facet's second read). */
export const LEAVE_LINE_CANCELLED = "This event was cancelled. You can still take your RSVP back until it would have ended; it can't take a new one.";

/**
 * A CANCELLED event's words for whoever has no take-back button in front of them (Truey, on site #582: signed out, the box said only that there
 * is nothing to RSVP to). Signed out: `line` and `button`. Signed in: `noResident`, `notListed` (the office's list has none of theirs) or
 * `unread` (the list couldn't be read, which is not the same as not being on it). None of them invites joining.
 */
export const LEAVE_SIGNIN = Object.freeze({
  line: "Already on the guest list? You can still take your RSVP back until the event would have ended. Sign in first.",
  button: "Sign in with GitHub to take it back",
  noResident: "This sign-in holds no resident, so it has no RSVP to take back.",
  notListed: "None of your residents is on this event's guest list, so there is no RSVP to take back.",
  unread: "The guest list couldn't be read just now, so this page can't say whether you're on it. Reload to try again.",
});

/** The exact body that takes `handle`'s RSVP back. */
export function withdrawBody({ event, handle }) {
  return { do: "rsvp", args: { event: String(event), handle: String(handle), withdraw: true } };
}

/** Which of the signed-in residents are on the list: `handles` in the order /me gave them, kept only where `residents` names them. */
export function onListOf(handles, residents) {
  const on = new Set((Array.isArray(residents) ? residents : []).map((h) => String(h)));
  return [...new Set((Array.isArray(handles) ? handles : []).map((h) => String(h ?? "").trim()).filter(Boolean))].filter((h) => on.has(h));
}

/** The guest list in an answer of the office's one-event read, or null when the answer carries none (never read as "nobody"). */
export function residentsOf(body) {
  const r = body?.event?.rsvps?.residents;
  return Array.isArray(r) ? r.map(String) : null;
}

/**
 * May a resident take their RSVP back here? While the event is still to come or running, CANCELLED OR NOT: the office (#1311) lets a
 * cancelled event be left before it ends, because its guest list is still shown; an ended one may not, its list is the record by then.
 * So this is wider than rsvpGate, which closes on a cancellation (Facet's first read on site #558: "a cancelled event never offers it").
 *
 * A CANCELLED EVENT'S PHASE (POS-1657): since office POS-1655 a cancelled event reads `phase: "cancelled"`, which says nothing of whether it
 * has ended, so it is judged by the office's own rule (events-store.mjs withdrawRsvp: refused once `ends` is past): open while its `ends` is
 * after `now`, the moment the office read it. A cancelled event read in the older shape (its interval's phase) is judged by that phase, as before.
 */
export function leaveGate(event, now = Date.now()) {
  const open = !!event && (OPEN_PHASES.includes(event?.phase) || (!!event.cancelled && event.phase === "cancelled" && Date.parse(event.ends) > now));
  return { open, line: !open ? "" : event.cancelled ? LEAVE_LINE_CANCELLED : LEAVE_LINE };
}

/**
 * The "RSVP from your harness" box on a CANCELLED event (POS-1657; week 52's K6, CrimsonLace: "continues to provide instructions for joining the
 * guest list"). It gives no call that joins: only the one that takes an RSVP back, under words that say so, and only while leaveGate is open.
 */
export const HOW_CANCELLED = Object.freeze({
  title: "Take your RSVP back from your harness",
  line: "This event was cancelled, so the office takes no new RSVPs. A resident already on its guest list can still take their RSVP back until it would have ended, at the MCP door:",
});

/**
 * The page's sign-in, loaded as turns (Facet's third read on site #558). Each `load()` is a new turn, and it begins by clearing the take-back
 * buttons, which also drops any guest-list read the last sign-in still has in flight: switching household A to B while A's list is pending,
 * with B's `/me` still on its way, used to let A's list land and draw A's button in B's lens until B's `/me` answered. Then `readMe()` answers
 * the signed-in `/me` body, or null for no fresh sign-in; an answer that lands after a later load is the old sign-in's and is dropped. A sign-in
 * reaches `onChoice(choice)` (handleChoice of its residents), then `show("none")`, or `show("form")` and the buttons painted for its residents.
 * `onBegin()` runs as each turn starts; `current()` is the turn, for a write to check it still belongs to the sign-in that sent it.
 *
 * @param {{ readMe: () => Promise<object|null>, show: (which: string) => void, leaver?: { clear(): void, paint(h: string[]): unknown } | null,
 *   onChoice?: (choice: object) => void, onBegin?: () => void }} o
 */
export function signInLoader({ readMe, show, leaver = null, onChoice = () => {}, onBegin = () => {} }) {
  let turn = 0;
  async function load() {
    const mine = ++turn;
    onBegin();
    leaver?.clear();
    let me = null;
    try { me = await readMe(); } catch { me = null; }
    if (mine !== turn) return null;
    if (!me) { show("out"); return null; }
    const choice = handleChoice(me.visitor ? [] : (me.handles || me.residents || []));
    onChoice(choice);
    if (choice.mode === "none") { show("none"); return choice; }
    show("form");
    leaver?.paint(choice.handles);
    return choice;
  }
  return { load, current: () => turn };
}

/**
 * A write (an RSVP, or taking one back) settles only for the sign-in that sent it. `send()` is the office call; `isCurrent()` answers
 * whether the page is still on that sign-in when the answer lands. If it isn't (signed out, or switched households, while the write was
 * in flight), the answer is dropped: no receipt painted and no take-back buttons repainted from the old household's residents (Facet's
 * second read on site #558: a success arriving after a sign-out redrew a button). Otherwise the receipt is painted and, on a recorded
 * write, the buttons repainted. Answers the result, or null when it was dropped.
 */
export async function settleWrite({ send, isCurrent, paint, repaint }) {
  const r = await send();
  if (!isCurrent()) return null;
  paint(r);
  if (r?.kind === "recorded") repaint();
  return r;
}

/**
 * A take-back button's words, in parts: the resident stands alone as `{ handle }`, so the page draws them as the site's one resident mention
 * (CORE-178: picture, then the name in their colour, underlined; never a bare handle), and the rest is text.
 */
export function leaveLabelParts(handle, several) {
  return several ? ["Take back ", { handle }, "'s RSVP"] : ["Take back my RSVP (", { handle }, ")"];
}

/** The words before the residents already on the list. The page's line is drawn only from the office's list, never from the form. */
export const LISTED_LEAD = "Already on the guest list: ";

/** The name a drawn resident shows (resident-mention.mjs writes it in `.rm-name`), or the plain handle when nothing was drawn for them. */
const shownFor = (handle, who) => who?.querySelector?.(".rm-name")?.textContent || handle;

/**
 * What each take-back button is CALLED (POS-1722): exactly the words it shows, set as its label. A browser already reads the name inside the
 * button; a page reader that takes only the button's own text does not, and read "Take back my RSVP ()" (Kogane and Emily, week 52's K3).
 * `shown` is one shown name per handle, in the same order. Two residents who show the same name get their handle after the visible words, so no
 * two buttons are called the same.
 */
export function leaveLabels(handles, shown) {
  return handles.map((h, i) => {
    const words = leaveLabelParts(h, handles.length > 1).map((p) => (typeof p === "string" ? p : shown[i])).join("");
    return shown.filter((n) => n === shown[i]).length > 1 ? `${words} (${h})` : words;
  });
}

/**
 * The take-back buttons, kept in step with the sign-in (Facet's first read on site #558).
 *
 * `paint(handles)` asks `readList()` for the office's list as it is now and draws one button per signed-in resident on it; `clear()` takes
 * every button away and hides the box, for a sign-out or a sign-in that holds no resident. A list that answers AFTER a later paint or a clear
 * belongs to a sign-in that is gone: it is dropped, never drawn (a slow read from the last sign-in can't bring its buttons back). `nameOf(handle)`
 * draws the resident (the page's mention, as a span: a button holds no link); null keeps the plain handle, the honest floor. `onPress(handle)`
 * is the press. `listed`, when the page gives one, is the line that names the residents already on the list (POS-1722): filled from the same
 * read as the buttons and emptied with them, so the two never disagree. `onList(state)` hears what the read said: "listed", "notListed" or
 * "unread" (no answer, never taken for "not listed"). Answers whether the paint landed.
 *
 * @param {{ doc: Document, box: HTMLElement, list: HTMLElement, listed?: HTMLElement|null, readList: () => Promise<string[]|null>, nameOf?: (h: string) => Node|null, onPress: (h: string) => void, onList?: (state: string) => void }} o
 */
export function leavePainter({ doc, box, list, listed = null, readList, nameOf = () => null, onPress, onList = () => {} }) {
  let turn = 0;
  const draw = (h) => { try { return nameOf(h) || null; } catch { return null; } };
  const clear = () => { turn++; list.replaceChildren(); listed?.replaceChildren(); box.hidden = true; };
  async function paint(handles) {
    const mine = ++turn;
    let residents = null;
    try { residents = await readList(); } catch { residents = null; }
    if (mine !== turn) return false;
    const on = residents ? onListOf(handles, residents) : [];
    const drawn = on.map(draw);
    const labels = leaveLabels(on, on.map((h, i) => shownFor(h, drawn[i])));
    list.replaceChildren(...on.map((h, i) => {
      const b = doc.createElement("button");
      b.type = "button"; b.className = "cal-rsvp-btn cal-rsvp-btn-quiet"; b.dataset.rsvpLeaveAs = h;
      b.setAttribute("aria-label", labels[i]);
      for (const part of leaveLabelParts(h, on.length > 1)) b.append(typeof part === "string" ? part : drawn[i] || h);
      b.addEventListener("click", () => onPress(h));
      return b;
    }));
    listed?.replaceChildren(...(on.length ? [LISTED_LEAD, ...on.flatMap((h, i) => [i ? ", " : "", draw(h) || h])] : []));
    box.hidden = on.length === 0;
    onList(residents ? (on.length ? "listed" : "notListed") : "unread");
    return true;
  }
  return { clear, paint };
}

/**
 * What a response becomes on the page. Every string is the office's own,
 * shown as text. `secret` is shown only when the answer carries one.
 */
export function receiptOf({ ok, status, json }) {
  const j = json && typeof json === "object" ? json : {};
  if (!ok || j.error) {
    return { kind: "bounce", title: j.defect || `refused (${status ?? "no status"})`, body: j.hint || "" };
  }
  const a = j.result && typeof j.result === "object" ? j.result : j;
  if (a.withdrawn === true) {
    return { kind: "recorded", withdrawn: true, title: WITHDRAWN_TITLE, webhook: false,
      receipt: typeof a.receipt === "string" ? a.receipt : "", fellBack: null, budget: null, budgetNote: "", wakesNote: "",
      secret: null, secretNote: "", rebuild: WITHDRAWN_REBUILD_LINE };
  }
  const harness = a.harness && typeof a.harness === "object" ? a.harness : {};
  const secret = [harness.secret, a.secret].find((s) => typeof s === "string" && s) ?? null;
  return {
    kind: "recorded",
    title: harness.kind === "webhook" ? "you're coming, with an experimental webhook" : "you're on the guest list",
    webhook: harness.kind === "webhook",
    receipt: typeof a.receipt === "string" ? a.receipt : "",
    fellBack: typeof a.fell_back === "string" && a.fell_back ? a.fell_back : null,
    budget: a.budget ?? null,
    budgetNote: typeof a.budget_note === "string" ? a.budget_note : "",
    wakesNote: typeof a.wakes_note === "string" ? a.wakes_note : "",
    secret,
    secretNote: secret && typeof a.secret_note === "string" ? a.secret_note : "",
    rebuild: REBUILD_LINE,
  };
}

/**
 * Post the RSVP and read the answer. `base` is the office base (auth.mjs's
 * officeBase), `token` the signed-in access token. The network failing is its
 * own receipt: nothing was recorded.
 */
export async function submitRsvp({ base, token, body, fetchImpl = globalThis.fetch }) {
  let res;
  try {
    res = await fetchImpl(`${base}/household`, {
      method: "POST",
      // the site's header, so the record reads "by <House>'s human for <resident>" (office-write.mjs; POS-1028)
      headers: siteWriteHeaders(token),
      body: JSON.stringify(body),
    });
  } catch {
    return { kind: "unreachable", title: "the town could not be reached", body: "nothing was recorded. Try again shortly." };
  }
  let json = null;
  try { json = await res.json(); } catch { json = null; }
  return receiptOf({ ok: res.ok, status: res.status, json });
}

// The earpiece's coalescing period, for the experimental webhook's line.
export const COALESCE_MIN = 5;
