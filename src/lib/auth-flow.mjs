// auth-flow.mjs — ONE sign-in road for every entry point (POS-1467): the header's Sign in (PostmarkLayout) and the World's
// (WorldSignIn) begin here, and the root callback (PostmarkLayout, on "/") finishes here.
//
// WHY (grey-donovan, the week 50 testers' thread, 8 December: "A human can't sign in on UAT"): a browser kept a client id the
// office no longer knew, and sign-in went to authorize with it, which refuses an unknown client with no way back. On the
// office's contract (POS-1466, Rivet): GET <office>/oauth/client-check?client_id=…&redirect_uri=… answers 200 {"valid": true|false}.
//   · a cached id the office confirms for this exact callback is REUSED, with no registration;
//   · a confirmed miss (only a 200 whose JSON `valid` is the boolean false) registers ONCE, and that id is cached;
//   · no cached id registers as it always has;
//   · anything else (a refused, malformed or unreadable answer, a 400, 429 or 503, the network, Access) is not a miss: nothing is
//     registered, nothing is retried, and the reader stays on the site (the entry point says sign-in is unavailable).
// The office caps registration at ten an hour per caller, so a loop here would lock a browser out. A registration refused at that
// limit is the one failure that says more: the door names the limit and when to try again (§ THE REGISTRATION LIMIT, POS-1590).
//
// A FLOW IS ITS OWN, NOT THE SHARED CACHE'S: the office base, the client id and the exact callback a sign-in began with are
// frozen beside its PKCE state in THIS tab's sessionStorage (KEYS.flow), and the callback exchanges with exactly those. Another
// tab rewriting the shared client id, or a later office-base override, cannot retarget a flow already under way. The callback
// never registers. A sign-in begun before this build (its state and verifier, no flow record) finishes as it would have.
//
// Pure apart from what it is handed: the browser passes localStorage, sessionStorage, fetch and crypto; the tests pass fakes.

import { KEYS, buildAuthorizeUrl, officeBase } from "./auth.mjs";

/** The registration the site has always sent (RFC 7591): a public client with the one callback. */
export const registration = (redirectUri) => ({
  client_name: "postmark.town", redirect_uris: [redirectUri],
  token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
});

/** The office's pair check for <base>: both parameters, exactly as authorize will be sent them. */
export function clientCheckUrl(base, clientId, redirectUri) {
  return `${base}/oauth/client-check?${new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri })}`;
}

/** "valid", "miss" or "error". Only a 200 with a JSON body whose `valid` is a boolean decides; false alone is a miss. */
export async function checkClient({ base, clientId, redirectUri, fetchImpl = globalThis.fetch }) {
  let res;
  try { res = await fetchImpl(clientCheckUrl(base, clientId, redirectUri), { method: "GET", headers: { accept: "application/json" }, cache: "no-store" }); }
  catch { return "error"; }
  if (!res || res.status !== 200) return "error";
  let body;
  try { body = await res.json(); } catch { return "error"; }
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.valid !== "boolean") return "error";
  return body.valid ? "valid" : "miss";
}

// ── THE REGISTRATION LIMIT (POS-1590, on the office's POS-1589 contract) ─────────────────────────────────────────────────────────────
// The office takes ten registrations per address per rolling hour, refused attempts included, and refuses the eleventh with
// 429 {"error":"slow_down", …} and Retry-After: <seconds>, exposed to the browser. When many browsers behind one address go stale
// together (a rebuilt store, another office), each registers once, and the eleventh is refused. That browser is now TOLD: its door
// names the limit and when to try again, and it registers NOWHERE until then, however often it is clicked and in whichever of its
// tabs (the wait is kept in localStorage, KEYS.registerWait, per office base, and held by the page itself too, so a refused write
// still stops this page's next click). A cached id the office still confirms is used as ever, wait or no wait: the wait only stands
// between a sign-in and a NEW registration; and a pair check that can't say, during a wait, goes on saying the wait. When the wait is
// over nothing registers by itself; the next click does. A refusal with no usable Retry-After waits the office's whole hour, and says
// so. A time of day is named to the minute AT OR AFTER the end, never before it.
/** The limit, as the office states it (POS-1589). */
export const REGISTRATION_LIMIT = Object.freeze({ attempts: 10, per: "address", windowSeconds: 3600 });
/** The wait the site states when the refusal names none it can use: the office's whole rolling hour. */
export const FALLBACK_WAIT_SECONDS = 3600;

/** A Retry-After the site honours: a whole number of seconds, 1 to a day; anything else (absent, a date, nonsense) is null. */
export function retryAfterSeconds(value) {
  const s = typeof value === "string" ? value.trim() : "";
  if (!/^\d{1,6}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 86400 ? n : null;
}

/** The office refused a registration at its limit: wait until `until` (ms); `supplied` says whether the office said so or the site did. */
export class RegistrationWait extends Error {
  constructor({ base, until, supplied }) {
    super("registration limit: wait");
    this.name = "RegistrationWait";
    Object.assign(this, { base, until, supplied: !!supplied });
  }
}

// This page's own memory of each wait it has been told, beside the stored one: a browser that refuses the stored write (a full or
// forbidden localStorage) still knows the wait for as long as the page is open, so its next click doesn't register and extend it.
// Keyed by the storage it was handed, so each fake storage in the tests (and each real one) has its own.
const heldWaits = new WeakMap();
const held = (storage) => { let m = heldWaits.get(storage); if (!m) heldWaits.set(storage, (m = new Map())); return m; };

/** The wait standing for `base` now: the later of the stored and the held one; a lapsed one is forgotten. */
function readWait(storage, base, now) {
  const t = now();
  let w = null;
  try { w = JSON.parse(storage.getItem(KEYS.registerWait) || "null"); } catch { w = null; }
  if (!w || typeof w !== "object" || w.base !== base || typeof w.until !== "number") w = null;
  else if (w.until <= t) { try { storage.removeItem(KEYS.registerWait); } catch { /* it lapses anyway */ } w = null; }
  const h = held(storage).get(base) ?? null;
  if (h && h.until <= t) held(storage).delete(base);
  const live = [w, h && h.until > t ? h : null].filter(Boolean).sort((a, b) => b.until - a.until)[0];
  return live ? new RegistrationWait(live) : null;
}

/** A refusal at the limit, remembered by this page and, where the browser allows, kept for its other tabs and later pages. */
function keepWait(storage, e) {
  const w = { base: e.base, until: e.until, supplied: e.supplied };
  held(storage).set(w.base, w);
  try { storage.setItem(KEYS.registerWait, JSON.stringify(w)); } catch { /* this page still holds it */ }
}

function forgetWait(storage, base) {
  held(storage).delete(base);
  try { storage.removeItem(KEYS.registerWait); } catch { /* none kept */ }
}

/**
 * The words a door shows instead of its "Sign in" while a wait stands: the limit, and when to try again. Its button's own text, so
 * what a reader sees is what a screen reader names. `clock` writes a time of day for the reader (their own zone).
 */
export function waitLabel(wait, { now = Date.now(), clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) } = {}) {
  const limit = `Sign-in limit: ${REGISTRATION_LIMIT.attempts} registrations an hour per ${REGISTRATION_LIMIT.per}.`;
  const secs = Math.max(1, Math.ceil((wait.until - now) / 1000));
  // a time of day names minutes only, so it names the first whole minute AT OR AFTER the end, never one before it (the gate itself
  // stays on the true deadline)
  const at = clock(Math.ceil(wait.until / 60_000) * 60_000);
  if (!wait.supplied) return `${limit} Try again in an hour, at ${at}`;
  return secs < 120 ? `${limit} Try again in ${secs} second${secs === 1 ? "" : "s"}` : `${limit} Try again at ${at}`;
}

const waitTimers = new WeakMap();
/**
 * A door shows a standing wait on its own button (its text is its accessible name, so what is seen is what is named) and gets its own
 * words back when the wait is over. Nothing registers then: the next click does. Both doors (PostmarkLayout, WorldSignIn) call this.
 */
export function showWait(button, wait, { label, now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  clearTimer(waitTimers.get(button));
  button.textContent = waitLabel(wait, { now: now() });
  button.dataset.signinWait = String(wait.until);
  waitTimers.set(button, setTimer(() => { button.textContent = label; delete button.dataset.signinWait; }, Math.max(0, wait.until - now())));
}

/**
 * One registration at <base>; its client id, or a throw (a refusal, or an answer with no id). A refusal at the office's limit (429) is a
 * RegistrationWait carrying when to try again: its Retry-After, or the stated fallback.
 */
export async function registerClient({ base, redirectUri, fetchImpl = globalThis.fetch, now = () => Date.now() }) {
  const res = await fetchImpl(`${base}/oauth/register`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(registration(redirectUri)),
  });
  if (res && res.status === 429) {
    let header = null;
    try { header = res.headers?.get?.("retry-after") ?? null; } catch { header = null; }
    const secs = retryAfterSeconds(header);
    throw new RegistrationWait({ base, until: now() + (secs ?? FALLBACK_WAIT_SECONDS) * 1000, supplied: secs !== null });
  }
  if (!res || !res.ok) throw new Error("register " + (res ? res.status : "unreachable"));
  let id = null;
  try { id = (await res.json())?.client_id; } catch { id = null; }
  if (typeof id !== "string" || !id) throw new Error("register: no client_id");
  return id;
}

/**
 * The client id this sign-in uses: the cached one if the office confirms it for this callback, else (a confirmed miss, or none
 * cached) one fresh registration, cached. Throws, having registered nothing, when the check cannot say, or (a RegistrationWait) when
 * a registration is needed while the office's limit still stands for this base, or the check cannot say while it stands; a refusal at
 * the limit is kept (stored, and held by this page), so it stands for every later click and tab until it is over.
 */
export async function chooseClient({ base, redirectUri, storage, fetchImpl = globalThis.fetch, now = () => Date.now() }) {
  let cached = null;
  try { cached = storage.getItem(KEYS.client); } catch { cached = null; }
  if (cached) {
    const verdict = await checkClient({ base, clientId: cached, redirectUri, fetchImpl });
    if (verdict === "valid") return cached;
    // a check that can't say verifies nothing and registers nothing; when a wait is known, the door goes on saying it rather than
    // trading it for the generic failure (the reader still can't register before it ends)
    if (verdict !== "miss") throw readWait(storage, base, now) ?? new Error("client-check: no answer to act on");
  }
  const waiting = readWait(storage, base, now);
  if (waiting) throw waiting;
  let id;
  try { id = await registerClient({ base, redirectUri, fetchImpl, now }); }
  catch (e) {
    if (e instanceof RegistrationWait) keepWait(storage, e);
    throw e;
  }
  forgetWait(storage, base);
  try { storage.setItem(KEYS.client, id); } catch { /* the flow below still carries it */ }
  return id;
}

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const rand = (cryptoImpl) => { const a = new Uint8Array(32); cryptoImpl.getRandomValues(a); return b64url(a.buffer); };
const challenge = async (v, cryptoImpl) => b64url(await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode(v)));

/**
 * Begin a sign-in: choose the client at the office base read ONCE now, then freeze that base, the client and the callback beside
 * this tab's PKCE state. Returns the authorize URL to go to; throws (writing nothing) when no client can be had, so the caller
 * stays on the page.
 */
export async function beginSignIn({ redirectUri, returnTo, local, session, fetchImpl = globalThis.fetch, cryptoImpl = globalThis.crypto, now = () => Date.now() }) {
  const base = officeBase(local);
  const clientId = await chooseClient({ base, redirectUri, storage: local, fetchImpl, now });
  const verifier = rand(cryptoImpl);
  const state = rand(cryptoImpl);
  const codeChallenge = await challenge(verifier, cryptoImpl);
  session.setItem(KEYS.verifier, verifier);
  session.setItem(KEYS.state, state);
  session.setItem(KEYS.returnTo, returnTo);
  session.setItem(KEYS.flow, JSON.stringify({ state, base, clientId, redirectUri }));
  return buildAuthorizeUrl({ authorizeEndpoint: `${base}/oauth/authorize`, clientId, redirectUri, codeChallenge, state });
}

/**
 * Finish the callback `cb` ({ code, state }): exchange the code with exactly the base, client and callback this tab's flow began
 * with; a sign-in begun before this build (no flow record, its state matching) with what it would have used. Never registers.
 * Returns { matched: false } when this tab began no such sign-in, else { matched: true, token } (token null when the exchange
 * failed). The attempt's transient keys are cleared either way once matched.
 */
export async function finishSignIn({ cb, redirectUri, local, session, fetchImpl = globalThis.fetch, now = () => Date.now() }) {
  let flow = null;
  try { flow = JSON.parse(session.getItem(KEYS.flow) || "null"); } catch { flow = null; }
  let use = null;
  if (flow && typeof flow === "object") {
    if (flow.state === cb.state && typeof flow.base === "string" && typeof flow.clientId === "string" && flow.clientId && typeof flow.redirectUri === "string")
      use = { tokenUrl: `${flow.base}/oauth/token`, clientId: flow.clientId, redirectUri: flow.redirectUri };
  } else if (cb.state === session.getItem(KEYS.state)) {
    use = { tokenUrl: `${officeBase(local)}/oauth/token`, clientId: local.getItem(KEYS.client), redirectUri };
  }
  if (!use) return { matched: false };
  const verifier = session.getItem(KEYS.verifier);
  let token = null;
  try {
    const res = await fetchImpl(use.tokenUrl, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: cb.code, redirect_uri: use.redirectUri, client_id: use.clientId, code_verifier: verifier }),
    });
    if (res && res.ok) token = { ...(await res.json()), obtained: now() };
  } catch { token = null; }
  session.removeItem(KEYS.verifier); session.removeItem(KEYS.state); session.removeItem(KEYS.flow);
  return { matched: true, token };
}
