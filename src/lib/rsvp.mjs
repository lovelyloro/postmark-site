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
