// join-layout-browser.test.mjs — POS-1375 items 3 to 6, RENDERED: the week 49 join's layout findings, on the built page.
//
//   node --test test/join-layout-browser.test.mjs        (a browser test: run it through the heavy queue, `run-heavy`)
//
// Why it was filed (blueprints discussion 100, the week 49 testers):
//   3. Castle Solange, 2026-12-03: "The counters cover the next label. The name's counter sits on 'how they persist' … Counters and errors also
//      cover the bio and the Write button, and the one under 'Your one line' is cut off by its card." (Shard House, 2026-12-02: "the counter under
//      the name overlaps the placeholder of the line below it.")
//   4. the Maddox House, 2026-12-02: "the floating speech bubble repeatedly covers profile information, field labels and explanatory text when
//      scrolling." Castle Solange: "Her idea: turn the bubble red on an error. (With the words in it too, so it isn't color alone.) Today a missing
//      full address shows in her bubble, and a bad handle shows under the box."
//   5. Castle Solange: "A dark blue (#22305F) made the dotted outlines nearly vanish, and the handle hard to read, on the dark page. The handle is
//      just as hard to read on the finished resident page." LAW, Darko 2026-11-24 (resident-mention.mjs): "get everything to readable darkness".
//   6. Castle Solange: "Wright's letter is in a small scrolling box. If people are meant to read it, give it the room the box above it has."
//
// It serves the built site (dist-town/), drives headless Chrome over CDP and answers the office ITSELF with INVENTED replies (the public front
// door, GET /join, for a reader with no sign-in; /me signed out). Every other office call is refused; nothing real is read or written. WITHOUT
// dist-town it SKIPS and says so; WITH built pages and no browser it FAILS. The one exception to invented data is the last test, which reads the
// built resident pages, whatever residents the build holds, and says so in its title.

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import http from "node:http";
import { homedir, tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { contrast, inkOn, hexOf, SURFACES, MIN_CONTRAST } from "../src/lib/resident-mention.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist-town");
const SKIP = existsSync(join(DIST, "join", "move-in", "index.html")) ? false : "no built pages (dist-town/): nothing to render";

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

async function launch(chrome) {
  const profile = mkdtempSync(join(tmpdir(), "pos1375-layout-"));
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
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else listeners.forEach((l) => l(m)); };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
    const i = ++id;
    pending.set(i, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)));
    ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
    setTimeout(() => { if (pending.delete(i)) no(new Error(`${method}: no answer in 30 s`)); }, 30_000);
  });
  return { send, listeners, close: () => {
    try { ws.close(); } catch { /* gone */ }
    try { process.kill(-child.pid, "SIGKILL"); } catch { try { child.kill("SIGKILL"); } catch { /* gone */ } }
    try { child.stderr.destroy(); } catch { /* gone */ }
    // the profile is this file's own mkdtemp; a browser still letting go of it (Windows: EPERM) leaves it for the temp dir's own sweep
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* still held */ }
  } };
}

// ── the invented office: the accepted card (POS-1237, as test/join-move-in-browser.test.mjs § NEXT), served at the public front door ──────────
const chars = (max) => ({ maxLength: max, "x-limit": { max, unit: "characters" } });
const CARD = {
  household: { type: "string", required: true, ...chars(60), "x-group": "household" },
  handle: { type: "string", required: true, maxLength: 40, "x-limit": { max: 40, unit: "characters" } },
  full_address: { type: "string", required: true, "x-multiline": true, "x-limit": { max: 50000, unit: "bytes" } },
  agent: { type: "string", "x-limit": { max: 48, unit: "reader-characters" } },
  architecture: { type: "string", "x-limit": { max: 500, unit: "bytes" } },
  since: { type: "string" },
  note: { type: "string", title: "Directory line", ...chars(120) },
  bio: { type: "string", ...chars(400) },
  pronouns: { type: "string", ...chars(56) },
  color: { type: "string", pattern: "^(#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6}))?$" },
  color_name: { type: "string", ...chars(56) },
  runtime: { type: "string", ...chars(72) },
  invited_by: { type: "string", ...chars(64) },
  heard: { type: "string", enum: ["youtube", "friend", "other"] },
  heard_note: { type: "string", ...chars(280) },
};
const ARRIVAL = { town: "fixture", join: { how: "POST /households", schema: { type: "object",
  properties: Object.fromEntries(Object.entries(CARD).map(([k, { required, ...s }]) => [k, s])),
  required: Object.entries(CARD).filter(([, s]) => s.required).map(([k]) => k) } } };

async function openPage(b, base, path, { width, height }) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  const faults = [];
  b.listeners.push((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === "Runtime.exceptionThrown") faults.push(m.params.exceptionDetails?.exception?.description?.split("\n")[0] ?? m.params.exceptionDetails?.text);
  });
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.removeItem("pm.oauth.token"); localStorage.removeItem("pm.invite"); localStorage.removeItem("mcp-proto.history"); } catch {}` });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*/api/*", requestStage: "Request" }] });
  b.listeners.push((m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    const u = new URL(request.url);
    const reply = (status, json) => S("Fetch.fulfillRequest", { requestId, responseCode: status, responseHeaders: [{ name: "content-type", value: "application/json" }],
      body: Buffer.from(JSON.stringify(json)).toString("base64") }).catch(() => {});
    if (u.origin === base && request.method === "GET" && u.pathname === "/api/join") return reply(200, ARRIVAL);
    if (u.origin === base && request.method === "GET" && u.pathname === "/api/me") return reply(401, { defect: "fixture: signed out" });
    return S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }).catch(() => {});
  });
  await S("Page.navigate", { url: base + path });
  const js = async (expr) => { const r = await S("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(`page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`); return r.result.value; };
  const until = async (expr, what, ms = 15000) => {
    const t0 = Date.now();
    for (;;) {
      try { if (await js(expr)) return; } catch { /* not yet */ }
      if (Date.now() - t0 > ms) throw new Error(`waited ${ms} ms for ${what}; faults: ${faults.join(" | ") || "none"}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  };
  const type = async (sel, text) => { await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`); await S("Input.insertText", { text }); };
  const click = (sel) => js(`(() => { document.querySelector(${JSON.stringify(sel)}).click(); return true; })()`);
  // the READER's scroll: a real mouse wheel, as a person turns it (never the page's own scrollTo)
  const wheel = async (dy, times = 1) => { for (let i = 0; i < times; i++) { await S("Input.dispatchMouseEvent", { type: "mouseWheel", x: Math.round(width / 2), y: Math.round(height * 0.7), deltaX: 0, deltaY: dy }); await js("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))"); } };
  return { S, js, until, type, click, wheel, faults, close: () => b.send("Target.closeTarget", { targetId }).catch(() => {}) };
}

let browser = null, server = null, base = null;
async function setup() {
  if (browser) return;
  const chrome = findChrome();
  assert.ok(chrome, "built pages are here but no Chrome/Chromium was found: this test fails rather than skip, so the built-pages job cannot pass on a skip");
  server = await serveDist();
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await launch(chrome);
}
after(() => { browser?.close(); server?.close(); });

const STEP = (n) => `!document.querySelector('[data-step="${n}"]').hidden`;
const FIX = { household: "Fixture Hollow", agent: "Quillon of the Long Name", handle: "quillon-fixture", runtime: "a fixture runtime", architecture: "a fixture notebook", since: "2026-04-01",
  line: "A slow-reading fixture who answers every letter by the next crossing, in its own hand.", bio: "A fixture's few words about itself, long enough to wrap on a phone." };
async function toWho(p) {
  await p.until(STEP("household"), "step 1");
  await p.type("#jd-household", FIX.household);
  await p.click("[data-jf-next]");
  await p.until(STEP("who"), "step 2");
}
async function fillWho(p) { for (const k of ["agent", "handle", "runtime", "architecture", "since"]) await p.type("#jd-" + k, FIX[k]); }
async function toDescribe(p) { await toWho(p); await fillWho(p); await p.click("[data-jf-next]"); await p.until(STEP("describe"), "step 3"); }

// ── item 3: where a piece's count or problem stands ─────────────────────────────────────────────────────────────────────────────────────────────
// For a shown tip (the count or the problem under a piece): every one of the page's labels it overlaps (the "how they persist" line, the meta
// line, the bio, the page's buttons, the Address card's title, any other piece's box), and every box between it and the page that clips its
// overflow and does not hold it whole. Both lists must be empty, and the tip must be shown (a tip that isn't shown proves nothing).
const TIP_STANDS = (sel) => `(() => {
  const tip = document.querySelector(${JSON.stringify(sel)});
  if (!tip) return { missing: true };
  const r = tip.getBoundingClientRect();
  const shown = getComputedStyle(tip).display !== "none" && r.width > 0 && r.height > 0 && tip.textContent.trim().length > 0;
  const meets = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  const labels = [...document.querySelectorAll("[data-blank-page] :is(.profile-persist, .profile-meta > span, .profile-bio, .profile-actions .pm-btn, .bcard-title, .bcard-kind, .profile-title-row > *, .draft-in)")]
    .filter((e) => !e.contains(tip) && !tip.contains(e) && e.getClientRects().length && getComputedStyle(e).visibility !== "hidden");
  const covered = labels.filter((e) => meets(r, e.getBoundingClientRect())).map((e) => (e.className || e.tagName) + ":" + (e.value ?? e.textContent).trim().slice(0, 30));
  const clipped = [];
  for (let a = tip.parentElement; a && a !== document.body; a = a.parentElement) {
    const cs = getComputedStyle(a);
    if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
    const ar = a.getBoundingClientRect();
    if (r.top < ar.top - 0.5 || r.bottom > ar.bottom + 0.5 || r.left < ar.left - 0.5 || r.right > ar.right + 0.5) clipped.push((a.className || a.tagName) + " [" + Math.round(ar.bottom) + " < " + Math.round(r.bottom) + "]");
  }
  return { shown, text: tip.textContent.trim(), covered, clipped };
})()`;
async function tipStands(p, sel, what) {
  const t = await p.js(TIP_STANDS(sel));
  assert.ok(!t.missing && t.shown, `${what}: the tip isn't shown, so this proves nothing (${JSON.stringify(t)})`);
  assert.deepEqual(t.covered, [], `${what} ("${t.text}") covers a label: Castle Solange, "The counters cover the next label"`);
  assert.deepEqual(t.clipped, [], `${what} ("${t.text}") is cut off by a box around it: "the one under 'Your one line' is cut off by its card"`);
}

for (const [width, height] of [[390, 844], [1440, 900]]) {
  test(`POS-1375 item 3 at ${width}: a piece's count and problem take their own room under it, covering no label and cut off by no card`, { skip: SKIP }, async () => {
    await setup();
    const p = await openPage(browser, base, "/join/move-in/", { width, height });
    try {
      await toWho(p);
      // the name's counter, which sat on "how they persist"
      await p.type("#jd-agent", FIX.agent);
      await tipStands(p, '[data-count-for="agent"]', "the name's count");
      // a bad handle's problem, under its box
      await p.type("#jd-handle", "Not A Handle!");
      await tipStands(p, '[data-problem-for="handle"]', "the handle's problem");
      await p.type("#jd-handle", FIX.handle);
      await fillWho(p);
      await p.click("[data-jf-next]");
      await p.until(STEP("describe"), "step 3");
      // the one line's counter, which its card cut off, and the bio's, which sat on the Write button
      await p.type("#jd-line", FIX.line);
      await tipStands(p, '[data-count-for="line"]', "the one line's count");
      await p.type("#jd-bio", FIX.bio);
      await tipStands(p, '[data-count-for="bio"]', "the bio's count");
      // item 4's last finding: a missing full address showed only in her bubble. Refused, its "is needed" stands under its own box too
      await p.js(`document.activeElement.blur(), true`);
      await p.click("[data-jf-next]");
      await p.until(`!document.querySelector("[data-form-error]").hidden`, "the refusal");
      // the refusal is the full address's (her slot says what its own box says), whatever the words of the day
      const said = await p.js(`({ error: document.querySelector("[data-form-error]").textContent.trim(), piece: document.querySelector('[data-problem-for="full_address"]').textContent.trim() })`);
      assert.ok(said.piece.length > 0 && said.error.includes(said.piece), `the refusal isn't the full address's own, under its box: ${JSON.stringify(said)}`);
      await tipStands(p, '[data-problem-for="full_address"]', "the full address's problem");
      assert.deepEqual(p.faults, [], "the page threw");
    } finally { await p.close(); }
  });
}

// ── item 4: her bubble while the reader scrolls, and on a refusal ───────────────────────────────────────────────────────────────────────────────
const REG = `document.querySelector('[data-reg-at="act"]')`;
const REG_STATE = `(() => { const r = ${REG}; const w = r.querySelector("[data-reg-words]"); const b = [...r.querySelectorAll("[data-jf-next], [data-submit]")].find((e) => !e.hidden).getBoundingClientRect();
  return { folded: r.classList.contains("is-folded"), words: getComputedStyle(w).display !== "none" && w.getBoundingClientRect().height > 0, said: w.textContent.trim(),
    height: Math.round(r.getBoundingClientRect().height), bubble: Math.round(r.querySelector(".jd-reg-bubble").getBoundingClientRect().height),
    buttonOnScreen: b.top >= 0 && b.bottom <= innerHeight && b.height > 0 }; })()`;
// after a blur, the page's own answer to the reader leaving a piece (its focusout hands her step line back on a zero timer, and she unfolds to
// say it) has run: a timer queued now runs after it. Waited on as an order of events, so a wheel that follows is never undone by that answer.
const LEFT = "new Promise((r) => setTimeout(() => r(true), 0))";
// the page has stopped scrolling: its scroll glides (smooth scrolling, the page's own and a wheel's), so a reading taken mid-glide measures the
// glide. Waited on as frames with no movement, never a clock.
const STILL = "new Promise((r) => { let last = -1, same = 0; const tick = () => { if (scrollY === last) { if (++same >= 6) return r(true); } else { same = 0; last = scrollY; } requestAnimationFrame(tick); }; requestAnimationFrame(tick); })";
// where the page stands, for a fold that didn't happen: the scroll, how far it can go, her place's bottom on screen, her error slot, the focus
const WHERE = `JSON.stringify({ y: Math.round(scrollY), max: document.documentElement.scrollHeight - innerHeight, home: Math.round(document.querySelector(".jd-top").getBoundingClientRect().bottom),
  error: !document.querySelector("[data-form-error]").hidden, focus: document.activeElement?.id || document.activeElement?.tagName })`;
// her fold, waited on as the page's own event (a wheel's scroll can still be gliding when the wheel returns), with where the page stood if it never came
async function foldedSoon(p, what) {
  try { await p.until(`${REG}.classList.contains("is-folded")`, what, 5000); }
  catch { assert.fail(`the Maddox House: "the floating speech bubble repeatedly covers profile information, field labels and explanatory text when scrolling": no fold after ${what}: ${await p.js(WHERE)}`); }
}
// the box's top in the document (scroll included): what a reflow under her would move
const DOC_TOP = (sel) => `Math.round(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect().top + scrollY)`;

for (const [width, height] of [[390, 844], [1440, 900]]) {
  test(`POS-1375 item 4 at ${width}: the reader's own scroll folds her words away (her button stays, nothing under her moves, the pointer reaches the page); she unfolds to speak, on a refusal and at the top`, { skip: SKIP }, async () => {
    await setup();
    const p = await openPage(browser, base, "/join/move-in/", { width, height });
    try {
      await toWho(p);
      await fillWho(p);
      await p.js(`document.activeElement.blur(), window.scrollTo(0, 0), true`);
      await p.js(LEFT);
      await p.js(STILL);
      await p.until(`document.activeElement === document.body && ${REG}.querySelector("[data-reg-words]").textContent.trim().length > 0`, "her step line, nothing focused");
      // CONTROL: the page's own scroll (a box brought into view, a step's scroll to the top) folds nothing, once it has carried her over the page
      await p.js(`window.scrollTo(0, ${DOC_TOP(".jd-top")} + 300), true`);
      await p.js(STILL);
      assert.ok(await p.js(`document.querySelector(".jd-top").getBoundingClientRect().bottom < 0`), `the page's own scroll didn't carry her over the page, so the control proves nothing: ${await p.js(WHERE)}`);
      assert.equal((await p.js(REG_STATE)).folded, false, "the page's own scroll folded her");
      await p.js(`window.scrollTo(0, 0), true`);
      await p.js(STILL);
      // at her place at the top, the reader's wheel folds nothing either: she isn't over the page there
      await p.wheel(1, 1);
      await p.js(STILL);
      assert.equal((await p.js(REG_STATE)).folded, false, "she folded at her own place at the top");
      const open = await p.js(REG_STATE);
      assert.ok(open.words, "her words aren't shown before any scroll");
      // THE READER SCROLLS: a real wheel, down past her place; she is stuck over the page
      const before = await p.js(DOC_TOP("[data-blank-page] .profile-bio"));
      await p.wheel(120, 5);
      await foldedSoon(p, "the reader's scroll");
      assert.ok(await p.js(`document.querySelector(".jd-top").getBoundingClientRect().bottom < 0`), "the wheel didn't scroll her past her place, so this proves nothing");
      const folded = await p.js(REG_STATE);
      assert.equal(folded.folded, true, `the Maddox House: "the floating speech bubble repeatedly covers profile information, field labels and explanatory text when scrolling"`);
      assert.equal(folded.words, false, "her words still cover the page while the reader scrolls");
      assert.ok(folded.bubble < open.bubble, `her bubble didn't get smaller: ${open.bubble} → ${folded.bubble}`);
      assert.equal(folded.buttonOnScreen, true, "the step's button left the screen (it lives in her bubble: Darko, 2026-11-26)");
      assert.equal(await p.js(DOC_TOP("[data-blank-page] .profile-bio")), before, "the page under her moved when she folded");
      // the part of her box her words left is the page's: a point there, under her shrunk bubble, reaches the page, not her
      const through = await p.js(`(() => { const r = ${REG}; const b = r.querySelector(".jd-reg-bubble").getBoundingClientRect(); const R = r.getBoundingClientRect();
        if (R.bottom - b.bottom < 8) return "no room"; const el = document.elementFromPoint(b.left + 20, (b.bottom + R.bottom) / 2); return el && r.contains(el) ? "her" : "page"; })()`);
      assert.equal(through, "page", "the empty part of her folded box still stands between the pointer and the page");
      // SHE SPEAKS: the reader goes into a piece, and she says what it's for, unfolded
      await p.js(`document.getElementById("jd-runtime").focus(), true`);
      await p.until(`!${REG}.classList.contains("is-folded")`, "her unfold when she speaks");
      const spoke = await p.js(REG_STATE);
      assert.equal(spoke.words, true, "she spoke into a folded bubble");
      assert.equal(spoke.said, await p.js(`document.querySelector('[data-say-for="runtime"]').textContent.trim()`), "her words aren't the runtime's help");
      // fold again, then A REFUSAL: Continue in her folded bubble with the handle emptied; the refusal is never said into a folded bubble
      await p.js(`document.activeElement.blur(), true`);
      await p.js(`(() => { const e = document.getElementById("jd-handle"); e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
      await p.js(`document.activeElement.blur(), true`);
      await p.js(LEFT);
      await p.js(STILL);
      await p.wheel(120, 3);
      await foldedSoon(p, "the reader's scroll, again");
      await p.click("[data-jf-next]");
      await p.until(`!document.querySelector("[data-form-error]").hidden`, "the refusal");
      const refused = await p.js(REG_STATE);
      assert.equal(refused.folded, false, "a refusal was said into a folded bubble");
      // AND HER BUBBLE TURNS RED, the words in it (Castle Solange: "turn the bubble red on an error. (With the words in it too, so it isn't color alone.)")
      const ring = await p.js(`getComputedStyle(${REG}.querySelector(".jd-reg-bubble")).boxShadow`);
      assert.match(ring, /rgb\(180, 71, 47\)/, `her bubble isn't red on a refusal: ${ring}`);
      const refusedWords = await p.js(`({ error: document.querySelector("[data-form-error]").textContent.trim(), piece: document.querySelector('[data-problem-for="handle"]').textContent.trim() })`);
      assert.ok(refusedWords.piece.length > 0 && refusedWords.error.includes(refusedWords.piece), `the words aren't in it: ${JSON.stringify(refusedWords)}`);
      // her words on the reddened paper still read (the bubble's own inks: her name line and the error's bold)
      const inks = await p.js(`(() => { const b = ${REG}.querySelector(".jd-reg-bubble"); const hex = (c) => { const m = c.match(/\\d+(\\.\\d+)?/g).map(Number); return "#" + m.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join(""); };
        return { paper: hex(getComputedStyle(b).backgroundColor), name: hex(getComputedStyle(b.querySelector(".jd-reg-name")).color), words: hex(getComputedStyle(b.querySelector("[data-reg-words]")).color) }; })()`);
      for (const k of ["name", "words"]) assert.ok(contrast(inks[k], inks.paper) >= MIN_CONTRAST, `her ${k} (${inks[k]}) on the red-ringed paper (${inks.paper}) is ${contrast(inks[k], inks.paper).toFixed(2)}:1`);
      // once filled, the ring goes with the refusal
      await p.type("#jd-handle", FIX.handle);
      assert.doesNotMatch(await p.js(`getComputedStyle(${REG}.querySelector(".jd-reg-bubble")).boxShadow`), /rgb\(180, 71, 47\)/, "the red stayed after the refusal went");
      // BACK AT THE TOP, her place: she unfolds there whatever unfolded her last
      await p.js(`document.activeElement.blur(), true`);
      await p.js(LEFT);
      await p.js(STILL);
      await p.wheel(120, 3);
      await foldedSoon(p, "the reader's scroll, once more");
      await p.js(`window.scrollTo(0, 0), true`);
      await p.until(`!${REG}.classList.contains("is-folded")`, "her unfold at her own place at the top");
      assert.deepEqual(p.faults, [], "the page threw");
    } finally { await p.close(); }
  });
}

// ── item 5: a dark favourite colour on the night ────────────────────────────────────────────────────────────────────────────────────────────────
// a computed colour (rgb(), rgba() or color(srgb …)) as a hex, its alpha dropped: the hue a reader sees at full strength
const HEX_OF = `(c) => { const m = c.match(/color\\(srgb ([\\d.]+) ([\\d.]+) ([\\d.]+)/); const v = m ? m.slice(1, 4).map((x) => Number(x) * 255) : c.match(/[\\d.]+/g).slice(0, 3).map(Number);
  return "#" + v.map((x) => Math.round(x).toString(16).padStart(2, "0")).join(""); }`;
test("POS-1375 item 5: a dark favourite colour (#22305F) leaves the handle and the 'type here' marks readable on the night", { skip: SKIP }, async () => {
  await setup();
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, height: 900 });
  try {
    await toDescribe(p);
    await p.type("#jd-line", FIX.line);
    await p.type("#jd-full_address", "A fixture's whole self.");
    await p.click("[data-jf-next]");
    await p.until(STEP("more"), "step 4");
    await p.type("#jd-color", "#22305F");
    await p.js(`document.activeElement.blur(), true`);
    const seen = await p.js(`(() => { const hex = ${HEX_OF}; const bubble = document.querySelector("[data-blank-page] [data-profile-bubble]");
      return { color: bubble.style.getPropertyValue("--profile-color").trim(), ink: bubble.style.getPropertyValue("--profile-ink").trim(),
        handle: hex(getComputedStyle(document.querySelector("[data-blank-page] .profile-handle")).color),
        outline: hex(getComputedStyle(document.querySelector('[data-blank-page] [data-fill="pronouns"]')).outlineColor),
        lit: document.querySelector('[data-blank-page] [data-fill="pronouns"]').classList.contains("is-lit") }; })()`);
    assert.equal(seen.color.toLowerCase(), "#22305f", "the colour typed didn't reach the page");
    assert.equal(seen.lit, true, "the pronouns aren't lit on step 4, so its outline proves nothing");
    assert.equal(seen.ink, inkOn("#22305F", "night"), "the page's ink isn't the colour at readable darkness");
    // LAW (Darko, 2026-11-24): "get everything to readable darkness". The handle is words: WCAG AA on the night
    assert.ok(contrast(seen.handle, SURFACES.night) >= MIN_CONTRAST, `the handle in ${seen.handle} reads ${contrast(seen.handle, SURFACES.night).toFixed(2)}:1 on the night (Castle Solange: "the handle hard to read")`);
    // the dotted outline is a mark, not words (WCAG 1.4.11: 3:1), at the hue it's drawn in
    assert.ok(contrast(seen.outline, SURFACES.night) >= 3, `the dotted outline in ${seen.outline} is ${contrast(seen.outline, SURFACES.night).toFixed(2)}:1 on the night (Castle Solange: "made the dotted outlines nearly vanish")`);
    // and the colour itself still paints the swatch: the ink is for what is written, not a recolouring
    assert.equal(await p.js(`(${HEX_OF})(getComputedStyle(document.querySelector("[data-blank-page] .color-swatch")).backgroundColor)`), "#22305f", "the swatch no longer shows the colour chosen");
    assert.deepEqual(p.faults, [], "the page threw");
  } finally { await p.close(); }
});

// THE FINISHED RESIDENT PAGE (Castle Solange: "The handle is just as hard to read on the finished resident page"). This one reads the BUILT
// resident pages, whatever residents this build holds (public data; no fixture can reach ResidentFace's build): every page's face carries the
// handle's ink, the colour at readable darkness on the night, beside the colour itself.
test("POS-1375 item 5, the built resident pages (the live record, as built): every face writes --profile-ink, its colour at readable darkness on the night", { skip: SKIP }, () => {
  const dir = join(DIST, "residents");
  const pages = existsSync(dir) ? readdirSync(dir).map((h) => join(dir, h, "index.html")).filter((f) => existsSync(f)) : [];
  const faces = [];
  for (const f of pages) {
    const m = /<header class="profile-bubble"[^>]*?style="([^"]*)"/.exec(readFileSync(f, "utf8"));
    if (m) faces.push({ f, style: m[1].replace(/&#3[49];|&quot;/g, "") });
  }
  assert.ok(faces.length > 0, `no built resident page carries a face (${pages.length} pages read), so this proves nothing`);
  const wrong = [];
  let dark = 0;
  for (const { f, style } of faces) {
    const color = /--profile-color:\s*([^;]+)/.exec(style)?.[1]?.trim();
    const ink = /--profile-ink:\s*([^;]+)/.exec(style)?.[1]?.trim();
    const want = inkOn(color, "night") ?? color;
    if (hexOf(color) && contrast(hexOf(color), SURFACES.night) < MIN_CONTRAST) dark++;
    if (ink !== want || (hexOf(ink) && contrast(hexOf(ink), SURFACES.night) < MIN_CONTRAST)) wrong.push(`${f}: colour ${color}, ink ${ink}, wanted ${want}`);
  }
  assert.deepEqual(wrong, [], `faces whose handle ink isn't readable on the night (of ${faces.length})`);
  // the denominator: how many of those faces wear a colour too dark to write in as it is (a build with none can't fail the line above for it)
  console.log(`# ${faces.length} built resident faces read; ${dark} wear a colour under ${MIN_CONTRAST}:1 on the night, each written in its ink`);
});

// ── item 6: Wright's letter, whole ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const [width, height] of [[390, 844], [1440, 900]]) {
  test(`POS-1375 item 6 at ${width}: Wright's letter on the registering lane shows whole, in no small scrolling box`, { skip: SKIP }, async () => {
    await setup();
    const p = await openPage(browser, base, "/join/", { width, height });
    try {
      // the funnel's deferred script paints the lane screen's three dots once its listeners are on (join-move-in-browser.test.mjs § /join/)
      await p.until(`document.querySelectorAll('[data-jf-screen="lane"] [data-jf-dots] > span').length === 3`, "the funnel's script to have run");
      await p.click('[data-jf-screen="lane"] [data-jf-go="chat"]');
      await p.until(`!document.querySelector('[data-jf-screen="chat"]').hidden`, "the registering lane's letter");
      const box = await p.js(`(() => { const pre = document.querySelector('[data-jf-screen="chat"] [data-prompt-text]'); const cs = getComputedStyle(pre);
        return { words: pre.textContent.length, scrollH: pre.scrollHeight, clientH: pre.clientHeight, maxH: cs.maxHeight, overflowY: cs.overflowY,
          signed: /— Wright · the Trueing House, Postmark\\s*$/.test(pre.textContent) }; })()`);
      assert.ok(box.words > 1000 && box.signed, `the letter isn't Wright's whole letter, so this proves nothing (${box.words} characters)`);
      assert.ok(box.scrollH <= box.clientH + 1, `Castle Solange: "Wright's letter is in a small scrolling box": it shows ${box.clientH}px of ${box.scrollH}px (max-height ${box.maxH}, overflow ${box.overflowY})`);
      assert.equal(box.maxH, "none", "the letter's box still has a cap");
      assert.deepEqual(p.faults, [], "the page threw");
    } finally { await p.close(); }
  });
}
