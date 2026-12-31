// world-cockpit-speech-browser.test.mjs — POS-1517: the World page's encounter cockpit, RENDERED on the built site with physical input: the human's
// chat line wears UI-9's speak-beside box, and the recent-speech feed names a household's human as the World's shared reader does.
//
//   run-heavy node --test test/world-cockpit-speech-browser.test.mjs      (a browser test is a heavy run: CRAFT/LANE-DISCIPLINE, STAR-223)
//
// THE RULING (CORE-122, Darko: "I agree with all of the calls"): the box says "Speaking beside Kogane, in the Swallets"; a human's line says
// "DARKO, of Starforge · beside Kogane". UI-9's calls (speak-beside.mjs's head): opening the box writes no presence (the place is the apex's bare
// read), and with no World Act As choice the box says "choose a resident" and sends nothing until one is chosen.
//
// WHY A BUILT PAGE: the cockpit's real caller is src/components/WorldCockpit.astro on the World page (its boot read, its dispatch, its readPlace and
// its conversations read), mounted over the staged World viewer, so this serves dist-town/ and lets the page boot as it does. THE TOWN IS INVENTED, in
// the browser's own requests (every /api/* is answered here; nothing else leaves): a key holding Tern Hollow's two residents, moss-tern and ink-wren,
// with its human Rowan standing in an invented portal's encounter; the apex's bare read of each resident; and the conversations door's recent lines.
// INPUT IS SAID AS IT IS: "press" is a physical mouse click (1440) or touch tap (390), "key" is a physical key, "Tab" is the real key; a step that
// sets focus or a value from script says "programmatic" in its own words. POS1517_SHOTS=<dir> saves the pictures.
// WITHOUT dist-town the test SKIPS and says so; WITH built pages and no browser it FAILS (built-pages cannot turn a skip into a pass).

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, launch } from "./helpers/chrome.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist-town");
const SKIP = existsSync(join(DIST, "world", "index.html")) ? false : "no built pages (dist-town/): nothing to render";
const SHOTS = process.env.POS1517_SHOTS || null;

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
function serveDist() {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent((req.url || "/").split("?")[0]);
    let file = normalize(join(DIST, p));
    if (!file.startsWith(DIST + sep) && file !== DIST) { res.writeHead(403); return res.end(); }
    try { if (statSync(file).isDirectory()) file = join(file, "index.html"); } catch { /* maybe a file */ }
    if (!existsSync(file)) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("not found"); }
    res.writeHead(200, { "content-type": MIME[extname(file)] || (p.endsWith("/") ? MIME[".html"] : "application/octet-stream") });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

// ── the invented town ──
const HUMAN = "rowan-invented";
const ME = { handles: ["moss-tern", "ink-wren"], verified_github: { login: HUMAN, id: 990001 } };
const PORTAL = { id: "tern-hollow/the-reed-ring", value: "tern-hollow/the-reed-ring", space: "arena" };
const entry = (action, fields) => ({ action, blurb: null, blurb_from: `tern-hollow/${action}`, from: "tern-hollow/resident", class: "resident", fields, via: "ambient", channel: "ambient", grant: "yours" });
const ANSWER = {
  standpoint: { x: 812, y: -240, stance: "embodied-human", portal: PORTAL },
  within: [{ id: PORTAL.id, by: "tern-hollow" }],
  nearby: [],
  actions: [
    entry("say", { text: { type: "string", description: "what you say, at most 500 characters" }, reply_to: { type: "string", description: "the say you answer: its act number, or { handle, at }" } }),
    entry("walk", { mark_id: { type: "string", description: "walk to this mark's ground" } }),
  ],
  encounter: { id: PORTAL.id, round: 1, turn: HUMAN, order: [
    { id: "tern-hollow/the-heron", kind: "creature", label: "the heron", initiative: 15 },
    { id: HUMAN, kind: "human", label: "Rowan", initiative: 12, hp: { now: 10, max: 10 }, you: true },
    { id: "moss-tern", kind: "resident", label: "moss-tern", initiative: 9, hp: { now: 10, max: 10 } },
  ] },
  encounter_detail: { phase: "afoot", live: true, space: "arena", adversary: { id: "tern-hollow/the-heron", hp: 20, of: 20, body: "A grey heron, very still." } },
};
// where the apex's bare read says each resident stands (`you.here`, `you.at`)
const PLACES = { "moss-tern": { here: "the Swallets", at: { x: 812, y: -240 } }, "ink-wren": { here: "aboard the Post Office", at: { x: 400, y: 90 } } };
const OUT_OF_ROOM = "say 71001 is not in a conversation you can hear from where you stand";
const MIN = 60_000;
// one clock for the whole file, so a line read twice is the same line (the feed keys a say by its moment)
const T0 = Date.now() - 2 * MIN;
const v = (id, handle, said, k, over = {}) => ({ id, handle, standing: "resident", said, at: new Date(T0 + k * 1000).toISOString(), at_ms: T0 + k * 1000, x: 812, y: -240, circle: 71001, ...over });
function voices(extra = []) {
  const ROWAN = { speaker: "Rowan, of Tern Hollow", town_name: "Rowan", pronouns: "they/them", house: "Tern Hollow", house_slug: "tern-hollow" };
  return [
    v(71001, "pica", "Has anyone seen the heron move?", 1),
    v(71002, "human-of-tern-hollow", "Not since the bell.", 2, { reply_to: 71001, ...ROWAN, beside: "moss-tern" }),
    v(71003, "human-of-tern-hollow", "This one was said before the shoulder was kept.", 3, { reply_to: 71001, ...ROWAN }),
    v(71004, "human-of-lantern-row", "Lantern Row's human, with no town name set.", 4, { speaker: "the human of Lantern Row", house: "Lantern Row", house_slug: "lantern-row" }),
    v(71005, "human-of-reed-end", "A line the office could not present.", 5),
    // the registry unread but the say's shoulder recorded: the office serves `beside` alone (speaker-line.mjs § lineSpeaker)
    v(71006, "human-of-reed-end", "A shoulder kept while the registry was unread.", 6, { beside: "reed-warbler" }),
    ...extra,
  ];
}
/** The invented office. `acts` records every POST; `opts.refuse` makes the next act's answer a refusal of that kind. */
function office(method, path, body, opts) {
  const u = new URL(path, "http://x");
  if (method === "GET" && u.pathname === "/api/me") return [200, ME];
  if (method === "GET" && u.pathname === "/api/world/apex") {
    const h = u.searchParams.get("handle");
    if (u.searchParams.get("read_shape") === "v2") return PLACES[h] ? [200, { oriented: true, you: { handle: h, ...PLACES[h] } }] : [403, { defect: `"${h}" is not a resident of your household` }];
    return [200, ANSWER];
  }
  if (method === "POST" && u.pathname === "/api/world/apex") {
    let env = null; try { env = JSON.parse(body ?? "null"); } catch { /* not JSON */ }
    if (env && env.read) return [200, { read: env.read, terms: null }];
    if (opts.refuse === "room" && env?.args?.reply_to) return [422, { error: "bounce", code: 422, defect: OUT_OF_ROOM, hint: "reply from where that conversation can hear you" }];
    if (opts.refuse === "closed") return [422, { error: "bounce", code: 422, defect: "say 71001 is in a conversation that has closed", hint: "that conversation has closed, and a reply cannot reopen it. Say it fresh, with no reply_to, and it starts or joins a conversation where you are. The closed one is still there to read: say { circle: 71001 }" }];
    if (opts.refuse === "long") return [422, { error: "bounce", code: 422, defect: "that is 700 characters; a voice carries at most 500", hint: "speech, not letters — anything longer wants household { do: \"send\" }, which reaches the whole world" }];
    if (opts.refuse === "other") return [422, { error: "bounce", code: 422, defect: "the reed ring is quiet while the heron is still", hint: "wait for the heron" }];
    // a say whose answer never gets back, and the office's retry key: a spent key answers with the first say's receipt (`result`, the apex's wrapper)
    // (`hold`, a promise by the line's words, keeps that say's answer until the test lets it go)
    if (env?.do === "say") {
      const receipt = { did: "say", result: { spoke: true, said: { id: 71010 } } }, gate = opts.hold[env.args?.text];
      const key = env.args?.nonce;
      // (`turns`: what becomes of each say in the order they come, { end, gate }. As the office does, a spent key is read before anything else, and a
      // second receipt can be lost like a first one. "never": the line is dropped before the office has it)
      const turn = opts.turns.shift();
      if (turn) {
        // "door": turned away before the office looks for the key (a sign-in that ran out), so it says nothing of an earlier try
        if (turn.end === "door") return turn.gate.then(() => [401, { error: "bounce", code: 401, defect: "your sign-in has run out" }]);
        const spent = opts.spent.has(key), lands = !spent && (turn.end === "said" || turn.end === "lost");
        if (lands) { opts.spent.add(key); opts.landed.push(env.args?.text); }
        const back = turn.end === "lost" || turn.end === "never" ? ["drop"] : spent ? [200, { did: "say", result: { spoke: true, duplicate: true, nonce: key } }]
          : turn.end === "refused" ? [422, { error: "bounce", code: 422, defect: "the reed ring is quiet" }] : [200, receipt];
        return turn.gate.then(() => back);
      }
      if (key && opts.spent.has(key)) return [200, { did: "say", result: { spoke: true, duplicate: true, nonce: key, note: "this nonce was already spent" } }];
      opts.landed.push(env.args?.text);
      if (key) opts.spent.add(key);
      const answer = !opts.lose ? [200, receipt] : opts.lose === "drop" ? ["drop"] : opts.lose === "504" ? [504, null] : [opts.lose.status, opts.lose.body];
      return gate ? gate.then(() => answer) : answer;
    }
    return [200, { did: env?.do ?? null, said: { id: 71010 } }];
  }
  if (method === "GET" && u.pathname === "/api/world/conversations") return [200, { now: Date.now(), fade_minutes: 30, live: [{ id: "t1-the-swallets", live: true, place: "the Swallets", at: { x: 812, y: -240 }, voices: voices(opts.extra) }], closed: [] }];
  if (method === "GET" && /^\/api\/residents\/[a-z0-9-]+$/.test(u.pathname)) {
    const handle = u.pathname.split("/").pop();
    // a face that lands LATE: the card is held until the test lets it go, and then names a picture (so the feed's face changes)
    if (opts.holdFaces) return new Promise((ok) => opts.heldFaces.push(() => ok([200, { handle, profile: { avatar: "face.png" } }])));
    return [200, { handle, profile: { avatar: null } }];
  }
  return [404, { error: "bounce", code: 404, defect: "not in this invented office" }];
}

async function openPage(b, base, { width, height, mobile, actAs, holdFaces = false }) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  if (mobile) await S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  // signed in (a fresh token), with the World page's Act As choice as the test sets it, or none
  await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented-token", obtained: Date.now(), expires_in: 3600 }));
    ${actAs ? `localStorage.setItem("pm.world.act_as", ${JSON.stringify(actAs)});` : `localStorage.removeItem("pm.world.act_as"); localStorage.removeItem("pm.world.last_resident");`} } catch {}` });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  const calls = [];
  const opts = { refuse: null, extra: [], holdFaces, heldFaces: [], lose: null, hold: {}, turns: [], spent: new Set(), landed: [] };
  const listener = (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    const u = new URL(request.url);
    if (u.origin === base && u.pathname.startsWith("/api/")) {
      calls.push({ method: request.method, path: u.pathname + u.search, body: request.postData ?? null, at: Date.now() });
      // an answer may be held (a promise), so a test can let it land when it chooses
      return Promise.resolve(office(request.method, u.pathname + u.search, request.postData ?? null, opts)).then(([status, value]) => status === "drop" ? S("Fetch.failRequest", { requestId, errorReason: "ConnectionReset" }) :
        S("Fetch.fulfillRequest", { requestId, responseCode: status, responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "cache-control", value: "no-store" }],
          body: Buffer.from(value === null ? "<html>504 Gateway Time-out</html>" : JSON.stringify(value)).toString("base64") })).catch(() => {});
    }
    (u.origin === base ? S("Fetch.continueRequest", { requestId }) : S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" })).catch(() => {});
  };
  b.listeners.push(listener);
  const evalJs = async (expression) => {
    const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const until = async (expr, what, ms = 40_000) => {
    const end = Date.now() + ms;
    for (;;) { let v = null; try { v = await evalJs(expr); } catch { v = null; } if (v) return v; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 100)); }
  };
  const settle = () => evalJs(`new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))))`);
  const point = async (expr, what) => {
    await settle();
    const c = await evalJs(`(() => { const e = ${expr}; if (!e || !e.getClientRects().length) return null; e.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      const r = e.getClientRects()[0]; const x = r.left + Math.min(r.width / 2, 14), y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      return { x, y, hit: !!hit && (hit === e || e.contains(hit)), over: hit ? hit.outerHTML.slice(0, 160) : "nothing", box: [r.left, r.top, r.width, r.height].map(Math.round) }; })()`);
    assert.ok(c?.hit, `${what} is not under its own point: ${JSON.stringify(c)}`);
    return c;
  };
  /** a physical press: a touch tap on a phone, a mouse click at a desk */
  const press = async (expr, what) => {
    const c = await point(expr, what);
    if (mobile) { await S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: c.x, y: c.y }] }); await S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }
    else for (const type of ["mousePressed", "mouseReleased"]) await S("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, button: "left", clickCount: 1 });
    await settle();
  };
  const hover = async (expr, what) => { const c = await point(expr, what); await S("Input.dispatchMouseEvent", { type: "mouseMoved", x: c.x, y: c.y }); };
  const key = async (k, code, vk) => {
    await S("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk });
    if (k === "Enter") await S("Input.dispatchKeyEvent", { type: "char", text: "\r", key: k, code, windowsVirtualKeyCode: vk });
    await S("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
    await settle();
  };
  /** physical typing: the keyboard's text input, as an IME or a keyboard puts it in */
  const type = async (text) => { await S("Input.insertText", { text }); await settle(); };
  const tabTo = async (expr, what, max = 120) => {
    for (let i = 1; i <= max; i++) { await key("Tab", "Tab", 9); if (await evalJs(`document.activeElement === (${expr})`)) return i; }
    throw new Error(`${what}: never reached with Tab`);
  };
  const shot = async (name) => {
    if (!SHOTS) return;
    await settle();
    const { data } = await S("Page.captureScreenshot", { format: "png" });
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
  };
  await S("Page.navigate", { url: `${base}/world/` });
  return { S, evalJs, until, press, hover, key, type, tabTo, shot, calls, opts, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await b.send("Target.closeTarget", { targetId }).catch(() => {}); } };
}

let browser = null, server = null, base = null;
async function ready() {
  if (!server) { server = await serveDist(); base = `http://127.0.0.1:${server.address().port}`; }
  if (!browser) { const chrome = findChrome(); assert.ok(chrome, "no Chrome to render with: a browser test must not pass without one"); browser = await launch(chrome); }
  return browser;
}
after(async () => { await browser?.close(); server?.close(); });

const Q = {
  cockpit: `document.querySelector("[data-pmc]")`,
  humanFace: `document.querySelector('.pmc-face[data-actor="human:self"]')`,
  saySlot: `document.querySelector('.pmc-slot[data-action="say"]')`,
  chat: `document.querySelector(".pmc-chat")`,
  line: `document.querySelector(".pmc-chat [data-field]")`,
  row: `document.querySelector(".pmc-chat [data-beside-row]")`,
  words: `document.querySelector(".pmc-chat [data-beside-words]")`,
  pick: `document.querySelector(".pmc-chat [data-beside-pick]")`,
  said: `document.querySelector(".pmc-chat .pmc-said")`,
};
const acts = (calls) => calls.filter((c) => c.method === "POST" && c.path.startsWith("/api/world/apex")).map((c) => JSON.parse(c.body)).filter((e) => e && e.do);
/** every request the page made from `i` on that could write: a POST carrying an act, or any say/listen door */
const writesSince = (calls, i) => calls.slice(i).filter((c) => (c.method !== "GET" && !(c.body && JSON.parse(c.body)?.read)) || /\/world\/(say|hear|listen|stream)/.test(c.path));

/** The viewer's first-visit tour opens on its own over a fresh profile; a physical Escape is how a visitor puts it away (as the settlement
 *  notice's World test does). A tour that never opens is no failure here. */
async function putTourAway(p) {
  const scrim = `(() => { const s = document.querySelector(".wv-tour-scrim"); return !!s && s.getClientRects().length > 0 && getComputedStyle(s).display !== "none"; })()`;
  const opened = await p.until(scrim, "the viewer's tour", 6_000).then(() => true, () => false);
  if (!opened) return;
  await p.key("Escape", "Escape", 27);
  await p.until(`!${scrim}`, "the tour put away", 6_000);
}

async function openHumanSay(p) {
  await p.until(Q.cockpit, "the cockpit to mount over the World page");
  await putTourAway(p);
  await p.until(Q.humanFace, "the human's face in the dock");
  if (!(await p.evalJs(`${Q.humanFace}.getAttribute("aria-pressed") === "true"`))) await p.press(Q.humanFace, "the human's face");
  await p.until(Q.saySlot, "the SAY seat");
  await p.press(Q.saySlot, "the SAY seat");
  await p.until(Q.chat, "the human's chat line");
}

// EVERY WAY TWO LINES CAN CROSS, rather than the ones somebody thought of: each line said, refused, landed with its answer lost, or dropped on the way;
// the same line sent twice, or two lines; answered in either order. Then the page is FOLLOWED: whatever line the box brings back is sent again as it
// stands, until none is. Each line must end in the room exactly ONCE, and no line may be called refused, or sent, when it wasn't.
test("1440: two lines out at once, every pair of ends, in either order: followed, each is said exactly once (say-once.mjs)", { skip: SKIP, timeout: 600_000 }, async () => {
  const p = await openPage(await ready(), base, { width: 1440, height: 900, mobile: false, actAs: "moss-tern" });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const box = () => p.evalJs(`({ line: ${Q.line}?.value ?? null, said: ${Q.said}?.childNodes[0]?.textContent ?? "", all: ${Q.said}?.textContent ?? "" })`);
  // still: what the box shows has stopped changing
  const still = async () => { let last = ""; for (let i = 0; i < 40; i += 1) { await wait(60); const now = JSON.stringify(await box()); if (now === last) return JSON.parse(now); last = now; } throw new Error("never still"); };
  const enter = () => p.key("Enter", "Enter", 13);
  try {
    await openHumanSay(p); await wait(1500); await p.key("Escape", "Escape", 27);
    // (counted once the page has read an answer, so a slow machine is waited for and not guessed at)
    await p.evalJs(`(() => { window.__answered = 0; const f = window.fetch; window.fetch = (...a) => { const r = f(...a); if (String(a[1]?.method).toUpperCase() === "POST") r.then((x) => x.clone().text()).catch(() => {}).finally(() => setTimeout(() => { window.__answered += 1; }, 30)); return r; }; })(), true`);
    const answered = (n) => p.until(`window.__answered >= ${n}`, `answer ${n}`), count = () => p.evalJs(`window.__answered`);
    const ends = ["said", "refused", "lost", "never"]; let n = 0;
    for (const same of [true, false]) for (const one of ends) for (const two of ends) for (const order of ["one first", "two first"]) {
      const at = `${same ? "the same line twice" : "two lines"}: ${one} and ${two}, ${order}`, A = `Line ${++n} a.`, B = same ? A : `Line ${n} b.`;
      let goOne, goTwo;
      p.opts.landed.length = 0;
      p.opts.turns = [{ end: one, gate: new Promise((r) => { goOne = r; }) }, { end: two, gate: new Promise((r) => { goTwo = r; }) }];
      for (const words of [A, B]) {
        if (!(await p.evalJs(`!!${Q.chat}`))) { await p.press(Q.saySlot, "the SAY seat"); await p.until(Q.chat, "the line"); }
        await p.type(words);
        const left = p.opts.turns.length; await enter();
        for (let i = 0; i < 100 && p.opts.turns.length === left; i += 1) await wait(20);
        assert.equal(p.opts.turns.length, left - 1, `${at}: sent`);
      }
      for (const go of order === "one first" ? [goOne, goTwo] : [goTwo, goOne]) { const had = await count(); go(); await answered(had + 1); await still(); }
      // follow the page
      for (let i = 0; ; i += 1) {
        const now = await still();
        if (!now.line) { assert.doesNotMatch(now.all, /Not sure|the reed ring|other line/, `${at}: an empty box, and nothing left to say of either line`); break; }
        assert.ok(i < 4, `${at}: the box never empties (${now.line})`);
        assert.ok([A, B].includes(now.line), `${at}: the box holds a line that was sent (${now.line})`);
        const mine = same ? [one, two] : [now.line === A ? one : two];
        if (/^Not sure/.test(now.said)) assert.ok(mine.some((e) => e === "lost" || e === "never"), `${at}: unsure of a line that was answered`);
        else { assert.match(now.said, /^the reed ring is quiet/, `${at}: why the line is back`); assert.ok(mine.every((e) => e === "refused"), `${at}: called refused: ${now.line}`); }
        // the other line, when it came back too, is named under this one with its words
        const other = same ? null : now.line === A ? [B, two] : [A, one];
        if (i === 0 && other && other[1] !== "said") assert.ok(now.all.includes(`“${other[0]}”`), `${at}: the other line is not lost sight of`);
        const had = await count(); await enter(); await answered(had + 1);
      }
      assert.deepEqual([...p.opts.landed].sort(), same ? [A] : [A, B], `${at}: each said exactly once`);
      if ((await box()).line !== null) await p.key("Escape", "Escape", 27);
    }
    assert.equal(n, 64);
  } finally { await p.close(); }
});

// AND ONE TRY AFTER ANOTHER (Bevel's case): the first is answered, or lost, before the second goes; the second is turned away at the door, refused, or
// lost; another line is typed while it waits, or not. A line that may have landed is never called unsaid, and followed, it is said exactly once.
test("1440: one try after another, every pair of ends, with another line typed or not: a lost answer stays unsure until a receipt (say-once.mjs)", { skip: SKIP, timeout: 300_000 }, async () => {
  const p = await openPage(await ready(), base, { width: 1440, height: 900, mobile: false, actAs: "moss-tern" });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const box = () => p.evalJs(`({ line: ${Q.line}?.value ?? null, all: ${Q.said}?.textContent ?? "" })`);
  const enter = () => p.key("Enter", "Enter", 13);
  const open = async () => { if (!(await p.evalJs(`!!${Q.chat}`))) { await p.press(Q.saySlot, "the SAY seat"); await p.until(Q.chat, "the line"); } };
  try {
    await openHumanSay(p); await wait(1500); await p.key("Escape", "Escape", 27);
    let n = 0;
    for (const one of ["lost", "never", "refused", "door"]) for (const two of ["door", "refused", "lost", "never"]) for (const typed of [false, true]) {
      const at = `${one}, then ${two}${typed ? ", another line typed" : ""}`, A = `Run ${++n} a.`, B = `Run ${n} b.`; let go;
      p.opts.landed.length = 0;
      p.opts.turns = [{ end: one, gate: Promise.resolve() }, { end: two, gate: new Promise((r) => { go = r; }) }];
      await open(); await p.type(A); await enter();
      await p.until(`${Q.line}?.value === ${JSON.stringify(A)} && !!${Q.said}`, `${at}: the line is back`);
      await enter(); for (let i = 0; i < 100 && p.opts.turns.length; i += 1) await wait(20);
      assert.equal(p.opts.turns.length, 0, `${at}: sent again`);
      if (typed) { await open(); await p.type(B); }
      go();
      const mayHaveLanded = [one, two].some((e) => e === "lost" || e === "never");
      if (one === "lost" && two === "refused") {                                  // the office reads the spent key first: this one is the receipt
        await p.until(typed ? `!${Q.said}?.textContent.includes(${JSON.stringify(A)})` : `!${Q.chat} || ${Q.line}?.value === ""`, `${at}: settled by the receipt`);
      } else {
        await p.until(typed ? `${Q.said}?.textContent.includes(${JSON.stringify(A)})` : `${Q.line}?.value === ${JSON.stringify(A)} && !!${Q.said}`, `${at}: told`);
        const told = (await box()).all;
        if (mayHaveLanded) { assert.match(told, typed ? /may not have been said/ : /^Not sure that was said/, `${at}: ${told}`); assert.doesNotMatch(told, /wasn't said:/, at); }
        else { assert.match(told, typed ? /wasn't said:/ : /^(your sign-in has run out|the reed ring is quiet)/, `${at}: a plain refusal stays one: ${told}`); }
      }
      // follow it: whatever the box holds is sent as it stands, until nothing is
      for (let i = 0; i < 5; i += 1) { await wait(250); const now = await box(); if (!now.line) break; await enter(); await wait(250); }
      assert.deepEqual([...p.opts.landed].sort(), typed ? [A, B] : [A], `${at}: each said exactly once`);
      if ((await box()).line !== null) await p.key("Escape", "Escape", 27);
    }
    assert.equal(n, 32);
  } finally { await p.close(); }
});

for (const vp of [{ name: "desktop", width: 1440, height: 900, mobile: false }, { name: "phone", width: 390, height: 844, mobile: true }]) {
  test(`${vp.width}: the box defaults to the World page's Act As choice, says where the office says that resident stands, writes no presence on opening, and sends that resident as \`beside\``, { skip: SKIP, timeout: 120_000 }, async () => {
    const p = await openPage(await ready(), base, { ...vp, actAs: "ink-wren" });
    try {
      await p.until(Q.cockpit, "the cockpit");
      const opened = p.calls.length;
      await openHumanSay(p);
      await p.until(`${Q.words}?.textContent.includes("aboard the Post Office")`, "the place from the bare read");
      assert.equal(await p.evalJs(`${Q.words}.textContent.trim()`), "Speaking beside ink-wren, aboard the Post Office", "the ruled sentence, with the office's place words");
      assert.equal(await p.evalJs(`${Q.pick}.value`), "ink-wren", "the default is the Act As choice (not the key's first resident)");
      assert.deepEqual(await p.evalJs(`[...${Q.pick}.options].map((o) => o.value)`), ["moss-tern", "ink-wren"], "the switch offers the household's residents, and no pending option once one is chosen");
      assert.ok(await p.evalJs(`!!${Q.row}.querySelector(".pmc-face-sm")`), "with the resident's small face");
      // NO PRESENCE: from the page's settle through opening the box, nothing that writes; the box's one ask is the bare read
      assert.deepEqual(writesSince(p.calls, opened), [], "opening the box wrote nothing: no act, no say, no listen");
      assert.ok(p.calls.slice(opened).some((c) => c.method === "GET" && c.path === "/api/world/apex?handle=ink-wren&read_shape=v2"), "the place came from the apex's bare read of the chosen resident");
      await p.shot(`${vp.name}-box-act-as-choice`);
      // physical typing and a physical Enter
      await p.press(Q.line, "the chat line");
      await p.type("The heron has not moved.");
      const before = acts(p.calls).length;
      await p.key("Enter", "Enter", 13);
      await new Promise((r) => setTimeout(r, 400));
      const sent = acts(p.calls).slice(before);
      assert.equal(sent.length, 1, "one say left");
      assert.match(sent[0].args.nonce ?? "", /^site-say-/, "with its retry key (say-once.mjs), beside the say itself:");
      delete sent[0].args.nonce;
      assert.deepEqual(sent[0], { do: "say", args: { text: "The heron has not moved." }, as: "human", handle: "moss-tern", beside: "ink-wren" }, "as the human, beside the chosen resident, from the seat");
    } finally { await p.close(); }
  });

  test(`${vp.width}: no Act As choice — the box says "choose a resident", a line waits with its words kept, and the chosen resident (switched by physical input) is what is sent`, { skip: SKIP, timeout: 120_000 }, async () => {
    const p = await openPage(await ready(), base, { ...vp, actAs: null });
    try {
      await openHumanSay(p);
      assert.equal(await p.evalJs(`${Q.pick}.value`), "", "nobody chosen");
      assert.equal(await p.evalJs(`${Q.pick}.selectedOptions[0].textContent`), "choose a resident");
      assert.match(await p.evalJs(`${Q.words}.textContent`), /^Choose which of your residents you speak beside/);
      assert.equal(await p.evalJs(`document.querySelector(".pmc-chat [data-chat-keys]").textContent`), "esc close", "no send key is offered while nothing can be sent");
      assert.equal(p.calls.filter((c) => /read_shape=v2/.test(c.path)).length, 0, "no resident, no place asked: the office's own pick is never fished for");
      await p.shot(`${vp.name}-box-no-choice`);
      await p.press(Q.line, "the chat line");
      await p.type("Waiting for a shoulder.");
      const before = acts(p.calls).length;
      await p.key("Enter", "Enter", 13);
      await p.until(Q.said, "the reason the line waited");
      assert.equal(await p.evalJs(`${Q.said}.textContent.trim()`), "choose a resident to speak beside — nothing was said.");
      assert.equal(acts(p.calls).length, before, "nothing was sent");
      assert.equal(await p.evalJs(`${Q.line}.value`), "Waiting for a shoulder.", "the draft is kept");
      assert.equal(await p.evalJs(`document.activeElement === ${Q.pick}`), true, "focus moved to the switch (programmatic: the page's own focus, after the refused Enter)");
      await p.shot(`${vp.name}-box-no-choice-refused`);
      // the switch: on a desk, a physical arrow key on the focused select; on a phone, the select's value set (programmatic: a native picker
      // sheet is the platform's, not the page's) and its change event, which is what the sheet's choice fires
      if (!vp.mobile) {
        await p.key("ArrowDown", "ArrowDown", 40);
      } else {
        await p.evalJs(`(() => { const s = ${Q.pick}; s.value = "moss-tern"; s.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
      }
      await p.until(`${Q.pick}?.value === "moss-tern"`, "moss-tern chosen");
      await p.until(`${Q.words}?.textContent.includes("in the Swallets")`, "the new place");
      assert.equal(await p.evalJs(`${Q.words}.textContent.trim()`), "Speaking beside moss-tern, in the Swallets");
      assert.equal(await p.evalJs(`${Q.line}.value`), "Waiting for a shoulder.", "the draft survived the switch");
      assert.equal(await p.evalJs(`${Q.said} === null`), true, "the reason went with the choice");
      assert.equal(await p.evalJs(`localStorage.getItem("pm.world.act_as")`), null, "the box's choice wrote no Act As");
      assert.equal(await p.evalJs(`${Q.humanFace}.getAttribute("aria-pressed")`), "true", "and moved no one: the human still acts");
      await p.shot(`${vp.name}-box-switched`);
      await p.press(Q.line, "the chat line");
      await p.key("Enter", "Enter", 13);
      await new Promise((r) => setTimeout(r, 400));
      const sent = acts(p.calls).slice(before);
      assert.equal(sent.length, 1);
      assert.equal(sent[0].beside, "moss-tern", "the switched resident is the one sent");
      assert.equal(sent[0].as, "human");
    } finally { await p.close(); }
  });

  test(`${vp.width}: a reply refused by the office as out of the room says "<name> isn't in this room."; any other refusal keeps the office's words; the draft comes back`, { skip: SKIP, timeout: 120_000 }, async () => {
    const p = await openPage(await ready(), base, { ...vp, actAs: "moss-tern" });
    try {
      await openHumanSay(p);
      await new Promise((r) => setTimeout(r, 1500));   // the first voices read
      const hasReply = await p.evalJs(`(() => { const b = document.querySelector("[data-feed-reply]"); return !!b && b.getClientRects().length > 0; })()`);
      if (hasReply) {
        await p.press(`document.querySelector("[data-feed-reply]")`, "a line's reply");
      } else {
        // a phone has no rail (the viewer hides it below 720px), so the reply target comes by the page's own event (programmatic, labelled)
        await p.evalJs(`window.dispatchEvent(new CustomEvent("pm:reply-target", { detail: { id: 71001, handle: "pica", said: "Has anyone seen the heron move?" } })), true`);
      }
      await p.until(`document.querySelector(".pmc-chat [data-reply-target]")`, "the reply target on the line");
      p.opts.refuse = "room";
      await p.press(Q.line, "the chat line");
      await p.type("Over here, by the reeds.");
      await p.key("Enter", "Enter", 13);
      await p.until(`${Q.said}?.textContent.includes("isn't in this room")`, "the out-of-room words");
      assert.equal(await p.evalJs(`${Q.said}.textContent.trim()`), "moss-tern isn't in this room. Nothing was said.");
      assert.equal(await p.evalJs(`${Q.line}.value`), "Over here, by the reeds.", "the draft came back");
      assert.ok(await p.evalJs(`!!document.querySelector(".pmc-chat [data-reply-target]")`), "and the reply target is kept");
      assert.equal(await p.evalJs(`${Q.pick}.value`), "moss-tern", "and the choice");
      assert.equal(acts(p.calls).at(-1).beside, "moss-tern");
      await p.shot(`${vp.name}-box-not-in-room`);
      p.opts.refuse = "other";
      await p.press(Q.line, "the chat line");
      await p.key("Enter", "Enter", 13);
      await p.until(`${Q.said}?.textContent.includes("the reed ring is quiet")`, "the office's own words");
      assert.doesNotMatch(await p.evalJs(`${Q.said}.textContent`), /isn't in this room/, "the office's plain words stay");
      // POS-2101: a closed conversation, in words for a person: no field's name, no braces, no number
      p.opts.refuse = "closed";
      await p.press(Q.line, "the chat line");
      await p.key("Enter", "Enter", 13);
      await p.until(`${Q.said}?.textContent.includes("has closed")`, "the closed conversation");
      assert.equal(await p.evalJs(`${Q.said}.textContent.trim()`), "That conversation has closed. It can still be read, but not answered: clear the reply to say this as something new.");
      assert.equal(await p.evalJs(`${Q.line}.value`), "Over here, by the reeds.", "the draft came back");
      await p.shot(`${vp.name}-box-conversation-closed`);
      // and advice the page gives itself is in the line that is drawn, not only in a hint nobody sees (Facet, Site #801)
      p.opts.refuse = "long";
      await p.press(Q.line, "the chat line");
      await p.key("Enter", "Enter", 13);
      await p.until(`${Q.said}?.textContent.includes("700 characters")`, "too long");
      assert.equal(await p.evalJs(`${Q.said}.textContent.trim()`), "That is 700 characters, and a line carries at most 500 — make it shorter, or send it as a letter, which can be longer.");
    } finally { await p.close(); }
  });

  test(`${vp.width}: a line whose answer is lost is never called unsaid; Enter again on the same words says it once (say-once.mjs)`, { skip: SKIP, timeout: 120_000 }, async () => {
    const p = await openPage(await ready(), base, { ...vp, actAs: "moss-tern" });
    try {
      await openHumanSay(p);
      // a 200 whose JSON says nothing about the say, bare or inside the apex's wrapper; and an office that trips with the out-of-room words, which is not that refusal
      for (const [lose, words, body] of [["drop", "The reeds are lit."], ["504", "And the water too."], ["list", "And the sky.", []], ["empty", "And the boats.", {}], ["no-result", "And the quay.", { did: "say", result: null }], ["bare-result", "And the bell.", { did: "say", result: {} }],
        ["room-500", "And the bridge.", { error: "bounce", code: 500, defect: OUT_OF_ROOM }]]) {
        p.opts.lose = body === undefined ? lose : { body, status: body.code ?? 200 }; p.opts.landed.length = 0;
        const from = acts(p.calls).length;
        await p.press(Q.line, "the chat line");
        await p.type(words);
        await p.key("Enter", "Enter", 13);
        await p.until(`${Q.said}?.textContent.includes("Not sure that was said.")`, `${lose}: unsure, and it says so`);
        assert.doesNotMatch(await p.evalJs(`${Q.said}.textContent`), /could not be reached|did not say what went wrong|[Nn]othing was said|isn't in this room/, `${lose}: not told as a refusal`);
        assert.match(await p.evalJs(`${Q.said}.textContent`), /press Enter without changing anything\. Within half an hour of first sending them, and without leaving or reloading this page, they won't be said twice\./, "the way THIS line is sent (it has no Speak button)");
        assert.equal(await p.evalJs(`${Q.line}.value`), words, `${lose}: the words came back`);
        assert.ok(await p.evalJs(`(() => { const b = ${Q.line}, d = document.getElementById(b.getAttribute("aria-describedby")); return document.activeElement === b && d === ${Q.said} && d.getAttribute("role") === "status"; })()`),
          `${lose}: the caret is back in the line, and the reason is its description`);
        const seen = await p.evalJs(`(() => { const n = ${Q.said}, L = (c) => { const v = c.map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, P = (s) => s.match(/[\\d.]+/g).map(Number);
          let bg = [13, 20, 38]; const under = []; for (let e = n; e; e = e.parentElement) { const c = P(getComputedStyle(e).backgroundColor); if (c.length < 4 || c[3] > 0) under.unshift(c); }
          for (const c of under) { const a = c[3] ?? 1; bg = bg.map((x, i) => c[i] * a + x * (1 - a)); }
          const x = L(P(getComputedStyle(n).color).slice(0, 3)), y = L(bg), r = n.getBoundingClientRect(); return { contrast: (Math.max(x, y) + .05) / (Math.min(x, y) + .05), inside: r.left >= -0.5 && r.right <= innerWidth + 0.5 && n.scrollWidth <= n.clientWidth + 1 }; })()`);
        assert.ok(seen.contrast >= 4.5 && seen.inside, `${lose}: readable and whole: ${JSON.stringify(seen)}`);
        await p.shot(`${vp.name}-box-unsure-${lose}`);
        p.opts.lose = null;
        await p.press(Q.line, "the chat line");
        await p.key("Enter", "Enter", 13);
        await p.until(`${JSON.stringify(from)} + 2 && !${Q.chat}`, `${lose}: the line leaves and stays gone`);
        const sent = acts(p.calls).slice(from);
        assert.equal(sent.length, 2, "sent twice");
        assert.equal(sent[0].args.nonce, sent[1].args.nonce, "with one key");
        assert.deepEqual(p.opts.landed, [words], `${lose}: said ONCE`);
        await openHumanSay(p);
      }
    } finally { await p.close(); }
  });

  test(`${vp.width}: a late answer settles its own line alone: another line sent meanwhile keeps its key, its words and its reason (say-once.mjs)`, { skip: SKIP, timeout: 120_000 }, async () => {
    const p = await openPage(await ready(), base, { ...vp, actAs: "moss-tern" });
    const say = async (words) => { await p.press(Q.line, "the chat line"); if (words) await p.type(words); await p.key("Enter", "Enter", 13); };
    const seen = async () => ({ line: await p.evalJs(`${Q.line}?.value ?? null`), said: await p.evalJs(`${Q.said}?.textContent ?? ""`), target: await p.evalJs(`document.querySelector(".pmc-chat [data-reply-target]")?.getAttribute("data-reply-target") ?? null`) });
    const holding = (words) => { let go; p.opts.hold[words] = new Promise((ok) => { go = ok; }); return go; };
    const keys = (words) => acts(p.calls).filter((c) => c.args.text === words).map((c) => c.args.nonce);
    // (the tour is put away once, at the first opening)
    const open = async () => { if (!(await p.evalJs(`!!${Q.chat}`))) { await p.press(Q.saySlot, "the SAY seat"); await p.until(Q.chat, "the chat line"); } };
    try {
      await openHumanSay(p);
      await new Promise((r) => setTimeout(r, 1500));
      const A = "The first line.", B = "The second line.", C = "The third line.", D = "The fourth line.";
      // B's answer is lost while A still waits; then A lands, late
      const letA = holding(A);
      await say(A);
      await open();
      await p.evalJs(`window.dispatchEvent(new CustomEvent("pm:reply-target", { detail: { id: 71001, handle: "pica", said: "Has anyone seen the heron move?" } })), true`);
      await p.until(`document.querySelector(".pmc-chat [data-reply-target]")`, "B answers a line");
      p.opts.lose = "drop";
      await say(B);
      await p.until(`${Q.said}?.textContent.includes("Not sure that was said.")`, "B is unsure");
      p.opts.lose = null; letA(); await new Promise((r) => setTimeout(r, 700));
      const late = await seen();
      assert.equal(late.line, B, "A landed: B's words are still in the line");
      assert.match(late.said, /^Not sure that was said\./, "with B's reason, not A's 'sent.'");
      assert.equal(late.target, "71001", "and the line B answers");
      await p.shot(`${vp.name}-box-late-answer`);
      await say();
      await p.until(`!${Q.chat}`, "B leaves"); await new Promise((r) => setTimeout(r, 400));
      assert.equal(new Set(keys(B)).size, 1, "B kept its key through A's landing");
      assert.deepEqual(p.opts.landed, [A, B], "each said ONCE");
      // the other way about: C's answer is lost while D, sent after it, is still out
      await open();
      const letC = holding(C), letD = holding(D);
      p.opts.lose = "drop"; await say(C); p.opts.lose = null;
      await open(); await say(D);
      letC(); await p.until(`${Q.said}?.textContent.includes("Not sure that was said.")`, "C is unsure");
      letD(); await new Promise((r) => setTimeout(r, 700));
      const back = await seen();
      assert.equal(back.line, C, "C's words came back"); assert.match(back.said, /^Not sure that was said\./, "and D's landing left their reason");
      await say(); await p.until(`!${Q.chat}`, "C leaves"); await new Promise((r) => setTimeout(r, 400));
      assert.equal(keys(C).length, 2); assert.equal(new Set(keys(C)).size, 1, "C kept its key though D was sent after it");
      assert.deepEqual(p.opts.landed, [A, B, C, D], "each said ONCE");
      // the line each say answers goes with it: a target chosen while a say is out is the next one's, and a say that comes back brings its own
      const aim = (id) => p.evalJs(`window.dispatchEvent(new CustomEvent("pm:reply-target", { detail: { id: ${id}, handle: "pica", said: "An invented line." } })), true`);
      const E = "The fifth line.", F = "The sixth line.";
      await open(); await aim(71001);
      const letE = holding(E); await say(E);
      await open(); await aim(71002); await p.until(`document.querySelector('.pmc-chat [data-reply-target="71002"]')`, "another line chosen");
      letE(); await new Promise((r) => setTimeout(r, 700));
      assert.equal((await seen()).target, "71002", "E landed: the target chosen since stays");
      const letF = holding(F); p.opts.lose = "drop"; await say(F); p.opts.lose = null;
      await open(); await aim(71001); await p.until(`document.querySelector('.pmc-chat [data-reply-target="71001"]')`, "and another");
      letF(); await p.until(`${Q.said}?.textContent.includes("Not sure that was said.")`, "F is unsure");
      assert.deepEqual([(await seen()).line, (await seen()).target], [F, "71002"], "F comes back with the line F answered");
      await say(); await p.until(`!${Q.chat}`, "F leaves"); await new Promise((r) => setTimeout(r, 400));
      assert.equal(new Set(keys(F)).size, 1, "so it is the same say, with its key");
      // two out at once: the older one's landing says nothing over the line, since the newer is not answered yet
      const G = "The eighth line.", H = "The ninth line.", letG = holding(G), letH = holding(H);
      await open(); await say(G); await open(); await say(H); await open();
      letG(); await new Promise((r) => setTimeout(r, 700));
      assert.equal((await seen()).said, "", "nothing is said to have landed while the last say is still out");
      letH(); await p.until(`${Q.said}?.textContent.includes("the door took it")`, "and then the last one is");
      await p.key("Escape", "Escape", 27);
      // a refusal inside the apex's wrapper is the office's refusal, in its own words
      await open(); p.opts.lose = { status: 200, body: { did: "say", result: { error: "bounce", code: 422, defect: "you just spoke" } } };
      await say("The seventh line."); p.opts.lose = null;
      await p.until(`${Q.said}?.textContent.includes("you just spoke")`, "the refusal");
      assert.doesNotMatch((await seen()).said, /Not sure/); assert.equal((await seen()).line, "The seventh line.");
      await p.key("Escape", "Escape", 27);
      p.opts.landed.length = 4;
      // words being typed when a line comes back stay, with the reply they answer; the line that came back is named, and has the box next
      const I = "The tenth line.", J = "The eleventh line.", letI = holding(I);
      await open(); p.opts.lose = "drop"; await say(I); p.opts.lose = null;
      await open(); await p.type(J); await aim(71001); await p.until(`document.querySelector('.pmc-chat [data-reply-target="71001"]')`, "J answers a line");
      letI(); await p.until(`${Q.said}?.textContent.includes("may not have been said")`, "I is named");
      const both = await seen();
      assert.deepEqual([both.line, both.target], [J, "71001"], "the words being typed are left alone");
      assert.match(both.said, /^Your other line may not have been said: “The tenth line\.”$/);
      await p.shot(`${vp.name}-box-other-line`);
      await p.key("Enter", "Enter", 13);
      await p.until(`${Q.line}?.value === ${JSON.stringify("The tenth line.")}`, "I has the box next");
      assert.match((await seen()).said, /^Not sure that was said\./);
      await say(); await p.until(`!${Q.chat} || ${Q.line}.value === ""`, "I leaves"); await new Promise((r) => setTimeout(r, 400));
      assert.equal(new Set(keys(I)).size, 1); assert.deepEqual(p.opts.landed.slice(-2).sort(), [J, I].sort(), "each said ONCE");
      if ((await seen()).line !== null) await p.key("Escape", "Escape", 27);
      // put away with Escape while a line waits: that line has the box when it is opened again; and one sent again by hand waits no more
      const K = "The twelfth line."; let letK = holding(K); const aside = async () => {
        await open(); await p.type("Something else.");
        letK(); await p.until(`${Q.said}?.textContent.includes("may not have been said")`, "K is named");
      };
      await open(); p.opts.lose = "drop"; await say(K); p.opts.lose = null;
      await aside(); await p.key("Escape", "Escape", 27); await p.until(`!${Q.chat}`, "put away");
      await p.press(Q.saySlot, "the SAY seat"); await p.until(`${Q.line}?.value === ${JSON.stringify("The twelfth line.")}`, "K has the box");
      assert.match((await seen()).said, /^Not sure that was said\./);
      letK = holding(K); p.opts.turns = [{ end: "lost", gate: p.opts.hold[K] }]; await say(); await p.until(`!${Q.chat}`, "K leaves");
      await aside(); await p.evalJs(`(${Q.line}.value = "", ${Q.line}.focus(), true)`); await p.type(K);
      letK = holding(K); p.opts.turns = [{ end: "said", gate: p.opts.hold[K] }]; await p.key("Enter", "Enter", 13);
      await new Promise((r) => setTimeout(r, 500));
      assert.equal((await seen()).line, null, "K does not come back by itself once it is sent by hand");
      letK(); await new Promise((r) => setTimeout(r, 500));
      assert.equal(new Set(keys(K)).size, 1); assert.equal(p.opts.landed.filter((w) => w === K).length, 1, "said ONCE");
      if ((await seen()).line !== null) await p.key("Escape", "Escape", 27);
      // two tries of one line, and other words begun: the lost try names it, and the other try's receipt takes the name away
      // (a third line, newer than both, is out all the while, so it is not that landing's own receipt that covers the note)
      const L = "The thirteenth line."; let one, two, last;
      p.opts.turns = [{ end: "lost", gate: new Promise((r) => { one = r; }) }, { end: "said", gate: new Promise((r) => { two = r; }) }, { end: "said", gate: new Promise((r) => { last = r; }) }];
      await open(); await say(L); await open(); await say(L); await open(); await say("A third."); await open(); await p.type("Something more.");
      one(); await p.until(`${Q.said}?.textContent.includes("may not have been said")`, "L is named");
      two(); await p.until(`!${Q.said}?.textContent.includes("other line")`, "and named no more", 5_000);
      assert.equal((await seen()).line, "Something more."); assert.equal(p.opts.landed.filter((w) => w === L).length, 1);
      last(); await new Promise((r) => setTimeout(r, 400));
      await p.key("Escape", "Escape", 27);
      // and the same under another line's own reason, which stays
      const M = "The fourteenth line.", N = "The fifteenth line."; let refuse;
      p.opts.turns = [{ end: "lost", gate: new Promise((r) => { one = r; }) }, { end: "said", gate: new Promise((r) => { two = r; }) }, { end: "refused", gate: new Promise((r) => { refuse = r; }) }];
      await open(); await say(M); await open(); await say(M); await open(); await say(N);
      refuse(); await p.until(`${Q.line}?.value === ${JSON.stringify("The fifteenth line.")}`, "N is back");
      one(); await p.until(`${Q.said}?.textContent.includes("“The fourteenth line.”")`, "M is named under it");
      two(); await p.until(`!${Q.said}?.textContent.includes("fourteenth")`, "and named no more", 5_000);
      assert.match((await seen()).said, /^the reed ring is quiet/); assert.equal((await seen()).line, N);
      await p.key("Escape", "Escape", 27);
      p.opts.landed.length = 4;
      // and a line that landed, said again on purpose, is a new say
      await open(); await say(D); await new Promise((r) => setTimeout(r, 400));
      assert.equal(new Set(keys(D)).size, 2); assert.equal(p.opts.landed.length, 5);
    } finally { await p.close(); }
  });

  test(`${vp.width}: the recent-speech feed names a household's human as the shared reader does — "Name, of House", pronouns on hover and tap, "· beside X" only where recorded — and leaves a resident's row as it was`, { skip: SKIP, timeout: 120_000 }, async () => {
    const p = await openPage(await ready(), base, { ...vp, actAs: "moss-tern" });
    try {
      await p.until(Q.cockpit, "the cockpit");
      await putTourAway(p);
      const lines = await p.until(`document.querySelectorAll(".pmc-fline.is-say").length >= 6`, "the feed's spoken lines", 20_000).then(() => true, () => false);
      const shown = await p.evalJs(`(() => { const s = document.querySelector(".wv .wv-activity"); return !!s && s.getClientRects().length > 0 && getComputedStyle(s).display !== "none" && getComputedStyle(s).visibility !== "hidden"; })()`);
      if (!lines) {
        // no feed list at all: only where the viewer gives the cockpit no rail to draw into (a phone, below 720px)
        assert.equal(vp.mobile, true, `the desktop feed drew no lines (rail ${shown ? "shown" : "absent or hidden"})`);
        assert.equal(shown, false, "a phone with a visible rail would have drawn the feed");
        await p.shot(`${vp.name}-feed-no-rail`);
        return;
      }
      const row = (said) => `[...document.querySelectorAll(".pmc-fline.is-say")].find((li) => li.querySelector(".said")?.textContent === ${JSON.stringify(said)})`;
      const read = (said) => p.evalJs(`(() => { const li = ${row(said)}; if (!li) return null; const who = li.querySelector(".who"); const b = li.querySelector(".pmc-beside");
        return { tag: who?.tagName, name: who?.textContent, title: who?.getAttribute("title"), pron: li.querySelector(".pmc-pronouns")?.textContent ?? null,
          beside: b ? [...b.childNodes].filter((n) => !n.classList?.contains("pmc-face-sm")).map((n) => n.textContent).join("").replace(/\\s+/g, " ").trim() : null,
          face: !!b?.querySelector(".pmc-face-sm") }; })()`);
      assert.deepEqual(await read("Not since the bell."), { tag: "BUTTON", name: "Rowan, of Tern Hollow", title: "they/them", pron: null, beside: "· beside moss-tern", face: true }, "the ruled line, with its recorded shoulder and its face (a letter: no picture)");
      assert.deepEqual(await read("This one was said before the shoulder was kept."), { tag: "BUTTON", name: "Rowan, of Tern Hollow", title: "they/them", pron: null, beside: null, face: false }, "no recorded shoulder: none drawn, never guessed");
      assert.deepEqual(await read("Lantern Row's human, with no town name set."), { tag: "SPAN", name: "the human of Lantern Row", title: null, pron: null, beside: null, face: false }, "the office's fallback name; no pronouns, so no button");
      assert.deepEqual(await read("A line the office could not present."), { tag: "SPAN", name: "human-of-reed-end", title: null, pron: null, beside: null, face: false }, "nothing served: the canonical handle, as before");
      assert.deepEqual(await read("A shoulder kept while the registry was unread."), { tag: "SPAN", name: "human-of-reed-end", title: null, pron: null, beside: "· beside reed-warbler", face: true }, "the registry unread, the shoulder recorded: the handle, and the recorded shoulder kept");
      assert.deepEqual(await read("Has anyone seen the heron move?"), { tag: "SPAN", name: "pica", title: null, pron: null, beside: null, face: false }, "a resident's row, as it always was");
      assert.equal(await p.evalJs(`document.querySelectorAll(".pmc-pronouns").length`), 0, "pronouns are on no line until asked for");
      if (!shown) {
        // the viewer hides its rail below 720px: the feed is in the page but not on screen, and nothing here makes a phone feed
        assert.equal(vp.mobile, true, "only a phone hides the rail");
        await p.shot(`${vp.name}-feed-rail-hidden`);
        return;
      }
      const btn = `${row("Not since the bell.")}.querySelector("button.who")`;
      await p.hover(btn, "Rowan's name");
      assert.equal(await p.evalJs(`${btn}.title`), "they/them", "a hover shows the title");
      await p.press(btn, "Rowan's name");
      await p.until(`${row("Not since the bell.")}.querySelector(".pmc-pronouns")`, "the pronouns said beside the name");
      assert.equal(await p.evalJs(`${row("Not since the bell.")}.querySelector(".pmc-pronouns").textContent`), "(they/them)");
      assert.equal(await p.evalJs(`${btn}.getAttribute("aria-expanded")`), "true");
      assert.equal(await p.evalJs(`${btn}.textContent`), "Rowan, of Tern Hollow", "never part of the name");
      assert.equal(await p.evalJs(`document.querySelectorAll(".pmc-pronouns").length`), 1, "on that line only, not every line");
      await p.shot(`${vp.name}-feed-pronouns-open`);
      await p.press(btn, "Rowan's name, again");
      assert.equal(await p.evalJs(`document.querySelectorAll(".pmc-pronouns").length`), 0, "a second tap closes them");
      if (!vp.mobile) {
        // the keyboard: a physical Tab reaches the name, and Enter opens the pronouns; the focus stays on the name through the redraw
        const second = `${row("This one was said before the shoulder was kept.")}.querySelector("button.who")`;
        await p.tabTo(second, "the second human line's name");
        await p.key("Enter", "Enter", 13);
        await p.until(`${row("This one was said before the shoulder was kept.")}.querySelector(".pmc-pronouns")`, "pronouns by the keyboard");
        assert.equal(await p.evalJs(`document.activeElement === ${second}`), true, "focus kept on the name");
      }
    } finally { await p.close(); }
  });
}

// ── the pronouns button's focus through the feed's ORDINARY redraws (the FIX round) ──
// The feed's list is rewritten whenever a line arrives or a face lands, not only on a tap. A reader who reached a human's name by Tab must find
// the focus on that same entry's new button afterwards, with its pronouns' open state and the feed's scroll kept. Desktop only: below 720px the
// viewer hides the rail the feed is drawn in. The list's rewrites are counted by a MutationObserver the test installs (observation only).
test("1440: a human's name reached by Tab keeps its focus through the feed's ordinary redraws — a new live line, then a late face — and Enter still opens its pronouns", { skip: SKIP, timeout: 120_000 }, async () => {
  const p = await openPage(await ready(), base, { width: 1440, height: 900, mobile: false, actAs: "moss-tern", holdFaces: true });
  try {
    const rowOf = (said) => `[...document.querySelectorAll(".pmc-fline.is-say")].find((li) => li.querySelector(".said")?.textContent === ${JSON.stringify(said)})`;
    const SAID = "This one was said before the shoulder was kept.";
    const name = `${rowOf(SAID)}?.querySelector("button.who")`;
    const feedGap = `(() => { const s = document.querySelector(".wv .wv-activity"); return s ? { top: Math.round(s.scrollTop), gap: Math.round(s.scrollHeight - s.scrollTop - s.clientHeight) } : null; })()`;
    await p.until(Q.cockpit, "the cockpit");
    await putTourAway(p);
    await p.until(`document.querySelectorAll(".pmc-fline.is-say").length >= 6`, "the feed's spoken lines", 20_000);
    await p.evalJs(`(() => { window.__feedRewrites = 0; const list = document.querySelector("[data-pmc-feed-list]");
      new MutationObserver((rs) => { if (rs.some((r) => r.type === "childList" && r.target === list)) window.__feedRewrites++; }).observe(list, { childList: true }); return true; })()`);
    // physical Tab, key by key, until the name has the focus
    await p.tabTo(name, "the human's name");
    await p.evalJs(`(window.__nameBefore = ${name}, true)`);
    const before = await p.evalJs(feedGap);

    // ① a new live line: the office's next conversations answer carries it, and the feed's poll brings it in
    p.opts.extra = [v(71007, "pica", "The heron has moved.", 7)];
    await p.until(`!!${rowOf("The heron has moved.")}`, "the new line in the feed", 20_000);
    assert.ok(await p.evalJs(`window.__feedRewrites >= 1`), "the feed's list was rewritten");
    assert.equal(await p.evalJs(`${name} !== window.__nameBefore`), true, "so the name's button is a new node");
    assert.equal(await p.evalJs(`document.activeElement === ${name}`), true, "and the focus is on the SAME entry's new button");
    const after = await p.evalJs(feedGap);
    if (before && after) {
      if (before.gap <= 24) assert.ok(after.gap <= 24, `a feed that was following still follows (${JSON.stringify({ before, after })})`);
      else assert.equal(after.top, before.top, "a feed scrolled up holds still");
    }

    // a physical Enter on the kept focus opens the pronouns on that line, in place
    await p.key("Enter", "Enter", 13);
    await p.until(`${rowOf(SAID)}?.querySelector(".pmc-pronouns")`, "the pronouns opened by Enter");
    assert.equal(await p.evalJs(`${rowOf(SAID)}.querySelector(".pmc-pronouns").textContent`), "(they/them)");
    assert.equal(await p.evalJs(`document.activeElement === ${name}`), true, "the focus stays on the name");

    // ② a late face: the held cards land with a picture, the cockpit repaints, and the feed is rewritten again
    const rewrites = await p.evalJs(`window.__feedRewrites`);
    assert.ok(p.opts.heldFaces.length > 0, "the faces' cards were asked and are being held");
    for (const go of p.opts.heldFaces.splice(0)) go();
    await p.until(`window.__feedRewrites > ${rewrites}`, "the feed's redraw for the late face", 15_000);
    assert.equal(await p.evalJs(`document.activeElement === ${name}`), true, "the focus survives the face's redraw too");
    assert.equal(await p.evalJs(`!!${rowOf(SAID)}.querySelector(".pmc-pronouns")`), true, "and the pronouns stay open");
    assert.equal(await p.evalJs(`${name}.getAttribute("aria-expanded")`), "true");
    assert.equal(await p.evalJs(`document.querySelectorAll(".pmc-pronouns").length`), 1, "on that line only");

    // ③ the same name is still usable: Enter closes them
    await p.key("Enter", "Enter", 13);
    await p.until(`!${rowOf(SAID)}?.querySelector(".pmc-pronouns")`, "the pronouns closed by Enter");
    assert.equal(await p.evalJs(`document.activeElement === ${name}`), true);
  } finally { await p.close(); }
});
