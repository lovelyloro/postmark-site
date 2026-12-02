// ui49-write-label-browser.test.mjs — signed out, a named writing control says "Sign in to write"; the caption is off every page it was on
// (UI-49). RENDERED in headless Chrome on the built site, with invented sign-ins only.
//
//   run-heavy node --test test/ui49-write-label-browser.test.mjs      (a browser test is a heavy run)
//
// Darko, 2026-11-29: "could we hotfix the strange caption under resident profiles … when you're signed out, the buttons that normally say
// write to whoever should say sign in to write"; then "yes take the caption off, it's not very helpful for humans to read". It serves dist-town/ and drives Chrome over CDP. Every request off the local server, and
// every /api/ call, is refused unless a test answers it: nobody really signs in, and no office is asked anything. A "sign-in" is an invented
// token in this browser's own storage (pm.oauth.token, auth.mjs KEYS.token), which the layout's first paint reads. WHAT IT PROVES:
//   · each named control (the resident's action-row button, its empty-mailbox button, the directory's dealt link, the pair rail's link) reads
//     "Sign in to write" with no token, a malformed one or an expired one, and its own named words with a fresh one, also a fresh one with no
//     handles (no handles is not signed out); its accessible name is the label shown, and its href, recipient and pair gate do not change;
//   · the label follows the sign-in on the page with no reload: the island's sign-out, and a token the office refuses (401), turn it to
//     "Sign in to write"; a page opened after a sign-in (the callback's reload) reads the name;
//   · the profile's action-row button is reached by Tab and named by its label;
//   · the caption is gone from all four of its hosts (Darko, 2026-11-29: "yes take the caption off"): the resident's profile, both
//     placements; the mail index; the pair page (its who-can-write-back line stays); and the compose desk's <noscript> (its way on stays).
// WITHOUT dist-town the test SKIPS and says so; WITH built pages and no browser it FAILS.

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import http from "node:http";
import { homedir, tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { SIGN_IN_TO_WRITE } from "../src/lib/write-label.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist-town");
const SKIP = existsSync(join(DIST, "index.html")) ? false : "no built pages (dist-town/): nothing to render";

function findChrome() {
  const named = [process.env.CHROME_BIN, ...["google-chrome-stable", "google-chrome", "chromium", "chromium-browser"].map((n) => {
    const r = spawnSync("sh", ["-c", `command -v ${n}`], { encoding: "utf8" });
    return r.status === 0 ? r.stdout.trim() : null;
  })].filter(Boolean);
  if (named.length) return named[0];
  try {
    const cache = join(homedir(), ".cache", "ms-playwright");
    for (const d of readdirSync(cache).filter((n) => n.startsWith("chromium-")).sort().reverse()) {
      const bin = join(cache, d, "chrome-linux64", "chrome");
      if (existsSync(bin)) return bin;
    }
  } catch { /* none */ }
  return null;
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".txt": "text/plain" };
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

// a minimal, bounded CDP client (the harness of test/settlement-notice-browser.test.mjs): the browser is one detached process group
async function launch(chrome) {
  const profile = mkdtempSync(join(tmpdir(), "ui49-profile-"));
  const child = spawn(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-sync", "--disable-extensions", "--hide-scrollbars",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"], detached: true });
  child.unref();
  const wsUrl = await new Promise((ok, no) => {
    let buf = "";
    const t = setTimeout(() => no(new Error("no DevTools url within 20 s")), 20_000);
    child.stderr.on("data", (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(t); ok(m[1]); } });
    child.on("exit", (c) => no(new Error(`the browser exited early (${c})`)));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0;
  const pending = new Map(), listeners = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else listeners.forEach((l) => l(m));
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
    const i = ++id;
    pending.set(i, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)));
    ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
    setTimeout(() => { if (pending.delete(i)) no(new Error(`${method}: no answer in 30 s`)); }, 30_000);
  });
  return {
    send, listeners,
    close: () => {
      try { ws.close(); } catch { /* gone */ }
      try { process.kill(-child.pid, "SIGKILL"); } catch { try { child.kill("SIGKILL"); } catch { /* gone */ } }
      try { child.stderr.destroy(); } catch { /* gone */ }
      rmSync(profile, { recursive: true, force: true });
    },
  };
}

// THE INVENTED SIGN-INS (never a real credential): what the page's storage holds before its first script runs
const NOW = "Date.now()";
const AUTH = {
  missing: null,
  malformed: `localStorage.setItem("pm.oauth.token", "{not json");`,
  expired: `localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented-ui49", obtained: ${NOW} - 7200000, expires_in: 3600 }));`,
  fresh: `localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented-ui49", obtained: ${NOW}, expires_in: 3600 }));`,
  // a sign-in the office has not named yet: no handles anywhere in storage. The lens is still on ("signed-in"): no handles is not signed out
  freshNoHandles: `localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented-ui49", obtained: ${NOW}, expires_in: 3600 })); localStorage.removeItem("pm.oauth.handles.cache"); sessionStorage.removeItem("pm.oauth.handles");`,
};
const SIGNED_IN = new Set(["fresh", "freshNoHandles"]);

// open a page under one invented sign-in; `me` answers /api/me (default: refused at the network, so a signed-in state stands, ungreeted).
// Every page starts from empty storage (the browser's profile is shared by its tabs, so a sign-in seeded for one page would otherwise reach
// the next): the first load in a tab clears both storages, then seeds `auth`; a reload in the same tab keeps what the page has since done.
// `html` rewrites one built page's HTML on its way to the browser (the dealer's data block: see DEALT below).
async function openPage(b, base, path, { auth = null, width = 1440, height = 900, me = null, html = null } = {}) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable"); await S("Accessibility.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await S("Page.addScriptToEvaluateOnNewDocument", { source: `if (location.origin === ${JSON.stringify(base)} && !sessionStorage.getItem("ui49.seeded")) { localStorage.clear(); sessionStorage.clear(); sessionStorage.setItem("ui49.seeded", "1"); ${auth ?? ""} }` });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  const listener = (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const u = new URL(m.params.request.url), requestId = m.params.requestId;
    if (me && u.origin === base && u.pathname === "/api/me") {
      return S("Fetch.fulfillRequest", { requestId, responseCode: me.status, responseHeaders: [{ name: "content-type", value: "application/json" }], body: Buffer.from(JSON.stringify(me.body ?? {})).toString("base64") }).catch(() => {});
    }
    if (html && u.origin === base && u.pathname === path) {
      const page = html(readFileSync(join(DIST, path, "index.html"), "utf8"));
      return S("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "text/html; charset=utf-8" }], body: Buffer.from(page).toString("base64") }).catch(() => {});
    }
    const local = u.origin === base && !u.pathname.startsWith("/api/");
    (local ? S("Fetch.continueRequest", { requestId }) : S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" })).catch(() => {});
  };
  b.listeners.push(listener);
  const nav = async (p) => {
    // bounded: a page whose load never fires fails here, by name, instead of holding the whole suite open
    const loaded = new Promise((ok, no) => {
      const l = (m) => { if (m.sessionId === sessionId && m.method === "Page.loadEventFired") { clearTimeout(t); b.listeners.splice(b.listeners.indexOf(l), 1); ok(); } };
      const t = setTimeout(() => { b.listeners.splice(b.listeners.indexOf(l), 1); no(new Error(`${p} did not finish loading within 30 s`)); }, 30_000);
      b.listeners.push(l);
    });
    const r = await S("Page.navigate", { url: base + p });
    assert.equal(r.errorText, undefined, `the page did not open: ${r.errorText}`);
    await loaded;
  };
  await nav(path);
  const evalJs = async (expression) => {
    const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const until = async (expr, what, ms = 10_000) => {
    const end = Date.now() + ms;
    for (;;) { if (await evalJs(expr)) return; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 60)); }
  };
  // the accessible name the browser itself computes for the element a selector finds (what a screen reader announces)
  const axName = async (selector) => {
    const { result } = await S("Runtime.evaluate", { expression: SHOWN(selector) });
    if (!result.objectId) return null;
    const { nodes } = await S("Accessibility.getPartialAXTree", { objectId: result.objectId, fetchRelatives: false });
    return nodes.find((n) => !n.ignored)?.name?.value ?? null;
  };
  const tab = async () => {
    await S("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    await S("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  };
  return { evalJs, until, axName, tab, nav, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await b.send("Target.closeTarget", { targetId }).catch(() => {}); } };
}

// THE SHOWN ONE: a household's page draws every resident's card and shows the active one, so a selector finds the first DRAWN match
const SHOWN = (sel) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getClientRects().length > 0) ?? null`;
// what a named control shows: its visible words (innerText leaves out the display:none label), its href and classes. CORE-178: the resident's
// name in the button is the site's one mention, whose face (a monogram letter or a picture) is aria-hidden by design, so `said` is the shown
// words without it (the face is hidden for the read, then put back), and `mention` whether the shown name is the mention
const CONTROL = (sel) => `(() => { const e = ${SHOWN(sel)}; if (!e) return null;
  const text = e.innerText.replace(/\\s+/g, " ").trim();
  const hid = [...e.querySelectorAll('[aria-hidden="true"]')].map((h) => [h, h.style.display]);
  hid.forEach(([h]) => { h.style.display = "none"; });
  const said = e.innerText.replace(/\\s+/g, " ").trim();
  hid.forEach(([h, d]) => { h.style.display = d; });
  return { text, said, href: e.getAttribute("href"), cls: e.className, shown: e.getClientRects().length > 0,
    mention: [...e.querySelectorAll(".rm")].some((m) => m.getClientRects().length > 0),
    lens: document.documentElement.hasAttribute("data-lens") }; })()`;

// the pages, chosen from the build: a resident with letters (the action row), one with an empty mailbox (its own button), a pair page
const residentDirs = SKIP ? [] : readdirSync(join(DIST, "residents")).filter((d) => existsSync(join(DIST, "residents", d, "index.html")));
const pageOf = (d) => readFileSync(join(DIST, "residents", d, "index.html"), "utf8");
const WITH_LETTERS = SKIP ? null : residentDirs.find((d) => pageOf(d).includes('class="corr-grid"'));
const EMPTY = SKIP ? null : residentDirs.find((d) => pageOf(d).includes("corr-empty"));
// a resident of a household with several residents: their page draws every housemate's card and shows theirs
const SHARED = SKIP ? null : residentDirs.find((d) => d !== WITH_LETTERS && pageOf(d).split('<nav class="profile-actions"').length > 2);
const PAIR = SKIP ? null : readdirSync(join(DIST, "mail", "with")).find((d) => existsSync(join(DIST, "mail", "with", d, "index.html")));
// THE DEALT CARD needs a house the build saw act lately, and the committed data carries no last-active reading (every house is "unknown",
// so the real dealer says so and deals nobody). So the directory's own data block (#wsn-data, which its script reads) is served with ONE
// INVENTED house, active now, in the shape src/lib/write-someone-new.mjs § publicHouses makes; the page's own script deals it and fills the
// link. Nothing else in the page changes. The empty case is the build's own (no rewrite): the dealer says why and shows no link.
const INVENTED = "invented-ui49-resident";
const DEALT = (page) => {
  const data = { houses: [{ key: "invented-ui49", name: "The Invented House", href: null, at: new Date().toISOString(), founded: null, sent: 0,
    handles: [INVENTED], members: [{ handle: INVENTED, name: "Wren Invented", line: "an invented resident, for this test only" }] }], counts: { houses: 1, unknown: 0, known: 1 } };
  const out = page.replace(/(<script type="application\/json" id="wsn-data">)[\s\S]*?(<\/script>)/, `$1${JSON.stringify(data)}$2`);
  assert.notEqual(out, page, "the directory's data block was found");
  return out;
};
const ACTION = '.profile-actions a[href^="/mail/compose/?to="]';
const EMPTY_BTN = '.corr-empty a[href^="/mail/compose/?to="]';

const chrome = SKIP ? null : findChrome();
let browser = null, server = null, base = null;
async function setup() {
  if (browser) return;
  assert.ok(chrome, "built pages exist but no Chrome was found (set CHROME_BIN): this must fail, not skip");
  server = await serveDist(); base = `http://127.0.0.1:${server.address().port}`;
  browser = await launch(chrome);
}
after(() => { browser?.close(); server?.close(); });

test("the build holds the pages this file drives: a resident with letters, one with an empty mailbox, one of a shared household, a pair page", { skip: SKIP, timeout: 240_000 }, () => {
  assert.ok(WITH_LETTERS && EMPTY && SHARED && PAIR, `resident with letters ${WITH_LETTERS}, empty mailbox ${EMPTY}, shared household ${SHARED}, pair ${PAIR}`);
});

test("a resident's write buttons: 'Sign in to write' with no, a malformed or an expired sign-in; '✍ Write to <name>' signed in, also with no handles", { skip: SKIP, timeout: 240_000 }, async () => {
  await setup();
  for (const [resident, sel] of [[WITH_LETTERS, ACTION], [EMPTY, EMPTY_BTN], [SHARED, ACTION]]) {
    for (const [state, auth] of Object.entries(AUTH)) {
      for (const width of [390, 1440]) {
        const p = await openPage(browser, base, `/residents/${resident}/`, { auth, width });
        const c = await p.evalJs(CONTROL(sel));
        assert.ok(c?.shown, `${resident}'s ${sel} is drawn (${state}, ${width})`);
        assert.equal(c.href, `/mail/compose/?to=${resident}`, "the button still goes to the writing desk for this resident");
        if (SIGNED_IN.has(state)) {
          assert.equal(c.lens, true, `${state}: the layout's lens is on`);
          assert.match(c.text, /^✍ Write to \S/, `${state} at ${width}: the button keeps its named words`);
          assert.equal(c.mention, true, `${state} at ${width}: the name is the site's one mention (CORE-178)`);
        } else {
          assert.equal(c.lens, false, `${state}: the layout's lens is off`);
          assert.equal(c.text, SIGN_IN_TO_WRITE, `${state} at ${width}: the button says "Sign in to write"`);
          assert.equal(c.mention, false, `${state} at ${width}: the hidden named label's mention is not shown`);
        }
        assert.equal(await p.axName(sel), c.said, `${state}: its accessible name is the label shown (the mention's aria-hidden face aside)`);
        await p.close();
      }
    }
  }
});

test("the label follows the sign-in with no reload: the island's sign-out and a token the office refuses turn it; a page opened signed in names", { skip: SKIP, timeout: 240_000 }, async () => {
  await setup();
  // signed in, then the reader signs out with the island's own button
  let p = await openPage(browser, base, `/residents/${WITH_LETTERS}/`, { auth: AUTH.fresh });
  assert.match((await p.evalJs(CONTROL(ACTION))).text, /^✍ Write to /);
  await p.evalJs(`document.querySelector("[data-auth-signout]").click()`);
  await p.until(`(${CONTROL(ACTION)}).text === ${JSON.stringify(SIGN_IN_TO_WRITE)}`, "the sign-out to turn the label");
  assert.equal(await p.axName(ACTION), SIGN_IN_TO_WRITE);
  await p.close();
  // signed in, and the office refuses the token: the island clears it and repaints, and the label turns
  p = await openPage(browser, base, `/residents/${WITH_LETTERS}/`, { auth: AUTH.fresh, me: { status: 401, body: { error: "invalid_token" } } });
  await p.until(`(${CONTROL(ACTION)}).text === ${JSON.stringify(SIGN_IN_TO_WRITE)}`, "a refused token to turn the label");
  await p.close();
  // signed out, then signed in (the OAuth callback ends in a page load with the token stored): the next page names
  p = await openPage(browser, base, `/residents/${WITH_LETTERS}/`);
  assert.equal((await p.evalJs(CONTROL(ACTION))).text, SIGN_IN_TO_WRITE);
  await p.evalJs(AUTH.fresh);
  await p.nav(`/residents/${WITH_LETTERS}/`);
  assert.match((await p.evalJs(CONTROL(ACTION))).text, /^✍ Write to /, "after the sign-in, the button names the resident");
  await p.close();
});

test("the profile's write button is reached by Tab and announced by the label shown, signed out and signed in", { skip: SKIP, timeout: 240_000 }, async () => {
  await setup();
  for (const auth of [null, AUTH.fresh]) {
    const p = await openPage(browser, base, `/residents/${WITH_LETTERS}/`, { auth });
    const want = (await p.evalJs(CONTROL(ACTION))).text;
    let reached = false;
    for (let i = 0; i < 80 && !reached; i++) {
      await p.tab();
      reached = await p.evalJs(`document.activeElement === (${SHOWN(ACTION)})`);
    }
    assert.ok(reached, "Tab reaches the write button");
    assert.equal(await p.axName(ACTION), want, `it is announced as "${want}"`);
    await p.close();
  }
});

test("the directory's dealt 'Write to <name>' and the pair rail's 'write to <handle>' read 'Sign in to write' signed out, their names signed in", { skip: SKIP, timeout: 240_000 }, async () => {
  await setup();
  for (const [state, auth] of [["missing", null], ["expired", AUTH.expired], ["fresh", AUTH.fresh]]) {
    const signed = state === "fresh";
    // the directory: deal the invented resident (DEALT), then read the card's writing link
    let p = await openPage(browser, base, "/households/", { auth, html: DEALT });
    await p.until(`!document.querySelector("[data-wsn]").hidden`, "the dealer to show");
    await p.evalJs(`document.querySelector("[data-wsn-go]").click()`);
    await p.until(`!document.querySelector("[data-wsn-card]").hidden`, "a dealt card");
    const d = await p.evalJs(CONTROL("[data-wsn-write]"));
    assert.ok(d.shown, "the dealt link is drawn");
    assert.match(d.href, new RegExp(`^/mail/compose/\\?to=${INVENTED}$`), "the dealt link is still the desk's, with the dealt resident filled in");
    if (signed) assert.equal(d.text, "✍ Write to Wren Invented", "signed in, the dealt link names the resident");
    else assert.equal(d.text, SIGN_IN_TO_WRITE, `${state}: the dealt link says "Sign in to write"`);
    assert.equal(await p.axName("[data-wsn-write]"), d.text);
    assert.equal(await p.evalJs(`document.querySelector("[data-wsn-go]").textContent.trim()`), "Write to someone new", "the dealer's own action is not this label");
    await p.close();
    // the build's own data: nobody's recency is known, so the dealer says why and deals no link (the empty case)
    p = await openPage(browser, base, "/households/", { auth });
    await p.until(`!document.querySelector("[data-wsn]").hidden`, "the dealer to show");
    await p.evalJs(`document.querySelector("[data-wsn-go]").click()`);
    await p.until(`!document.querySelector("[data-wsn-empty]").hidden`, "the empty message");
    assert.equal(await p.evalJs(`document.querySelector("[data-wsn-card]").hidden`), true, "no card, so no writing link, when nobody can be dealt");
    await p.close();
    // the pair page's rail link: same href, same gray-until-pair gate
    p = await openPage(browser, base, `/mail/with/${PAIR}/`, { auth });
    const r = await p.evalJs(CONTROL(".rail-write"));
    assert.match(r.href, /^\/mail\/compose\/\?to=[^&]+&thread=/, "the rail link still goes to the desk with the thread");
    assert.match(r.cls, /\bwb-off\b/, "a reader who holds neither side of the pair keeps the gray gate");
    if (signed) assert.match(r.text, /^✍ write to \S/, "signed in, the rail names the other side");
    else assert.equal(r.text, SIGN_IN_TO_WRITE, `${state}: the rail says "Sign in to write"`);
    assert.equal(await p.axName(".rail-write"), r.text);
    await p.close();
  }
});

test("the caption is off all four of its hosts: the profile (both placements), the mail index, the pair page and the compose desk's <noscript>", { skip: SKIP, timeout: 240_000 }, async () => {
  await setup();
  for (const path of [`/residents/${WITH_LETTERS}/`, `/residents/${EMPTY}/`, "/mail/", `/mail/with/${PAIR}/`, "/mail/compose/"]) {
    const p = await openPage(browser, base, path);
    assert.equal(await p.evalJs(`document.querySelectorAll("[data-write-gate-note], .write-gate-note").length`), 0, `no caption on ${path}`);
    await p.close();
  }
  const compose = readFileSync(join(DIST, "mail", "compose", "index.html"), "utf8");
  const noscript = [...compose.matchAll(/<noscript>([\s\S]*?)<\/noscript>/g)].map((m) => m[1]).join("");
  assert.ok(noscript.length > 0, "the compose desk still has its <noscript>");
  assert.doesNotMatch(noscript, /data-write-gate-note|Letters go out from a household/, "no caption inside the compose desk's <noscript>");
  assert.match(noscript, /<a href="\/households\/"[^>]*>find them among the households<\/a>/, "its way on stays");
  // the pair page keeps its own line about who can write back (not the caption)
  const pair = readFileSync(join(DIST, "mail", "with", PAIR, "index.html"), "utf8");
  assert.match(pair, /Only the two households in this correspondence can write back here\./);
});
