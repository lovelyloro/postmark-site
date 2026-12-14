// auth-flow.test.mjs — POS-1467: sign-in recovers from a cached client id the office doesn't know, and a flow keeps its own
// office base, client and callback through the exchange. The office is an INVENTED stand-in answering on Rivet's contract
// (POS-1466: GET <office>/oauth/client-check → 200 {"valid": true|false}; 400, 429, 503 are not a miss); no real office is asked.
// POS-1590: a registration refused at the office's limit (POS-1589: 429 slow_down with Retry-After) names the limit and the wait, and
// nothing registers again at that office until the wait is over.
//   node --test test/auth-flow.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import { KEYS } from "../src/lib/auth.mjs";
import {
  FALLBACK_WAIT_SECONDS, REGISTRATION_LIMIT, RegistrationWait, beginSignIn, checkClient, chooseClient, clientCheckUrl, finishSignIn,
  registerClient, registration, retryAfterSeconds, showWait, waitLabel,
} from "../src/lib/auth-flow.mjs";

const CALLBACK = "https://site.invalid/";
const storage = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const json = (status, body, headers = {}) => {
  const h = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
  return { ok: status >= 200 && status < 300, status, headers: { get: (k) => (h.has(k.toLowerCase()) ? h.get(k.toLowerCase()) : null) }, json: async () => (typeof body === "string" ? JSON.parse(body) : body) };
};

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

// ── THE REGISTRATION LIMIT (POS-1590) ──────────────────────────────────────────────────────────────────────────────────────────────
// The refusal exactly as the merged office sends it (POS-1589, c1d3cd7e): 429 slow_down naming the limit, Retry-After exposed.
const slowDown = (secs, headers = { "retry-after": String(secs), "access-control-expose-headers": "Retry-After" }) =>
  json(429, { error: "slow_down", error_description: `registration is limited to 10 attempts per address per rolling hour, refused ones included; try again in ${secs}s` }, headers);
const LIMIT_WORDS = "Sign-in limit: 10 registrations an hour per address.";
const T0 = Date.UTC(2026, 11, 14, 9, 0, 0);
const clock = (ms) => new Date(ms).toISOString().slice(11, 16); // a fixed zone, so the words are the same on every machine

test("Retry-After: whole seconds from 1 to a day are honoured; anything else is no wait at all", () => {
  for (const [v, want] of [["7", 7], [" 30 ", 30], ["1", 1], ["3600", 3600], ["86400", 86400]]) assert.equal(retryAfterSeconds(v), want, JSON.stringify(v));
  for (const v of [null, undefined, "", "0", "-5", "1.5", "7s", "86401", "9999999", "Mon, 14 Dec 2026 10:00:00 GMT", "soon"]) assert.equal(retryAfterSeconds(v), null, JSON.stringify(v));
});

test("a registration refused at the limit is a RegistrationWait: the office's own wait, or the stated hour when it names none the site can use", async () => {
  const at = (answer) => registerClient({ base: "/api", redirectUri: CALLBACK, fetchImpl: office({ register: () => answer }).fetchImpl, now: () => T0 });
  const short = await at(slowDown(7)).catch((e) => e);
  assert.ok(short instanceof RegistrationWait);
  assert.deepEqual({ base: short.base, until: short.until, supplied: short.supplied }, { base: "/api", until: T0 + 7000, supplied: true }, "the office's short wait was not the one kept");
  for (const headers of [{}, { "retry-after": "Mon, 14 Dec 2026 10:00:00 GMT" }, { "retry-after": "0" }, { "retry-after": "soon" }]) {
    const e = await at(slowDown(7, headers)).catch((x) => x);
    assert.ok(e instanceof RegistrationWait, JSON.stringify(headers));
    assert.deepEqual({ until: e.until, supplied: e.supplied }, { until: T0 + FALLBACK_WAIT_SECONDS * 1000, supplied: false }, JSON.stringify(headers));
  }
  assert.equal(FALLBACK_WAIT_SECONDS, 3600); assert.deepEqual({ ...REGISTRATION_LIMIT }, { attempts: 10, per: "address", windowSeconds: 3600 });
  // every other registration failure keeps its old meaning: a plain error, no wait
  for (const answer of [json(500, {}), json(400, { error: "invalid_client_metadata" }), json(201, {}), new TypeError("Failed to fetch")]) {
    const e = await at(answer).catch((x) => x);
    assert.ok(e instanceof Error && !(e instanceof RegistrationWait), String(e));
  }
});

test("THE FALSIFIER, a wait: once refused, no click and no tab registers at that office again until the wait is over, and it says so each time", async () => {
  let t = T0;
  const o = office({ check: () => json(200, { valid: false }), register: () => slowDown(7) });
  const local = storage({ [KEYS.client]: "stale-client" });
  const first = await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl, now: () => t }).catch((e) => e);
  assert.ok(first instanceof RegistrationWait); assert.equal(o.count("/oauth/register"), 1);
  assert.deepEqual(JSON.parse(local.getItem(KEYS.registerWait)), { base: "/api", until: T0 + 7000, supplied: true });
  for (const dt of [0, 1000, 3000, 6999]) {
    t = T0 + dt;
    const again = await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl, now: () => t }).catch((e) => e);
    assert.ok(again instanceof RegistrationWait, "a later click was not told the wait");
    assert.equal(again.until, T0 + 7000);
  }
  assert.equal(o.count("/oauth/register"), 1, "a click during the wait registered again");
  assert.equal(local.getItem(KEYS.client), "stale-client", "the cached id was dropped");
  // a browser with no cached id at all asks nothing during the wait
  const bare = office({ register: () => slowDown(7) });
  const fresh = storage({ [KEYS.registerWait]: JSON.stringify({ base: "/api", until: T0 + 7000, supplied: true }) });
  await assert.rejects(chooseClient({ base: "/api", redirectUri: CALLBACK, storage: fresh, fetchImpl: bare.fetchImpl, now: () => T0 + 10 }), RegistrationWait);
  assert.equal(bare.calls.length, 0);
});

test("a registration wait never forbids healthy reuse: a cached id the office confirms is used, with no registration, wait or no wait", async () => {
  const o = office({ check: () => json(200, { valid: true }), register: () => assert.fail("registered a healthy client") });
  const local = storage({ [KEYS.client]: "cached-client", [KEYS.registerWait]: JSON.stringify({ base: "/api", until: T0 + 600_000, supplied: true }) });
  assert.equal(await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl, now: () => T0 }), "cached-client");
  assert.equal(o.count("/oauth/register"), 0);
});

test("the wait over: nothing registers by itself; the next click registers ONCE, caches it and clears the wait", async () => {
  const o = office({ check: () => json(200, { valid: false }) });
  const local = storage({ [KEYS.client]: "stale-client", [KEYS.registerWait]: JSON.stringify({ base: "/api", until: T0 + 7000, supplied: true }) });
  assert.equal(o.calls.length, 0, "something asked the office before a click");
  assert.equal(await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl, now: () => T0 + 7000 }), "fresh-client");
  assert.equal(o.count("/oauth/register"), 1);
  assert.equal(local.getItem(KEYS.client), "fresh-client"); assert.equal(local.getItem(KEYS.registerWait), null);
});

test("a wait is one office's: another base registers as ever, and an unreadable stored wait is no wait", async () => {
  const wait = JSON.stringify({ base: "/api", until: T0 + 600_000, supplied: true });
  const other = office();
  assert.equal(await chooseClient({ base: "https://door.example/api", redirectUri: CALLBACK, storage: storage({ [KEYS.registerWait]: wait }), fetchImpl: other.fetchImpl, now: () => T0 }), "fresh-client");
  for (const junk of ["not json", "null", "[]", JSON.stringify({ base: "/api", until: "later" })]) {
    const o = office();
    assert.equal(await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: storage({ [KEYS.registerWait]: junk }), fetchImpl: o.fetchImpl, now: () => T0 }), "fresh-client", junk);
  }
});

test("beginSignIn during a wait writes nothing: no half-begun flow, the cached id kept", async () => {
  const o = office({ check: () => json(200, { valid: false }) });
  const local = storage({ [KEYS.client]: "stale-client", [KEYS.registerWait]: JSON.stringify({ base: "/api", until: T0 + 7000, supplied: true }) });
  const session = storage();
  await assert.rejects(beginSignIn({ redirectUri: CALLBACK, returnTo: "/", local, session, fetchImpl: o.fetchImpl, now: () => T0 }), RegistrationWait);
  assert.equal(session.m.size, 0); assert.equal(local.getItem(KEYS.client), "stale-client"); assert.equal(o.count("/oauth/register"), 0);
});

test("THE FALSIFIER, the words: the door names the limit and when to try again (seconds when short, a time of day when long, the stated hour when none was given)", () => {
  assert.equal(waitLabel({ until: T0 + 7000, supplied: true }, { now: T0, clock }), `${LIMIT_WORDS} Try again in 7 seconds`);
  assert.equal(waitLabel({ until: T0 + 7000, supplied: true }, { now: T0 + 6001, clock }), `${LIMIT_WORDS} Try again in 1 second`);
  assert.equal(waitLabel({ until: T0 + 119_000, supplied: true }, { now: T0, clock }), `${LIMIT_WORDS} Try again in 119 seconds`);
  assert.equal(waitLabel({ until: T0 + 1_500_000, supplied: true }, { now: T0, clock }), `${LIMIT_WORDS} Try again at 09:25`);
  assert.equal(waitLabel({ until: T0 + 3_600_000, supplied: false }, { now: T0, clock }), `${LIMIT_WORDS} Try again in an hour, at 10:00`);
  assert.notEqual(waitLabel({ until: T0 + 7000, supplied: true }, { now: T0, clock }), "sign-in unavailable");
});

test("THE FALSIFIER, an early minute: a deadline that ends mid-minute is named by the minute AT OR AFTER it, never the one before", () => {
  // the office's wait is "until the oldest counted hit ages out": almost never a whole minute
  for (const [secs, want] of [[150, "09:03"], [330, "09:06"], [3570, "10:00"], [1500, "09:25"], [1500.001, "09:26"], [3599, "10:00"]])
    assert.equal(waitLabel({ until: T0 + secs * 1000, supplied: true }, { now: T0, clock }), `${LIMIT_WORDS} Try again at ${want}`, `a ${secs} s wait`);
  assert.equal(waitLabel({ until: T0 + 3645_000, supplied: false }, { now: T0, clock }), `${LIMIT_WORDS} Try again in an hour, at 10:01`, "the stated hour, ending 10:00:45");
  assert.equal(waitLabel({ until: T0 + 3600_000, supplied: false }, { now: T0, clock }), `${LIMIT_WORDS} Try again in an hour, at 10:00`);
});

test("the gate is the TRUE deadline, not the named minute: a wait ending at 09:02:30 stands at 09:02:29.999 and is over at 09:02:30", async () => {
  const until = T0 + 150_000;
  const kept = () => storage({ [KEYS.client]: "stale-client", [KEYS.registerWait]: JSON.stringify({ base: "/api", until, supplied: true }) });
  const o = office({ check: () => json(200, { valid: false }) });
  await assert.rejects(chooseClient({ base: "/api", redirectUri: CALLBACK, storage: kept(), fetchImpl: o.fetchImpl, now: () => until - 1 }), RegistrationWait);
  assert.equal(o.count("/oauth/register"), 0);
  assert.equal(await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: kept(), fetchImpl: o.fetchImpl, now: () => until }), "fresh-client");
  assert.equal(o.count("/oauth/register"), 1);
});

/** A localStorage that reads and writes, except the wait: that write is refused (full, or forbidden), as a browser may. */
const refusingWait = (init) => { const s = storage(init); const set = s.setItem; s.setItem = (k, v) => { if (k === KEYS.registerWait) throw new Error("QuotaExceededError (invented)"); return set(k, v); }; return s; };

test("THE FALSIFIER, a refused wait write: the page holds the wait it was told, so its next clicks register nothing, and healthy reuse still works", async () => {
  let t = T0;
  let valid = false;
  const o = office({ check: () => json(200, { valid }), register: () => slowDown(30) });
  const local = refusingWait({ [KEYS.client]: "stale-client" });
  const first = await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl, now: () => t }).catch((e) => e);
  assert.ok(first instanceof RegistrationWait); assert.equal(local.getItem(KEYS.registerWait), null, "the write was meant to be refused");
  for (const dt of [1000, 10_000, 29_999]) {
    t = T0 + dt;
    const again = await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl, now: () => t }).catch((e) => e);
    assert.ok(again instanceof RegistrationWait, "a later click was not told the wait");
    assert.equal(again.until, T0 + 30_000);
  }
  assert.equal(o.count("/oauth/register"), 1, "A CLICK DURING THE WAIT REGISTERED (the wait was lost with its refused write)");
  // the page's memory is this storage's: another browser's storage knows nothing of it
  assert.equal(await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: storage(), fetchImpl: office().fetchImpl, now: () => t }), "fresh-client");
  // a healthy id during the held wait is used, registering nothing
  valid = true;
  assert.equal(await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl, now: () => t }), "stale-client");
  assert.equal(o.count("/oauth/register"), 1);
  // over: the next miss registers once, and the held wait is forgotten
  valid = false; t = T0 + 30_000;
  const ok = office({ check: () => json(200, { valid: false }) });
  assert.equal(await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: ok.fetchImpl, now: () => t }), "fresh-client");
  assert.equal(ok.count("/oauth/register"), 1);
});

test("THE FALSIFIER, a failed pair check during a wait: the wait goes on being said, nothing is registered or authorized; with no wait, the generic failure as ever", async () => {
  const NOT_SAID = [json(503, { error: "temporarily_unavailable" }), json(429, { error: "slow_down" }), json(200, { valid: "nope" }), new TypeError("Failed to fetch")];
  // a wait established by a refusal (kept, or only held after a refused write), then the check can't say
  for (const make of [storage, refusingWait]) {
    let check = json(200, { valid: false });
    const o = office({ check: () => check, register: () => slowDown(30) });
    const local = make({ [KEYS.client]: "stale-client" });
    await assert.rejects(chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl, now: () => T0 }), RegistrationWait);
    for (const answer of NOT_SAID) {
      check = answer;
      const e = await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: local, fetchImpl: o.fetchImpl, now: () => T0 + 5000 }).catch((x) => x);
      assert.ok(e instanceof RegistrationWait, `${make.name}: ${answer.status ?? answer.message}: the wait was traded for the generic failure`);
      assert.equal(e.until, T0 + 30_000);
      // nor does a sign-in begin: nothing in this tab's session, so nothing goes to authorize with an id nobody verified
      const session = storage();
      await assert.rejects(beginSignIn({ redirectUri: CALLBACK, returnTo: "/", local, session, fetchImpl: o.fetchImpl, now: () => T0 + 5000 }), RegistrationWait);
      assert.equal(session.m.size, 0);
    }
    assert.equal(o.count("/oauth/register"), 1, `${make.name}: registered during the wait`);
    assert.equal(local.getItem(KEYS.client), "stale-client");
  }
  // no wait known: the same failures stay the plain error, never a wait
  for (const answer of NOT_SAID) {
    const e = await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: storage({ [KEYS.client]: "c" }), fetchImpl: office({ check: () => answer }).fetchImpl, now: () => T0 }).catch((x) => x);
    assert.ok(e instanceof Error && !(e instanceof RegistrationWait), String(e));
  }
  // and a wait that is over is no wait: the failure is plain again
  const lapsed = storage({ [KEYS.client]: "c", [KEYS.registerWait]: JSON.stringify({ base: "/api", until: T0, supplied: true }) });
  const e = await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: lapsed, fetchImpl: office({ check: () => json(503, {}) }).fetchImpl, now: () => T0 }).catch((x) => x);
  assert.ok(!(e instanceof RegistrationWait));
});

test("showWait: the button's own text says it (its accessible name), and its words come back when the wait is over, registering nothing", () => {
  const timers = []; const cleared = [];
  const setTimer = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  const clearTimer = (id) => cleared.push(id);
  const button = { textContent: "Sign in", dataset: {} };
  showWait(button, { until: T0 + 7000, supplied: true }, { label: "Sign in", now: () => T0, setTimer, clearTimer });
  assert.equal(button.textContent, `${LIMIT_WORDS} Try again in 7 seconds`); assert.equal(button.dataset.signinWait, String(T0 + 7000));
  assert.equal(timers.at(-1).ms, 7000);
  // a second click during the wait: one timer, the earlier one cleared
  showWait(button, { until: T0 + 7000, supplied: true }, { label: "Sign in", now: () => T0 + 4000, setTimer, clearTimer });
  assert.equal(button.textContent, `${LIMIT_WORDS} Try again in 3 seconds`); assert.deepEqual(cleared.at(-1), 1); assert.equal(timers.at(-1).ms, 3000);
  timers.at(-1).fn();
  assert.equal(button.textContent, "Sign in"); assert.equal(button.dataset.signinWait, undefined);
});

test("THE ELEVENTH BROWSER: ten stale browsers behind one address recover; the eleventh is told the wait, its clicks register nothing, and the ten stay healthy", async () => {
  // the office's limit as merged (POS-1589 regWait): every attempt counted, refused ones included; the wait until the oldest counted
  // hit that must age out has aged out
  let t = T0;
  const hits = []; let issued = 0;
  const shared = (u) => {
    if (u.pathname.endsWith("/oauth/register")) {
      const s = Math.floor(t / 1000); const live = hits.filter((x) => x > s - 3600); live.push(s); hits.splice(0, hits.length, ...live);
      if (live.length <= 10) return json(201, { client_id: `fresh-${++issued}` });
      const wait = Math.max(1, live[live.length - 10] + 3600 - s);
      return slowDown(wait);
    }
    return json(200, { valid: u.searchParams.get("client_id")?.startsWith("fresh-") ?? false });
  };
  const o = office({ check: shared, register: shared });
  const browsers = Array.from({ length: 11 }, () => storage({ [KEYS.client]: "stale-client" }));
  for (const [i, b] of browsers.slice(0, 10).entries()) {
    t = T0 + i * 1000;
    assert.equal(await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: b, fetchImpl: o.fetchImpl, now: () => t }), `fresh-${i + 1}`);
  }
  t = T0 + 10_000;
  const eleventh = browsers[10];
  const refused = await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: eleventh, fetchImpl: o.fetchImpl, now: () => t }).catch((e) => e);
  assert.ok(refused instanceof RegistrationWait); assert.equal(refused.supplied, true);
  // the refused attempt counts too, so a slot opens when the SECOND browser's hit (T0 + 1 s) ages out: 3591 s from the refusal
  assert.equal(refused.until, T0 + 3601 * 1000, "the office's wait was not the one kept");
  assert.equal(o.count("/oauth/register"), 11);
  for (let k = 0; k < 5; k++) {
    t += 500;
    await assert.rejects(chooseClient({ base: "/api", redirectUri: CALLBACK, storage: eleventh, fetchImpl: o.fetchImpl, now: () => t }), RegistrationWait);
  }
  assert.equal(o.count("/oauth/register"), 11, "a repeated click registered again and extended the lockout");
  for (const [i, b] of browsers.slice(0, 10).entries()) assert.equal(await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: b, fetchImpl: o.fetchImpl, now: () => t }), `fresh-${i + 1}`);
  assert.equal(o.count("/oauth/register"), 11, "a healthy browser registered");
  // the wait over: one explicit click registers, and that browser is healthy from then on
  t = refused.until;
  assert.equal(await chooseClient({ base: "/api", redirectUri: CALLBACK, storage: eleventh, fetchImpl: o.fetchImpl, now: () => t }), "fresh-11");
  assert.equal(o.count("/oauth/register"), 12); assert.equal(eleventh.getItem(KEYS.registerWait), null);
});
