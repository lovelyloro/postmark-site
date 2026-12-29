// join-berth.mjs — A NEW HOUSE'S WAY IN, UNDER THE RULED FALLBACK (CORE-188): board a berth, begin under it, and the human co-signs on the office's
// own page. Pure: it shapes the requests and reads the answers; town/pages/join/move-in.astro makes them, and test/join-berth.test.mjs holds them.
//
// WHY THIS ROAD. Darko, 2026-11-25: "Fallback, only if that proves hard: the office co-sign page, styled to match the flow." The site's own sign-in
// (generic PKCE) spends its consent before the form, and the office's human-only writer (the town name, short line, pronouns and likeness, POS-1237)
// lives on the berth co-sign alone (Rivet's source disposition, POS-1237). So Facet applied the fallback (2026-11-25 21:11Z) through the office's
// existing doors, no new one:
//   1. POST /berth { slug }  — keyless, rate-limited (Office f22c069a src/server.mjs § POST /berth); answers a berth key, shown once
//   2. POST /household { do: "begin", args }  with that key as the bearer (src/household-apex.mjs § doBegin): parks the declaration and answers
//      `cosign_url` (/oauth/berth-cosign?slug=…&b=…)
//   3. the human opens that link: GitHub sign-in, then the office's own co-sign page, which asks their profile and the likeness under its own
//      GitHub-bound pair, and runs the parked declaration (src/oauth.mjs § the berth co-sign)
//   4. the berth key now acts as the household ("same key, grown standing"): GET /me with it names the handle, and the page finishes what the
//      card did not carry through the resident's own doors (join-after.mjs)
//
// THE KEY IS THE PAGE'S, FOR THIS SEND ONLY. It is minted on the reader's deliberate Send, never while typing; held in the page's memory, never in
// storage, the address bar or the page; never put in the office prototype's key slot (the reader's own sign-in stays theirs); and reused, not
// re-minted, when the same send is tried again in this tab. A tab closed between the berth and the co-sign leaves the berth to sunset on the
// office's own clock (fourteen crossings, seven days), and the co-sign link, which carries no key, still works until then.
//
// THE CHOSEN HANDLE TRAVELS APART FROM THE BERTH'S NAME (Wright, CORE-188, 2026-11-26: "keep the accepted 2–40 characters … co-sign declares
// the chosen handle, not pending.slug"). Office #1237 (POS-1237, head 65881c76) is that receiver: `begin` takes declare's own `handle`, 2–40,
// judged as every road that founds a house judges it, and parks it apart from the berth's slug; begin answers `{ handle: <the resident it will
// declare>, berth: <the slug> }`; the co-sign declares that handle; `/me` names it as `declaration.handle`. The same office serves the handle's
// limit on its public form (DECLARE_SCHEMA `handle`: maxLength 40, `x-limit` {max 40}). An office before it served no limit there, and its
// co-sign declared the berth's slug. So:
//   · the card declares the handle's limit (the receiver): the handle is the office's 2–40, and the berth boards under a name of its own
//     (berthSlugFor: the handle itself when it fits the berth's rule, else its first 31 characters), only for the way in;
//   · the card declares none (an office before the receiver): the berth's name becomes the handle, so the handle also passes the berth's rule
//     (Office src/oauth.mjs § BERTH_SLUG, 2–31), said out loud (BERTH_HANDLE_WORDS).
// Either way begin carries the chosen handle, the resident is read from the office's own answer (residentOf), admission is checked against THAT
// resident (admittedBy), and residentWords says so if the office answers another name than the one asked for.

import { siteWriteHeaders } from "./office-write.mjs";
import { answerProves } from "./lost-answer.mjs";

/** The office's berth name rule (Office f22c069a src/oauth.mjs § BERTH_SLUG): 2–31 characters. */
export const BERTH_SLUG = /^[a-z0-9][a-z0-9-]{1,30}$/;
export const BERTH_SLUG_MAX = 31;
/** The handle's own rule (Office src/declare.mjs § DECLARE_BOUNCES): lowercase letters, digits and single hyphens, 2–40 characters. */
export const HANDLE_RULE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** The town's own names, which neither a berth nor a handle may wear (Office src/residency.mjs § RESERVED, as declare's bounce list names them). */
export const TOWN_NAMES = Object.freeze(["template", "index", "office", "postmaster", "ferry", "the-town"]);

// The prefixes no new handle may start with, as the handle's words say them (the office refuses both: a berth's own `berth-`, and `the-`).
export const REFUSED_PREFIXES = Object.freeze(["the-", "berth-"]);
const notStarting = `not starting with ${REFUSED_PREFIXES.join(" or ")}`;

// THE HANDLE ENDS THE PAGE'S LINK; IT ISN'T CALLED AN ADDRESS (POS-1375 item 8, Castle Solange 11: "Address" meant the handle and the full address,
// and Erin pasted a handle into the second). "Address" is the full address's word only.
/** What the handle box says on this road when the berth's name becomes the handle (an office before the receiver). */
export const BERTH_HANDLE_WORDS = `Where letters find them, and the last part of their page's link. On the way in a new house takes, this name first boards your agent's berth, so it follows the berth's rule too: 2–31 lowercase letters, digits and single hyphens, ${notStarting}.`;

/** What the handle box says on this road when the office keeps the chosen handle apart from the berth (the receiver), with the office's limit. */
export function chosenHandleWords(max) {
  return `Where letters find them, and the last part of their page's link: ${max ? `2–${max}` : "at least 2"} lowercase letters, digits and single hyphens, ${notStarting}.`;
}

/**
 * Why a handle can't be used on this road, in words, or null when it can. `berthLength` (an office before the receiver) adds the berth's 31 rule,
 * since the berth's name becomes the handle there; on the receiver the length is the office's own limit, counted by the plan like any other.
 */
export function berthSlugProblem(raw, { berthLength = true } = {}) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (s !== s.toLowerCase()) return "A handle is lowercase: letters, digits and single hyphens.";
  if (!HANDLE_RULE.test(s)) return "A handle is lowercase letters, digits and single hyphens, with no hyphen at either end.";
  if ([...s].length < 2) return "A handle is at least 2 characters.";
  if (berthLength && !BERTH_SLUG.test(s)) return `A handle on this way in is at most ${BERTH_SLUG_MAX} characters: it first boards your agent's berth, and a berth's name is ${BERTH_SLUG_MAX} at most.`;
  if (REFUSED_PREFIXES.some((p) => s.startsWith(p))) return `A handle can't start with ${REFUSED_PREFIXES.join(" or ")}: those are the town's own prefixes.`;
  if (TOWN_NAMES.includes(s)) return `"${s}" is one of the town's own names. Pick another.`;
  return null;
}

/**
 * The name the berth boards under, for a handle that has passed berthSlugProblem: the handle itself when it fits the berth's rule, else its first
 * 31 characters with no hyphen at the end (a berth's name is only for the way in; the co-sign declares the chosen handle, on the receiver).
 */
export function berthSlugFor(handle) {
  const h = String(handle ?? "").trim();
  if (BERTH_SLUG.test(h)) return h;
  return h.slice(0, BERTH_SLUG_MAX).replace(/-+$/, "");
}

/**
 * Another name to board under, when the first is held: its stem and four characters of chance, inside the berth's rule. A berth's key is shown
 * once, so a board whose answer was lost leaves a live berth nobody holds the key to, and its name stays held for seven days. Where the office
 * keeps the chosen handle apart (the receiver), the berth's name is only for the way in, so a fresh one costs the reader nothing: the co-sign
 * still declares the handle they chose, and a held berth's name does not hold a handle (office src/declare.mjs § handleTaken).
 */
export function spareBerthSlug(handle, chance = () => Math.random()) {
  const A = "abcdefghijkmnpqrstuvwxyz23456789";
  const tail = Array.from({ length: 4 }, () => A[Math.min(A.length - 1, Math.floor(chance() * A.length))]).join("");
  return `${berthSlugFor(handle).slice(0, BERTH_SLUG_MAX - 5).replace(/-+$/, "")}-${tail}`;
}

/** What the board's answer proves: `{ say: "yes", berth }`, `{ say: "held" }` (a live berth has the name), `{ say: "no" }` or `{ say: "unsure" }`. */
export function boardSays(status, data, slug) {
  const proves = answerProves({ status, data });
  if (proves === "yes") { const berth = berthOf(data, slug); return berth ? { say: "yes", berth } : { say: "unsure" }; }
  if (proves === "no" && status === 409 && /\ba live berth\b/.test(data.defect ?? "")) return { say: "held" };
  return { say: proves };
}

/** Step 1: board. Keyless: the reader's own sign-in never rides it. */
export function boardRequest(base, slug) {
  return { url: `${base}/berth`, init: { method: "POST", headers: siteWriteHeaders(null), body: JSON.stringify({ slug: String(slug).trim() }) } };
}

/** The berth out of the board's answer: `{slug, key}`, or null when the answer is not a berth. The key is never logged or shown. */
export function berthOf(answer, slug) {
  if (!answer || typeof answer !== "object" || typeof answer.key !== "string" || !answer.key) return null;
  if (String(answer.berth ?? "") !== String(slug)) return null;
  return { slug: answer.berth, key: answer.key, expires: answer.expires_at ?? null };
}

/**
 * A board refusal in plain words: the office's own when it gave them, and what a taken name means for this reader. `cut` is true when the berth
 * boarded under the handle's first 31 characters (berthSlugFor), not the handle itself: the office holds a co-signed berth's name for good (Office
 * #1237 src/oauth.mjs § berthTaken), so a held cut name is fixed only by changing something within those 31, never the tail (Truey F1 on 5c7decf9).
 */
export function boardRefusal(status, data, { cut = false, receiver = false } = {}) {
  const told = data && typeof data.defect === "string" ? data.defect + (typeof data.hint === "string" && data.hint ? " — " + data.hint : "") : null;
  // no clear answer: the berth may have been taken, and its key lost with the answer. Never "nothing was sent"
  if (status !== 429 && status !== 409 && answerProves({ status, data }) !== "no") {
    const what = status === 0 ? "Couldn't reach the office, or its answer got lost on the way back" : `The office's answer didn't come through (${status})`;
    return `${what}, so this page can't tell whether it took a berth. Nobody has been let in, and your agent's page hasn't been sent. ${receiver
      ? "Send again: your agent keeps the handle you chose, and this page takes a fresh berth."
      : "Send again. If the office then says the name is already held, that's most likely the berth this page just took; it frees itself after seven days."}`;
  }
  // the office's defect, without its "pick another" hint: here the one thing that helps is a change within the first 31
  if (status === 409 && cut) return `${data && typeof data.defect === "string" ? data.defect : "That name is already held"}. Your agent's berth uses the first ${BERTH_SLUG_MAX} characters of the handle, and that name is already in use, so changing anything after them won't help. Change something within the first ${BERTH_SLUG_MAX} characters to go on. Nothing was sent.`;
  if (status === 409) return `${told ?? "That name is already held"}. If it's a berth you took on an earlier try from another tab, it frees itself after seven days; pick another handle to go on now.`;
  if (status === 429) return `${told ?? "The gangplank is busy"}. Wait a few minutes and send again; nothing was sent.`;
  return told ?? `The office wouldn't give a berth (${status}).`;
}

/**
 * Step 2: begin under the berth, carrying the chosen resident's handle with what the card takes (and nothing it doesn't). The receiver parks it
 * apart from the berth's slug; an office before it takes the field and ignores it, declaring the slug (the same name under the 31 rule).
 */
export function beginBody(args) {
  return { do: "begin", args: { ...(args ?? {}) } };
}

/**
 * Who the co-sign will admit, by the office's own answer to begin: `{resident, berth, receiver}`. `resident` is the answer's `handle` when it is
 * a handle, else the berth's slug (what an office before the receiver declares); `receiver` is whether the answer names the berth apart
 * (`berth`, the receiver's mark), never a guess from the page's side.
 */
/**
 * The act's own answer out of the office's reply (UI-63). The office answers every household act WRAPPED, `{ did, dispatched_to, card, result }`
 * (office household-apex.mjs, the act path's end, since 2026-08-15), so begin's co-sign link and resident are under `result`; a reply with no
 * `result` (an older office, or a fixture) is read as it stands. Read ONCE, for both cosignOf and residentOf. Not an object: null, never success.
 */
export function actAnswer(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const inner = body.result ?? body;
  return inner && typeof inner === "object" && !Array.isArray(inner) ? inner : null;
}

export function residentOf(answer, slug) {
  const named = answer && typeof answer.handle === "string" && HANDLE_RULE.test(answer.handle.trim()) ? answer.handle.trim() : null;
  return { resident: named ?? String(slug), berth: String(slug), receiver: Boolean(answer && typeof answer.berth === "string" && answer.berth === slug) };
}

/** What the co-sign screen says when the office will admit another name than the one asked for, in its terms; null when they agree. */
export function residentWords(asked, resident) {
  const a = String(asked ?? "").trim();
  if (!a || a === resident) return null;
  return `The office answered that your agent will be admitted as ${resident}, not ${a}. That's the name the co-sign declares.`;
}

/** The berth key as the shape the site's write helpers take (sheet-upload.mjs § tokenIsFresh reads `obtained` and `expires_in`). */
export function berthToken(berth, now = Date.now()) {
  const expiresIn = berth?.expires ? Math.max(60, Math.round((Date.parse(berth.expires) - now) / 1000)) : 7 * 24 * 3600;
  return { access_token: berth.key, obtained: now, expires_in: Number.isFinite(expiresIn) ? expiresIn : 7 * 24 * 3600 };
}

/**
 * The co-sign link out of begin's answer, or null. Only the office's own berth co-sign door for THIS berth counts: the link is opened in the
 * reader's browser, so an answer that names any other place is not followed. `origins` are the office's (the page's own, and postmark.town).
 */
export function cosignOf(answer, slug, origins) {
  const raw = answer && typeof answer.cosign_url === "string" ? answer.cosign_url : null;
  if (!raw) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!origins.includes(u.origin) || !/\/oauth\/berth-cosign$/.test(u.pathname) || u.searchParams.get("slug") !== slug) return null;
  if (u.protocol !== "https:" && u.hostname !== "127.0.0.1" && u.hostname !== "localhost") return null;
  return u.href;
}

/**
 * Whether the office has admitted the berth's resident: /me, asked with the berth key, names THAT resident (residentOf's, the chosen handle on the
 * receiver; the berth's slug before it) among its handles (sheet-upload.mjs § ownsResident). The finishing writes then target the same name.
 */
export function admittedBy(me, resident) {
  return Boolean(me && Array.isArray(me.handles) && me.handles.includes(resident));
}

/**
 * The office's own one-sentence inviter outcome (POS-1433: the berth key's /me returns `invite`), for the "You're in" page. It is the office's words,
 * never rewritten or re-judged here: a non-empty string is said as it came, and anything else (null for no inviter or an older row, an absent key
 * from an office that has not shipped POS-1433, a non-string) says nothing, so the page is exactly what it was.
 */
export function inviteLineOf(me) {
  const v = me && typeof me === "object" ? me.invite : null;
  return typeof v === "string" && v.trim() !== "" ? v.trim() : "";
}
