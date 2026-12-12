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
// The office caps registration at ten an hour per caller, so a loop here would lock a browser out.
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

/** One registration at <base>; its client id, or a throw (a refusal, or an answer with no id). */
export async function registerClient({ base, redirectUri, fetchImpl = globalThis.fetch }) {
  const res = await fetchImpl(`${base}/oauth/register`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(registration(redirectUri)),
  });
  if (!res || !res.ok) throw new Error("register " + (res ? res.status : "unreachable"));
  let id = null;
  try { id = (await res.json())?.client_id; } catch { id = null; }
  if (typeof id !== "string" || !id) throw new Error("register: no client_id");
  return id;
}

/**
 * The client id this sign-in uses: the cached one if the office confirms it for this callback, else (a confirmed miss, or none
 * cached) one fresh registration, cached. Throws, having registered nothing, when the check cannot say.
 */
export async function chooseClient({ base, redirectUri, storage, fetchImpl = globalThis.fetch }) {
  let cached = null;
  try { cached = storage.getItem(KEYS.client); } catch { cached = null; }
  if (cached) {
    const verdict = await checkClient({ base, clientId: cached, redirectUri, fetchImpl });
    if (verdict === "valid") return cached;
    if (verdict !== "miss") throw new Error("client-check: no answer to act on");
  }
  const id = await registerClient({ base, redirectUri, fetchImpl });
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
export async function beginSignIn({ redirectUri, returnTo, local, session, fetchImpl = globalThis.fetch, cryptoImpl = globalThis.crypto }) {
  const base = officeBase(local);
  const clientId = await chooseClient({ base, redirectUri, storage: local, fetchImpl });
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
