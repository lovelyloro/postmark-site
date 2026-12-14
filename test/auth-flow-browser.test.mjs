// auth-flow-browser.test.mjs — POS-1467, RENDERED: the site's two sign-in doors, the header's Sign in (PostmarkLayout, on a town page) and
// the World's (WorldSignIn, on /world/), clicked for real on the built site and followed through authorize to the root callback's code exchange.
//
//   run-heavy node --test test/auth-flow-browser.test.mjs      (a browser test is a heavy run: CRAFT/LANE-DISCIPLINE, STAR-223)
//
// It serves dist-town/ (the built-pages CI job builds it first) and drives headless Chrome over CDP, the harness of
// test/visitor-landing-browser.test.mjs. THE OFFICE IS AN INVENTED STAND-IN answering in the browser's own requests: its paperwork is a
// map of client ids to callbacks, and it answers on Rivet's contract (POS-1466): GET <base>/oauth/client-check → 200 {"valid": true|false},
// true only for a known id carrying that exact callback. Its authorize refuses an unknown client or callback with a terminal 400 and no
// redirect, as the real one does, and otherwise redirects to the callback with a code; its token checks the code's client, callback,
// office and PKCE. Nothing leaves the local server, and no real office, provider or resident is asked.
// WHAT IT PROVES (the brief's acceptance and falsifier):
//   · STALE RECOVERY, from both doors: a cached id the office doesn't know is checked, answered false, and replaced by ONE registration;
//     authorize and the exchange both carry the new id, and the reader lands back where they began, signed in. Navigate with the stale id
//     and the stand-in's authorize answers 400, and this fails;
//   · VALID REUSE: a confirmed id is used with no registration; A CALLBACK MISMATCH is the same false, and recovers the same way;
//   · FAILED CHECKS (400, 429, 503, a malformed or unreadable 200, an Access page, the network) and A FAILED REGISTRATION: the reader stays
//     on the page, the door says "sign-in unavailable", nothing is registered on an error, nothing is retried, and the cache is untouched;
//   · THE REGISTRATION LIMIT (POS-1590, on the office's POS-1589 refusal: 429 slow_down, Retry-After, Access-Control-Expose-Headers):
//     both doors name the limit and when to try again, on the button itself (its text is its accessible name), with the office's wait or,
//     when it gives none, the stated hour; a click during the wait shows the wait and registers nothing; a healthy cached id is used as
//     ever during a wait. THE ELEVENTH BROWSER: eleven browsers (each its own Chrome context and storage) behind ONE fixture address, its
//     office across origins with the office's own CORS answers: ten stale browsers recover, the eleventh is refused with the office's
//     own short wait, its clicks in both doors register nothing, the ten stay healthy, and once the wait is over nothing registers by
//     itself, and one explicit click signs it in. A BROWSER THAT REFUSES THE WAIT'S WRITE still holds it for the page; A PAIR CHECK
//     THAT CAN'T SAY during a wait leaves the door saying the wait (with no wait known, "sign-in unavailable" as ever).
//   · CROSS-TAB AND A CHANGED BASE: while this tab is away at authorize, ANOTHER TAB rewrites the shared client id and points the browser
//     at another office; the root exchange still goes to the office the flow began at, with its own client and callback, and never registers.
//   · A REFUSED TOKEN WRITE (a full or forbidden localStorage) on the root callback, after an accepted exchange, still finishes the callback:
//     the URL and the attempt's keys are cleaned up and the reader is returned to their page, signed out, with no token pretended.
// Desktop width only: no rendered state changed (the doors' words and places are as they were).
// WITHOUT dist-town the test SKIPS and says so; WITH built pages and no browser it FAILS (built-pages cannot turn a skip into a pass).

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, launch } from "./helpers/chrome.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist-town");
const SKIP = existsSync(join(DIST, "index.html")) ? false : "no built pages (dist-town/): nothing to render";

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
function serveDist() {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent((req.url || "/").split("?")[0]);
    let file = normalize(join(DIST, p));
    if (!file.startsWith(DIST + sep) && file !== DIST) { res.writeHead(403); return res.end(); }
    try { if (statSync(file).isDirectory()) file = join(file, "index.html"); } catch { /* maybe a file */ }
    if (!existsSync(file)) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("not found"); }
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

// THE OFFICE'S CORS, as its server answers every door (office src/server.mjs): any origin, and a preflight naming its methods and headers
const OFFICE_CORS = { "access-control-allow-origin": "*" };
const OFFICE_PREFLIGHT = { ...OFFICE_CORS, "access-control-allow-methods": "GET, HEAD, POST, PATCH, OPTIONS", "access-control-allow-headers": "authorization, content-type, accept, x-postmark-channel", "access-control-max-age": "86400" };
/** The office on another origin (another port): the browser's preflights reach it here, and are counted; its answers come from `answer`. */
function serveOfficeDoor() {
  const door = { preflights: 0 };
  door.server = http.createServer((req, res) => {
    if (req.method === "OPTIONS") { door.preflights++; res.writeHead(204, OFFICE_PREFLIGHT); return res.end(); }
    res.writeHead(404, { "content-type": "text/plain" }); res.end("not the office: its answers come from the test");
  });
  return new Promise((ok) => door.server.listen(0, "127.0.0.1", () => ok(door)));
}

// THE REGISTRATION LIMIT'S REFUSAL, exactly as the merged office sends it (POS-1589, c1d3cd7e; office src/oauth.mjs regWait)
const REG_PER_HOUR = 10;
const slowDown = (wait, headers = { "retry-after": String(wait), "access-control-expose-headers": "Retry-After" }) => ({ status: 429, type: "application/json", headers,
  raw: JSON.stringify({ error: "slow_down", error_description: `registration is limited to ${REG_PER_HOUR} attempts per address per rolling hour, refused ones included; try again in ${wait}s` }) });
/**
 * ONE ADDRESS: every browser behind it reaches the same office paperwork and the same registration limit, the office's own arithmetic
 * (every attempt counted, refused ones included; the wait until an attempt sent then would be admitted) on the office's clock in seconds,
 * which the test sets.
 */
const address = () => ({ clients: new Map(), n: 0, hits: [], clock: 0, registered: 0, refused: [] });
const LIMIT = "Sign-in limit: 10 registrations an hour per address.";

const CODE_OF = (status) => ({ 200: "OK", 201: "Created", 204: "No Content", 302: "Found", 400: "Bad Request", 403: "Forbidden", 404: "Not Found", 429: "Too Many Requests", 503: "Service Unavailable" })[status] ?? "";
const b64url = (buf) => Buffer.from(buf).toString("base64url");

/**
 * The invented office. `check` / `register` override an answer ({ status, body } or { status, raw, type }, or "network"); `atAuthorize`
 * runs while authorize holds the tab (the other tab's interference). `known` seeds its paperwork: { id: [callbacks] }.
 * Every call is recorded with the office prefix it reached ("/api", "/door-api", …). `behind` (an `address()`) makes this browser one of
 * several behind one address: their paperwork and the registration limit are the address's.
 */
function office({ known = {}, check = null, register = null, atAuthorize = null, behind = null } = {}) {
  const o = { calls: [], clients: behind?.clients ?? new Map(), codes: new Map(), n: 0, check, register, atAuthorize, behind };
  for (const [id, uris] of Object.entries(known)) o.clients.set(id, uris);
  o.count = (what) => o.calls.filter((c) => c.what === what).length;
  o.of = (what) => o.calls.filter((c) => c.what === what);
  return o;
}

/** Answer one paused request as the office would; null when it is not the office's. */
async function answer(o, origins, request) {
  const u = new URL(request.url);
  const m = origins.includes(u.origin) && /^(.*)\/oauth\/(client-check|register|authorize|token)$/.exec(u.pathname);
  if (!m) return null;
  const [, at, what] = m;
  if (request.method === "OPTIONS") { o.preflights = (o.preflights ?? 0) + 1; return { status: 204, type: "text/plain", raw: "", headers: OFFICE_PREFLIGHT }; }   // a preflight the browser let us see
  const q = Object.fromEntries(u.searchParams);
  const body = request.postData ?? (request.postDataEntries ?? []).map((e) => Buffer.from(e.bytes ?? "", "base64").toString()).join("");
  const call = { what, at, origin: u.origin, method: request.method, q, body };
  o.calls.push(call);
  const json = (status, value, headers = {}) => ({ status, type: "application/json", raw: JSON.stringify(value), headers });
  if (what === "client-check") {
    if (o.check) return o.check;
    const uris = o.clients.get(q.client_id);
    return json(200, { valid: !!uris && uris.includes(q.redirect_uri) });
  }
  if (what === "register") {
    if (o.register) return o.register;
    const a = o.behind;
    if (a) {
      // the office's limit (POS-1589 regWait): the attempt is counted first; past ten in the hour it is refused, with the wait until the
      // (n-10)th oldest counted hit ages out
      const t = a.clock; a.hits = a.hits.filter((x) => x > t - 3600); a.hits.push(t);
      if (a.hits.length > REG_PER_HOUR) { const wait = Math.max(1, a.hits[a.hits.length - REG_PER_HOUR] + 3600 - t); a.refused.push(wait); call.refused = wait; return slowDown(wait); }
      a.registered++;
    }
    const reg = JSON.parse(body || "{}");
    const id = `fresh-client-${a ? ++a.n : ++o.n}`;
    o.clients.set(id, reg.redirect_uris ?? []);
    call.issued = id;
    return json(201, { client_id: id, redirect_uris: reg.redirect_uris });
  }
  if (what === "authorize") {
    // as the real one: an unknown client, or a callback it doesn't carry, is a terminal 400 with no redirect
    const uris = o.clients.get(q.client_id);
    if (!uris || !uris.includes(q.redirect_uri)) return { status: 400, type: "text/html", raw: "<!doctype html><p>invented office: unknown client</p>" };
    const code = `invented-code-${o.codes.size + 1}`;
    o.codes.set(code, { clientId: q.client_id, redirectUri: q.redirect_uri, at, challenge: q.code_challenge });
    if (o.atAuthorize) await o.atAuthorize();
    const to = new URL(q.redirect_uri);
    to.searchParams.set("code", code); to.searchParams.set("state", q.state);
    return { status: 302, type: "text/html", raw: "", headers: { location: to.href } };
  }
  // token: the code must be exchanged by the client, callback and office it was issued to, with the verifier for its challenge
  const f = Object.fromEntries(new URLSearchParams(body));
  call.form = f;
  const c = o.codes.get(f.code);
  const pkce = c && f.code_verifier && b64url(createHash("sha256").update(f.code_verifier).digest()) === c.challenge;
  if (!c || c.clientId !== f.client_id || c.redirectUri !== f.redirect_uri || c.at !== at || !pkce || f.grant_type !== "authorization_code")
    return json(400, { error: "invalid_grant" });
  o.codes.delete(f.code);
  call.accepted = true;
  return json(200,{ access_token: "invented-session-token", token_type: "Bearer", expires_in: 3600 });
}

/** One tab (in its own browser's `context`, if given); the office answers its office calls, the local server its pages, and everything else is refused. */
async function openPage(b, base, o, { width = 1440, height = 900, init = null, context = null } = {}) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank", ...(context ? { browserContextId: context } : {}) });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  if (init) await S("Page.addScriptToEvaluateOnNewDocument", { source: init });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  b.listeners.push(async (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    try {
      const a = await answer(o, [base, officeDoor].filter(Boolean), request);
      if (a === "network") return await S("Fetch.failRequest", { requestId, errorReason: "ConnectionRefused" });
      if (a) {
        const headers = [{ name: "content-type", value: a.type ?? "application/json" }, { name: "cache-control", value: "no-store" },
          ...Object.entries({ ...OFFICE_CORS, ...(a.headers ?? {}) }).map(([name, value]) => ({ name, value }))];
        return await S("Fetch.fulfillRequest", { requestId, responseCode: a.status, responsePhrase: CODE_OF(a.status), responseHeaders: headers, body: Buffer.from(a.raw ?? "").toString("base64") });
      }
      const u = new URL(request.url);
      const local = u.origin === base && !/^\/(api|door-api|other-office)\//.test(u.pathname);
      await (local ? S("Fetch.continueRequest", { requestId }) : S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }));
    } catch { /* the tab went away */ }
  });
  const go = async (path) => {
    const loaded = new Promise((ok) => { const l = (m) => { if (m.sessionId === sessionId && m.method === "Page.loadEventFired") { b.listeners.splice(b.listeners.indexOf(l), 1); ok(); } }; b.listeners.push(l); });
    const nav = await S("Page.navigate", { url: base + path });
    assert.equal(nav.errorText, undefined, `the page did not open: ${nav.errorText}`);
    await loaded;
  };
  const evalJs = async (expression) => {
    const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  // across a navigation the old document can go mid-question: ask again
  const peek = async (expression) => { try { return await evalJs(expression); } catch { return undefined; } };
  const until = async (expr, what, ms = 15_000) => {
    const end = Date.now() + ms;
    for (;;) { if (await peek(expr)) return; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 60)); }
  };
  /** A real mouse click at the centre of `selector`, which must be the thing under it. */
  const click = async (selector) => {
    const c = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e || e.hidden || !e.getClientRects().length) return null; e.scrollIntoView({ block: "center" });
      const b = e.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2; const hit = document.elementFromPoint(x, y); return { x, y, hit: !!hit && (hit === e || e.contains(hit)) }; })()`);
    assert.ok(c?.hit, `${selector} is not shown under its own centre`);
    for (const type of ["mousePressed", "mouseReleased"]) await S("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, button: "left", clickCount: 1 });
  };
  const escape = async () => {
    await S("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await S("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  };
  /** What assistive technology is told the element is called (Chrome's accessibility tree), to hold against what is shown. */
  const name = async (selector) => {
    await S("Accessibility.enable");
    const { root } = await S("DOM.getDocument", { depth: 0 });
    const { nodeId } = await S("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { nodes } = await S("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
    return nodes[0]?.name?.value ?? null;
  };
  return { go, evalJs, peek, until, click, escape, name, close: () => S("Target.closeTarget", { targetId }).catch(() => {}) };
}

const TOUR = `(() => { const s = document.querySelector(".wv-tour-scrim"); return !!s && s.getClientRects().length > 0; })()`;
/** The World's first-visit tour opens on its own over the page; a visitor puts it away with Escape (settlement-notice-browser does the same). */
async function pastTheTour(p) {
  try { await p.until(TOUR, "the viewer's first-visit tour", 6_000); } catch { return; }   // a viewer with no tour: nothing to put away
  await p.escape();
  await p.until(`!${TOUR}`, "the tour to be put away");
}

// THE TWO DOORS: where each lives, its button, and how a signed-in page shows it
const DOORS = {
  header: { path: "/households/", button: "[data-auth-signin]", signedIn: `document.documentElement.hasAttribute("data-lens")` },
  world: { path: "/world/", button: "[data-wa-signin]", signedIn: `(() => { const o = document.querySelector("[data-wa-signout]"); return !!o && !o.hidden; })()`, ready: pastTheTour },
};

let server = null, browser = null, base = null, officeServer = null, officeDoor = null;
const chrome = SKIP ? null : findChrome();
async function setup() {
  if (browser) return;
  assert.ok(chrome, "built pages exist but no Chrome was found (set CHROME_BIN): this must fail, not skip");
  // POS-1526: one server for the file. A setup whose launch failed leaves it for the next setup to reuse, never orphaned listening (which held
  // the test process open as surely as the leaked browser did), and `after` closes it.
  if (!server) { server = await serveDist(); base = `http://127.0.0.1:${server.address().port}`; }
  if (!officeServer) { officeServer = await serveOfficeDoor(); officeDoor = `http://127.0.0.1:${officeServer.server.address().port}`; }
  browser = await launch(chrome);
}
after(() => { browser?.close(); server?.close(); officeServer?.server.close(); });

/** A door's page, with this browser's shared storage reset to `local` (signed out) before the page that is tested loads; `keep` leaves it as it is (another tab). */
async function atDoor(o, door, local = {}, { init = null, context = null, keep = false } = {}) {
  const p = await openPage(browser, base, o, { init, context });
  await p.go(door.path);
  if (!keep) await p.evalJs(`localStorage.clear(); sessionStorage.clear(); ${Object.entries(local).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join(" ")}`);
  await p.go(door.path);
  await p.until(`(() => { const e = document.querySelector(${JSON.stringify(door.button)}); return !!e && !e.hidden && e.getClientRects().length > 0; })()`, "the signed-out door");
  await door.ready?.(p);
  return p;
}

/** Click the door and follow the whole sign-in home: authorize, the root's exchange, and the way back. */
async function signIn(p, o, door) {
  await p.click(door.button);
  const end = Date.now() + 20_000;
  while (!o.count("token") && Date.now() < end) {
    if (o.calls.some((c) => c.what === "authorize") && (await p.peek(`document.body?.innerText.includes("unknown client")`))) break;
    await new Promise((r) => setTimeout(r, 60));
  }
  assert.equal(o.count("token"), 1, `the sign-in reached one exchange (the office saw: ${o.calls.map((c) => c.what).join(", ")})`);
  await p.until(`location.pathname === ${JSON.stringify(door.path)} && !location.search && ${door.signedIn}`, `the reader back on ${door.path}, signed in`);
  return p.evalJs(`({ token: JSON.parse(localStorage.getItem("pm.oauth.token") || "null"), client: localStorage.getItem("pm.oauth.client_id"),
    flow: sessionStorage.getItem("pm.oauth.flow"), state: sessionStorage.getItem("pm.oauth.state"), verifier: sessionStorage.getItem("pm.oauth.verifier") })`);
}

/** The whole road, read off what the office saw. */
function road(o) {
  const [authorize] = o.of("authorize"), [token] = o.of("token");
  return { authorize: authorize && { at: authorize.at, client: authorize.q.client_id, callback: authorize.q.redirect_uri },
    token: token && { at: token.at, client: token.form.client_id, callback: token.form.redirect_uri } };
}

for (const [name, door] of Object.entries(DOORS)) {
  test(`STALE RECOVERY from the ${name}'s door: a cached id the office doesn't know is checked, replaced by ONE registration, and the new id goes to authorize and the exchange`, { skip: SKIP }, async () => {
    await setup();
    const o = office({ known: { "someone-elses-client": [base + "/"] } });
    const p = await atDoor(o, door, { "pm.oauth.client_id": "stale-client" });
    try {
      const after = await signIn(p, o, door);
      const [check] = o.of("client-check");
      assert.deepEqual(check.q, { client_id: "stale-client", redirect_uri: base + "/" }, "the check asks of the cached id and the exact callback");
      assert.equal(o.count("client-check"), 1);
      assert.equal(o.count("register"), 1, "a miss registers once, not twice");
      const fresh = o.of("register")[0].issued;
      assert.deepEqual(road(o), { authorize: { at: "/api", client: fresh, callback: base + "/" }, token: { at: "/api", client: fresh, callback: base + "/" } },
        "authorize went with the stale id (the office refuses it), or the exchange with another");
      assert.equal(o.calls.findIndex((c) => c.what === "register"), 1, "registered before authorize, and never during the callback");
      assert.equal(after.token?.access_token, "invented-session-token", "the reader is signed in");
      assert.equal(after.client, fresh, "the new id is cached for the next sign-in");
      assert.deepEqual([after.flow, after.state, after.verifier], [null, null, null], "the attempt's keys outlived it");
    } finally { await p.close(); }
  });
}

test("VALID REUSE and A CALLBACK MISMATCH, at the header's door: a confirmed id is used with no registration; an id that doesn't carry this callback is the same false", { skip: SKIP }, async () => {
  await setup();
  const door = DOORS.header;
  let o = office({ known: { "kept-client": [base + "/"] } });
  let p = await atDoor(o, door, { "pm.oauth.client_id": "kept-client" });
  try {
    const after = await signIn(p, o, door);
    assert.equal(o.count("register"), 0, "a valid id was registered again");
    assert.deepEqual(road(o), { authorize: { at: "/api", client: "kept-client", callback: base + "/" }, token: { at: "/api", client: "kept-client", callback: base + "/" } });
    assert.equal(after.client, "kept-client");
    assert.equal(after.token?.access_token, "invented-session-token");
  } finally { await p.close(); }
  // the id is known, but registered for another callback: the office's false is the same, and so is the recovery
  o = office({ known: { "other-callback-client": ["https://elsewhere.invalid/"] } });
  p = await atDoor(o, door, { "pm.oauth.client_id": "other-callback-client" });
  try {
    const after = await signIn(p, o, door);
    assert.equal(o.count("register"), 1);
    const fresh = o.of("register")[0].issued;
    assert.deepEqual(road(o).authorize, { at: "/api", client: fresh, callback: base + "/" }, "authorize went with an id that doesn't carry this callback");
    assert.equal(after.client, fresh);
  } finally { await p.close(); }
});

const NOT_A_MISS = [
  ["400 invalid_request", { status: 400, type: "application/json", raw: JSON.stringify({ error: "invalid_request" }) }],
  ["429 slow_down", { status: 429, type: "application/json", raw: JSON.stringify({ error: "slow_down" }), headers: { "retry-after": "60" } }],
  ["503 temporarily_unavailable", { status: 503, type: "application/json", raw: JSON.stringify({ error: "temporarily_unavailable" }), headers: { "retry-after": "30" } }],
  ["a 200 whose valid is not a boolean", { status: 200, type: "application/json", raw: JSON.stringify({ valid: "false" }) }],
  ["a 200 that isn't JSON", { status: 200, type: "text/html", raw: "<!doctype html><p>a page</p>" }],
  ["an Access page", { status: 403, type: "text/html", raw: "<!doctype html><p>Access denied</p>" }],
  ["the network", "network"],
];

/** Click, and see the door stay put: "sign-in unavailable", no authorize, nothing begun. */
async function staysPut(p, o, door, why) {
  await p.click(door.button);
  await p.until(`document.querySelector(${JSON.stringify(door.button)}).textContent.trim() === "sign-in unavailable"`, `"sign-in unavailable" (${why})`);
  await new Promise((r) => setTimeout(r, 400));   // long enough for a retry or a navigation that shouldn't happen
  assert.equal(o.count("authorize"), 0, `${why}: the reader was sent to authorize`);
  return p.evalJs(`({ path: location.pathname, client: localStorage.getItem("pm.oauth.client_id"), flow: sessionStorage.getItem("pm.oauth.flow"), state: sessionStorage.getItem("pm.oauth.state") })`);
}

test("FAILED CHECKS at both doors: no answer to act on is not a miss; nothing is registered, the reader stays, and the door says sign-in is unavailable", { skip: SKIP }, async () => {
  await setup();
  for (const [name, door] of Object.entries(DOORS)) {
    for (const [why, a] of name === "header" ? NOT_A_MISS : NOT_A_MISS.filter(([w]) => /503|isn't JSON|network/.test(w))) {
      const o = office({ check: a });
      const p = await atDoor(o, door, { "pm.oauth.client_id": "maybe-stale-client" });
      try {
        const s = await staysPut(p, o, door, `${name}, ${why}`);
        assert.equal(o.count("client-check"), 1, `${name}, ${why}: checked once`);
        assert.equal(o.count("register"), 0, `${name}, ${why}: REGISTERED ON AN ERROR`);
        assert.deepEqual(s, { path: door.path, client: "maybe-stale-client", flow: null, state: null }, `${name}, ${why}: the reader left, the cache changed, or a flow was begun`);
      } finally { await p.close(); }
    }
  }
});

test("A FAILED REGISTRATION at both doors: a confirmed miss registers once, and a refusal is not retried; the reader stays", { skip: SKIP }, async () => {
  await setup();
  // (a refusal at the registration limit says more: THE REGISTRATION LIMIT, below)
  for (const [name, door] of Object.entries(DOORS)) {
    for (const [why, a] of [["400 invalid_client_metadata", { status: 400, type: "application/json", raw: JSON.stringify({ error: "invalid_client_metadata" }) }], ["the network", "network"]]) {
      const o = office({ register: a });
      const p = await atDoor(o, door, { "pm.oauth.client_id": "stale-client" });
      try {
        const s = await staysPut(p, o, door, `${name}, registration refused by ${why}`);
        assert.equal(o.count("register"), 1, `${name}, ${why}: a failed registration was retried`);
        assert.deepEqual(s, { path: door.path, client: "stale-client", flow: null, state: null });
      } finally { await p.close(); }
    }
  }
});

// THE DOOR'S WORDS DURING A WAIT: the limit, then when to try again (seconds while short; the stated hour when the office gave no wait)
const IN_SECONDS = /^Sign-in limit: 10 registrations an hour per address\. Try again in (\d+) seconds?$/;
const IN_AN_HOUR = /^Sign-in limit: 10 registrations an hour per address\. Try again in an hour, at \S.*$/;
const secondsIn = (text) => Number(IN_SECONDS.exec(text)?.[1]);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Click, and see the door name the limit and the wait on its own button (what it shows is what it is named): no authorize, nothing begun. */
async function waits(p, o, door, words, why) {
  const sel = JSON.stringify(door.button);
  const checked = o.count("client-check"), end = Date.now() + 15_000;
  const cached = await p.evalJs(`!!localStorage.getItem("pm.oauth.client_id")`);
  await p.click(door.button);
  while (cached && o.count("client-check") === checked && Date.now() < end) await pause(30);   // this click's own answer, not the last one's
  await p.until(`${words}.test(document.querySelector(${sel}).textContent.trim())`, `the limit and the wait (${why})`);
  await pause(400);   // long enough for a registration, a retry or a navigation that shouldn't happen
  assert.equal(o.count("authorize"), 0, `${why}: the reader was sent to authorize`);
  const s = await p.evalJs(`(() => { const b = document.querySelector(${sel}); return { text: b.textContent.trim(), until: Number(b.dataset.signinWait), path: location.pathname,
    client: localStorage.getItem("pm.oauth.client_id"), flow: sessionStorage.getItem("pm.oauth.flow"), state: sessionStorage.getItem("pm.oauth.state") }; })()`);
  assert.match(s.text, words, why);
  assert.equal(await p.name(door.button), s.text, `${why}: the button is named otherwise than it shows`);
  return s;
}

test("THE REGISTRATION LIMIT at both doors: the office's refusal names the limit and its wait (given none, the stated hour) on the button, and a click during it registers nothing", { skip: SKIP }, async () => {
  await setup();
  for (const [name, door] of Object.entries(DOORS)) {
    for (const [why, refusal, words, wait] of [["the office's Retry-After: 30", slowDown(30), IN_SECONDS, 30], ["no Retry-After", slowDown(30, {}), IN_AN_HOUR, 3600]]) {
      const o = office({ register: refusal });
      const p = await atDoor(o, door, { "pm.oauth.client_id": "stale-client" });
      try {
        const s = await waits(p, o, door, words, `${name}, ${why}`);
        const left = (s.until - Date.now()) / 1000;
        assert.ok(left > wait - 5 && left <= wait, `${name}, ${why}: the wait kept is ${left} s, not the ${wait} s it should be`);
        if (words === IN_SECONDS) assert.ok(secondsIn(s.text) <= 30 && secondsIn(s.text) >= 28, `${name}: the office's 30 s wait is not the one shown: ${s.text}`);
        assert.deepEqual({ path: s.path, client: s.client, flow: s.flow, state: s.state }, { path: door.path, client: "stale-client", flow: null, state: null }, `${name}, ${why}: the reader left, the cache changed, or a flow was begun`);
        for (let k = 2; k <= 4; k++) await waits(p, o, door, words, `${name}, ${why}, click ${k}`);
        assert.equal(o.count("register"), 1, `${name}, ${why}: A CLICK DURING THE WAIT REGISTERED`);
        assert.equal(o.count("client-check"), 4, `${name}, ${why}: each click asks first whether the cached id is healthy`);
      } finally { await p.close(); }
    }
  }
});

test("A HEALTHY CLIENT DURING A WAIT, at both doors: a cached id the office confirms is used and nothing is registered, though the browser is waiting on the limit", { skip: SKIP }, async () => {
  await setup();
  for (const [name, door] of Object.entries(DOORS)) {
    const o = office({ known: { "kept-client": [base + "/"] }, register: slowDown(30) });
    const p = await atDoor(o, door, { "pm.oauth.client_id": "kept-client", "pm.oauth.register_wait": JSON.stringify({ base: "/api", until: Date.now() + 600_000, supplied: true }) });
    try {
      const after = await signIn(p, o, door);
      assert.equal(o.count("register"), 0, `${name}: a healthy client was registered`);
      assert.deepEqual(road(o), { authorize: { at: "/api", client: "kept-client", callback: base + "/" }, token: { at: "/api", client: "kept-client", callback: base + "/" } }, `${name}: the wait stood in the way of a healthy id`);
      assert.equal(after.token?.access_token, "invented-session-token", `${name}: the reader is signed in`);
    } finally { await p.close(); }
  }
});

// A BROWSER THAT REFUSES THE WAIT'S WRITE: localStorage reads and writes, sessionStorage too, but the wait's own key is refused (full, or
// forbidden), and a mark is left so the test knows the refusal happened.
const REFUSE_WAIT_WRITE = `(() => {
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    if (this === window.localStorage && k === "pm.oauth.register_wait") { set.call(window.sessionStorage, "invented.wait-write-refused", "1"); throw new DOMException("invented: the quota is full", "QuotaExceededError"); }
    return set.call(this, k, v);
  };
})();`;

test("A REFUSED WAIT WRITE, at both doors: the page holds the wait it was told, so its next clicks say it and register nothing", { skip: SKIP }, async () => {
  await setup();
  for (const [name, door] of Object.entries(DOORS)) {
    const o = office({ register: slowDown(30) });
    const p = await atDoor(o, door, { "pm.oauth.client_id": "stale-client" }, { init: REFUSE_WAIT_WRITE });
    try {
      const s = await waits(p, o, door, IN_SECONDS, `${name}, the wait's write refused`);
      assert.ok(secondsIn(s.text) <= 30 && secondsIn(s.text) >= 28, `${name}: ${s.text}`);
      for (let k = 2; k <= 4; k++) await waits(p, o, door, IN_SECONDS, `${name}, the wait's write refused, click ${k}`);
      assert.equal(o.count("register"), 1, `${name}: A CLICK DURING THE WAIT REGISTERED (the wait was lost with its refused write)`);
      const kept = await p.evalJs(`({ refused: sessionStorage.getItem("invented.wait-write-refused"), stored: localStorage.getItem("pm.oauth.register_wait"), client: localStorage.getItem("pm.oauth.client_id") })`);
      assert.deepEqual(kept, { refused: "1", stored: null, client: "stale-client" }, `${name}: the write was not refused, or the cache changed`);
    } finally { await p.close(); }
  }
});

test("A FAILED PAIR CHECK DURING A WAIT, at both doors: the door goes on saying the wait, registers nothing and authorizes nothing", { skip: SKIP }, async () => {
  await setup();
  const FAILS = NOT_A_MISS.filter(([w]) => /503|isn't JSON|network/.test(w));
  for (const [name, door] of Object.entries(DOORS)) {
    for (const [why, failure] of name === "header" ? FAILS : FAILS.slice(0, 1)) {
      const o = office({ register: slowDown(30) });
      const p = await atDoor(o, door, { "pm.oauth.client_id": "stale-client" });
      try {
        const s = await waits(p, o, door, IN_SECONDS, `${name}, the refusal`);
        o.check = failure;   // the office's pair check now can't say
        for (let k = 2; k <= 3; k++) {
          const again = await waits(p, o, door, IN_SECONDS, `${name}, ${why} during the wait, click ${k}`);
          assert.equal(again.until, s.until, `${name}, ${why}: another wait`);
          assert.deepEqual({ flow: again.flow, state: again.state, client: again.client }, { flow: null, state: null, client: "stale-client" }, `${name}, ${why}: a flow was begun or the cache changed`);
        }
        assert.equal(o.count("client-check"), 3);
        assert.equal(o.count("register"), 1, `${name}, ${why}: registered during the wait`);
      } finally { await p.close(); }
    }
  }
});

test("THE ELEVENTH BROWSER behind one address, its office across origins: ten stale browsers recover; the eleventh is told the office's own wait at both doors and registers nothing until it is over; then one click signs it in", { skip: SKIP }, async () => {
  await setup();
  const at = address(), offices = [], contexts = [];
  const officeAt = officeDoor + "/api";   // another origin: the browser applies CORS, so the wait is read only because the office exposes it
  const stale = { "pm.oauth.client_id": "stale-client", "pm.office.base": officeAt };
  const aBrowser = async () => { const { browserContextId } = await browser.send("Target.createBrowserContext", {}); contexts.push(browserContextId); return browserContextId; };
  const officeFor = () => { const o = office({ behind: at }); offices.push(o); return o; };
  try {
    const ten = [];
    for (let i = 1; i <= 10; i++) {
      const door = i % 2 ? DOORS.header : DOORS.world;
      at.clock = i - 1;
      const context = await aBrowser(), o = officeFor();
      const p = await atDoor(o, door, stale, { context });
      try {
        const after = await signIn(p, o, door);
        assert.equal(o.count("register"), 1, `browser ${i}: a stale browser registers once`);
        assert.equal(after.client, o.of("register")[0].issued, `browser ${i}: the new id is cached`);
        assert.equal(after.token?.access_token, "invented-session-token", `browser ${i} is signed in`);
        assert.ok(o.calls.every((c) => c.origin === officeDoor), `browser ${i}: an office call went elsewhere`);
        ten.push({ context, client: after.client });
      } finally { await p.close(); }
    }
    assert.equal(at.registered, 10);
    // nearly an hour on, by the office's clock: all ten are still inside its hour, and a slot opens 40 s after the eleventh is refused
    at.clock = 3561;
    const eleventh = await aBrowser(), o = officeFor();
    const header = await atDoor(o, DOORS.header, stale, { context: eleventh });
    let world = null;
    try {
      const s = await waits(header, o, DOORS.header, IN_SECONDS, "the eleventh, at the header");
      assert.deepEqual(at.refused, [40], "the office did not refuse the eleventh with its 40 s wait");
      assert.ok(secondsIn(s.text) <= 40 && secondsIn(s.text) >= 37, `the office's short wait is not the one shown: ${s.text}`);
      for (let k = 2; k <= 4; k++) await waits(header, o, DOORS.header, IN_SECONDS, `the eleventh, at the header, click ${k}`);
      // the other door, in another tab of the same browser: the same wait, and no registration
      world = await atDoor(o, DOORS.world, {}, { context: eleventh, keep: true });
      for (let k = 1; k <= 2; k++) {
        const w = await waits(world, o, DOORS.world, IN_SECONDS, `the eleventh, at the World, click ${k}`);
        assert.ok(secondsIn(w.text) <= 40 && w.until === s.until, `the World shows another wait: ${w.text}`);
      }
      assert.equal(o.count("register"), 1, "A CLICK DURING THE WAIT REGISTERED");
      assert.equal(at.hits.length, 11, "the address's hour was spent again during the wait");
      // the ten stay healthy during the wait: the first signs in again with its own id, and nothing is registered
      const o1 = officeFor();
      const p1 = await atDoor(o1, DOORS.header, { "pm.oauth.client_id": ten[0].client, "pm.office.base": officeAt }, { context: ten[0].context });
      try {
        const again = await signIn(p1, o1, DOORS.header);
        assert.equal(o1.count("register"), 0, "a healthy browser registered during the wait");
        assert.equal(again.client, ten[0].client);
      } finally { await p1.close(); }
      assert.ok(Date.now() < s.until, "the wait was over before its checks were done (the test is too slow for its 40 s)");
      // the wait over: each door has its own words back, and nothing registers by itself
      await header.until(`document.querySelector("[data-auth-signin]").textContent.trim() === "Sign in"`, "the header's own words back", 60_000);
      await world.until(`document.querySelector("[data-wa-signin]").textContent.trim() === "Sign in with GitHub"`, "the World's own words back", 10_000);
      assert.equal(await header.name(DOORS.header.button), "Sign in");
      await pause(1500);
      assert.equal(o.count("register"), 1, "something registered by itself when the wait was over");
      // one explicit click, at the office's time the slot opens
      at.clock = 3601;
      const after = await signIn(header, o, DOORS.header);
      assert.equal(o.count("register"), 2); assert.equal(at.registered, 11);
      assert.equal(after.client, o.of("register")[1].issued);
      assert.equal(after.token?.access_token, "invented-session-token", "the eleventh is signed in");
      assert.equal(await header.evalJs(`localStorage.getItem("pm.oauth.register_wait")`), null, "the wait outlived the registration");
      const preflights = officeServer.preflights + offices.reduce((n, x) => n + (x.preflights ?? 0), 0);
      assert.ok(preflights > 0, "no registration was preflighted: the office was not across origins");
    } finally { await header.close(); await world?.close(); }
  } finally {
    for (const browserContextId of contexts) await browser.send("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
  }
});

test("CROSS-TAB AND A CHANGED BASE, World → root: another tab's cache write and a new office base, made while this tab is at authorize, don't retarget its exchange", { skip: SKIP }, async () => {
  await setup();
  const door = DOORS.world;
  // the browser is pointed at an office of its own (a deliberate alternate door); the flow must use it from the World to the root
  const o = office({ known: { "tab-a-client": [base + "/"], "tab-b-client": [base + "/"] } });
  let other = null;
  o.atAuthorize = async () => {
    other = await openPage(browser, base, office());
    await other.go("/households/");
    await other.evalJs(`localStorage.setItem("pm.oauth.client_id", "tab-b-client"); localStorage.setItem("pm.office.base", location.origin + "/other-office");`);
  };
  const p = await atDoor(o, door, { "pm.oauth.client_id": "tab-a-client", "pm.office.base": base + "/door-api" });
  try {
    const after = await signIn(p, o, door);
    assert.ok(other, "the other tab wrote while this one was at authorize");
    assert.equal(o.count("register"), 0, "a valid id was registered, or the callback registered");
    assert.deepEqual(road(o), { authorize: { at: "/door-api", client: "tab-a-client", callback: base + "/" }, token: { at: "/door-api", client: "tab-a-client", callback: base + "/" } },
      "the exchange went to the other tab's office, or with its id");
    assert.ok(o.calls.every((c) => c.at === "/door-api"), "an office call reached another office: " + o.calls.map((c) => `${c.what}@${c.at}`).join(", "));
    assert.equal(after.token?.access_token, "invented-session-token", "the reader is signed in");
    assert.equal(after.client, "tab-b-client", "the other tab's write stands; it just didn't steer this flow");
  } finally { await p.close(); await other?.close(); }
});

// THE BROWSER REFUSES THE TOKEN WRITE (Facet's lead review of 79837ecd): a quota or security error from localStorage on the root callback.
// Only that one write throws, and only on the callback document, so everything before it (the exchange) and after it is the page's own.
const REFUSE_TOKEN_WRITE = `(() => {
  if (location.pathname !== "/" || !new URLSearchParams(location.search).has("code")) return;
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    if (this === window.localStorage && k === "pm.oauth.token") { set.call(window.sessionStorage, "invented.token-write-refused", "1"); throw new DOMException("invented: the quota is full", "QuotaExceededError"); }
    return set.call(this, k, v);
  };
})();`;

test("A REFUSED TOKEN WRITE at the root callback: after an accepted exchange the callback still finishes, cleans up and returns the reader, signed out", { skip: SKIP }, async () => {
  await setup();
  const door = DOORS.header;
  const o = office({ known: { "kept-client": [base + "/"] } });
  const p = await atDoor(o, door, { "pm.oauth.client_id": "kept-client" }, { init: REFUSE_TOKEN_WRITE });
  try {
    await p.click(door.button);
    const end = Date.now() + 20_000;
    while (!o.count("token") && Date.now() < end) await new Promise((r) => setTimeout(r, 60));
    assert.equal(o.of("token")[0]?.accepted, true, "the office accepted the exchange, so only the write can fail");
    await p.until(`location.pathname === ${JSON.stringify(door.path)} && !location.search && (() => { const b = document.querySelector(${JSON.stringify(door.button)}); return !!b && !b.hidden; })()`,
      `the reader back on ${door.path}, signed out (the callback stranded on its ?code URL)`);
    const s = await p.evalJs(`({ refused: sessionStorage.getItem("invented.token-write-refused"), token: localStorage.getItem("pm.oauth.token"), lens: document.documentElement.hasAttribute("data-lens"),
      keys: ["pm.oauth.flow", "pm.oauth.state", "pm.oauth.verifier", "pm.oauth.return_to"].map((k) => sessionStorage.getItem(k)) })`);
    assert.equal(s.refused, "1", "the token write was refused (the fault was injected)");
    assert.equal(s.token, null, "no token was saved, and none is pretended");
    assert.equal(s.lens, false, "the page doesn't claim the reader is signed in");
    assert.deepEqual(s.keys, [null, null, null, null], "the attempt's keys and the return-to outlived the callback");
    assert.equal(o.count("register"), 0, "the callback registered");
  } finally { await p.close(); }
});
