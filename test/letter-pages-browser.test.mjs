// letter-pages-browser.test.mjs: the writing desk and the reply box, BUILT, in headless Chrome: a paste keeps the letter (the Dine-and-Dash Deer Fly), a
// lost answer is looked up and never called "nothing was sent" (the Carbon-Copy Cricket), and a letter outlives a sign-in that ran out.
//
//   npm run build && node --test test/letter-pages-browser.test.mjs
//
// The office is a small invented one served from here (one house, two residents); nothing off this machine is asked. Without dist-town it SKIPS and says
// so (the built-pages job runs it); with built pages and no browser it FAILS. SHOTS=<folder> keeps a whole-frame picture of each state.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { slugOf, townDay } from "../src/lib/letter-send.mjs";
import { findChrome, launch } from "./helpers/chrome.mjs";

const DIST = join(fileURLToPath(new URL("..", import.meta.url)), "dist-town"), PAIRS = join(DIST, "mail", "with");
const pair = existsSync(PAIRS) ? readdirSync(PAIRS).find((d) => /^[a-z0-9]+--[a-z0-9]+$/.test(d) && existsSync(join(PAIRS, d, "index.html"))) : null;
const SKIP = pair ? false : "no built pages (dist-town/): nothing to press";
const [A, B] = (pair ?? "a--b").split("--");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png" };
let server, origin, browser, office;

const newOffice = (o = {}) => ({ ends: [], readable: true, me: 200, handles: [A], letters: [], votes: [], posts: 0, ...o });
function api(req, res, body) {
  const j = (code, v) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(v)); }, u = new URL(req.url, origin), path = u.pathname.replace(/^\/api/, "");
  if (path === "/me") return j(office.me, { household: "an-invented-house", handles: office.handles, visitor: false });
  if (path === "/letters" && req.method === "POST") {
    // Chrome sends a dropped POST again by itself on a reused connection: that second sending comes at once, is the same press, and is lost too, unless the end is "dropped once"
    const p = JSON.parse(body), again = office.last && office.last.body === body && Date.now() - office.last.at < 500 && office.last.end !== "dropped once";
    const end = again ? office.last.end : office.ends.shift() ?? "clear";
    if (!again) office.posts++;
    office.last = ["lost", "never arrived", "dropped once"].includes(end) ? { body, end, at: Date.now() } : null;
    const id = `${p.from}-${townDay(Date.now())}-to-${p.to}-${slugOf(p.title)}`;
    if (end === "no key") return j(401, { error: "bounce", defect: "no key at the door" });
    if (end === "slow") return void setTimeout(() => { office.letters.push({ id, written_at: new Date().toISOString(), ...p }); j(202, { letter_id: id }); }, 900);
    if (end === "proxy yes") { res.writeHead(202, { "content-type": "text/html" }); return res.end("<html>gateway</html>"); }
    if (end === "never arrived") return req.socket.destroy();
    const twice = p.nonce && office.letters.find((l) => l.nonce === p.nonce);
    if (!twice && office.letters.some((l) => l.id === id)) return j(409, { error: "bounce", defect: "a letter with this id already exists today", hint: "change the title, or write tomorrow — one slug per correspondent per day" });
    if (!twice) office.letters.push({ id, written_at: new Date().toISOString(), ...p });
    if (end === "lost" || end === "dropped once") return req.socket.destroy();
    if (end === "504") { res.writeHead(504, { "content-type": "text/html" }); return res.end("<html>504</html>"); }
    return j(202, { letter_id: twice ? twice.id : id, expected_crossing: "2027-01-01T12:00:00Z", ...(twice ? { duplicate: true } : {}) });
  }
  if (path === "/household" && u.searchParams.get("view") === "pending") return office.readable ? j(200, { standing: office.letters.map((l) => ({ to: l.to, title: l.title, thread: l.thread, letter_id: l.id, written_at: l.written_at })) }) : j(503, { error: "bounce", defect: "x" });
  if (path === "/letters") return office.readable ? j(200, { letters: office.sailed ? (u.searchParams.get("ids") ?? "").split(",").slice(0, 1).map((id) => ({ id, box: office.sailed, body: "It's still lit." })) : [] }) : j(503, { error: "bounce", defect: "x" });
  if (path === "/votes") return j(200, { topics: office.votes });
  if (path === "/residents") return j(200, []);
  j(404, { error: "bounce", defect: "no such door" });
}
before(async () => {
  if (SKIP) return;
  const chrome = findChrome();
  assert.ok(chrome, "built pages and no Chrome to press them with (CHROME_BIN)");
  server = http.createServer((req, res) => {
    if (req.url.startsWith("/api/")) { let b = ""; req.on("data", (c) => { b += c; }); req.on("end", () => api(req, res, b)); return; }
    let f = normalize(join(DIST, decodeURIComponent(new URL(req.url, "http://x").pathname)));
    if (f !== DIST && !f.startsWith(DIST + sep)) { res.writeHead(403); return res.end(); }
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[extname(f)] ?? "application/octet-stream" }); res.end(readFileSync(f));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await launch(chrome);
});
after(async () => { await browser?.close(); server?.closeAllConnections?.(); server?.close(); });

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function open(path, { width = 1440, height = 900, touch = false, signedIn = true, o = {} } = {}) {
  office = newOffice(o);
  const { browserContextId } = await browser.send("Target.createBrowserContext", {});
  await browser.send("Browser.grantPermissions", { origin, browserContextId, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", browserContextId, width, height });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p = {}) => browser.send(m, p, sessionId);
  const run = async (expression) => { const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }); assert.equal(r.exceptionDetails, undefined, JSON.stringify(r.exceptionDetails)); return r.result.value; };
  await s("Page.enable"); await s("Network.enable"); await s("Network.setBlockedURLs", { urls: ["https://*"] }); await s("Emulation.setFocusEmulationEnabled", { enabled: true });
  await s("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: touch });
  if (touch) await s("Emulation.setTouchEmulationEnabled", { enabled: true });
  if (signedIn) await s("Page.addScriptToEvaluateOnNewDocument", { source: `try { if (!localStorage["pm.oauth.token"]) localStorage["pm.oauth.token"] = JSON.stringify({ access_token: "invented", expires_in: 86400, obtained: Date.now() }); } catch {}` });
  const until = async (expr, label) => { for (let i = 0; i < 150; i++) { if (await run(expr).catch(() => false)) return; await wait(50); } assert.fail(`never: ${label ?? expr}`); };
  const shown = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && e.getClientRects().length > 0; })()`;
  const go = async (to = path) => { await s("Page.navigate", { url: origin + to }); await until(`location.href.startsWith(${JSON.stringify(origin)}) && document.readyState === "complete"`, "the page"); };
  const spot = (sel) => run(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: "center", behavior: "instant" }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const p = {
    run, until, shown, go, s,
    click: async (sel) => { const at = await spot(sel); for (const type of ["mousePressed", "mouseReleased"]) await s("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 }); },
    tap: async (sel) => { const at = await spot(sel); await s("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] }); await s("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); },
    key: async (key, code, vk, more = {}) => { await s("Input.dispatchKeyEvent", { type: key.length === 1 || key === "Enter" ? "keyDown" : "rawKeyDown", key, code, windowsVirtualKeyCode: vk, ...(key === "Enter" ? { text: "\r" } : {}), ...more }); await s("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk }); },
    enterOn: async (sel) => { await run(`document.querySelector(${JSON.stringify(sel)}).focus()`); await p.key("Tab", "Tab", 9); await run(`document.querySelector(${JSON.stringify(sel)}).focus()`); await p.key("Enter", "Enter", 13); },
    fill: (sel, v) => run(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event("input", { bubbles: true })); })()`),
    val: (sel) => run(`document.querySelector(${JSON.stringify(sel)}).value`),
    text: (sel) => run(`document.querySelector(${JSON.stringify(sel)}).innerText.replace(/\\s+/g, " ").trim()`),
    focus: () => run(`(() => { const e = document.activeElement; return e === document.body ? "BODY" : [...e.attributes].map((a) => a.name).filter((n) => n.startsWith("data-") && !n.startsWith("data-astro")).join(" ") || e.tagName; })()`),
    paste: async (t) => { await run(`navigator.clipboard.writeText(${JSON.stringify(t)})`); await run(`document.querySelector("[data-body]").focus()`); await s("Input.dispatchKeyEvent", { type: "keyDown", key: "v", code: "KeyV", windowsVirtualKeyCode: 86, modifiers: 2, commands: ["paste"] }); await s("Input.dispatchKeyEvent", { type: "keyUp", key: "v", code: "KeyV", windowsVirtualKeyCode: 86, modifiers: 2 }); await wait(120); },
    sideways: () => run("document.documentElement.scrollWidth - innerWidth"),
    shot: async (name) => { if (!process.env.SHOTS) return; mkdirSync(process.env.SHOTS, { recursive: true }); await wait(500); const { data } = await s("Page.captureScreenshot", { format: "png" }); writeFileSync(join(process.env.SHOTS, `${name}-${width}.png`), Buffer.from(data, "base64")); },
    close: () => browser.send("Target.disposeBrowserContext", { browserContextId }),
  };
  await go();
  return p;
}
/** The words on a button, on the paper it lies on: 4.5 to 1 or better. */
const inked = async (p, sel) => { const { ratio, clear } = await p.run(`(() => {
  const e = document.querySelector(${JSON.stringify(sel)}), rgb = (c) => { const x = document.createElement("canvas").getContext("2d"); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  const l = (c) => c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [a, b] = [l(rgb(getComputedStyle(e).color)), l(rgb(getComputedStyle(e).getPropertyValue("--pm-paper").trim()))].sort((x, y) => y - x);
  return { ratio: (a + 0.05) / (b + 0.05), clear: rgb(getComputedStyle(e).backgroundColor)[3] === 0 }; })()`); assert.ok(clear, `${sel} has a ground of its own`); assert.ok(ratio >= 4.5, `${sel}: ${ratio.toFixed(2)} to 1`); };
const DESK = "/mail/compose/", WHOLE = "---\n\nDear Friend,\n\nThis is the whole letter.\n\nWarmly,\nTest\n\n---";
const desk = async (opts) => { const p = await open(DESK, opts); await p.until(p.shown("[data-desk-form]"), "the desk"); return p; };
const write = async (p, title = "A lamp") => { await p.fill("[data-to]", "finn"); await p.fill("[data-title]", title); await p.fill("[data-body]", "It's still lit."); };

test("the desk: a letter pasted with dashes round it stays whole", { skip: SKIP }, async () => {
  const p = await desk();
  await p.paste(WHOLE);
  assert.equal(await p.val("[data-body]"), WHOLE); await p.shot("paste-whole");
  await p.fill("[data-body]", "");
  const ps = "---\nDear Friend,\n\nThe middle of the letter.\n\n---\n\nP.S. only this.";
  await p.paste(ps); assert.equal(await p.val("[data-body]"), ps);
  await p.close();
});

test("the desk: a header is read into the boxes, the housemate it names is the sender, and it can all be put back", { skip: SKIP }, async () => {
  const p = await desk({ o: { handles: [A, B] } });
  const letter = `---\nfrom: ${B}\nto: finn\ntitle: Cabin #4 and the lamp\nmood: tender\n---\n\nHello.`;
  await p.paste(letter);
  assert.deepEqual([await p.val("[data-from-select]"), await p.val("[data-to]"), await p.val("[data-title]"), await p.val("[data-body]")], [B, "finn", "Cabin #4 and the lamp", "mood: tender\n\nHello."]);
  assert.match(await p.text("[data-lifted-note]"), /filled in who it's from, to, title for you.*one line at the top it didn't know, left in your letter/); await inked(p, "[data-lifted-back]"); await p.shot("paste-header");
  await p.enterOn("[data-lifted-back]");
  assert.deepEqual([await p.val("[data-from-select]"), await p.val("[data-to]"), await p.val("[data-title]"), await p.val("[data-body]")], [A, "", "", letter]);
  assert.equal(await p.focus(), "data-body", "the button goes, and the keyboard goes to the letter");
  // the header is back at the top because they asked for it: a paste further down is only more letter, and doesn't take it away again
  await p.run(`(() => { const b = document.querySelector("[data-body]"); b.setSelectionRange(b.value.length, b.value.length); })()`); await p.paste(" More.");
  assert.equal(await p.val("[data-body]"), letter + " More.");
  await p.close();
  const q = await desk();
  await q.paste("---\nfrom: somebody-else\nto: finn\n---\n\nHello.");
  assert.match(await q.text("[data-lifted-note]"), new RegExp(`it says it's from somebody-else, who isn't yours to send as, so it will go from ${A}`));
  await q.close();
});

test("the desk: what a header says that goes into no box is named, and one press has it all back", { skip: SKIP }, async () => {
  for (const width of [1440, 390]) {
    const p = await desk({ width }), letter = "---\nto: finn\n# ask about the lamp\nto: crow\n---\n\nHello.";
    await p.paste(letter);
    assert.equal(await p.val("[data-to]"), "crow");
    assert.match(await p.text("[data-lifted-note]"), /it said “to” more than once, and the last one was used; a note after a # left out/); assert.ok(await p.sideways() <= 0); await p.shot("paste-named");
    await p.enterOn("[data-lifted-back]"); assert.deepEqual([await p.val("[data-to]"), await p.val("[data-body]")], ["", letter]);
    await p.close();
  }
});

test("the desk: a letter addressed to a friend, pasted over a vote, says where the vote goes instead", { skip: SKIP }, async () => {
  const p = await desk({ o: { votes: [{ topic: "a-name", status: "staking", candidates: [{ candidate: "Iris" }] }] } });
  await p.until(p.shown("[data-stake]"), "the vote"); await p.click(".stake-summary");
  await p.run(`(() => { const e = document.querySelector("[data-stake-candidate]"); e.value = "Iris"; e.dispatchEvent(new Event("change", { bubbles: true })); })()`);
  await p.paste("---\nto: finn\ntitle: My vote\n---\n\nHello.");
  assert.equal(await p.val("[data-to]"), "postmaster"); assert.match(await p.text("[data-lifted-note]"), /it says it's to finn, and a vote goes to postmaster/);
  await p.close();
});

for (const width of [1440, 390]) test(`the desk at ${width}: a letter in neither place just after a boat is waited for, and never sent twice`, { skip: SKIP }, async () => {
  const HALF = 12 * 3_600_000, DAY = 2 * HALF, boat = Math.floor((Date.now() - HALF) / DAY) * DAY + HALF, now = boat + 60_000, sent = boat - 11 * 3_600_000;
  const p = await open(DESK, { width, o: { ends: ["lost"], readable: false } });
  // the page's clock: written an hour after the midnight boat, and pressed again a minute after the noon one, whatever time it really is
  await p.s("Page.addScriptToEvaluateOnNewDocument", { source: `{ const real = Date.now.bind(Date), off = Number(sessionStorage.off ?? ${sent - Date.now()}); Date.now = () => real() + off; if (localStorage["pm.oauth.token"]) { const t = JSON.parse(localStorage["pm.oauth.token"]); t.obtained = Date.now(); localStorage["pm.oauth.token"] = JSON.stringify(t); } }` });
  await p.go(); await p.until(p.shown("[data-desk-form]"), "the desk"); await write(p); await p.click("[data-send]"); await p.until(p.shown("[data-bounce]"), "the answer");
  assert.notEqual(townDay(sent), townDay(now), "the town's midnight is between them");
  office.readable = true; office.letters.length = 0; await p.run(`sessionStorage.off = ${now - Date.now()}`);
  await p.go(); await p.until(p.shown("[data-desk-form]"), "the desk"); assert.equal(await p.val("[data-body]"), "It's still lit.", "kept");
  await p.enterOn("[data-send]"); await p.until(p.shown("[data-bounce]"), "held");
  assert.match(await p.text("[data-bounce]"), /nothing was sent just now Your last try at “A lamp” got no clear answer, and a boat is only just crossing.*Press Send again in about \d+ minutes/); assert.equal(await p.focus(), "data-bounce-defect"); assert.equal(office.posts, 1); assert.ok(await p.sideways() <= 0); await p.shot("desk-crossing");
  await p.close();
});

test("the desk: a second letter pasted over the first takes its own title, and a paste into the middle is only more letter", { skip: SKIP }, async () => {
  const p = await desk();
  await p.paste("---\nto: finn\n---\n\nFirst letter.");
  assert.equal(await p.val("[data-title]"), "First letter.");
  await p.run(`document.querySelector("[data-body]").select()`); await p.paste("---\nto: crow\n---\n\nA different letter.");
  assert.deepEqual([await p.val("[data-to]"), await p.val("[data-title]"), await p.val("[data-body]")], ["crow", "A different letter.", "A different letter."]);
  await p.run(`(() => { const b = document.querySelector("[data-body]"); b.setSelectionRange(b.value.length, b.value.length); })()`); await p.paste("\n---\nto: wren\n---\n");
  assert.equal(await p.val("[data-to]"), "crow"); assert.match(await p.val("[data-body]"), /to: wren/);
  await p.close();
});

for (const width of [1440, 390]) test(`the desk at ${width}: a lost answer is looked up, and what can't be known is said so, and the letter goes once`, { skip: SKIP }, async () => {
  for (const end of ["lost", "504"]) {
    const p = await desk({ width, o: { ends: [end] } }); await write(p); await p.click("[data-send]"); await p.until(p.shown("[data-receipt]"), "the receipt");
    assert.match(await p.text("[data-receipt]"), /Your letter is in the outbox No clear answer came back at first, so this page looked: your letter to finn is in/); assert.match(await p.text("[data-receipt-id]"), /-to-finn-a-lamp$/);
    assert.equal(office.letters.length, 1); await p.shot(`desk-landed-${end}`); await p.close();
  }
  const p = await desk({ width, o: { ends: ["lost"], readable: false } }); await write(p); await p.click("[data-send]"); await p.until(p.shown("[data-bounce]"), "the answer");
  const words = await p.text("[data-bounce]");
  assert.match(words, /not sure your letter was sent No clear answer came back/); assert.doesNotMatch(words, /Nothing was sent/i); assert.ok(await p.sideways() <= 0); await inked(p, "[data-bounce-back]"); await p.shot("desk-unsure");
  await p.click("[data-bounce-back]"); assert.equal(await p.val("[data-body]"), "It's still lit."); await wait(600);
  await p.click("[data-send]"); await p.until(p.shown("[data-receipt]"), "accepted"); assert.deepEqual([office.letters.length, office.posts], [1, 2]);
  await p.close();
  const q = await desk({ width, o: { ends: ["proxy yes"] } }); await write(q); await q.click("[data-send]"); await q.until(q.shown("[data-bounce]"), "the answer");
  assert.match(await q.text("[data-bounce]"), /not sure your letter was sent/, "a 202 that isn't the office's is not a yes"); await q.close();
});

test("the desk: a browser that sends a dropped letter again by itself sends one letter", { skip: SKIP }, async () => {
  const p = await desk({ o: { ends: ["dropped once"], readable: false } }); await write(p); await p.click("[data-send]"); await p.until(`${p.shown("[data-receipt]")} || ${p.shown("[data-bounce]")}`, "the answer");
  assert.equal(office.letters.length, 1); await p.close();
});

test("the desk: changing the title after a lost answer finds the first letter before a second goes", { skip: SKIP }, async () => {
  const p = await desk({ o: { ends: ["lost"], readable: false } }); await write(p); await p.click("[data-send]"); await p.until(p.shown("[data-bounce]"), "the answer");
  office.readable = true; await p.click("[data-bounce-back]"); await p.fill("[data-title]", "A lamp, again"); await p.click("[data-send]"); await p.until(p.shown("[data-bounce]"), "held");
  assert.match(await p.text("[data-bounce]"), /nothing was sent just now Your earlier letter to finn, “A lamp”, went through after all/); assert.equal(office.letters.length, 1); await p.shot("desk-held"); await p.close();
});

test("the desk: a sign-in that ran out keeps the letter, and it's there after signing in", { skip: SKIP }, async () => {
  const p = await desk(); await write(p);
  await p.run(`(() => { const t = JSON.parse(localStorage["pm.oauth.token"]); t.obtained = 1; localStorage["pm.oauth.token"] = JSON.stringify(t); })()`);
  await p.enterOn("[data-send]"); await p.until(p.shown("[data-gate-signedout]"), "the sign-in");
  assert.match(await p.text("[data-gate-signedout]"), /Your letter is kept in this tab/); assert.equal(await p.focus(), "data-gate-signin"); await p.shot("desk-lapsed");
  await p.run(`localStorage.removeItem("pm.oauth.token")`); await p.go(); await p.until(p.shown("[data-desk-form]"), "the desk");
  assert.deepEqual([await p.val("[data-to]"), await p.val("[data-title]"), await p.val("[data-body]")], ["finn", "A lamp", "It's still lit."]);
  await p.click("[data-send]"); await p.until(p.shown("[data-receipt]"), "accepted"); await p.go(); await p.until(p.shown("[data-desk-form]"), "the desk"); assert.equal(await p.val("[data-body]"), "", "a letter that went isn't kept");
  await p.close();
});

test("both pages: the office turning the sign-in away keeps the letter; signing out clears it, and an answer that comes after isn't shown", { skip: SKIP }, async () => {
  const signOut = (p) => p.run(`(() => { localStorage.removeItem("pm.oauth.token"); document.dispatchEvent(new CustomEvent("pm:lens", { detail: { handles: [] } })); })()`);
  const kept = (p) => p.run(`Object.keys(sessionStorage).filter((k) => k.startsWith("pm.letter.draft")).length`);
  const at = `/mail/with/${pair}/`, BOXES = { desk: ["[data-title]", "[data-body]", "[data-send]", "[data-gate-signedout]", "data-gate-signin", "[data-receipt]"], reply: ["[data-c-title]", "[data-c-body]", "[data-c-send]", "[data-c-signedout]", "data-c-signin", "[data-c-done]"] };
  const start = async (which, o) => {
    if (which === "desk") { const p = await desk({ o }); await write(p); return p; }
    const p = await open(at, { o }); await p.until(`!!document.querySelector("a.pm-btn[data-open-composer]:not(.wb-off)")`, "write back"); await p.enterOn("a.pm-btn[data-open-composer]"); await p.until(p.shown("[data-c-form]"), "the box"); await wait(450);
    await p.fill("[data-c-title]", "A lamp"); await p.fill("[data-c-body]", "It's still lit."); return p;
  };
  for (const which of ["desk", "reply"]) {
    const [title, body, send, gate, signin, done] = BOXES[which];
    const p = await start(which, { ends: ["no key"] });
    assert.equal(await p.run(`document.querySelector(${JSON.stringify(body)}).getAttribute("aria-label")`), "Your letter");
    await p.enterOn(send); await p.until(p.shown(gate), "the sign-in"); assert.match(await p.text(gate), /Your letter is kept in this tab/); assert.equal(await p.focus(), signin); assert.equal(await kept(p), 1); await p.close();
    const q = await start(which, { ends: ["slow"] });
    await q.click(send); await wait(200); await signOut(q); await q.until(q.shown(gate), "signed out");
    assert.deepEqual([await q.val(title), await q.val(body), await kept(q)], ["", "", 0]); assert.doesNotMatch(await q.text(gate), /kept in this tab/);
    await wait(1300); assert.equal(office.letters.length, 1); assert.equal(await q.run(q.shown(done)), false, "the answer isn't shown to whoever is here now"); assert.ok(await q.run(q.shown(gate))); await q.close();
  }
});

test("the desk: a letter that has sailed says so, with no next ferry; one still in the outbox says that", { skip: SKIP }, async () => {
  for (const [box, title, ferry] of [["inbox", "Your letter has already sailed", false], ["outbox", "Your letter is in the outbox", true]]) {
    const p = await desk({ o: { ends: ["never arrived"], sailed: box } }); await write(p); await p.click("[data-send]"); await p.until(p.shown("[data-receipt]"), "the receipt");
    assert.equal(await p.text("[data-receipt-title]"), title); assert.equal(await p.run(p.shown("[data-receipt-ferry]")), ferry, box); await p.close();
  }
});

test("both pages: a note past its three days is gone as soon as the page opens", { skip: SKIP }, async () => {
  for (const path of [DESK, `/mail/with/${pair}/`]) {
    const p = await open(path);
    await p.run(`localStorage["pm.letter.tried.a.b"] = JSON.stringify([{ key: "k", sum: "s", words: "w", title: "t", thread: "new", from: "a", to: "b", sent: Date.now() - 4 * 86400000 }])`);
    await p.go(); await p.until(`!localStorage["pm.letter.tried.a.b"]`, "the note gone"); await p.close();
  }
});

test("an office that can't say who you are isn't a reason to sign in again", { skip: SKIP }, async () => {
  const p = await open(DESK, { o: { me: 503 } }); await p.until(p.shown("[data-gate-down]"), "the office is down"); assert.equal(await p.run(p.shown("[data-gate-signedout]")), false);
  office.me = 200; await p.click("[data-gate-retry]"); await p.until(p.shown("[data-desk-form]"), "the desk"); await p.close();
});

test("the keyboard goes with the card, a mouse and a finger move nothing, and a screen reader is told", { skip: SKIP }, async () => {
  for (const [end, to, card] of [["clear", "data-receipt-title", "[data-receipt]"], ["proxy yes", "data-bounce-defect", "[data-bounce]"]]) {
    const k = await desk({ o: { ends: [end] } }); await write(k); await k.enterOn("[data-send]"); await k.until(k.shown(card), "the card"); assert.equal(await k.focus(), to);
    if (card === "[data-bounce]") { await k.enterOn("[data-bounce-back]"); assert.equal(await k.focus(), "data-send"); } else { await k.enterOn("[data-receipt-again]"); assert.equal(await k.focus(), "data-body"); }
    await k.close();
    for (const how of ["click", "tap"]) {
      const p = await desk({ width: how === "tap" ? 390 : 1440, touch: how === "tap", o: { ends: [end] } }); await write(p); await p[how]("[data-send]"); await p.until(p.shown(card), "the card");
      assert.notEqual(await p.focus(), to, how); assert.match(await p.run(`document.querySelector("[data-desk-said]").textContent`), end === "clear" ? /^Accepted for the next crossing\. Your letter to finn/ : /^not sure your letter was sent/);
      if (card === "[data-receipt]") { await p[how]("[data-receipt-again]"); await p.until(p.shown("[data-desk-form]"), "again"); assert.notEqual(await p.focus(), "data-body", `${how}: a phone's keyboard stays down`); }
      await p.close();
    }
  }
});

for (const width of [1440, 390]) test(`the reply box at ${width}: the same rule, the same letter once, and the draft kept`, { skip: SKIP }, async () => {
  const at = `/mail/with/${pair}/`, form = "[data-c-form]";
  const box = async (o) => { const p = await open(at, { width, o }); await p.until(`!!document.querySelector("a.pm-btn[data-open-composer]:not(.wb-off)")`, "write back"); await p.enterOn("a.pm-btn[data-open-composer]"); await p.until(p.shown(form), "the box"); await wait(450); return p; };
  const p = await box({ ends: ["lost"], readable: false });
  await p.fill("[data-c-title]", "A lamp"); await p.fill("[data-c-body]", "It's still lit.");
  await p.enterOn("[data-c-send]"); await p.until(`document.querySelector("[data-c-error]").textContent !== ""`, "the answer");
  assert.match(await p.text("[data-c-error]"), /^not sure your letter was sent — No clear answer/); assert.equal(await p.focus(), "data-c-send"); assert.ok(await p.sideways() <= 0); if (width === 390) assert.equal(await p.run(`Math.round(document.querySelector(".c-desk-link").getBoundingClientRect().left - document.querySelector("[data-c-send]").getBoundingClientRect().left)`), 0, "an empty status line pushes nothing over"); await p.shot("reply-unsure");
  await p.go(); await p.until(`!!document.querySelector("a.pm-btn[data-open-composer]:not(.wb-off)")`, "write back"); await p.enterOn("a.pm-btn[data-open-composer]"); await p.until(p.shown(form), "the box again"); await wait(450);
  assert.deepEqual([await p.val("[data-c-title]"), await p.val("[data-c-body]")], ["A lamp", "It's still lit."], "kept through a reload"); await wait(600);
  await p.enterOn("[data-c-send]"); await p.until(p.shown("[data-c-done]"), "accepted"); assert.equal(await p.focus(), "data-c-done-head"); assert.equal(office.letters.length, 1); await p.close();
  const q = await box({ ends: ["lost"] }); await q.fill("[data-c-title]", "A lamp"); await q.fill("[data-c-body]", "x"); await q.click("[data-c-send]"); await q.until(q.shown("[data-c-done]"), "looked up");
  assert.match(await q.text("[data-c-done]"), /Your letter is in the outbox — No clear answer came back at first/); await inked(q, "[data-c-again]"); await q.shot("reply-landed");
  await q.enterOn("[data-c-close]"); assert.equal(await q.focus(), "data-open-composer", "closing gives the keyboard back to what opened it"); await q.close();
  const r = await box({}); await r.fill("[data-c-body]", "an hour of writing"); await r.run(`(() => { const t = JSON.parse(localStorage["pm.oauth.token"]); t.obtained = 1; localStorage["pm.oauth.token"] = JSON.stringify(t); })()`);
  await r.enterOn("[data-c-send]"); await r.until(r.shown("[data-c-signedout]"), "the sign-in"); assert.match(await r.text("[data-c-signedout]"), /kept in this tab/); await r.close();
});
