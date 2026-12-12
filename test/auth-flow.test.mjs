// auth-flow.test.mjs — POS-1467: sign-in recovers from a cached client id the office doesn't know, and a flow keeps its own
// office base, client and callback through the exchange. The office is an INVENTED stand-in answering on Rivet's contract
// (POS-1466: GET <office>/oauth/client-check → 200 {"valid": true|false}; 400, 429, 503 are not a miss); no real office is asked.
//   node --test test/auth-flow.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import { KEYS } from "../src/lib/auth.mjs";
import { beginSignIn, checkClient, chooseClient, clientCheckUrl, finishSignIn, registration } from "../src/lib/auth-flow.mjs";

const CALLBACK = "https://site.invalid/";
const storage = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => (typeof body === "string" ? JSON.parse(body) : body) });

/** An invented office: `check` answers the pair check (a function of the request, or a fixed answer), `register` the registration. */
function office({ check = () => json(200, { valid: true }), register = () => json(201, { client_id: "fresh-client" }), token = () => json(200, { access_token: "invented-token", expires_in: 3600 }) } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url, "https://site.invalid");
    calls.push({ method: init.method ?? "GET", path: u.pathname, query: Object.fromEntries(u.searchParams), body: init.body, url });
    if (u.pathname.endsWith("/oauth/client-check")) { const a = check(u); if (a instanceof Error) throw a; return a; }
    if (u.pathname.endsWith("/oauth/register")) { const a = register(u); if (a instanceof Error) throw a; return a; }
    if (u.pathname.endsWith("/oauth/token")) return token(u, init);
    throw new Error("not the office: " + url);
  };
  return { calls, fetchImpl, count: (p) => calls.filter((c) => c.path.endsWith(p)).length };
}

test("the pair check: GET <base>/oauth/client-check with the id and the EXACT callback", () => {
  assert.equal(clientCheckUrl("/api", "old id", "https://site.invalid/"), "/api/oauth/client-check?client_id=old+id&redirect_uri=https%3A%2F%2Fsite.invalid%2F");
  assert.equal(clientCheckUrl("https://door.example/api", "c", "https://site.invalid/"), "https://door.example/api/oauth/client-check?client_id=c&redirect_uri=https%3A%2F%2Fsite.invalid%2F");
});

test("only a 200 JSON boolean decides; false alone is a miss, and every failure is an error, never a miss", async () => {
  const at = (answer) => checkClient({ base: "/api", clientId: "c", redirectUri: CALLBACK, fetchImpl: office({ check: () => answer }).fetchImpl });
  assert.equal(await at(json(200, { valid: true })), "valid");
  assert.equal(await at(json(200, { valid: false })), "miss");
  for (const [why, answer] of [
    ["400 invalid_request", json(400, { error: "invalid_request" })],
    ["429 slow_down", json(429, { error: "slow_down" })],
    ["503 temporarily_unavailable", json(503, { error: "temporarily_unavailable" })],
    ["a 200 with valid as a string", json(200, { valid: "false" })],
    ["a 200 with no valid", json(200, {})],
    ["a 200 array", json(200, [false])],
    ["a 200 null", json(200, null)],
    ["a 200 that isn't JSON", { ok: true, status: 200, json: async () => { throw new SyntaxError("not json"); } }],
    ["a redirect (an Access page)", { ok: false, status: 302, json: async () => ({ valid: false }) }],
    ["the network", new TypeError("Failed to fetch")],
  ]) assert.equal(await at(answer), "error", why);
});

test("valid reuse: a cached id the office confirms is used, and nothing is registered", async () => {
  const o = office({ check: () => json(200, { valid: true }) });
  const local = storage({ [KEYS.client]: "cached-client" });
  assert.equal(await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl }), "cached-client");
  assert.equal(o.count("/oauth/register"), 0);
  assert.deepEqual(o.calls[0].query, { client_id: "cached-client", redirect_uri: CALLBACK });
});

test("a confirmed miss (an unknown id, or a callback the id doesn't carry: the same false) registers ONCE, and caches it", async () => {
  const o = office({ check: () => json(200, { valid: false }) });
  const local = storage({ [KEYS.client]: "stale-client" });
  assert.equal(await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl }), "fresh-client");
  assert.equal(o.count("/oauth/client-check"), 1); assert.equal(o.count("/oauth/register"), 1, "more than one registration for a miss");
  assert.equal(local.getItem(KEYS.client), "fresh-client");
  assert.deepEqual(JSON.parse(o.calls[1].body), registration(CALLBACK), "the registration the site has always sent");
});

test("no cached id: the existing road, one registration and no check", async () => {
  const o = office();
  const local = storage();
  assert.equal(await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl }), "fresh-client");
  assert.deepEqual(o.calls.map((c) => c.path), ["/api/oauth/register"]);
});

test("THE FALSIFIER, errors: a check that can't say never registers and never hands back the stale id; a failed registration throws", async () => {
  for (const answer of [json(400, {}), json(429, {}), json(503, {}), json(200, { valid: "nope" }), new TypeError("Failed to fetch")]) {
    const o = office({ check: () => answer });
    const local = storage({ [KEYS.client]: "stale-client" });
    await assert.rejects(chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl }));
    assert.equal(o.count("/oauth/register"), 0, "registered on an error");
    assert.equal(local.getItem(KEYS.client), "stale-client", "the cache was touched on an error");
  }
  for (const register of [() => json(429, { error: "slow_down" }), () => json(201, {}), () => new TypeError("Failed to fetch")]) {
    const o = office({ check: () => json(200, { valid: false }), register });
    const local = storage({ [KEYS.client]: "stale-client" });
    await assert.rejects(chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl }));
    assert.equal(o.count("/oauth/register"), 1, "a failed registration was retried");
    assert.equal(local.getItem(KEYS.client), "stale-client");
  }
});

test("beginSignIn freezes the office base, client and callback beside this tab's PKCE state, and goes to THAT base's authorize", async () => {
  const o = office({ check: () => json(200, { valid: false }) });
  const local = storage({ [KEYS.client]: "stale-client", "pm.office.base": "https://door.example/api/" });
  const session = storage();
  const url = new URL(await beginSignIn({ redirectUri: CALLBACK, returnTo: "/world/", local, session, fetchImpl: o.fetchImpl }));
  assert.equal(url.origin + url.pathname, "https://door.example/api/oauth/authorize");
  assert.equal(url.searchParams.get("client_id"), "fresh-client", "the authorize went with the stale id");
  assert.equal(url.searchParams.get("redirect_uri"), CALLBACK);
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  const flow = JSON.parse(session.getItem(KEYS.flow));
  assert.deepEqual(flow, { state: url.searchParams.get("state"), base: "https://door.example/api", clientId: "fresh-client", redirectUri: CALLBACK });
  assert.equal(session.getItem(KEYS.state), flow.state); assert.ok(session.getItem(KEYS.verifier)); assert.equal(session.getItem(KEYS.returnTo), "/world/");
  assert.ok(o.calls.every((c) => c.url.startsWith("https://door.example/api/")), "the check and registration asked another office");
  // an error writes nothing: the reader stays on the page with no half-begun flow
  const bad = office({ check: () => json(503, {}) });
  const s2 = storage();
  await assert.rejects(beginSignIn({ redirectUri: CALLBACK, returnTo: "/", local: storage({ [KEYS.client]: "c" }), session: s2, fetchImpl: bad.fetchImpl }));
  assert.equal(s2.m.size, 0);
});

test("THE FALSIFIER, cross-tab and a changed base: the exchange uses THIS flow's base, client and callback, and never registers", async () => {
  const o = office({ check: () => json(200, { valid: true }) });
  const local = storage({ [KEYS.client]: "tab-a-client" });
  const session = storage();
  const url = new URL(await beginSignIn({ redirectUri: CALLBACK, returnTo: "/", local, session, fetchImpl: o.fetchImpl }), "https://site.invalid");
  // meanwhile: another tab registers and rewrites the shared cache, and someone points this browser at another office
  local.setItem(KEYS.client, "tab-b-client");
  local.setItem("pm.office.base", "https://other.example/api");
  const done = await finishSignIn({ cb: { code: "invented-code", state: url.searchParams.get("state") }, redirectUri: "https://elsewhere.invalid/", local, session, fetchImpl: o.fetchImpl, now: () => 42 });
  assert.equal(done.matched, true); assert.deepEqual(done.token, { access_token: "invented-token", expires_in: 3600, obtained: 42 });
  const ex = o.calls.at(-1);
  assert.equal(ex.path, "/api/oauth/token", "the exchange went to another office");
  const form = Object.fromEntries(new URLSearchParams(ex.body));
  assert.deepEqual({ client_id: form.client_id, redirect_uri: form.redirect_uri, grant_type: form.grant_type, code: form.code }, { client_id: "tab-a-client", redirect_uri: CALLBACK, grant_type: "authorization_code", code: "invented-code" });
  assert.ok(form.code_verifier);
  assert.equal(o.count("/oauth/register"), 0, "the callback registered");
  for (const k of [KEYS.flow, KEYS.state, KEYS.verifier]) assert.equal(session.getItem(k), null, `${k} outlived its attempt`);
});

test("a callback this tab didn't begin is not exchanged; a sign-in begun before this build finishes as it would have", async () => {
  const o = office();
  const session = storage({ [KEYS.flow]: JSON.stringify({ state: "mine", base: "/api", clientId: "c", redirectUri: CALLBACK }), [KEYS.state]: "mine", [KEYS.verifier]: "v" });
  assert.deepEqual(await finishSignIn({ cb: { code: "x", state: "someone-elses" }, redirectUri: CALLBACK, local: storage(), session, fetchImpl: o.fetchImpl }), { matched: false });
  assert.equal(o.calls.length, 0);
  // LEGACY: state and verifier with no flow record (begun by the code before POS-1467): the shared id and the current base, as before
  const legacy = storage({ [KEYS.state]: "old", [KEYS.verifier]: "v" });
  const done = await finishSignIn({ cb: { code: "x", state: "old" }, redirectUri: CALLBACK, local: storage({ [KEYS.client]: "legacy-client" }), session: legacy, fetchImpl: o.fetchImpl, now: () => 1 });
  assert.equal(done.matched, true); assert.ok(done.token);
  const form = Object.fromEntries(new URLSearchParams(o.calls.at(-1).body));
  assert.deepEqual([o.calls.at(-1).path, form.client_id, form.redirect_uri], ["/api/oauth/token", "legacy-client", CALLBACK]);
  // a refused exchange: matched, no token (the page stays signed out), the attempt cleared
  const refused = office({ token: () => json(400, { error: "invalid_grant" }) });
  const s3 = storage({ [KEYS.flow]: JSON.stringify({ state: "s", base: "/api", clientId: "c", redirectUri: CALLBACK }), [KEYS.state]: "s", [KEYS.verifier]: "v" });
  assert.deepEqual(await finishSignIn({ cb: { code: "x", state: "s" }, redirectUri: CALLBACK, local: storage(), session: s3, fetchImpl: refused.fetchImpl }), { matched: true, token: null });
  assert.equal(s3.m.size, 0);
});
