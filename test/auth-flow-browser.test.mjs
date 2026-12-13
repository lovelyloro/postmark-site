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

const CODE_OF = (status) => ({ 200: "OK", 201: "Created", 302: "Found", 400: "Bad Request", 403: "Forbidden", 404: "Not Found", 429: "Too Many Requests", 503: "Service Unavailable" })[status] ?? "";
const b64url = (buf) => Buffer.from(buf).toString("base64url");

/**
 * The invented office. `check` / `register` override an answer ({ status, body } or { status, raw, type }, or "network"); `atAuthorize`
 * runs while authorize holds the tab (the other tab's interference). `known` seeds its paperwork: { id: [callbacks] }.
 * Every call is recorded with the office prefix it reached ("/api", "/door-api", …).
 */
function office({ known = {}, check = null, register = null, atAuthorize = null } = {}) {
  const o = { calls: [], clients: new Map(Object.entries(known)), codes: new Map(), n: 0, check, register, atAuthorize };
  o.count = (what) => o.calls.filter((c) => c.what === what).length;
  o.of = (what) => o.calls.filter((c) => c.what === what);
  return o;
}

/** Answer one paused request as the office would; null when it is not the office's. */
async function answer(o, base, request) {
  const u = new URL(request.url);
  const m = u.origin === base && /^(.*)\/oauth\/(client-check|register|authorize|token)$/.exec(u.pathname);
  if (!m) return null;
  const [, at, what] = m;
  const q = Object.fromEntries(u.searchParams);
  const body = request.postData ?? (request.postDataEntries ?? []).map((e) => Buffer.from(e.bytes ?? "", "base64").toString()).join("");
  const call = { what, at, method: request.method, q, body };
  o.calls.push(call);
  const json = (status, value, headers = {}) => ({ status, type: "application/json", raw: JSON.stringify(value), headers });
  if (what === "client-check") {
    if (o.check) return o.check;
    const uris = o.clients.get(q.client_id);
    return json(200, { valid: !!uris && uris.includes(q.redirect_uri) });
  }
  if (what === "register") {
    if (o.register) return o.register;
    const reg = JSON.parse(body || "{}");
    const id = `fresh-client-${++o.n}`;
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

/** One tab; the office answers its office calls, the local server its pages, and everything else is refused. */
async function openPage(b, base, o, { width = 1440, height = 900, init = null } = {}) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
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
      const a = await answer(o, base, request);
      if (a === "network") return await S("Fetch.failRequest", { requestId, errorReason: "ConnectionRefused" });
      if (a) {
        const headers = [{ name: "content-type", value: a.type ?? "application/json" }, { name: "cache-control", value: "no-store" },
          ...Object.entries(a.headers ?? {}).map(([name, value]) => ({ name, value }))];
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
  return { go, evalJs, peek, until, click, escape, close: () => S("Target.closeTarget", { targetId }).catch(() => {}) };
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

let server = null, browser = null, base = null;
const chrome = SKIP ? null : findChrome();
async function setup() {
  if (browser) return;
  assert.ok(chrome, "built pages exist but no Chrome was found (set CHROME_BIN): this must fail, not skip");
  // POS-1526: one server for the file. A setup whose launch failed leaves it for the next setup to reuse, never orphaned listening (which held
  // the test process open as surely as the leaked browser did), and `after` closes it.
  if (!server) { server = await serveDist(); base = `http://127.0.0.1:${server.address().port}`; }
  browser = await launch(chrome);
}
after(() => { browser?.close(); server?.close(); });

/** A door's page, with this browser's shared storage reset to `local` (signed out) before the page that is tested loads. */
async function atDoor(o, door, local = {}, { init = null } = {}) {
  const p = await openPage(browser, base, o, { init });
  await p.go(door.path);
  await p.evalJs(`localStorage.clear(); sessionStorage.clear(); ${Object.entries(local).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join(" ")}`);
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
  for (const [name, door] of Object.entries(DOORS)) {
    for (const [why, a] of [["429 slow_down", { status: 429, type: "application/json", raw: JSON.stringify({ error: "slow_down" }) }], ["the network", "network"]]) {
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
