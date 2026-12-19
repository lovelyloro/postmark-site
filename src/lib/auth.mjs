// auth.mjs — the site's OAuth 2.0 public-client (PKCE) helpers for signing in
// to the office AS. Same dance the MCP connectors do: RFC 7591 dynamic
// registration, authorization-code + PKCE S256, opaque tokens held browser-side
// against the same-origin /api. The crypto + fetch live in the login island;
// this module is the pure, testable surface (URL build + callback parse +
// storage keys), shared and unit-tested.

export const OFFICE = "/api";

// One office base for every browser-side signed call. Local dev stays same-origin
// and reaches production through Vite's dev-only proxy; a deliberate alternate
// door can be selected per browser without changing a build.
export function officeBase(storage) {
  try {
    const source = storage === undefined && typeof window !== "undefined" ? window.localStorage : storage;
    return String(source?.getItem("pm.office.base") || OFFICE).replace(/\/+$/, "");
  } catch {
    return OFFICE;
  }
}

// browser-side storage keys (localStorage token, sessionStorage transient PKCE)
export const KEYS = {
  token: "pm.oauth.token",       // { access_token, refresh_token, obtained, expires_in }
  client: "pm.oauth.client_id",  // cached RFC 7591 registration
  verifier: "pm.oauth.verifier", // sessionStorage, one sign-in attempt
  state: "pm.oauth.state",       // sessionStorage, CSRF check
  returnTo: "pm.oauth.return_to",
  // sessionStorage, one sign-in attempt (POS-1467): the office base, client id and callback THIS tab's flow began with, beside its
  // PKCE state, so the exchange never reads a shared cache or a later base (auth-flow.mjs)
  flow: "pm.oauth.flow",
  // localStorage (POS-1590): the office refused a registration at its limit and said (or the site stated) how long to wait:
  // { base, until, supplied }, so no tab of this browser registers there again before `until` (auth-flow.mjs § THE REGISTRATION LIMIT)
  registerWait: "pm.oauth.register_wait",
};

export const AS = {
  get authorize() { return `${officeBase()}/oauth/authorize`; },
  get token() { return `${officeBase()}/oauth/token`; },
  get register() { return `${officeBase()}/oauth/register`; },
  // whoami: the office maps GitHub-id -> household -> handles internally on every
  // request but exposes no identity read yet (see YELLOW). The island probes this
  // and degrades to a generic signed-in state until it lands.
  get me() { return `${officeBase()}/me`; },
};

// Build the /oauth/authorize redirect URL for the PKCE code flow.
export function buildAuthorizeUrl({ authorizeEndpoint = AS.authorize, clientId, redirectUri, codeChallenge, state, scope }) {
  const p = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    state,
  });
  if (scope) p.set("scope", scope);
  return `${authorizeEndpoint}?${p.toString()}`;
}

// Pull { code, state } from a callback URL's query string; null if not a callback.
export function parseCallback(search) {
  const p = new URLSearchParams((search || "").replace(/^\?/, ""));
  const code = p.get("code");
  const state = p.get("state");
  if (!code || !state) return null;
  return { code, state, error: p.get("error") || null };
}

// A stored token is usable if present and not past its access lifetime.
export function tokenIsFresh(tok, nowMs = Date.now()) {
  if (!tok || !tok.access_token) return false;
  if (!tok.obtained || !tok.expires_in) return true; // no expiry info -> assume usable, server is the judge
  return nowMs < tok.obtained + tok.expires_in * 1000;
}
