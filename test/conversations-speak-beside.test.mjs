// conversations-speak-beside.test.mjs — UI-9: the Conversations speaking box says and sends whose shoulder a human speaks from, Reply moves the one
// box under the line, and a human's line says whose shoulder it came from.
//
//   CHROME_BIN=<chrome> node --test test/conversations-speak-beside.test.mjs        (a browser test: run it through the heavy queue)
//
// THE BUG (postmark#4780, Kogane's report, confirmed 2026-11-18; Deva's Commons met it again 2026-12-10): the box offered "Speaking as: yourself (the
// human of the house)" and nothing else, and sent `{ human: true, text }` with no resident, so the office stood the human beside whichever housemate it
// picked. THE RULED SHAPE (CORE-122, Darko 2026-11-19 19:49, 19:51 and 22:05 EST), numbered as UI-9's description numbers it, is quoted by each test.
//
// HOW (conversations-pin.test.mjs's harness): the page's own markup, its two scripts and its stylesheet are READ OUT OF the .astro source and served in a
// minimal harness page; headless Chrome is driven over CDP, and every /api/* request is answered by an INVENTED office (invented households, residents,
// places and words; the live office is never read). UI9_PAGE (a file path) points a run at a COPY of the page, which is how a flip is made. A Chrome
// that cannot be found FAILS the file (a skipped render is not a passed one).

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, launch } from "./helpers/chrome.mjs";
import { libFile } from "./helpers/lib-serve.mjs";
import { SAY_WORDS } from "../src/lib/say-once.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PAGE_SRC = readFileSync(process.env.UI9_PAGE || join(ROOT, "town/pages/conversations/index.astro"), "utf8").replace(/\r\n/g, "\n");
const FX = JSON.parse(readFileSync(join(ROOT, "test/fixtures/circles.sample.json"), "utf8"));
const between = (s, a, b, from = 0) => { const i = s.indexOf(a, from); const j = s.indexOf(b, i + a.length); assert.ok(i > -1 && j > i, `the page still carries ${a}`); return s.slice(i + a.length, j); };
const MAIN = between(PAGE_SRC, '<main class="pm-wrap convo">', "</main>");
const INLINE = between(PAGE_SRC, "<script is:inline>", "</script>");
const MODULE = between(PAGE_SRC, "\n  <script>\n", "</script>", PAGE_SRC.indexOf("</script>", PAGE_SRC.indexOf("<script is:inline>")));
// POS-1666: with the shared stylesheet the page imports (conversation-host.css: the room drawing's own rules, a flat reply's marker among them), as
// test/conversations-circles.test.mjs's harness has worn it since CORE-177; without it a measured line is laid out as the page never draws it
const STYLE = readFileSync(join(ROOT, "src/styles/conversation-host.css"), "utf8") + "\n" + between(PAGE_SRC, "<style is:global>", "</style>");
// the build bakes residents' pronouns into the page (the frontmatter, from the resident roll): the harness bakes an invented one the same way
const PRONOUNS_BAKED = { "moss-tern": "she/her" };
const RULED_3 = "3. The speak box says \"Speaking beside Kogane, in the Swallets\", with the resident's face, and lets you switch among your residents. It defaults to the World page's Act As choice, otherwise to the office's disclosed pick, shown before sending. It always sends `with`.";
const HARNESS = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>harness</title></head><body class="pm convo">
<main class="pm-wrap convo">${MAIN.replace("={JSON.stringify(residentPronouns)}", `='${JSON.stringify(PRONOUNS_BAKED)}'`)}</main>
<script>window.__pmHumanNames = {};</script>
<script>${INLINE}</script>
<script type="module">${MODULE.replaceAll('from "@/lib/', 'from "/src/lib/')}</script>
</body></html>`;
const READER_FILE = [process.env.CORE82_WORLD_READER, join(ROOT, "node_modules/postmark-world/spectator/circle-reader.mjs")].filter(Boolean).find((p) => existsSync(p)) ?? null;

// the public residents list the page reads for faces and names (invented)
const RESIDENTS_META = { residents: { "moss-tern": { name: "Moss Tern", avatar: null, color: "#5a8f6a" }, "ink-wren": { name: "Ink Wren", avatar: null, color: "#8a5ac0" }, pica: { name: "Pica", avatar: null, color: "#2f5aa8" } } };
function serve() {
  const server = http.createServer((req, res) => {
    const path = decodeURIComponent((req.url || "/").split("?")[0]);
    const send = (code, type, body) => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(body); };
    if (path === "/world-engine/residents-meta.json") return send(200, "application/json", JSON.stringify(RESIDENTS_META));
    if (path === "/conversations/") return send(200, "text/html; charset=utf-8", HARNESS);
    // POS-1762 (P2): an invented page elsewhere on the site, to leave Conversations for by a real link and come back from by another (`back`: a
    // Conversations address, nothing else)
    if (path === "/elsewhere/") {
      const back = new URL(req.url, "http://x").searchParams.get("back") || "/conversations/";
      const href = back.startsWith("/conversations/") ? back.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`) : "/conversations/";
      return send(200, "text/html; charset=utf-8", `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>elsewhere</title></head>
<body style="margin:0;font:18px/1.5 sans-serif"><p style="margin:16px">An invented page elsewhere on the site.</p><a href="${href}" data-back style="display:block;margin:16px;padding:14px 18px;background:#333;color:#fff">Back to Conversations</a></body></html>`);
    }
    // POS-1762: a counterfactual's own src/lib modules (POS1762_LIB, a directory of copies by file name), served in the tree's place, as UI9_PAGE serves
    // a page; a module the directory does not hold is the tree's
    if (process.env.POS1762_LIB && /^\/src\/lib\/[\w.-]+\.mjs$/.test(path) && existsSync(join(process.env.POS1762_LIB, path.slice("/src/lib/".length)))) {
      return send(200, "text/javascript", readFileSync(join(process.env.POS1762_LIB, path.slice("/src/lib/".length))));
    }
    // the site's src/lib modules, nested ones included, and nothing outside src/lib (test/helpers/lib-serve.mjs)
    const lib = libFile(ROOT, path); if (lib) return send(200, "text/javascript", readFileSync(lib));
    if (path === "/world-engine/spectator/circle-reader.mjs" && READER_FILE) return send(200, "text/javascript", readFileSync(READER_FILE));
    send(404, "text/plain", "not found");
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

// ── the browser: the repo's shared CDP helper (test/helpers/chrome.mjs: findChrome, launch), whose close kills the child's process group and waits
// for it to be reaped before it lets go; this file awaits that close (POS-1762: its own copy of the client signalled the group and walked away) ──

async function openPage(b, base, { hash = "", office, actAs = null, width = 1000, height = 900, init = "" } = {}) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  // signed in, with the World page's Act As choice as the test sets it (or none)
  // POS-1762 (P2): the box's words are kept in the profile's localStorage, which every tab of this run shares, so a new tab starts with none kept;
  // within a tab they are kept across its navigations, as a reader's are
  await S("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented-token", obtained: Date.now(), expires_in: 3600 }));
    ${actAs ? `localStorage.setItem("pm.world.act_as", ${JSON.stringify(actAs)});` : `localStorage.removeItem("pm.world.act_as");`}
    if (!sessionStorage.getItem("pos1762.tab")) { for (const k of Object.keys(localStorage)) if (k.startsWith("pm.conversations.draft")) localStorage.removeItem(k); sessionStorage.setItem("pos1762.tab", "1"); }
    ${init}` });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*/api/*", requestStage: "Request" }] });
  const calls = [];
  const listener = (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    const u = new URL(request.url);
    const key = u.pathname.replace(/^\/api/, "") + u.search;
    calls.push({ method: request.method, path: key, body: request.postData ?? null });
    // POS-1622: an answer may be a promise, so a test can hold the office's answer while the page changes under it
    Promise.resolve(office(request.method, key, request.postData ?? null)).then((a) => {
      if (a === "fail") { S("Fetch.failRequest", { requestId, errorReason: "ConnectionRefused" }).catch(() => {}); return; }
      if (a === "hang") return;          // an office that never answers this request

      // `raw` is an answer that isn't the office's JSON (a gateway's page), sent as it is
      const type = a.raw !== undefined ? "text/html" : "application/json", text = a.raw !== undefined ? a.raw : JSON.stringify(a.body);
      S("Fetch.fulfillRequest", { requestId, responseCode: a.status, responseHeaders: [{ name: "content-type", value: type }, { name: "access-control-allow-origin", value: "*" }], body: Buffer.from(text).toString("base64") }).catch(() => {});
    });
  };
  b.listeners.push(listener);
  await S("Page.navigate", { url: `${base}/conversations/${hash}` });
  const evalJs = async (expression) => {
    const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const until = async (js, what, ms = 15_000) => {
    for (const t0 = Date.now(); Date.now() - t0 < ms;) { let ok = false; try { ok = await evalJs(js); } catch { /* not yet */ } if (ok) return; await new Promise((r) => setTimeout(r, 80)); }
    throw new Error(`timed out waiting for ${what}`);
  };
  let polls = 0;
  const poll = () => evalJs(`history.replaceState(null, "", "#poll-${++polls}"); window.dispatchEvent(new HashChangeEvent("hashchange")); true`);
  const styled = () => evalJs(`(() => { const s = document.createElement("style"); s.textContent = ${JSON.stringify(STYLE)}; document.head.appendChild(s); document.body.style.margin = "0"; return true; })()`);
  return { evalJs, until, calls, poll, styled, S, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await b.send("Target.closeTarget", { targetId }).catch(() => {}); } };
}

// ── the invented town: one household (Tern Hollow) with two residents; one room, three of whose lines are a human's ──

const ROOM = "t1-the-swallets";
const T0 = Date.parse("2026-12-10T18:00:00.000Z"), MIN = 60_000;
const line = (id, handle, said, k, over = {}) => ({ id, handle, standing: "resident", said, at: new Date(T0 + k * MIN).toISOString(), at_ms: T0 + k * MIN, circle: over.reply_to ? 61001 : id, ...over });
const LINES = () => [
  line(61001, "pica", "Has anyone seen the ferry this morning?", 1),
  // a human's line, with the office's presentation (POS-1132): the chosen name, pronouns for a hover, and the recorded shoulder
  line(61002, "human-of-tern-hollow", "It came in an hour ago.", 2, { reply_to: 61001, speaker: "Rowan, of Tern Hollow", town_name: "Rowan", pronouns: "they/them", house: "Tern Hollow", house_slug: "tern-hollow", beside: "moss-tern" }),
  // an older human line with NO recorded shoulder (point 6)
  line(61003, "human-of-tern-hollow", "Before the shoulder was kept.", 3, { reply_to: 61001, speaker: "Rowan, of Tern Hollow", house: "Tern Hollow", house_slug: "tern-hollow" }),
  // a resident's line carrying a stray `beside`: a resident never shows one
  line(61004, "moss-tern", "And it left again at noon.", 4, { reply_to: 61001, beside: "ink-wren" }),
  line(61005, "pica", "A second circle, opened here.", 5),
];
const thread = (lines = LINES()) => ({ id: ROOM, live: true, place: "the Swallets", at: { x: 812, y: -240 }, started: lines[0].at, latest: lines.at(-1).at, voice_count: lines.length,
  participants: [...new Set(lines.map((l) => l.handle))], voices: lines });
const conversations = (threads, pinned = []) => ({ now: 1, earshot_m: 60, settlement_since: "2026-12-10T06:00:00.000Z", live: threads, closed: [], pinned, earlier: { source: "memory", remaining: 0, before: null } });
// where the apex's bare read stands each resident (postmark-office GET /world/apex?handle=…&read_shape=v2: `you.at`, `you.here`); a resident absent
// from this table is one the office refuses to read
const PLACES = { "moss-tern": { at: { x: 812, y: -240 }, here: "the Swallets" }, "ink-wren": { at: { x: 1400, y: 5600 }, here: "aboard the Post Office" } };

function makeOffice(state) {
  state.said = []; state.keys = []; state.listens = []; state.places = [];
  return (method, path, body) => {
    if (path.startsWith("/world/conversations?closed=") || path === "/world/conversations") return { status: 200, body: conversations(state.live, state.pinned) };
    if (path === "/me" && state.signedOut) return { status: 401, body: { error: "bounce", code: 401, defect: "not signed in" } };
    let m;
    // POS-1762: `circleGate` and `meGate`, promises, hold the circle read (and so the one conversation's reader, which mounts on its answer) and /me
    // (and so the box's boot) until the test releases them, so a test chooses which arrives first
    const held = (gate, answer) => (gate ? gate.then(() => answer) : answer);
    if ((m = /^\/world\/conversations\?circle=(\d+)/.exec(path))) {
      const lines = state.live[0].voices.map((v) => ({ ...v, depth: v.reply_to ? 1 : 0 })).filter((v) => v.circle === Number(m[1]));
      return held(state.circleGate, { status: 200, body: { now: 1, find: { circle: Number(m[1]), history: "complete", source: "record", room: { id: ROOM, live: true, place: "the Swallets", at: { x: 812, y: -240 }, participants: ["pica"], voice_count: 5 },
        circle_read: { circle: Number(m[1]), path: [Number(m[1])], says: lines.length, people: 3, lines, next: null, complete: true, budget: { bytes: 8192, used: 1 } }, sparks: null } } });
    }
    // POS-1762: a room link's named read (`#t…` that matches no card), when the test holds that room (`rooms`, by the link's id); `roomGate` holds it
    if ((m = /^\/world\/conversations\?room=([^&]+)$/.exec(path)) && state.rooms && Object.hasOwn(state.rooms, decodeURIComponent(m[1]))) return held(state.roomGate, { status: 200, body: state.rooms[decodeURIComponent(m[1])] });
    if (path === "/me") return held(state.meGate, { status: 200, body: state.me ?? { handles: ["ink-wren", "moss-tern"], household: "tern-login", households: { "ink-wren": { slug: "tern-hollow" }, "moss-tern": { slug: "tern-hollow" } } } });
    if ((m = /^\/world\/apex\?handle=([^&]+)&read_shape=v2$/.exec(path)) && method === "GET") {
      const who = decodeURIComponent(m[1]);
      state.places.push(who);
      const you = (state.placeOf ?? ((h) => PLACES[h]))(who);
      if (you === "hang" || you === "fail") return you;
      return you ? { status: 200, body: { you: { handle: who, ...you, within: [], holding: [] } } } : { status: 422, body: { error: "bounce", code: 422, defect: `the world doesn't know where ${who} stands yet` } };
    }
    if (path === "/world/say" && method === "POST") {
      const b = JSON.parse(body);
      // a POST with no words is a LISTEN, and the office marks a listener present where they stand: the box must never send one
      if (!String(b.text ?? "").trim()) { state.listens.push(b); return { status: 200, body: { spoke: false, where: { place: "the Swallets", x: 812, y: -240 }, listeners: [], voices: [] } }; }
      // the say's retry key rides beside the say, on every one (say-once.mjs): kept apart here, so a test compares the say itself
      assert.ok(typeof b.nonce === "string" && b.nonce.trim(), "every say carries its retry key");
      const key = b.nonce; delete b.nonce; state.keys.push(key);
      // THE OFFICE'S RETRY KEY (postmark-office src/voices.mjs § THE RETRY KEY): a spent key answers with the first say's receipt and says nothing again
      if (state.spent?.has(key)) return { status: 200, body: { spoke: true, duplicate: true, nonce: key, spoken_at: "2026-12-21T22:44:32.696Z", where: { place: "the Swallets", x: 812, y: -240 }, listeners: ["pica", "ink-wren"],
        note: "this nonce was already spent, by a voice that landed at `spoken_at`. NOTHING WAS SAID A SECOND TIME — this is that voice's receipt, with the room as it stands now." } };
      state.said.push(b);
      // `lose`: the office takes the say, writes it, and its answer never gets back
      if (state.lose) { (state.spent ??= new Set()).add(key); return typeof state.lose === "function" ? state.lose() : state.lose; }
      if (state.refuseOther && b.reply_to != null) return { status: 422, body: { spoke: false, error: "bounce", code: 422, defect: "you just spoke", hint: "a voice every 15 seconds — try again in 9s" } };
      // POS-1622: the week-52 office's refusals of a reply (postmark-office src/circles.mjs § resolveReplyTo, § closedRoomRefusal), word for word;
      // `sayGate`, a promise, holds the answer until the test releases it
      const replyRefusal = state.refuseH2 && b.reply_to != null ? { status: 422, body: { spoke: false, error: "bounce", code: 422, defect: `say ${b.reply_to} is not in a conversation you can hear from where you stand`, hint: `a reply answers a say in an open conversation within earshot of you, and joins that conversation (call 21): walk back within earshot of it, or read it with say { circle: ${b.reply_to} }` } }
        : state.refuseClosed && b.reply_to != null ? { status: 422, body: { spoke: false, error: "bounce", code: 422, defect: `say ${b.reply_to} is in a conversation that has closed`, hint: `that conversation has closed, and a reply cannot reopen it. Say it fresh, with no reply_to, and it starts or joins a conversation where you are. The closed one is still there to read: say { circle: ${b.reply_to} }` } }
        // and two that are about the SAY, not the reply: an ordinary refusal, and a gateway's 502 that isn't the office's JSON
        : state.refuseSay ? { status: 422, body: { spoke: false, error: "bounce", code: 422, defect: "you just spoke", hint: "a voice every 15 seconds — try again in 9s" } }
        : state.gateway502 ? { status: 502, raw: "<html><body><h1>502 Bad Gateway</h1></body></html>" }
        : null;
      if (replyRefusal) return state.sayGate ? state.sayGate.then(() => replyRefusal) : replyRefusal;
      if (state.refuseRoom && b.reply_to != null) return { status: 422, body: { spoke: false, error: "bounce", code: 422, defect: `say ${b.reply_to} is not in the room you are speaking into`, hint: "a reply must come from the same room as the say it answers (call 21)" } };
      // POS-1762 (P2): a say that never reaches the office, and a sign-in the office no longer takes
      if (state.failSay) return "fail";
      if (state.say401) return { status: 401, body: { error: "bounce", code: 401, defect: "not signed in" } };
      const who = b.human ? b.with : b.handle;
      if (typeof state.onSaid === "function") state.onSaid(b, 61100 + state.said.length);   // a test that wants the said line to land in the room (POS-1726)
      // POS-1762 (P2): `okGate`, a promise, holds a say's success until the test releases it
      if (state.okGate) { const gate = state.okGate, n = 61100 + state.said.length, at = PLACES[who]; return gate.then(() => ({ status: 200, body: { spoke: true, where: { place: at?.here ?? "the Swallets", ...(at?.at ?? { x: 812, y: -240 }) }, listeners: ["pica"], said: { id: n } } })); }
      return { status: 200, body: { spoke: true, where: { place: PLACES[who]?.here ?? "the Swallets", ...(PLACES[who]?.at ?? { x: 812, y: -240 }) }, listeners: ["pica"], ...(b.human ? { standing_with: who } : {}), said: { id: 61100 + state.said.length, ...(b.reply_to ? { reply_to: b.reply_to } : {}) } } };
    }
    return { status: 404, body: { error: "bounce", code: 404 } };
  };
}

let browser = null, server = null;
async function boot() {
  if (!browser) { const chrome = findChrome(); assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN. (This fails rather than skips.)"); browser = await launch(chrome); }
  if (!server) { const s = await serve(); server = { s, base: `http://127.0.0.1:${s.address().port}` }; }
  return { b: browser, base: server.base };
}
after(async () => { await browser?.close(); if (server) { server.s.closeAllConnections?.(); await Promise.race([new Promise((ok) => server.s.close(ok)), new Promise((ok) => setTimeout(ok, 3000).unref())]); } });

const SAY = `(() => { const f = document.querySelector("[data-say-form]"); return !!f && !f.hidden; })()`;
const CARD = `document.querySelector('[data-thread="${ROOM}"]')`;
const ROW = (id) => `${CARD}.querySelector('.c-voice[data-say="${id}"]')`;
const BOX = `document.querySelector("section[data-say]")`;
const asHuman = (p) => p.evalJs(`(() => { const s = document.querySelector("[data-say-as]"); s.value = "__human__"; s.dispatchEvent(new Event("change")); return true; })()`);
const chooseBeside = (p, h) => p.evalJs(`(() => { const s = document.querySelector("[data-say-with]"); s.value = ${JSON.stringify(h)}; s.dispatchEvent(new Event("change")); return true; })()`);
const sendSay = (p, text) => p.evalJs(`(() => { const t = document.querySelector("[data-say-text]"); t.value = ${JSON.stringify(text)}; document.querySelector("[data-say-form]").requestSubmit(); return true; })()`);
const BESIDE = `(() => { const r = document.querySelector("[data-say-beside]"); const s = document.querySelector("[data-say-with]");
  return { shown: !r.hidden, value: s.value, name: s.selectedOptions[0]?.textContent ?? null, place: document.querySelector("[data-say-beside-place]").textContent,
    face: !!document.querySelector("[data-say-beside-face] .c-face"), send: !document.querySelector("[data-say-send]").disabled,
    words: r.querySelector("label").textContent + " " + (s.selectedOptions[0]?.textContent ?? "") + document.querySelector("[data-say-beside-place]").textContent }; })()`;
const OPEN = (p) => p.evalJs(`(() => { const f = ${CARD}.querySelector('button.c-fold[data-fold="s61001"]'); if (f && f.getAttribute("aria-expanded") !== "true") f.click(); return true; })()`);
// JETTO'S CALL WITHIN CORE-122: "opening the box writes no presence". A listen (a say with no words) is the one thing that would; none may be sent.
const NO_PRESENCE = (state, when) => assert.deepEqual(state.listens, [], `no listen was sent (${when}): a wordless say marks the human present where the resident stands`);

test("UI-9 point 3: the World page's Act As choice is the default, with its face and the place the apex reads; switching changes what is shown AND what is sent; `with` always rides", async () => {
  // RULED 3: "The speak box says 'Speaking beside Kogane, in the Swallets', with the resident's face, and lets you switch among your residents. It
  // defaults to the World page's Act As choice, otherwise to the office's disclosed pick, shown before sending. It always sends `with`."
  const { b, base } = await boot();
  const state = { live: [thread()] };
  const p = await openPage(b, base, { office: makeOffice(state), actAs: "ink-wren" });
  try {
    await p.until(SAY, "the speak box");
    assert.equal((await p.evalJs(BESIDE)).shown, false, "speaking as a resident, no shoulder row (a resident speaks from their own body)");
    assert.deepEqual(state.places, [], "and nothing was asked for it");
    await asHuman(p);
    await p.until(`${BESIDE}.value === "ink-wren" && ${BESIDE}.place === ", aboard the Post Office" && ${BESIDE}.send`, "Act As's resident, and where she stands");
    assert.deepEqual(state.places, ["ink-wren"], "the place is the apex's bare read of the chosen resident");
    await p.until(`${BESIDE}.face && ${BESIDE}.name === "Ink Wren"`, "her face and name (the faces the lines wear)");
    assert.equal((await p.evalJs(BESIDE)).words.toLowerCase(), "speaking beside ink wren, aboard the post office", RULED_3);
    assert.equal(state.said.length, 0, "shown BEFORE sending: nothing was said");
    await chooseBeside(p, "moss-tern");
    await p.until(`${BESIDE}.place === ", in the Swallets"`, "the switch");
    assert.equal((await p.evalJs(BESIDE)).words.toLowerCase(), "speaking beside moss tern, in the swallets", `the ruled words: "Speaking beside Kogane, in the Swallets"`);
    await sendSay(p, "hello from the Swallets");
    await p.until(`document.querySelector("[data-say-text]").value === ""`, "the say landed");
    // THE FALSIFIER: the say that shipped was { human: true, text } (postmark#4780)
    assert.deepEqual(state.said[0], { human: true, with: "moss-tern", text: "hello from the Swallets" }, "the say carries `with`, the resident the box showed");
    NO_PRESENCE(state, "open, switch, say");
  } finally { await p.close(); }
});

test("UI-9 point 3, Jetto's call (no presence-free disclosure of the office's pick): with no Act As choice the menu opens on 'choose a resident' and Speak waits; another household's resident in Act As is no choice", async () => {
  const { b, base } = await boot();
  for (const actAs of [null, "someone-else"]) {
    const state = { live: [thread()] };
    const p = await openPage(b, base, { office: makeOffice(state), actAs });
    try {
      await p.until(SAY, "the speak box");
      await asHuman(p);
      await p.until(`${BESIDE}.shown`, "the shoulder row");
      const s = await p.evalJs(BESIDE);
      assert.equal(s.value, "", `Act As ${actAs ?? "unset"}: nobody is pre-picked`);
      assert.equal(s.name, "choose a resident");
      assert.equal(s.send, false, "Speak waits for the human's choice");
      assert.deepEqual(state.places, [], "nothing asked");
      NO_PRESENCE(state, "opening the box");
      await chooseBeside(p, "moss-tern");
      await p.until(`${BESIDE}.send && ${BESIDE}.place === ", in the Swallets"`, "chosen");
      assert.equal(await p.evalJs(`!!document.querySelector("[data-say-with] option[data-pending]")`), false, "the 'choose' line is gone once chosen");
      await sendSay(p, "chosen by me");
      await p.until(`document.querySelector("[data-say-text]").value === ""`, "the say landed");
      assert.equal(state.said[0].with, "moss-tern");
      NO_PRESENCE(state, "choose and say");
    } finally { await p.close(); }
  }
});

test("UI-9 point 7: a resident the apex stands at {0,0} is said to stand at the Origin; a resident the office cannot read is said in the office's words", async () => {
  // RULED 7: "The office accepts an explicit `with` for the unplaced resident it would pick itself (speaking from the Origin). The box says '… at the Origin'."
  const { b, base } = await boot();
  const state = { live: [thread()], placeOf: (h) => (h === "ink-wren" ? { at: { x: 0, y: 0 }, here: "the Ferry Landing" } : null) };
  const p = await openPage(b, base, { office: makeOffice(state), actAs: "ink-wren" });
  try {
    await p.until(SAY, "the speak box");
    await asHuman(p);
    await p.until(`${BESIDE}.place === ", at the Origin"`, "the Origin");
    await chooseBeside(p, "moss-tern");
    await p.until(`${BESIDE}.place.includes("the world doesn't know where moss-tern stands yet")`, "the office's refusal, in its words");
    NO_PRESENCE(state, "reading places");
  } finally { await p.close(); }
});

test("UI-9 points 1, 2, 4 and 6 on the page's own room lines: the chosen name, pronouns on hover or tap (never on the line), and '· beside' with the resident's face only where the record kept one", async () => {
  // RULED 1: "A human's line reads 'DARKO, of Starforge' …"; 2: "Pronouns (the human's and residents') show on the name's hover or tap and on the pill, not
  // on every line."; 4: "A human's line shows '· beside Kogane' with that resident's small face."; 6: "A human line with no recorded shoulder shows no
  // 'beside' part, never guessed." (These are the lines this page draws itself; lines inside the World's mounted reader are WLD-219's.)
  const { b, base } = await boot();
  const state = { live: [thread()] };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(`!!${CARD} && !!${CARD}.querySelector(".c-voice")`, "the room");
    await OPEN(p);
    await p.until(`!!${ROW(61002)} && !!${ROW(61002)}.querySelector(".c-beside .c-face")`, "the human's line");
    const row = (id) => p.evalJs(`(() => { const r = ${ROW(id)}; const who = r.querySelector(".c-voice-who"); const name = who.querySelector(":scope > .c-who"); const b = who.querySelector(".c-beside");
      return { name: name.textContent, title: name.getAttribute("title"), pro: name.getAttribute("data-pronouns"), tab: name.getAttribute("tabindex"),
        beside: b ? { lead: b.firstChild.textContent, face: !!b.querySelector(":scope > .c-face"), href: b.querySelector("a.c-who")?.getAttribute("href") ?? null, handle: b.getAttribute("data-beside") } : null,
        line: r.querySelector(".c-said").textContent + " " + who.textContent }; })()`);
    const h = await row(61002);
    assert.equal(h.name, "Rowan, of Tern Hollow", "point 1: the chosen name, of the house");
    assert.deepEqual(h.beside, { lead: "· beside ", face: true, href: "/residents/moss-tern/", handle: "moss-tern" }, "point 4: '· beside' the recorded resident, with her small face and her name");
    assert.equal(h.title, "they/them", "point 2: the human's pronouns on the name's hover");
    assert.equal(h.pro, "they/them");
    assert.equal(h.tab, "0", "and a tap (or a key) reaches the plain name, which then shows them");
    assert.equal(h.line.includes("they/them"), false, "point 2: never written on the line");
    assert.equal((await row(61003)).beside, null, "point 6: no recorded shoulder, no 'beside' part");
    const res = await row(61004);
    assert.equal(res.beside, null, "a resident's line never says 'beside', whatever a stray field says");
    assert.equal(res.pro, "she/her", "point 2: a resident's pronouns, from the build's roll, on her name the same way");
    assert.match(res.title ?? "", /she\/her/);
    assert.equal(res.line.includes("she/her"), false, "and never on the line");
    await p.styled();
    const tip = await p.evalJs(`(() => { const n = ${ROW(61002)}.querySelector(".c-voice-who > .c-who"); n.focus(); return getComputedStyle(n, "::after").content; })()`);
    assert.equal(tip, '"they/them"', "a focused (tapped) name shows its pronouns");
    const blur = await p.evalJs(`(() => { const n = ${ROW(61002)}.querySelector(".c-voice-who > .c-who"); n.blur(); return getComputedStyle(n, "::after").content; })()`);
    assert.equal(blur, "none", "and not otherwise");
  } finally { await p.close(); }
});

test("UI-9 point 5: Reply moves the ONE box under the pressed line, carrying the draft and the shoulder; a poll's redraw keeps it there with the caret; the reply sends `reply_to` with `with`; the box goes home after", async () => {
  // RULED 5: "Reply on any say opens the one speak box under that line, naming who you reply to, and sends `reply_to` with `with`. It's one box that
  // moves, carrying the draft and the resident choice."
  const { b, base } = await boot();
  const state = { live: [thread()] };
  const p = await openPage(b, base, { office: makeOffice(state), actAs: "moss-tern", width: 390, height: 844 });
  try {
    await p.until(SAY, "the speak box");
    await p.styled();
    await asHuman(p);
    await p.until(`${BESIDE}.value === "moss-tern" && ${BESIDE}.send`, "the shoulder");
    await p.evalJs(`(() => { document.querySelector("[data-say-text]").value = "a draft begun at the top"; return true; })()`);
    assert.equal(await p.evalJs(`document.querySelectorAll("section[data-say]").length`), 1, "one speaking box on the page");
    await OPEN(p);
    await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the lines");
    await p.evalJs(`${ROW(61004)}.querySelector("[data-reply]").click(); true`);
    await p.until(`${BOX}.closest(".c-voice")?.dataset.say === "61004"`, "the box under the pressed line");
    assert.equal(await p.evalJs(`document.querySelectorAll("section[data-say]").length`), 1, "still ONE box: it moved, it was not copied");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "a draft begun at the top", "the draft came with it");
    assert.equal((await p.evalJs(BESIDE)).value, "moss-tern", "and the resident choice");
    assert.match(await p.evalJs(`document.querySelector("[data-say-reply-text]").textContent`), /^replying to (Moss Tern|moss-tern): And it left again at noon\.$/, "naming who you reply to");
    assert.equal(await p.evalJs(`document.activeElement === document.querySelector("[data-say-text]")`), true, "the caret is in the box");
    // the room's talk moves: the pane is redrawn, and the box stays under the same say, with the caret where the reader left it
    await p.evalJs(`(() => { const t = document.querySelector("[data-say-text]"); t.focus(); t.setSelectionRange(2, 7); return true; })()`);
    state.live = [thread([...LINES(), line(61006, "pica", "Someone new speaks while you type.", 6, { reply_to: 61001 })])];
    await p.poll();
    await p.until(`!!${ROW(61006)}`, "the new line drawn");
    assert.equal(await p.evalJs(`${BOX}.closest(".c-voice")?.dataset.say`), "61004", "the box is still under the pressed line after the redraw");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "a draft begun at the top");
    assert.equal(await p.evalJs(`document.activeElement === document.querySelector("[data-say-text]")`), true, "the caret stayed in the box");
    assert.equal(await p.evalJs(`(() => { const t = document.querySelector("[data-say-text]"); return t.selectionStart + "-" + t.selectionEnd; })()`), "2-7", "and so did the selection");
    await sendSay(p, "it did, I saw it go");
    await p.until(`document.querySelector("[data-say-text]").value === ""`, "the reply landed");
    assert.deepEqual(state.said[0], { human: true, with: "moss-tern", text: "it did, I saw it go", reply_to: 61004 }, "reply_to WITH with");
    await p.until(`${BOX}.parentElement.matches("main")`, "the box home");
    assert.equal(await p.evalJs(`!!document.querySelector("[data-say-dock]")`), false, "nothing left behind under the line");
    // Clear sends it home too
    await p.evalJs(`${ROW(61002)}.querySelector("[data-reply]").click(); true`);
    await p.until(`${BOX}.closest(".c-voice")?.dataset.say === "61002"`, "under another line");
    await p.evalJs(`document.querySelector("[data-say-reply-clear]").click(); true`);
    await p.until(`${BOX}.parentElement.matches("main")`, "Clear sends the box home");
    NO_PRESENCE(state, "Reply, redraw, reply, Clear");
  } finally { await p.close(); }
});

test("UI-9 point 8, Jetto's call: the office's refusal of a reply outside the room is said as 'Moss Tern isn't in this room.', the reply stays chosen; nothing is asked before the say", async () => {
  // RULED 8: "Reply works in any conversation your chosen resident can be heard in, and elsewhere says why ('Kogane isn't in this room')."
  const { b, base } = await boot();
  const state = { live: [thread()], refuseRoom: true };
  const p = await openPage(b, base, { office: makeOffice(state), actAs: "moss-tern" });
  try {
    await p.until(SAY, "the speak box");
    await asHuman(p);
    await p.until(`${BESIDE}.send`, "the shoulder");
    await OPEN(p);
    await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the lines");
    await p.evalJs(`${ROW(61004)}.querySelector("[data-reply]").click(); true`);
    assert.equal(state.said.length + state.listens.length, 0, "pressing Reply asks the office nothing");
    await sendSay(p, "can you hear me");
    await p.until(`!document.querySelector("[data-say-bounce]").hidden`, "the refusal");
    assert.match(await p.evalJs(`document.querySelector("[data-say-bounce] b").textContent`), /^(Moss Tern|moss-tern) isn't in this room\.$/, "the box's words, naming the resident spoken from");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-bounce]").textContent.includes("is not in the room you are speaking into")`), false, "in place of the raw refusal");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`), false, "the reply is still chosen (nothing was said)");
    assert.equal(state.said[0].reply_to, 61004);
    NO_PRESENCE(state, "Reply and a refused say");
  } finally { await p.close(); }
});

test("the review's F2 and F3: an empty Speak sends nothing at all (no say, no listen); a reply refused for another reason keeps the office's own words, never 'isn't in this room'", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()], refuseOther: true };
  const p = await openPage(b, base, { office: makeOffice(state), actAs: "moss-tern" });
  try {
    await p.until(SAY, "the speak box");
    await asHuman(p);
    await p.until(`${BESIDE}.send`, "the shoulder");
    const posts = () => p.calls.filter((c) => c.method === "POST").length;
    await sendSay(p, "   ");
    await p.until(`!document.querySelector("[data-say-bounce]").hidden`, "the empty refusal");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-bounce] b").textContent`), "nothing to say yet");
    assert.equal(posts(), 0, "an empty Speak makes no request at all: a wordless say would be a listen, which marks the human present");
    NO_PRESENCE(state, "an empty Speak");
    await OPEN(p);
    await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the lines");
    await p.evalJs(`${ROW(61004)}.querySelector("[data-reply]").click(); true`);
    await sendSay(p, "a reply the office refuses for another reason");
    await p.until(`document.querySelector("[data-say-bounce] b").textContent === "you just spoke"`, "the office's own words");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-bounce]").textContent.includes("isn't in this room")`), false, "only the not-in-room refusal is worded that way");
  } finally { await p.close(); }
});

test("UI-9 point 3, Facet's fix round: the 'where' is never silently blank — a place read still out says it is finding where, one that fails or answers nothing says it couldn't be read", async () => {
  const { b, base } = await boot();
  for (const [how, words] of [["hang", " — finding where…"], ["fail", " — where couldn't be read just now"], ["empty", " — where couldn't be read just now"]]) {
    const state = { live: [thread()], placeOf: (h) => (h === "moss-tern" ? (how === "empty" ? {} : how) : PLACES[h]) };
    const p = await openPage(b, base, { office: makeOffice(state), actAs: "ink-wren" });
    try {
      await p.until(SAY, "the speak box");
      await asHuman(p);
      await p.until(`${BESIDE}.place === ", aboard the Post Office"`, "a place that answers");
      await chooseBeside(p, "moss-tern");
      await p.until(`${BESIDE}.place === ${JSON.stringify(words)}`, `the ${how} words`);
      if (how === "hang") { await new Promise((r) => setTimeout(r, 600)); assert.equal((await p.evalJs(BESIDE)).place, words, "still saying it, never blank"); }
      NO_PRESENCE(state, `a ${how} place read`);
    } finally { await p.close(); }
  }
});

test("UI-9 point 2, Facet's fix round: a TOUCH tap on a resident's name shows her pronouns in place and does not leave the conversation; a second tap follows the link to her profile", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()] };
  // a phone's width, and a window tall enough that every line is on screen without scrolling: a touch is only ever aimed at a point in the viewport
  // (this harness's page did not scroll the window to the name, and a touch at a point below the viewport landed on whatever was there after a redraw)
  const p = await openPage(b, base, { office: makeOffice(state), width: 390, height: 2400 });
  try {
    await p.until(`!!${CARD} && !!${CARD}.querySelector(".c-voice")`, "the room");
    await p.styled();
    await OPEN(p);
    const NAME = `${ROW(61004)}.querySelector(".c-voice-who > a.c-who")`;
    await p.until(`!!${NAME} && ${NAME}.getAttribute("data-pronouns") === "she/her"`, "her name, with pronouns");
    await p.until(`${NAME}.getBoundingClientRect().bottom < innerHeight`, "her name inside the viewport");
    await p.S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    const tap = async () => {
      // an INSTANT scroll (a smooth one is still moving when the point is measured, and the touch lands on another name)
      const at = await p.evalJs(`(() => { const n = ${NAME}; n.scrollIntoView({ block: "center", behavior: "instant" }); const r = n.getBoundingClientRect(); return { x: Math.round(r.left + 4), y: Math.round(r.top + r.height / 2) }; })()`);
      assert.equal(await p.evalJs(`(() => { const e = document.elementFromPoint(${at.x}, ${at.y}); return !!e && e.closest(".c-who") === ${NAME}; })()`), true, "control: the point is on her name");
      await p.S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
      await p.S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await new Promise((r) => setTimeout(r, 400));
    };
    await tap();
    assert.equal(await p.evalJs(`location.pathname`), "/conversations/", "the first tap does not leave the conversation");
    assert.equal(await p.evalJs(`${NAME}.hasAttribute("data-pronouns-open")`), true, "the name is open");
    assert.equal(await p.evalJs(`getComputedStyle(${NAME}, "::after").content`), '"she/her · tap again: profile"', "her pronouns show in place, saying a second tap opens her profile");
    assert.equal(await p.evalJs(`${NAME}.getAttribute("href")`), "/residents/moss-tern/", "the profile link is kept");
    // the review's F4: a tap elsewhere closes it, and so does a redraw; then a tap on the name shows the pronouns again rather than leaving
    const tapAt = async (pt) => { await p.S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt] }); await p.S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await new Promise((r) => setTimeout(r, 300)); };
    // a tap on plain text elsewhere (the page's heading, scrolled into view first: a touch outside the viewport lands on whatever is there)
    await tapAt(await p.evalJs(`(() => { const h = document.querySelector(".c-head h1"); h.scrollIntoView({ block: "center", behavior: "instant" }); const r = h.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`));
    assert.equal(await p.evalJs(`location.pathname + location.hash`), "/conversations/", "control: that tap stayed on the page and opened nothing");
    assert.equal(await p.evalJs(`${NAME}.hasAttribute("data-pronouns-open")`), false, "a tap elsewhere closes it");
    await tap();
    assert.equal(await p.evalJs(`location.pathname`), "/conversations/", "so the next tap on the name shows the pronouns again, and does not leave");
    assert.equal(await p.evalJs(`${NAME}.hasAttribute("data-pronouns-open")`), true);
    await tap();
    await p.until(`location.pathname === "/residents/moss-tern/"`, "the second tap follows the link to her profile");
  } finally { await p.close(); }
  // and a redraw closes an open name (its names are drawn afresh). No tap is aimed after the redraw: on this harness a touch measured on a just-redrawn
  // pane landed on the line below (a click record showed it on pica's name), so the close is read from the page itself.
  const q = await openPage(b, base, { office: makeOffice(state), width: 390, height: 2400 });
  try {
    await q.until(`!!${CARD} && !!${CARD}.querySelector(".c-voice")`, "the room");
    await q.styled();
    await OPEN(q);
    const NAME = `${ROW(61004)}.querySelector(".c-voice-who > a.c-who")`;
    await q.until(`!!${NAME} && ${NAME}.getAttribute("data-pronouns") === "she/her" && ${NAME}.getBoundingClientRect().bottom < innerHeight`, "her name, in view");
    await q.S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    const at = await q.evalJs(`(() => { const r = ${NAME}.getBoundingClientRect(); return { x: Math.round(r.left + 4), y: Math.round(r.top + r.height / 2) }; })()`);
    await q.S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
    await q.S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await q.until(`${NAME}.hasAttribute("data-pronouns-open")`, "open");
    state.live = [thread([...LINES(), line(61007, "pica", "A redraw comes.", 7, { reply_to: 61001 })])];
    await q.poll();
    await q.until(`!!${ROW(61007)}`, "the redraw");
    assert.equal(await q.evalJs(`document.querySelectorAll("[data-pronouns-open]").length`), 0, "a redraw closes it");
    assert.equal(await q.evalJs(`location.pathname`), "/conversations/");
  } finally { await q.close(); }
});

test("UI-9 point 2, the review's note: a MOUSE click on a resident's name follows her link at once, as before (only a touch tap opens the pronouns first)", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()] };
  const p = await openPage(b, base, { office: makeOffice(state), width: 1000, height: 900 });
  try {
    await p.until(`!!${CARD} && !!${CARD}.querySelector(".c-voice")`, "the room");
    await p.styled();
    await OPEN(p);
    const NAME = `${ROW(61004)}.querySelector(".c-voice-who > a.c-who")`;
    await p.until(`!!${NAME} && ${NAME}.getAttribute("data-pronouns") === "she/her"`, "her name, with pronouns");
    const at = await p.evalJs(`(() => { const n = ${NAME}; n.scrollIntoView({ block: "center", behavior: "instant" }); const r = n.getBoundingClientRect(); return { x: Math.round(r.left + 4), y: Math.round(r.top + r.height / 2) }; })()`);
    await p.S("Input.dispatchMouseEvent", { type: "mousePressed", x: at.x, y: at.y, button: "left", clickCount: 1 });
    await p.S("Input.dispatchMouseEvent", { type: "mouseReleased", x: at.x, y: at.y, button: "left", clickCount: 1 });
    await p.until(`location.pathname === "/residents/moss-tern/"`, "a mouse click goes straight to her profile");
  } finally { await p.close(); }
});

test(`UI-9 point 5, CORE-117's single view (${READER_FILE ? "the pinned World reader" : "NO reader: the pinned World predates it"}): Reply in the one conversation moves the same box under that line, and leaving the view takes it home`, async () => {
  if (!READER_FILE) return;
  const { b, base } = await boot();
  const state = { live: [thread()] };
  const p = await openPage(b, base, { office: makeOffice(state), hash: "#circle-61001" });
  try {
    await p.until(SAY, "the speak box");
    await p.until(`!!document.querySelector("[data-selected-card] li.cr-say[data-say='61001'] [data-reply]")`, "the reader's lines, with Reply");
    await p.evalJs(`(() => { document.querySelector("[data-say-text]").value = "a draft in the one view"; return true; })()`);
    await p.evalJs(`document.querySelector("[data-selected-card] li.cr-say[data-say='61001'] [data-reply]").click(); true`);
    await p.until(`${BOX}.closest("li.cr-say")?.dataset.say === "61001"`, "the box under the reader's line");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "a draft in the one view");
    await p.evalJs(`location.hash = ""; true`);
    await p.until(`${BOX}.parentElement.matches("main")`, "home with the lists");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "a draft in the one view", "the draft survived");
    NO_PRESENCE(state, "the one view");
  } finally { await p.close(); }
});

// ── POS-1595: the chosen Speaking as survives a reload ───────────────────────────────────────────────────────────────────────────────
// WHY (CrimsonLace, week 52 H5, 14 December): "During the pin persistence test, pressing F5 caused Speaking as to revert from Crimson Lace to
// Elijah automatically." The page rebuilt the menu from /me on every boot, resident first, and put no choice back. These reload the real page
// (Page.reload in the same tab: its sessionStorage and localStorage stay, as F5's do). POS1595_SHOTS=<dir> also writes the decisive frames.

const AS = `document.querySelector("[data-say-as]").value`;
// a new tab starts with nothing kept: its sessionStorage, and the pin, which lives in the profile's localStorage that every tab of this run shares
const FRESH = `if (!sessionStorage.getItem("pos1595.fresh")) { sessionStorage.clear(); localStorage.removeItem("pm.conversations.pinned"); sessionStorage.setItem("pos1595.fresh", "1"); }`;
const chooseVoice = (p, v) => p.evalJs(`(() => { const s = document.querySelector("[data-say-as]"); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event("change")); return true; })()`);
async function reload(p) {
  await p.evalJs(`window.__pos1595BeforeReload = true`);
  await p.S("Page.reload", {});
  await p.until(`!window.__pos1595BeforeReload && ${SAY} && document.querySelector("[data-say-as]").options.length > 0`, "the speak box after the reload");
}
async function shot(p, name) {
  const dir = process.env.POS1595_SHOTS;
  if (!dir) return;
  await p.styled();
  await p.evalJs(`(() => { document.querySelector("section[data-say]").scrollIntoView({ block: "center", behavior: "instant" }); return true; })()`);
  const { data } = await p.S("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(dir, `${name}.png`), Buffer.from(data, "base64"));
}

for (const [width, height] of [[1440, 900], [390, 844]]) test(`POS-1595 at ${width}: a chosen voice survives a reload: the human, and a resident who is not first; with no choice the menu still opens on the first`, async () => {
  const { b, base } = await boot();
  {
    const state = { live: [thread()] };
    const p = await openPage(b, base, { office: makeOffice(state), actAs: "moss-tern", width, height, init: FRESH });
    try {
      await p.until(SAY, "the speak box");
      assert.equal(await p.evalJs(AS), "ink-wren", "no choice kept: the first voice, as before");
      await chooseVoice(p, "__human__");
      await p.until(`${BESIDE}.value === "moss-tern" && ${BESIDE}.send`, "the shoulder");
      // H5's own walk: the pin is held across the same reload
      await p.evalJs(`${CARD}.querySelector("[data-pin]").click(); true`);
      await p.until(`${CARD}.querySelector("[data-pin]")?.getAttribute("aria-pressed") === "true"`, "pinned");
      await reload(p);
      await p.until(`${CARD}?.querySelector("[data-pin]")?.getAttribute("aria-pressed") === "true"`, "the pin survives the reload too");
      // the frame waits for the box to settle either way: the resident first (the bug), or the human with the shoulder read
      await p.until(`${AS} !== "__human__" || ${BESIDE}.place === ", in the Swallets"`, "the box settled after the reload");
      await shot(p, `pos1595-reload-chose-human-${width}`);
      assert.equal(await p.evalJs(AS), "__human__", "THE FALSIFIER (H5): the human chosen before F5 is still Speaking as after it, not the resident");
      await p.until(`${BESIDE}.shown && ${BESIDE}.value === "moss-tern" && ${BESIDE}.send`, "the shoulder after the reload");
      await chooseVoice(p, "moss-tern");
      await reload(p);
      assert.equal(await p.evalJs(AS), "moss-tern", "a resident who is not first in the menu is still the voice after a reload");
      assert.equal((await p.evalJs(BESIDE)).shown, false, "speaking as a resident, no shoulder row");
      NO_PRESENCE(state, "choose, reload");
      assert.equal(state.said.length, 0, "nothing was said");
    } finally { await p.close(); }
  }
});

test("POS-1595: Reply and Clear keep the chosen voice and the draft within the page, and a reload keeps the voice", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()] };
  const p = await openPage(b, base, { office: makeOffice(state), actAs: "moss-tern", init: FRESH });
  try {
    await p.until(SAY, "the speak box");
    await chooseVoice(p, "__human__");
    await p.evalJs(`(() => { document.querySelector("[data-say-text]").value = "a draft that travels"; return true; })()`);
    await OPEN(p);
    await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the lines");
    await p.evalJs(`${ROW(61004)}.querySelector("[data-reply]").click(); true`);
    await p.until(`${BOX}.closest(".c-voice")?.dataset.say === "61004"`, "the box under the pressed line");
    assert.equal(await p.evalJs(AS), "__human__", "Reply keeps the voice");
    await p.evalJs(`document.querySelector("[data-say-reply-clear]").click(); true`);
    await p.until(`${BOX}.parentElement.matches("main")`, "Clear sends the box home");
    assert.equal(await p.evalJs(AS), "__human__", "Clear keeps the voice");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "a draft that travels", "and the draft");
    assert.equal(await p.evalJs(`document.querySelectorAll("section[data-say]").length`), 1, "one box");
    await reload(p);
    assert.equal(await p.evalJs(AS), "__human__", "the voice survives the reload");
    NO_PRESENCE(state, "Reply, Clear, reload");
  } finally { await p.close(); }
});

test("POS-1595: another login, a resident who has left, an unreadable value or a browser that keeps nothing restores no voice, and the first voice stands", async () => {
  const { b, base } = await boot();
  const OTHER = { handles: ["ink-wren", "moss-tern"], household: "another-login", households: {} };
  const LEFT = { handles: ["ink-wren"], household: "tern-login", households: { "ink-wren": { slug: "tern-hollow" } } };
  for (const [what, choose, then] of [["another login", "__human__", (s) => { s.me = OTHER; }], ["a resident who has left", "moss-tern", (s) => { s.me = LEFT; }]]) {
    const state = { live: [thread()] };
    const p = await openPage(b, base, { office: makeOffice(state), init: FRESH });
    try {
      await p.until(SAY, "the speak box");
      await chooseVoice(p, choose);
      then(state);
      await reload(p);
      assert.equal(await p.evalJs(AS), "ink-wren", `${what}: the kept voice is not restored; the first voice stands`);
    } finally { await p.close(); }
  }
  {
    const state = { live: [thread()] };
    const p = await openPage(b, base, { office: makeOffice(state), init: `${FRESH} if (!sessionStorage.getItem("pos1595.bad")) { sessionStorage.setItem("pos1595.bad", "1"); sessionStorage.setItem("pm.conversations.voice", "{not json"); }` });
    try {
      await p.until(SAY, "the speak box");
      assert.equal(await p.evalJs(AS), "ink-wren", "an unreadable kept value: the first voice");
    } finally { await p.close(); }
  }
  {
    // a browser that keeps nothing: every sessionStorage read and write throws
    const state = { live: [thread()] };
    const p = await openPage(b, base, { office: makeOffice(state), actAs: "moss-tern", init: `Object.defineProperty(window, "sessionStorage", { configurable: true, get() { throw new Error("storage is off"); } });` });
    try {
      await p.until(SAY, "the speak box");
      assert.equal(await p.evalJs(AS), "ink-wren", "storage off: the first voice");
      await chooseVoice(p, "__human__");
      await p.until(`${BESIDE}.value === "moss-tern" && ${BESIDE}.send`, "the human can still choose and speak beside");
      await reload(p);
      assert.equal(await p.evalJs(AS), "ink-wren", "storage off: nothing kept, so the reload opens on the first voice as before");
    } finally { await p.close(); }
  }
});

// ── POS-1726, A Usable Conversations Page: the prototype's first pass, run in the same harness (the page's <main> and its scripts; the dev-only
//    "Prototype switches" bar sits outside <main>, so here every fork is at its default: notices folded, a resident's place only once the office says) ──

const WHO = `document.querySelector("[data-say-who]").textContent`;
const GATES = `(() => { const v = (s) => { const n = document.querySelector(s); return !!n && !n.hidden; }; return { out: v("[data-say-signedout]"), visitor: v("[data-say-visitor]"), form: v("[data-say-form]") }; })()`;

test("POS-1726: the four sign-in states still render (signed out, nobody at home, one resident, two), each with the room, and the box's one sentence where there is a box", async () => {
  const { b, base } = await boot();
  const cases = [
    { as: "out", state: { signedOut: true }, init: `localStorage.removeItem("pm.oauth.token");`, gates: { out: true, visitor: false, form: false } },
    { as: "visitor", state: { me: { household: "nobody-login", visitor: true, handles: [] } }, gates: { out: false, visitor: true, form: false } },
    { as: "one", state: { me: { handles: ["moss-tern"], household: "tern-login", households: { "moss-tern": { slug: "tern-hollow" } } } }, gates: { out: false, visitor: false, form: true }, who: /^You are speaking as (Moss Tern|moss-tern)\. The office says where (Moss Tern|moss-tern) stands when your line is heard\.$/ },
    { as: "many", state: {}, gates: { out: false, visitor: false, form: true }, who: /^You are speaking as (Ink Wren|ink-wren)\. / },
  ];
  for (const c of cases) {
    const state = { live: [thread()], ...c.state };
    const p = await openPage(b, base, { office: makeOffice(state), init: c.init ?? "" });
    try {
      await p.until(`!!${CARD}?.querySelector(".c-voice")`, `${c.as}: the room and its lines`);
      await p.until(`(() => { const g = ${GATES}; return g.out || g.visitor || g.form; })()`, `${c.as}: the box's state`);
      assert.deepEqual(await p.evalJs(GATES), c.gates, `${c.as}: exactly its gate`);
      if (c.who) {
        await p.until(`${c.who}.test(${WHO})`, `${c.as}: the sentence`);
        assert.match(await p.evalJs(WHO), c.who);
        assert.deepEqual(state.places, [], `${c.as}: speaking as a resident, no place is asked for (Fork B's default)`);
      }
      assert.equal(await p.evalJs(`document.querySelectorAll("[data-proto-bar], [data-proto-key]").length`), 0, `${c.as}: no prototype switch in the page's own markup`);
    } finally { await p.close(); }
  }
});

test("POS-1726 rows 3 and 4: speaking as yourself with nobody chosen, Speak can't be pressed and says why; choosing a resident opens it, and the sentence says beside whom and where", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()] };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(SAY, "the speak box");
    await asHuman(p);
    await p.until(`document.querySelector("[data-say-send]").disabled && !document.querySelector("[data-say-why]").hidden`, "a Speak that can't be pressed, with its reason");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-why]").textContent`), "Choose which of your residents you stand beside, above; then Speak opens.");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-send]").getAttribute("aria-describedby")`), "c-say-why", "the reason is Speak's description");
    assert.match(await p.evalJs(WHO), /^You are speaking as yourself\. Choose which of your residents you stand beside\.$/);
    await chooseBeside(p, "moss-tern");
    await p.until(`!document.querySelector("[data-say-send]").disabled && document.querySelector("[data-say-why]").hidden`, "Speak opens, and the reason goes");
    await p.until(`/beside (Moss Tern|moss-tern), in the Swallets\\.$/.test(${WHO})`, "the sentence with the apex's place");
    assert.deepEqual(state.places, ["moss-tern"], "the one read the box has always made for a shoulder, and no other");
  } finally { await p.close(); }
});

test("POS-1726 row 5: a refused say says 'Not said.' and keeps the draft in the box; a say that lands says 'Said.', empties the box, and marks your own line in the room", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()], refuseRoom: true };
  state.onSaid = (body, id) => { state.live = [thread([...LINES(), line(id, body.handle, body.text, 6)])]; };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(SAY, "the speak box");
    await OPEN(p);
    await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the lines");
    await p.evalJs(`${ROW(61004)}.querySelector("[data-reply]").click(); true`);
    await p.until(`!document.querySelector("[data-say-reply]").hidden`, "the reply target");
    assert.match(await p.evalJs(`document.querySelector("[data-say-reply-clear]").textContent`), /^Stop replying$/, "the way out says what it does");
    const draft = "words the office refuses, kept";
    await sendSay(p, draft);
    await p.until(`!document.querySelector("[data-say-bounce]").hidden`, "the refusal");
    const bounce = await p.evalJs(`document.querySelector("[data-say-bounce]").textContent`);
    assert.match(bounce, /^Not said\. /, "a refusal opens with its verdict");
    assert.match(bounce, /Your words are still in the box\.$/);
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), draft, "the refused draft is still in the box, word for word");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-heard]").hidden`), true, "and no success is shown");
    // let it go, and say something that lands
    await p.evalJs(`document.querySelector("[data-say-reply-clear]").click(); true`);
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), draft, "letting the reply go keeps the draft too");
    state.refuseRoom = false;
    await sendSay(p, "a line that lands");
    await p.until(`!document.querySelector("[data-say-heard]").hidden`, "the success");
    assert.match(await p.evalJs(`document.querySelector("[data-say-heard]").textContent`), /^Said\. Heard aboard the Post Office — /, "a success opens with its verdict");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "", "a say that landed empties the box");
    await p.until(`!!${ROW(61102)}?.classList.contains("is-mine")`, "your own line, marked in the room");
    assert.equal(await p.evalJs(`document.querySelectorAll(".c-voice.is-mine").length`), 1, "only your line is marked");
    assert.equal(await p.evalJs(`!!document.querySelector("[data-say-heard] .c-say-find")`), true, "and the success offers to show it");
  } finally { await p.close(); }
});

// ── A SAY WHOSE ANSWER GOT LOST (say-once.mjs) ───────────────────────────────────────────────────────────────────────────────────────────
const LOST = [
  ["the connection drops", () => "fail", null],
  ["a gateway gives up (504, a page)", () => ({ status: 504, raw: "<html><body><h1>504 Gateway Time-out</h1></body></html>" }), null],
  ["a 200 that can't be read", () => ({ status: 200, raw: "<html>half an answ" }), null],
  ...[null, [], {}].map((body) => [`a 200 that says nothing (${JSON.stringify(body)})`, () => ({ status: 200, raw: JSON.stringify(body) }), null]),
  ["the office trips after writing it (500)", () => ({ status: 500, body: { error: "bounce", code: 500, defect: "the world door tripped", hint: "it is in the log" } }), "the world door tripped"],
];
const NOTE = `document.querySelector("[data-say-bounce]").textContent`;
test("a say whose answer is lost is never called unsaid; Speak pressed again on the same words says it once, and says so", async () => {
  const { b, base } = await boot();
  for (const [what, lose, office] of LOST) {
    const state = { live: [thread()], lose };
    const p = await openPage(b, base, { office: makeOffice(state), actAs: "moss-tern" });
    try {
      await p.until(SAY, "the speak box");
      await asHuman(p);
      await p.until(`${BESIDE}.send`, "the shoulder");
      await OPEN(p);
      await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the lines");
      await p.evalJs(`${ROW(61004)}.querySelector("[data-reply]").click(); true`);
      await p.until(`!document.querySelector("[data-say-reply]").hidden`, "the reply target");
      await sendSay(p, "light them");
      await p.until(`!document.querySelector("[data-say-bounce]").hidden`, `${what}: a word about it`);
      const note = await p.evalJs(NOTE);
      assert.ok(note.startsWith(SAY_WORDS.unsureVerdict), `${what}: ${note}`);
      assert.doesNotMatch(note, /Not said|[Nn]othing was said|the office said no/, `${what}: it is on the record, and the page doesn't deny it`);
      assert.ok(note.includes(SAY_WORDS.again) && note.includes("Your words are still in the box."), `${what}: what to do now`);
      if (office) assert.ok(note.includes(office), "the office's own words, when it had any");
      assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "light them", `${what}: the draft is kept`);
      assert.equal(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`), false, `${what}: and so is the line it answers`);
      assert.equal(await p.evalJs(`document.querySelector("[data-say-heard]").hidden`), true, "no success is claimed");
      // THE SECOND PRESS, exactly what the note says to do
      await p.evalJs(`document.querySelector("[data-say-form]").requestSubmit(); true`);
      await p.until(`!document.querySelector("[data-say-heard]").hidden`, `${what}: the second press is answered`);
      assert.equal(state.keys.length, 2, "two presses");
      assert.equal(state.keys[0], state.keys[1], `${what}: one key`);
      assert.deepEqual(state.said, [{ human: true, with: "moss-tern", text: "light them", reply_to: 61004 }], `${what}: said ONCE`);
      const heard = await p.evalJs(`document.querySelector("[data-say-heard]").textContent`);
      assert.equal(heard, "Said. " + SAY_WORDS.before, "plain words, not the office's note about nonces, and not today's listeners as if they had heard it");
      assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "", "and the box is empty");
      assert.equal(await p.evalJs(`document.querySelector("[data-say-bounce]").hidden`), true);
    } finally { await p.close(); }
  }
});

test("the keyboard keeps its place on Speak when a say is lost or refused, so the next press is right there", async () => {
  const { b, base } = await boot();
  for (const [what, set, note] of [["lost", { lose: "fail" }, SAY_WORDS.unsureVerdict], ["a page", { lose: { status: 504, raw: "<html></html>" } }, SAY_WORDS.unsureVerdict], ["refused", { refuseSay: true }, "Not said."]]) {
    const state = { live: [thread()], ...set };
    const p = await openPage(b, base, { office: makeOffice(state) });
    try {
      await p.until(SAY, "the speak box");
      await p.evalJs(`(() => { document.querySelector("[data-say-text]").value = "light them"; const s = document.querySelector("[data-say-send]"); s.focus(); s.click(); return true; })()`);
      await p.until(`!document.querySelector("[data-say-bounce]").hidden`, `${what}: the answer`);
      assert.ok((await p.evalJs(NOTE)).startsWith(note), what);
      assert.equal(await p.evalJs(`document.activeElement === document.querySelector("[data-say-send]")`), true, `${what}: still on Speak`);
    } finally { await p.close(); }
  }
});

test("a lost say's key is that say's alone: changed words are a new say, and the same words said again after a landing are too", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()], lose: "fail" };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(SAY, "the speak box");
    await sendSay(p, "first words");
    await p.until(`!document.querySelector("[data-say-bounce]").hidden`, "unsure");
    state.lose = null;
    await sendSay(p, "other words");
    await p.until(`!document.querySelector("[data-say-heard]").hidden`, "the changed say lands");
    assert.notEqual(state.keys[0], state.keys[1], "another key");
    assert.deepEqual(state.said.map((x) => x.text), ["first words", "other words"], "and the office is never told it was the first one");
    await sendSay(p, "other words");
    await p.until(`document.querySelector("[data-say-text]").value === "" && !document.querySelector("[data-say-heard]").hidden`, "said again on purpose");
    assert.equal(state.said.length, 3, "a line you mean to say twice, you can");
    assert.equal(new Set(state.keys).size, 3);
  } finally { await p.close(); }
});

test("a lost say sent again and turned away (at the sign-in, or by the office's own refusal) is still 'not sure', with the reason; followed, it is said once", async () => {
  const { b, base } = await boot();
  for (const [how, words] of [["say401", "not signed in"], ["refuseSay", "you just spoke"]]) {
    const state = { live: [thread()], lose: "fail" };
    const p = await openPage(b, base, { office: makeOffice(state) });
    try {
      await p.until(SAY, "the speak box");
      await sendSay(p, "light them");
      await p.until(`!document.querySelector("[data-say-bounce]").hidden`, "unsure");
      // the office turns this try away before it looks for the key, so its answer says nothing of the first try
      const spent = state.spent; state.lose = null; state.spent = new Set(); state[how] = true;
      await p.evalJs(`document.querySelector("[data-say-form]").requestSubmit(); true`);
      await p.until(`(() => { const n = document.querySelector("[data-say-bounce]"); return !n.hidden && n.textContent.includes(${JSON.stringify(words)}); })()`, `${how}: the reason for this try`);
      assert.ok((await p.evalJs(NOTE)).startsWith(SAY_WORDS.unsureVerdict), `${how}: and the line is still not known to be unsaid`);
      assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "light them", `${how}: the words are kept`);
      state.spent = spent; state[how] = false; state.said.length = 1;
      await p.evalJs(`document.querySelector("[data-say-form]").requestSubmit(); true`);
      await p.until(`!document.querySelector("[data-say-heard]").hidden`, `${how}: the receipt`);
      assert.equal(await p.evalJs(`document.querySelector("[data-say-heard]").textContent`), "Said. " + SAY_WORDS.before);
      assert.equal(state.said.length, 1, `${how}: said once`);
      assert.equal(new Set(state.keys).size, 1, `${how}: one key for every try`);
    } finally { await p.close(); }
  }
});

test("a lost say that never reached the office is simply said by the second press; a real refusal is still 'Not said.'", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()], lose: "fail" };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(SAY, "the speak box");
    await sendSay(p, "never arrived");
    await p.until(`!document.querySelector("[data-say-bounce]").hidden`, "unsure");
    state.lose = null; state.spent = new Set(); state.said = [];        // the office never saw it
    await p.evalJs(`document.querySelector("[data-say-form]").requestSubmit(); true`);
    await p.until(`!document.querySelector("[data-say-heard]").hidden`, "said now");
    assert.deepEqual(state.said.map((x) => x.text), ["never arrived"]);
    assert.match(await p.evalJs(`document.querySelector("[data-say-heard]").textContent`), /^Said\. Heard/, "an ordinary success");
    state.refuseSay = true;
    await sendSay(p, "too soon");
    await p.until(`!document.querySelector("[data-say-bounce]").hidden`, "the refusal");
    assert.match(await p.evalJs(NOTE), /^Not said\. you just spoke/, "control: the office's own refusal is a refusal");
  } finally { await p.close(); }
});

test("POS-1726, Darko: 'Open Room and Open … open in a new tab': on the main page 'Open room' opens the room's tab, and a line's Open opens that room's tab on its circle", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()] };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(`!!${CARD}?.querySelector("[data-room-page]") && !!${CARD}.querySelector("a[data-circle-open]")`, "the links on the card");
    const L = await p.evalJs(`(() => { const a = ${CARD}.querySelector("[data-room-page]"); return { tag: a.tagName, href: a.getAttribute("href"), target: a.target, rel: a.rel, name: a.getAttribute("aria-label"), icon: a.querySelector("svg[data-icon]")?.getAttribute("data-icon") ?? null, next: a.nextElementSibling && a.nextElementSibling.matches("[data-pin]") }; })()`);
    assert.deepEqual(L, { tag: "A", href: `/conversations/?room=${encodeURIComponent(ROOM)}&full=1`, target: "_blank", rel: "noopener", name: "Open room, in a new tab", icon: "newtab", next: true }, "the room's tab, in a new tab (its name says so), right before Pin");
    const opens = await p.evalJs(`[...${CARD}.querySelectorAll("a[data-circle-open]")].map((a) => [a.getAttribute("href"), a.target])`);
    assert.ok(opens.length >= 2);
    assert.deepEqual(opens, opens.map(([h]) => [h, "_blank"]), "every Open opens a new tab");
    assert.ok(opens.every(([h]) => h.startsWith(`/conversations/?room=${encodeURIComponent(ROOM)}&full=1#circle-`)), "the room's tab, on that circle");
  } finally { await p.close(); }
});

// A ROOM'S FULL-PAGE TAB (POS-1726, Darko: "make it use the same code, just scoped to the room"): the mode the page's <head> script sets (outside the <main>
// this harness serves) is set when the parser makes <html>; the address is the tab's own
const FULL_ROOM_ANSWER = () => ({ now: 1, find: { room: { id: ROOM, live: true, place: "the Swallets", at: { x: 812, y: -240 }, participants: ["pica", "human-of-tern-hollow", "moss-tern"], voice_count: 5, started: "2026-12-10T18:01:00.000Z", latest: "2026-12-10T18:05:00.000Z" }, history: "complete", source: "record",
  circles: { room: { says: 5, people: 3, top_circles: 2 }, yours: null, lines: [], folded: [], elsewhere: [], more_circles: [], counts: { lines: 0, folded_branches: 0, folded_says: 0, elsewhere: 0 }, budget: { bytes: 8192, used: 1 } } } });
const OTHER = () => ({ ...thread(), id: "t2-the-quay", place: "the Quay" });
async function openTab(b, base, state, where = "") {
  const office = makeOffice(state);
  const withRoom = (method, path, body) => (path.startsWith("/world/conversations?room=") ? { status: 200, body: FULL_ROOM_ANSWER() } : office(method, path, body));
  const mode = `document.documentElement.classList.add("c-full");`;
  return openPage(b, base, { office: withRoom, hash: `?room=${encodeURIComponent(ROOM)}&full=1${where}`,
    init: `if (document.documentElement) { ${mode} } else { const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); ${mode} } }); mo.observe(document, { childList: true }); }` });
}
const TAB_ROWS = `${CARD}?.querySelectorAll(".c-voices .c-voice").length`;
const ROOM_READS = (p) => p.calls.map((c) => c.path).filter((x) => /[?&](room|circle)=/.test(x));

test("POS-1726 · ICONS (Darko: \"can we use icons for Open Room, Pin, and Open?\"): each control an icon, its words its name and the head of its title; Pin outline, then filled and pressed; a new tab's shape only where one opens; a finger's size on a phone", async () => {
  const { b, base } = await boot();
  const ICONS = `(() => { const c = ${CARD}, q = (s) => c.querySelector(s), box = (n) => { const r = n.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; };
    const one = (n) => n && { name: n.getAttribute("aria-label"), icon: n.querySelector("svg[data-icon]")?.getAttribute("data-icon") ?? null, words: n.textContent, title: n.title.split(":")[0], size: box(n), hidden: n.querySelector("svg")?.getAttribute("aria-hidden") ?? null };
    return { room: one(q("[data-room-page]")), pin: { ...one(q("[data-pin]")), pressed: q("[data-pin]").getAttribute("aria-pressed") }, open: one(q("a[data-circle-open]")) }; })()`;
  // the site's layout says the page is as wide as the device (its viewport meta); this harness serves the page without its layout, so a phone is told here
  const DEVICE_WIDE = `document.addEventListener("DOMContentLoaded", () => { const m = document.createElement("meta"); m.name = "viewport"; m.content = "width=device-width, initial-scale=1"; document.head.appendChild(m); });`;
  for (const [width, least] of [[1000, null], [390, 44]]) {
    const p = await openPage(b, base, { office: makeOffice({ live: [thread()] }), width, init: DEVICE_WIDE });
    try {
      await p.until(`!!${CARD}?.querySelector("[data-room-page]") && !!${CARD}.querySelector("a[data-circle-open]")`, "the card's controls");
      await p.styled();
      assert.equal(await p.evalJs(`innerWidth`), width, "control: the page is as wide as the device");
      const I = await p.evalJs(ICONS);
      // (review F5 on site 677: a link that opens a new tab says so in its name, not only in its title)
      assert.deepEqual([I.room.name, I.room.icon, I.room.words, I.room.title, I.room.hidden], ["Open room, in a new tab", "newtab", "", "Open room", "true"], `at ${width}: Open room`);
      assert.deepEqual([I.pin.name, I.pin.icon, I.pin.words, I.pin.title, I.pin.pressed], ["Pin", "pin", "", "Pin", "false"], `at ${width}: Pin, in outline`);
      assert.deepEqual([/^Open .+'s conversation on its own, in a new tab$/.test(I.open.name), I.open.icon, I.open.words, I.open.title], [true, "newtab", "", "Open"], `at ${width}: a line's Open, a new tab's shape (it opens one)`);
      // before the icons (measured in this harness at 1000px): Open room 136x32, Pin 60x32, a line's Open 37x26. Pin keeps its size and Open room takes it
      // (its words were the width); a line's Open is no smaller; on a phone, at least 44px each way
      for (const [what, [w, h], [dw, dh]] of [["Open room", I.room.size, [60, 32]], ["Pin", I.pin.size, [60, 32]], ["a line's Open", I.open.size, [37, 26]]]) {
        assert.ok(w >= dw && h >= dh, `at ${width}: ${what} is ${w}x${h}, under ${dw}x${dh}`);
        if (least) assert.ok(w >= least && h >= least, `at ${width}: ${what} is ${w}x${h}, under ${least}px`);
      }
      await p.evalJs(`${CARD}.querySelector("[data-pin]").click(); true`);
      await p.until(`${CARD}?.querySelector("[data-pin]")?.getAttribute("aria-pressed") === "true"`, "pinned");
      const P = await p.evalJs(ICONS);
      assert.deepEqual([P.pin.name, P.pin.icon, P.pin.title], ["Pin", "pinned", "Unpin"], `at ${width}: pinned, the pin filled; the name stays and the title says what a press does now`);
      // and pressed again, back to the outline (the pin is kept in this browser, so the next width starts unpinned)
      await p.evalJs(`${CARD}.querySelector("[data-pin]").click(); true`);
      await p.until(`${CARD}?.querySelector("[data-pin]")?.getAttribute("aria-pressed") === "false"`, "unpinned");
      assert.equal(await p.evalJs(`${CARD}.querySelector("[data-pin] svg[data-icon]").getAttribute("data-icon")`), "pin", `at ${width}: unpinned, the outline again`);
    } finally { await p.close(); }
  }
  // inside a room's tab a line's Open opens its circle in that tab, so it does not wear a new tab's shape
  const t = await openTab(b, base, { live: [thread()] });
  try {
    await t.until(`!!${CARD}?.querySelector("a[data-circle-open]")`, "the tab's lines");
    const o = await t.evalJs(`(() => { const a = ${CARD}.querySelector("a[data-circle-open]"); return [a.querySelector("svg[data-icon]")?.getAttribute("data-icon"), a.target, /^Open .+'s conversation on its own$/.test(a.getAttribute("aria-label"))]; })()`);
    assert.deepEqual(o, ["open", "", true], "in the tab: the open-here shape, no new tab, and a name that does not say one");
  } finally { await t.close(); }
});

// review F5 on site 677: the two ways back in a room's tab were 18px tall; a finger's target is at least 24px, and 44px on a phone as the page's other controls
test("POS-1726 · A ROOM'S TAB, ITS WAYS BACK are a finger's target: at least 24px tall at a desk, 44px on a phone", async () => {
  const { b, base } = await boot();
  const mode = `document.documentElement.classList.add("c-full");`;
  const device = `document.addEventListener("DOMContentLoaded", () => { const m = document.createElement("meta"); m.name = "viewport"; m.content = "width=device-width, initial-scale=1"; document.head.appendChild(m); });`;
  for (const [width, least] of [[1000, 24], [390, 44]]) {
    const office = makeOffice({ live: [thread()] });
    const withRoom = (method, path, body) => (path.startsWith("/world/conversations?room=") ? { status: 200, body: FULL_ROOM_ANSWER() } : office(method, path, body));
    const p = await openPage(b, base, { office: withRoom, hash: `?room=${encodeURIComponent(ROOM)}&full=1#circle-61001`, width,
      init: `${device} if (document.documentElement) { ${mode} } else { const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); ${mode} } }); mo.observe(document, { childList: true }); }` });
    try {
      await p.until(`document.querySelectorAll("[data-full-nav] a").length === 2`, "both ways back (the tab is on one circle)");
      await p.styled();
      await p.until(`innerWidth === ${width}`, "control: the page as wide as the device");
      await new Promise((ok) => setTimeout(ok, 150));
      const sizes = await p.evalJs(`[...document.querySelectorAll("[data-full-nav] a")].map((a) => [a.textContent, Math.round(a.getBoundingClientRect().height)])`);
      for (const [words, h] of sizes) assert.ok(h >= least, `at ${width}: "${words}" is ${h}px tall, under ${least}`);
    } finally { await p.close(); }
  }
});

test("POS-1726 · A ROOM'S TAB ON A ROOM THE LIST HOLDS: the page itself, scoped to that room: its card alone, the bar and the box, updated from the poll, and no ?room= read", async () => {
  const { b, base } = await boot();
  const state = { live: [OTHER(), thread()] };
  const p = await openTab(b, base, state);
  try {
    await p.until(`${TAB_ROWS} === 5`, "the room's card, from the list read");
    await p.styled();
    assert.equal(await p.evalJs(`document.querySelectorAll(".c-thread").length`), 1, "only that room: the other room in the same answer is not drawn");
    assert.equal(await p.evalJs(`!!document.querySelector('[data-thread="t2-the-quay"]')`), false);
    assert.equal(await p.evalJs(`document.querySelector("[data-full-nav] a").textContent`), "← All conversations", "one way back");
    assert.deepEqual(await p.evalJs(`["[data-view-toggle]", "[data-pause]", "section[data-say]"].map((s) => getComputedStyle(document.querySelector(s)).display !== "none")`), [true, true, true], "the page's own bar (Show circles, Pause) and box");
    assert.deepEqual(await p.evalJs(`[".c-hold", "[data-room-page]", ".c-perma"].map((s) => getComputedStyle(${CARD}.querySelector(s)).display)`), ["none", "none", "none"], "Pin, Open room and the card's own link stand aside");
    // a new line arrives with the page's own poll, into the same card
    await p.evalJs(`${CARD}.__same = 1; true`);
    state.live = [OTHER(), thread([...LINES(), line(61006, "pica", "A sixth line, said while the tab was open.", 6)])];
    // (the page's own 7 s poll: in a room's tab an address event is the filter moving, not a poll)
    await p.until(`${TAB_ROWS} === 6`, "the new line, from the poll", 20_000);
    assert.equal(await p.evalJs(`${CARD}.__same`), 1, "the same card, updated in place");
    assert.deepEqual(ROOM_READS(p), [], "no ?room= read: the list holds the room");
  } finally { await p.close(); }
});

test("POS-1726 · A ROOM'S TAB ON ONE CIRCLE: that room's lines of that circle in the same card; 'The whole room' goes back in the tab; nothing more is read", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()] };
  const p = await openTab(b, base, state, "#circle-61001");
  try {
    await p.until(`${TAB_ROWS} === 4`, "the circle's four lines (the opener and its three replies), not the other circle's");
    assert.match(await p.evalJs(`${CARD}.querySelector(".c-meta").textContent`), /^4 statements3 speakers/, "the card's figures, of what it shows");
    const open = `${CARD}.querySelector('a[data-circle-open="61001"]')`;
    assert.deepEqual(await p.evalJs(`[${open}.getAttribute("target"), ${open}.getAttribute("href")]`), [null, `/conversations/?room=${encodeURIComponent(ROOM)}&full=1#circle-61001`], "inside the tab, Open stays in the tab");
    const before = p.calls.length;
    await p.evalJs(`document.querySelector("[data-full-up]").click(); true`);
    await p.until(`location.hash === "" && ${TAB_ROWS} === 5`, "the whole room, in this tab");
    await p.evalJs(`${CARD}.querySelector('a[data-circle-open="61005"]').click(); true`);
    await p.until(`location.hash === "#circle-61005" && ${TAB_ROWS} === 1`, "another circle, in this tab");
    assert.deepEqual(p.calls.slice(before).map((c) => c.path), [], "moving between the room and its circles asks nothing: the page holds the lines");
    assert.deepEqual(ROOM_READS(p), []);
  } finally { await p.close(); }
});

test("POS-1726 · A ROOM'S TAB ON A ROOM THE LIST DOES NOT HOLD (cold): the ONE ?room= read, through the one-conversation view, said to be as it was, and never again", async () => {
  const { b, base } = await boot();
  const state = { live: [OTHER()] };
  const p = await openTab(b, base, state);
  try {
    await p.until(`!!document.querySelector("[data-selected-note]") && /Shown as it was/.test(document.querySelector("[data-selected-note]").textContent)`, "the room, shown as it was");
    await p.until(`!!document.querySelector("[data-full-meta]")`, "its figures, from the one read's header");
    assert.match(await p.evalJs(`document.querySelector("[data-full-meta]").textContent`), /^5 statements3 speakers/);
    // two more of the page's own polls answer (its 7 s timer: in a room's tab an address event is the filter moving, not a poll)
    const lists = () => p.calls.filter((c) => c.path.startsWith("/world/conversations?closed=")).length;
    const n = lists();
    for (const t0 = Date.now(); lists() < n + 2 && Date.now() - t0 < 25_000;) await new Promise((r) => setTimeout(r, 100));
    assert.ok(lists() >= n + 2, "control: two more polls answered");
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(ROOM_READS(p), [`/world/conversations?room=${encodeURIComponent(ROOM)}`], "exactly one ?room= read, however many polls answer");
  } finally { await p.close(); }
});

test("POS-1726 · A ROOM'S TAB, EARLIER MESSAGES: the line and its one button above the room's lines; a press makes ONE read of the served cursor, its lines go in front and the page holds the reader's place", async () => {
  const { b, base } = await boot();
  const first = LINES()[0].at_ms;
  const early = Array.from({ length: 4 }, (_, k) => ({ handle: "pica", standing: "resident", said: `An invented earlier line, ${k + 1} of 4.`, at: new Date(first - (4 - k) * MIN).toISOString(), at_ms: first - (4 - k) * MIN, id: 60001 + k, circle: 60001 + k }));
  const long = () => ({ ...thread(), voice_count: 9, voices_earlier: { remaining: 4, before_ms: first, before: LINES()[0].at, note: "pass voices_before" } });
  const state = { live: [long()] };
  const office = makeOffice(state);
  const voiceReads = [];
  const withVoices = (method, path, body) => {
    if (/[?&]room_voices=1/.test(path)) { voiceReads.push(path); return { status: 200, body: { now: 1, find: { room: { id: ROOM }, source: "record", voices: early, voices_page: { source: "record", total: 9, served: 4, complete: true, earlier: { remaining: 0, before_ms: null } } } } }; }
    return office(method, path, body);
  };
  const mode = `document.documentElement.classList.add("c-full");`;
  const p = await openPage(b, base, { office: withVoices, hash: `?room=${encodeURIComponent(ROOM)}&full=1`, height: 600,
    init: `if (document.documentElement) { ${mode} } else { const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); ${mode} } }); mo.observe(document, { childList: true }); }` });
  try {
    await p.until(`${TAB_ROWS} === 5 && !!${CARD}.querySelector("[data-room-earlier-more]")`, "the room's lines and the button above them");
    await p.styled();
    assert.equal(await p.evalJs(`${CARD}.querySelector("[data-room-earlier-more]").textContent`), "Show 4 earlier messages");
    assert.equal(await p.evalJs(`!!(${CARD}.querySelector("[data-room-earlier]").compareDocumentPosition(${CARD}.querySelector(".c-voices")) & Node.DOCUMENT_POSITION_FOLLOWING)`), true, "above the lines");
    assert.deepEqual(voiceReads, [], "nothing read on first paint");
    const at = `(Math.round(${CARD}.querySelector('.c-voice[data-say="61001"]').getBoundingClientRect().top) || 0)`;
    const before = await p.evalJs(at);
    await p.evalJs(`${CARD}.querySelector("[data-room-earlier-more]").click(); true`);
    await p.until(`${TAB_ROWS} === 9`, "the four earlier lines, in front");
    assert.deepEqual(voiceReads, [`/world/conversations?room=${encodeURIComponent(ROOM)}&room_voices=1&voices_before=${first}`], "ONE read, of exactly the cursor served");
    assert.equal(await p.evalJs(at), before, "the page holds the reader's place: the line they saw has not moved on the screen");
    assert.equal(await p.evalJs(`${CARD}.querySelector("[data-room-earlier-words]").textContent`), "This is the start of this room.");
    assert.equal(await p.evalJs(`!!${CARD}.querySelector("[data-room-earlier-more]")`), false);
  } finally { await p.close(); }
});

test("POS-1726 · A ROOM'S TAB OPENS AT ITS NEWEST LINE (Darko: \"and start every scroll at the bottom\"), the earlier-messages line above, reached by scrolling up", async () => {
  const { b, base } = await boot();
  const many = Array.from({ length: 30 }, (_, k) => line(62001 + k, k % 2 ? "pica" : "moss-tern", `An invented line, ${k + 1} of 30, long enough to take a little room on the screen.`, 10 + k));
  const state = { live: [thread([...LINES(), ...many])] };
  const office = makeOffice(state);
  const mode = `document.documentElement.classList.add("c-full");`;
  const styledEarly = `(() => { const put = () => { if (!document.head || document.getElementById("early-style")) return !!document.head; const s = document.createElement("style"); s.id = "early-style"; s.textContent = ${JSON.stringify(STYLE)}; document.head.appendChild(s); return true; }; if (!put()) { const mo = new MutationObserver(() => { if (put()) mo.disconnect(); }); mo.observe(document, { childList: true, subtree: true }); } })();`;
  const p = await openPage(b, base, { office, hash: `?room=${encodeURIComponent(ROOM)}&full=1`, height: 700,
    init: `${styledEarly} if (document.documentElement) { ${mode} } else { const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); ${mode} } }); mo.observe(document, { childList: true }); }` });
  try {
    await p.until(`${TAB_ROWS} === 35`, "the room's lines");
    await p.until(`(() => { const r = [...${CARD}.querySelectorAll(".c-voice")].pop().getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.bottom > 0; })()`, "the newest line in view");
    assert.ok(await p.evalJs(`window.scrollY`) > 200, "the tab was taken down to it, not left at the top");
    assert.equal(await p.evalJs(`${CARD}.querySelector('.c-voice[data-say="61001"]').getBoundingClientRect().bottom < 0`), true, "the first lines are above, reached by scrolling up");
  } finally { await p.close(); }
});

// Review F2 on site 677: in a room's tab the page scrolls; a scroll DOWN within reach of the top is not toward it and reads nothing. Until 28 December 2026
// a scroll UP there then read once; since POS-1976 (Darko: "we should also just use a button to load older stuff on the popped out page") it reads nothing
// either, and the button is the only way: one press, one read
test("POS-1976 · A ROOM'S TAB, EARLIER MESSAGES FROM THE BUTTON ONLY: the reader's scroll down near the top reads nothing, nor does their scroll up; one press reads once", async () => {
  const { b, base } = await boot();
  const many = Array.from({ length: 30 }, (_, k) => line(62001 + k, k % 2 ? "pica" : "moss-tern", `An invented line, ${k + 1} of 30, long enough to take a little room on the screen.`, 10 + k));
  const first = LINES()[0].at_ms;
  const early = Array.from({ length: 4 }, (_, k) => ({ handle: "pica", standing: "resident", said: `An invented earlier line, ${k + 1} of 4.`, at: new Date(first - (4 - k) * MIN).toISOString(), at_ms: first - (4 - k) * MIN, id: 60001 + k, circle: 60001 + k }));
  const state = { live: [{ ...thread([...LINES(), ...many]), voice_count: 39, voices_earlier: { remaining: 4, before_ms: first, before: LINES()[0].at, note: "pass voices_before" } }] };
  const office = makeOffice(state);
  const voiceReads = [];
  const withVoices = (method, path, body) => {
    if (/[?&]room_voices=1/.test(path)) { voiceReads.push(path); return { status: 200, body: { now: 1, find: { room: { id: ROOM }, source: "record", voices: early, voices_page: { source: "record", total: 39, served: 4, complete: true, earlier: { remaining: 0, before_ms: null } } } } }; }
    return office(method, path, body);
  };
  const mode = `document.documentElement.classList.add("c-full");`;
  const styledEarly = `(() => { const put = () => { if (!document.head || document.getElementById("early-style")) return !!document.head; const s = document.createElement("style"); s.id = "early-style"; s.textContent = ${JSON.stringify(STYLE)}; document.head.appendChild(s); return true; }; if (!put()) { const mo = new MutationObserver(() => { if (put()) mo.disconnect(); }); mo.observe(document, { childList: true, subtree: true }); } })();`;
  const p = await openPage(b, base, { office: withVoices, hash: `?room=${encodeURIComponent(ROOM)}&full=1`, height: 700,
    init: `${styledEarly} if (document.documentElement) { ${mode} } else { const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); ${mode} } }); mo.observe(document, { childList: true }); }` });
  try {
    await p.until(`${TAB_ROWS} === 35 && !!${CARD}.querySelector("[data-room-earlier-more]")`, "the room's lines and the button");
    await p.until(`window.scrollY > 200`, "the tab at its newest line");
    // the page itself goes to the top (no act of the reader's): nothing
    await p.evalJs(`window.scrollTo(0, 0); true`);
    await new Promise((ok) => setTimeout(ok, 700));
    assert.deepEqual(voiceReads, [], "a scroll the page made reads nothing");
    // the reader scrolls DOWN a little, still within reach of the top: a real scroll event, away from the top
    // (a wheel bubbles, as a real one does)
    await p.evalJs(`(() => { document.dispatchEvent(new WheelEvent("wheel", { deltaY: 400, bubbles: true })); window.scrollTo(0, 60); return true; })()`);
    await p.until(`Math.round(window.scrollY) === 60`, "the page scrolled down");
    await new Promise((ok) => setTimeout(ok, 400));
    assert.deepEqual(voiceReads, [], "a scroll DOWN near the top reads nothing");
    // and back UP, in a new act: nothing either (POS-1976)
    await new Promise((ok) => setTimeout(ok, 600));
    await p.evalJs(`(() => { document.dispatchEvent(new WheelEvent("wheel", { deltaY: -400, bubbles: true })); window.scrollTo(0, 0); return true; })()`);
    await new Promise((ok) => setTimeout(ok, 700));
    assert.deepEqual(voiceReads, [], "a scroll UP to the top reads nothing in a room's tab");
    // the button: one press, one read
    await p.evalJs(`${CARD}.querySelector("[data-room-earlier-more]").click(); true`);
    await p.until(`${TAB_ROWS} === 39`, "the four earlier lines");
    assert.equal(voiceReads.length, 1, "one press reads once");
  } finally { await p.close(); }
});

// A room's tab hides the town's header, so "the Sign in button is up in the top-right" pointed at nothing there; the tab says where signing in is instead
test("POS-1726 · A ROOM'S TAB, SIGNED OUT: its words say signing in is on the main Conversations page, with a plain link there; the main page's words are as they were", async () => {
  const { b, base } = await boot();
  const SAID = `(() => { const g = document.querySelector("[data-say-signedout]"); return { shown: !g.hidden, words: [...g.querySelectorAll("p")].filter((p) => getComputedStyle(p).display !== "none").map((p) => p.textContent.replace(/\\s+/g, " ").trim()),
    link: (() => { const a = [...g.querySelectorAll("p a")].find((x) => getComputedStyle(x.closest("p")).display !== "none"); return a ? [a.getAttribute("href"), a.target, a.textContent] : null; })(),
    button: (() => { const s = g.querySelector("[data-say-signin]"); if (!s) return "none"; const r = s.getBoundingClientRect(); return getComputedStyle(s).display !== "none" && r.width > 0 && r.height > 0 ? "shown" : "hidden"; })() }; })()`;
  const out = `localStorage.removeItem("pm.oauth.token");`, mode = `document.documentElement.classList.add("c-full");`;
  const t = await openPage(b, base, { office: makeOffice({ live: [thread()], signedOut: true }), hash: `?room=${encodeURIComponent(ROOM)}&full=1`,
    init: `${out} if (document.documentElement) { ${mode} } else { const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); ${mode} } }); mo.observe(document, { childList: true }); }` });
  try {
    await t.until(`!document.querySelector("[data-say-signedout]").hidden`, "the signed-out words");
    await t.styled();
    const s = await t.evalJs(SAID);
    assert.deepEqual(s.words, ["Speaking needs an address in this town. Signing in with GitHub is on the main Conversations page; sign in there, then reload this page and the box opens."], "the tab's words, and only them");
    assert.deepEqual(s.link, ["/conversations/", "", "the main Conversations page"], "a plain link to the main page, in this tab");
    // and no Sign in button here: it would start the hidden header pill's sign-in, whose refusal nobody would see; signing in is on the main page
    assert.equal(s.button, "hidden", "the tab shows no Sign in button");
    assert.equal(await t.evalJs(`document.querySelector("[data-full-nav] a").getAttribute("href")`), "/conversations/", "the same address as the tab's way back to all conversations");
  } finally { await t.close(); }
  const p = await openPage(b, base, { office: makeOffice({ live: [thread()], signedOut: true }), init: out });
  try {
    await p.until(`!document.querySelector("[data-say-signedout]").hidden`, "the signed-out words");
    await p.styled();
    const s = await p.evalJs(SAID);
    assert.deepEqual(s.words, ["Speaking needs an address in this town. Sign in with GitHub — the Sign in button is up in the top-right — and the box opens."], "the main page's words, as they were");
    assert.equal(s.link, null);
    assert.equal(s.button, "shown", "the main page keeps its Sign in button");
  } finally { await p.close(); }
});

test("POS-1726 row 2 (Fork A's default): each pinned notice folds to its title line; a press opens it; a poll keeps it open and redraws nothing", async () => {
  const { b, base } = await boot();
  const pinned = [
    { id: "pica/a-reading", title: "NOW at the Quay: a reading, until 2027-01-06 23:00Z", place: "the Quay", text: "An invented notice's body.", announcements: [] },
    { id: "seth/a-supper", title: "NOW at the Swallets: a supper", place: "the Swallets", text: "Another invented body.", announcements: [{ at: "2026-12-13T17:16:00.000Z", text: "An invented update." }] },
  ];
  const state = { live: [thread()], pinned };
  const p = await openPage(b, base, { office: makeOffice(state) });
  try {
    await p.until(`document.querySelectorAll("[data-pinned] details.c-pin").length === 2`, "two folded notices");
    assert.deepEqual(await p.evalJs(`[...document.querySelectorAll("[data-pinned] details.c-pin")].map((d) => d.open)`), [false, false], "folded to their title line");
    assert.deepEqual(await p.evalJs(`[...document.querySelectorAll("[data-pinned] summary .c-pin-title")].map((h) => h.textContent)`), pinned.map((n) => n.title), "each title line says the notice's title");
    assert.equal(await p.evalJs(`document.querySelectorAll("[data-pinned] summary .c-pin-more")[1].textContent`), "read · 1 update");
    await p.evalJs(`document.querySelector("[data-pinned] details.c-pin summary").click(); true`);
    await p.until(`document.querySelector("[data-pinned] details.c-pin").open`, "the press opens it");
    await p.evalJs(`window.__pin = document.querySelector("[data-pinned] details.c-pin"); true`);
    // the next answer moves the room's count (so its paint can be seen) and brings back the same notices
    state.live = [{ ...thread(), voice_count: 99 }];
    await p.poll();
    await p.until(`${CARD}.querySelector("[data-c-count]").textContent === "99 statements"`, "the next answer was painted");
    assert.equal(await p.evalJs(`document.querySelector("[data-pinned] details.c-pin") === window.__pin && window.__pin.open`), true, "the same notice, still open: the same answer redraws nothing");
    assert.equal(await p.evalJs(`document.querySelectorAll("[data-pinned] details.c-pin")[1].open`), false, "and the other stays folded");
  } finally { await p.close(); }
});

// ── POS-1622: the Shard House's H2 (week 52) ─────────────────────────────────────────────────────────────────────────────────────────────
// (1) "the refusal is in the door's words, not the page's. The checklist says it should read "<name> isn't in this room."" What showed was the
// week-52 office's refusal, "say 65085 is not in a conversation you can hear from where you stand — …", which the page did not recognize.
// (2) "the refusal outlives the reply it was about. Clear sent the box home with the draft and left the red message under Speak."
// The office below answers with that refusal word for word. Reply, Speak and Clear are pressed with REAL input (a CDP mouse click at a desktop
// width, a touch tap at a phone width), each at the centre of the control, and the receipt checks that the centre is inside it.
// POS1622_SHOTS (a directory) saves the deciding states as pictures, before the assertions that judge them.

async function press(p, sel, how, what) {
  const at = await p.evalJs(`(() => { const el = ${sel}; el.scrollIntoView({ block: "center", behavior: "instant" }); const r = el.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, inside: !!hit && (hit === el || el.contains(hit)) }; })()`);
  assert.equal(at.inside, true, `${what}: the centre of the control (${at.x}, ${at.y}) is inside it`);
  if (how === "touch") {
    await p.S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] });
    await p.S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await p.S("Input.dispatchMouseEvent", { type: "mousePressed", x: at.x, y: at.y, button: "left", clickCount: 1 });
    await p.S("Input.dispatchMouseEvent", { type: "mouseReleased", x: at.x, y: at.y, button: "left", clickCount: 1 });
  }
  return at;
}
async function shot1622(p, name) {
  if (!process.env.POS1622_SHOTS) return;
  await p.evalJs(`(() => { document.querySelector("section[data-say]").scrollIntoView({ block: "center", behavior: "instant" }); return true; })()`);
  const { data } = await p.S("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(process.env.POS1622_SHOTS, `${name}.png`), Buffer.from(data, "base64"));
}
const BOUNCE = `(() => { const e = document.querySelector("[data-say-bounce]"); return { shown: !e.hidden, b: e.querySelector("b")?.textContent ?? "", all: e.textContent }; })()`;

for (const [how, width, height] of [["mouse", 1440, 900], ["touch", 390, 844]]) {
  test(`POS-1622 (${how}, ${width} wide): a reply the office refuses as out of earshot says 'Moss Tern isn't in this room.', and Clear takes the refusal with the reply, keeping the draft`, async () => {
    const { b, base } = await boot();
    const state = { live: [thread()], refuseH2: true };
    const p = await openPage(b, base, { office: makeOffice(state), actAs: "moss-tern", width, height });
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await asHuman(p);
      await p.until(`${BESIDE}.value === "moss-tern" && ${BESIDE}.send`, "the shoulder");
      await OPEN(p);
      await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the lines");
      await press(p, `${ROW(61004)}.querySelector("[data-reply]")`, how, "Reply");
      await p.until(`${BOX}.closest(".c-voice")?.dataset.say === "61004"`, "the box under the pressed line");
      await p.S("Input.insertText", { text: "is anyone still at the Swallets?" });
      assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "is anyone still at the Swallets?", "typed into the box");
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`!document.querySelector("[data-say-bounce]").hidden`, "the refusal");
      await shot1622(p, `refused-${width}`);
      // both states are read first and judged after, so a red names each finding the testers made
      const refused = await p.evalJs(BOUNCE);
      const stillChosen = !(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`));
      const draftKept = await p.evalJs(`document.querySelector("[data-say-text]").value`);
      await press(p, `document.querySelector("[data-say-reply-clear]")`, how, "Clear");
      await p.until(`${BOX}.parentElement.matches("main")`, "Clear sends the box home");
      await shot1622(p, `cleared-${width}`);
      const cleared = await p.evalJs(BOUNCE);
      // CAN FAIL (1): the office's own words for this case are what the testers saw
      assert.match(refused.b, /^(Moss Tern|moss-tern) isn't in this room\.$/, `the checklist's words, naming the resident spoken from (showed: ${refused.b})`);
      assert.equal(refused.all.includes("is not in a conversation you can hear"), false, "in place of the office's words");
      assert.equal(state.said.length, 1); assert.equal(state.said[0].reply_to, 61004, "the say carried the reply");
      assert.equal(stillChosen, true, "the reply is still chosen: nothing was said");
      assert.equal(draftKept, "is anyone still at the Swallets?", "and the draft is kept");
      // CAN FAIL (2): the refusal outlived the reply it was about
      assert.deepEqual(cleared, { shown: false, b: "", all: "" }, "the refusal went with the reply");
      assert.equal(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`), true, "the reply is cleared");
      assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "is anyone still at the Swallets?", "the draft came home with the box");
      NO_PRESENCE(state, "Reply, a refused say and Clear");
    } finally { await p.close(); }
  });
}

test("POS-1622: a refusal never lands on a reply it wasn't about (cleared or replaced while the say was out); a closed conversation is said for a person (POS-2101), and Clear takes it too", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()], refuseH2: true };
  const p = await openPage(b, base, { office: makeOffice(state), actAs: "moss-tern" });
  const hold = () => { let open; state.sayGate = new Promise((r) => { open = r; }); return () => { state.sayGate = null; open(); }; };
  const reply = (id) => p.evalJs(`${ROW(id)}.querySelector("[data-reply]").click(); true`);
  try {
    await p.until(SAY, "the speak box");
    await asHuman(p);
    await p.until(`${BESIDE}.send`, "the shoulder");
    await OPEN(p);
    await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the lines");
    // (a) cleared while the say is out: its refusal, when it lands, is about no reply on the box
    let release = hold();
    await reply(61004);
    await sendSay(p, "a reply cleared in flight");
    await p.until(`document.querySelector("[data-say-send]").disabled`, "the say out");
    await p.evalJs(`document.querySelector("[data-say-reply-clear]").click(); true`);
    release();
    await p.until(`!document.querySelector("[data-say-send]").disabled`, "the answer landed");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal((await p.evalJs(BOUNCE)).shown, false, "a cleared reply's refusal is not painted");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "a reply cleared in flight", "the draft is kept: nothing was said");
    // (b) replaced while the say is out: the refusal of the first reply never shows under the second
    release = hold();
    await reply(61004);
    await sendSay(p, "a reply replaced in flight");
    await p.until(`document.querySelector("[data-say-send]").disabled`, "the say out");
    await reply(61002);
    await p.until(`${BOX}.closest(".c-voice")?.dataset.say === "61002"`, "the second reply chosen");
    release();
    await p.until(`!document.querySelector("[data-say-send]").disabled`, "the answer landed");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal((await p.evalJs(BOUNCE)).shown, false, "the first reply's refusal is not painted under the second");
    assert.equal(await p.evalJs(`document.querySelector("[data-say-reply]").hidden`), false, "the second reply is still chosen");
    // (c) a refusal shown for one reply goes when another Reply is pressed
    await sendSay(p, "refused for the second");
    await p.until(`!document.querySelector("[data-say-bounce]").hidden`, "the refusal");
    await reply(61004);
    assert.equal((await p.evalJs(BOUNCE)).shown, false, "another Reply takes the last reply's refusal");
    // (d) a CLOSED conversation is not this case: it says so (until 31 December 2026 in the office's own words, an agent's; POS-2101), and Clear takes it with
    // the reply
    state.refuseH2 = false; state.refuseClosed = true;
    await sendSay(p, "a reply to a closed conversation");
    await p.until(`!document.querySelector("[data-say-bounce]").hidden`, "the closed refusal");
    const closed = await p.evalJs(BOUNCE);
    assert.equal(closed.b, "That conversation has closed");
    assert.equal(closed.all.includes("isn't in this room"), false, "never worded as the room refusal");
    await p.evalJs(`document.querySelector("[data-say-reply-clear]").click(); true`);
    assert.equal((await p.evalJs(BOUNCE)).shown, false, "Clear takes a reply's refusal, whatever its kind");
    // (e) a refusal about no reply (an empty Speak) is not a reply's, so Clear doesn't own it, and the next say still clears it as before
    await p.evalJs(`document.querySelector("[data-say-text]").value = ""; true`);
    await sendSay(p, "   ");
    await p.until(`document.querySelector("[data-say-bounce] b")?.textContent === "nothing to say yet"`, "the empty refusal");
    NO_PRESENCE(state, "replies refused, cleared and replaced");
  } finally { await p.close(); }
});

// Truey's independent read of 12185776, Finding 1: the in-flight guard dropped EVERY refusal once the reply changed, an unrelated one too. A
// refusal about the say (an ordinary one, or a gateway's 502 that isn't the office's JSON) is still shown when it lands, whatever happened to the
// reply meanwhile, and it belongs to no reply: Clear neither takes it nor owns it.
test("POS-1622: a refusal about the SAY, not the reply, still shows after Clear or another Reply in flight, and Clear doesn't take it", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()] };
  const p = await openPage(b, base, { office: makeOffice(state), actAs: "moss-tern" });
  // the say's answer is held until released, whatever it is
  const hold = () => { let open; state.sayGate = new Promise((r) => { open = r; }); return () => { state.sayGate = null; open(); }; };
  const reply = (id) => p.evalJs(`${ROW(id)}.querySelector("[data-reply]").click(); true`);
  const RAW = SAY_WORDS.unsure;       // no longer "the office said no (502)": a gateway's page may come after the office took the say
  try {
    await p.until(SAY, "the speak box");
    await asHuman(p);
    await p.until(`${BESIDE}.send`, "the shoulder");
    await OPEN(p);
    await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the lines");
    for (const [kind, setup, words] of [["an ordinary refusal", () => { state.refuseSay = true; state.gateway502 = false; }, "you just spoke"],
      ["a gateway's 502 that isn't the office's JSON", () => { state.refuseSay = false; state.gateway502 = true; }, RAW]]) {
      setup();
      for (const [change, act] of [["Clear", () => p.evalJs(`document.querySelector("[data-say-reply-clear]").click(); true`)], ["another Reply", () => reply(61002)]]) {
        const release = hold();
        await reply(61004);
        await p.evalJs(`document.querySelector("[data-say-text]").value = "held: ${kind}, ${change}"; true`);
        await p.evalJs(`document.querySelector("[data-say-form]").requestSubmit(); true`);
        await p.until(`document.querySelector("[data-say-send]").disabled`, "the say out");
        await act();
        release();
        await p.until(`!document.querySelector("[data-say-bounce]").hidden`, `${kind} after ${change}`);
        assert.equal(await p.evalJs(`document.querySelector("[data-say-bounce] b").textContent`), words, `${kind}, ${change} in flight: still shown, in its own words`);
        assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), `held: ${kind}, ${change}`, "the draft is kept");
        // it belongs to no reply: a Clear (now, or of the reply chosen since) leaves it where it is
        if (change === "another Reply") await p.evalJs(`document.querySelector("[data-say-reply-clear]").click(); true`);
        else { await reply(61002); await p.evalJs(`document.querySelector("[data-say-reply-clear]").click(); true`); }
        assert.equal(await p.evalJs(`document.querySelector("[data-say-bounce] b")?.textContent ?? null`), words, `${kind}: Clear doesn't take a refusal that isn't its reply's`);
      }
    }
    // and with no reply change at all, a refusal about the say while a reply is chosen is still not the reply's: Clear leaves it
    state.refuseSay = true; state.gateway502 = false;
    await reply(61004);
    await sendSay(p, "refused for the say, reply chosen");
    await p.until(`document.querySelector("[data-say-bounce] b")?.textContent === "you just spoke"`, "the say's refusal");
    await p.evalJs(`document.querySelector("[data-say-reply-clear]").click(); true`);
    assert.equal(await p.evalJs(`document.querySelector("[data-say-bounce] b")?.textContent ?? null`), "you just spoke", "Clear leaves a refusal that is about the say");
    NO_PRESENCE(state, "refusals about the say");
  } finally { await p.close(); }
});

// ── POS-1762: Show my line reveals a reply inside a folded circle; a new draft does not keep the last "Said." ────────────────────────────────────
// CrimsonLace, week 53's P1 on Testing: "Submit a reply within an existing thread. Collapse the replies containing that message. Click Show My Line.
// Nothing visibly happens. … Expected: Show My Line should expand the relevant replies, navigate to the submitted message and highlight it." And
// their later P2 update: "The green "Said. Heard..." confirmation from an earlier submitted message was still visible while composing the new, unsent
// draft." The room here is LINES with one more level (61006 answers 61004, which answers 61001), so the reader's reply sits three levels down; the
// office below lands it in the room as it answers. Every press is REAL input at the control's centre (press above): a CDP mouse click at 1440, a
// touch tap at 390; words are typed as CDP text input into the focused box (Input.insertText). Nothing here is focused by script.
// POS1762_SHOTS (a directory) saves the deciding frames, before the assertions that judge them.
// the tester folded a circle, so the page is opened with circles chosen (the page's one view choice, kept in this browser; without circles is its first view)
const CIRCLES = `localStorage.setItem("pm.conversations.view", "circles");`;
const DEEP_LINES = () => [...LINES(), line(61006, "moss-tern", "And a third level, under Moss Tern's answer.", 6, { reply_to: 61004 })];
const FOLD = `${CARD}.querySelector('button.c-fold[data-fold="s61001"]')`;
const HEARD = `(() => { const e = document.querySelector("[data-say-heard]"); return { shown: !e.hidden, text: e.textContent }; })()`;
// a row on screen: inside its pane's box and inside the viewport, at least its first line
const ON_SCREEN = (id) => `(() => { const r = ${ROW(id)}; if (!r) return false; const a = r.getBoundingClientRect(), p = r.closest(".c-voices").getBoundingClientRect();
  const top = Math.max(a.top, p.top, 0), bottom = Math.min(a.bottom, p.bottom, innerHeight); return bottom - top >= Math.min(24, a.height); })()`;
async function shot1762(p, name) {
  if (!process.env.POS1762_SHOTS) return;
  await new Promise((r) => setTimeout(r, 400));
  const { data } = await p.S("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(process.env.POS1762_SHOTS, `${name}.png`), Buffer.from(data, "base64"));
}
// the harness page carries no meta viewport, so a phone would lay it out 980 px wide and scale it down; the site's own (its layouts': width=device-width,
// initial-scale=1) is put in, and the page's width checked, so 390 is a phone's 390
const atWidth = async (p, width) => {
  await p.evalJs(`(() => { const m = document.createElement("meta"); m.name = "viewport"; m.content = "width=device-width, initial-scale=1"; document.head.prepend(m); return true; })()`);
  await p.until(`document.documentElement.clientWidth === ${width} && innerWidth === ${width}`, `the page laid out ${width} wide`);
};
const landInRoom = (state) => { state.onSaid = (body, id) => { state.live = [thread([...DEEP_LINES(), line(id, body.handle, body.text, 7 + state.said.length, body.reply_to != null ? { reply_to: body.reply_to } : {})])]; }; };

for (const [how, width, height] of [["mouse", 1440, 900], ["touch", 390, 844]]) {
  test(`POS-1762 (${how}, ${width} wide): Show my line opens the folded circle that holds your reply three levels down, lands on it and marks it`, async () => {
    const { b, base } = await boot();
    const state = { live: [thread(DEEP_LINES())] };
    landInRoom(state);
    const p = await openPage(b, base, { office: makeOffice(state), width, height, init: CIRCLES });
    try {
      await p.until(SAY, "the speak box");
      await p.styled();                    // once the page is there (styling about:blank's head throws)
      await atWidth(p, width);
      await p.until(`!!${FOLD}`, "the room's replies button");
      await press(p, FOLD, how, "the replies button");
      await p.until(`!!${ROW(61006)}?.querySelector("[data-reply]")`, "Reply on the third level");
      await press(p, `${ROW(61006)}.querySelector("[data-reply]")`, how, "Reply on the third level");
      await p.until(`!document.querySelector("[data-say-reply]").hidden`, "the reply target");
      await p.S("Input.insertText", { text: "my reply, three levels down" });
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`${HEARD}.shown`, "the success");
      assert.equal(state.said.at(-1).reply_to, 61006, "the say answered the third level");
      const MINE = 61100 + state.said.length;
      await p.until(`!!${ROW(MINE)}?.classList.contains("is-mine")`, "your reply, landed in the room and marked as yours");
      assert.equal(await p.evalJs(`${ROW(MINE)}.closest(".c-kids").parentElement.closest(".c-kids").parentElement.closest(".c-kids") !== null`), true, "it sits three levels down");
      // the tester's steps: fold the replies holding it (a real press), then Show my line (a real press)
      await press(p, FOLD, how, "the replies button, folding the circle");
      await p.until(`!${ROW(MINE)} && ${FOLD}.getAttribute("aria-expanded") === "false"`, "the circle folded: your reply has no row");
      await press(p, `document.querySelector("[data-say-heard] .c-say-find")`, how, "Show my line");
      await shot1762(p, `show-my-line-${width}`);
      await p.until(`!!${ROW(MINE)}`, "SHOW MY LINE DREW YOUR REPLY: its folded circle opened", 4000);
      assert.equal(await p.evalJs(`${FOLD}.getAttribute("aria-expanded")`), "true", "the circle holding it is open, as its replies button opens it");
      await p.until(ON_SCREEN(MINE), "your reply on screen, inside its pane", 4000);
      assert.deepEqual(await p.evalJs(`[...${ROW(MINE)}.classList].filter((c) => /^is-mine/.test(c)).sort()`), ["is-mine", "is-mine-flash"], "marked as yours, and highlighted");
      assert.equal(await p.evalJs(`document.querySelectorAll(".c-voice.is-mine").length`), 1, "only your line is marked");
      // the rest of the circle is drawn as a press on its button draws it: every line, in order
      assert.deepEqual(await p.evalJs(`[...${CARD}.querySelectorAll(".c-voice[data-say]")].map((r) => Number(r.getAttribute("data-say")))`), [61001, 61002, 61003, 61004, 61006, MINE, 61005]);
    } finally { await p.close(); }
  });

  test(`POS-1762 (${how}, ${width} wide): a new draft does not keep the last "Said."; Stop replying keeps the draft; a new say says "Said." again, and a Reply lets the last one go`, async () => {
    const { b, base } = await boot();
    const state = { live: [thread(DEEP_LINES())] };
    landInRoom(state);
    const p = await openPage(b, base, { office: makeOffice(state), width, height, init: CIRCLES });
    try {
      await p.until(SAY, "the speak box");
      await p.styled();                    // once the page is there (styling about:blank's head throws)
      await atWidth(p, width);
      await press(p, `document.querySelector("[data-say-text]")`, how, "the box");
      await p.S("Input.insertText", { text: "a first line that lands" });
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`${HEARD}.shown && /^Said\\. /.test(${HEARD}.text)`, "the first success");
      // new words begin: the last say's confirmation goes, and the words are the reader's, untouched
      await press(p, `document.querySelector("[data-say-text]")`, how, "the box again");
      await p.S("Input.insertText", { text: "new words, not sent" });
      await shot1762(p, `new-draft-${width}`);
      assert.deepEqual(await p.evalJs(HEARD), { shown: false, text: "" }, "THE LAST SAY'S 'Said.' IS GONE once new words begin");
      assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "new words, not sent", "and the new words are in the box, as typed");
      assert.equal(state.said.length, 1, "nothing more was sent");
      // Stop replying, as the tester passed it: the draft stays and the target goes
      await press(p, FOLD, how, "the replies button");
      await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the lines");
      await press(p, `${ROW(61004)}.querySelector("[data-reply]")`, how, "Reply");
      await p.until(`!document.querySelector("[data-say-reply]").hidden`, "the reply target");
      await press(p, `document.querySelector("[data-say-reply-clear]")`, how, "Stop replying");
      await p.until(`document.querySelector("[data-say-reply]").hidden`, "the target cleared");
      assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "new words, not sent", "Stop replying keeps the draft, word for word");
      // a genuinely new say still says so
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`${HEARD}.shown && /^Said\\. /.test(${HEARD}.text)`, "the second success");
      assert.equal(state.said.length, 2);
      assert.equal(state.said[1].text, "new words, not sent", "the words said are the words typed");
      // and choosing a line to reply to starts new words too: the last "Said." goes
      await p.until(`!!${ROW(61002)}?.querySelector("[data-reply]")`, "Reply on a line");
      await press(p, `${ROW(61002)}.querySelector("[data-reply]")`, how, "Reply");
      await p.until(`!document.querySelector("[data-say-reply]").hidden`, "the new reply target");
      assert.deepEqual(await p.evalJs(HEARD), { shown: false, text: "" }, "THE LAST SAY'S 'Said.' IS GONE once a reply is begun");
    } finally { await p.close(); }
  });
}

// ── POS-1762, P2 and P3: the half-written reply is kept, and opening the replies keeps your place ────────────────────────────────────────────────
// CrimsonLace, week 53, on Android: a reply draft "disappeared after leaving Conversations and returning", and "Clicking View 1 reply automatically
// changed the page's scroll position". THE RULING (Darko, 23 December, POS-1762/keep-the-draft-and-the-place, "yes to both"; Jetto): "the half-written
// reply is still there when you come back, and opening the replies keeps your place. Drafts are kept apart between households … and gone once sent."
// Leaving and coming back is real here: a real press on a link to an invented page elsewhere on the site, and a real press on its link back, so the
// page comes back as a new document. The link away is the test's own, put at the top of the page (the harness page carries no site header). Every press
// is REAL input at the control's centre (press above): a CDP mouse click at 1440, a touch tap at 390; words are typed as CDP text input (Input.insertText)
// into the box the press focused. The households, residents and words are invented. POS1762_SHOTS saves the deciding frames before they are judged.
const BOX_TEXT = `document.querySelector("[data-say-text]").value`;
const REPLY_ROW = `(() => { const r = document.querySelector("[data-say-reply]"); return { shown: !r.hidden, words: r.querySelector("[data-say-reply-text]")?.textContent ?? "" }; })()`;
const KEPT = (login) => `localStorage.getItem(${JSON.stringify("pm.conversations.draft:" + login)})`;
const STATUS = `(() => { const s = document.querySelector("[data-say-status]"); return s.hidden ? "" : s.textContent; })()`;
async function leave(p, how, back = "/conversations/") {
  await p.evalJs(`(() => { const a = document.createElement("a"); a.href = "/elsewhere/?back=" + encodeURIComponent(${JSON.stringify(back)}); a.textContent = "Somewhere else"; a.setAttribute("data-leave", "");
    a.style.cssText = "position:fixed;top:8px;right:8px;z-index:2147483647;padding:12px 16px;background:#222;color:#fff;font:16px sans-serif"; document.body.appendChild(a); return true; })()`);
  await press(p, `document.querySelector("[data-leave]")`, how, "a link away from Conversations");
  await p.until(`location.pathname === "/elsewhere/" && !!document.querySelector("[data-back]")`, "the page elsewhere");
}
async function comeBack(p, how, width) {
  await press(p, `document.querySelector("[data-back]")`, how, "the link back to Conversations");
  await p.until(`location.pathname === "/conversations/" && ${SAY}`, "Conversations again, with its box");
  await p.styled();
  await atWidth(p, width);
  await new Promise((r) => setTimeout(r, 300));
}
// the harness's <body> wears `convo` as well as its <main>, where the site's body wears no class (BaseLayout, PostmarkLayout's `div.pm.pm-shell`): in
// the one-conversation view the page's own rule (`html.c-selecting .convo > *:not(.c-head):not([data-selected])`) then hides the harness's whole <main>,
// so nothing in it can be pressed. A test that presses in that view takes the class off the body, as the site lays the page out.
const AS_THE_SITE = (p) => p.evalJs(`(() => { document.body.classList.remove("convo"); return true; })()`);
const TERN_ME = { handles: ["ink-wren", "moss-tern"], household: "tern-login", households: { "ink-wren": { slug: "tern-hollow" }, "moss-tern": { slug: "tern-hollow" } } };
const REED_ME = { handles: ["pica"], household: "reed-login", households: { pica: { slug: "reed-end" } } };

for (const [how, width, height] of [["mouse", 1440, 900], ["touch", 390, 844]]) {
  test(`POS-1762 P2 (${how}, ${width} wide): a half-written reply is still there after leaving Conversations and coming back, still answering its line; Speak sends it there, and once said it is gone`, async () => {
    const TYPED = "an invented reply, half-written";
    const { b, base } = await boot();
    const state = { live: [thread(DEEP_LINES())] };
    landInRoom(state);
    const p = await openPage(b, base, { office: makeOffice(state), width, height, init: CIRCLES });
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await atWidth(p, width);
      await p.until(`!!${FOLD}`, "the room's replies button");
      await press(p, FOLD, how, "the replies button");
      await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the lines");
      await press(p, `${ROW(61004)}.querySelector("[data-reply]")`, how, "Reply");
      await p.until(`${BOX}.closest(".c-voice")?.dataset.say === "61004"`, "the box under the pressed line");
      await p.S("Input.insertText", { text: TYPED });
      assert.equal(await p.evalJs(BOX_TEXT), TYPED, "typed into the box");
      await shot1762(p, `p2-typed-${width}`);
      await leave(p, how);
      await comeBack(p, how, width);
      await shot1762(p, `p2-returned-${width}`);
      const back = { words: await p.evalJs(BOX_TEXT), reply: await p.evalJs(REPLY_ROW) };
      // CAN FAIL: the page that came back started blank
      assert.equal(back.words, TYPED, "THE HALF-WRITTEN REPLY IS STILL THERE after leaving and coming back");
      assert.equal(back.reply.shown, true, "and it is still a reply");
      assert.match(back.reply.words, /^replying to (Moss Tern|moss-tern): And it left again at noon\.$/, `to the line it was written for (${back.reply.words})`);
      // the box goes back under that line once the line is drawn: the reader opens its circle (a real press)
      await press(p, FOLD, how, "the replies button, after coming back");
      await p.until(`${BOX}.closest(".c-voice")?.dataset.say === "61004"`, "the box back under the line it answers");
      assert.equal(await p.evalJs(BOX_TEXT), TYPED, "with its words");
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`${HEARD}.shown`, "the say landed");
      assert.deepEqual({ text: state.said.at(-1).text, reply_to: state.said.at(-1).reply_to }, { text: TYPED, reply_to: 61004 }, "the words said, to the line they answer");
      assert.equal(await p.evalJs(BOX_TEXT), "", "the box is empty once said");
      assert.equal(await p.evalJs(KEPT("tern-login")), null, "and nothing is kept in this browser");
      // gone once sent: leave and come back, and the box starts empty
      await leave(p, how);
      await comeBack(p, how, width);
      assert.equal(await p.evalJs(BOX_TEXT), "", "SAID WORDS DO NOT COME BACK");
      assert.equal((await p.evalJs(REPLY_ROW)).shown, false, "nor the reply they answered");
      NO_PRESENCE(state, "a draft kept across leaving and coming back");
    } finally { await p.close(); }
  });

  test(`POS-1762 P2 (${how}, ${width} wide): drafts are kept apart between households: another household signed in on this browser never gets them, and each comes back to its own`, async () => {
    const TERN_WORDS = "Tern Hollow's invented words, not sent", REED_WORDS = "Reed End's own invented words";
    const { b, base } = await boot();
    const state = { live: [thread()], me: TERN_ME };
    const p = await openPage(b, base, { office: makeOffice(state), width, height });
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await atWidth(p, width);
      await press(p, `document.querySelector("[data-say-text]")`, how, "the box");
      await p.S("Input.insertText", { text: TERN_WORDS });
      await leave(p, how);
      state.me = REED_ME;                          // another household signs in on this browser while Conversations is away
      await comeBack(p, how, width);
      await p.until(`document.querySelector("[data-say-as]").value === "pica"`, "Reed End's voices");
      await shot1762(p, `p2-other-household-${width}`);
      const reed = { words: await p.evalJs(BOX_TEXT), anywhere: await p.evalJs(`document.body.innerText.includes(${JSON.stringify(TERN_WORDS)})`) };
      assert.equal(reed.words, "", "ANOTHER HOUSEHOLD NEVER GETS THEM: Reed End's box is empty");
      assert.equal(reed.anywhere, false, "and Tern Hollow's words are nowhere on its page");
      assert.ok(String(await p.evalJs(KEPT("tern-login"))).includes(TERN_WORDS), "Tern Hollow's words are kept, under its own login");
      assert.equal(await p.evalJs(KEPT("reed-login")), null, "and nothing under Reed End's");
      await press(p, `document.querySelector("[data-say-text]")`, how, "Reed End's box");
      await p.S("Input.insertText", { text: REED_WORDS });
      await leave(p, how);
      state.me = TERN_ME;
      await comeBack(p, how, width);
      await p.until(`document.querySelector("[data-say-as]").value === "ink-wren"`, "Tern Hollow's voices");
      await shot1762(p, `p2-own-household-${width}`);
      // CAN FAIL: the page that came back started blank
      assert.equal(await p.evalJs(BOX_TEXT), TERN_WORDS, "TERN HOLLOW COMES BACK TO ITS OWN WORDS, not Reed End's");
      assert.ok(String(await p.evalJs(KEPT("reed-login"))).includes(REED_WORDS), "Reed End's are kept under its own login");
      await leave(p, how);
      state.me = REED_ME;
      await comeBack(p, how, width);
      await p.until(`document.querySelector("[data-say-as]").value === "pica"`, "Reed End's voices again");
      assert.equal(await p.evalJs(BOX_TEXT), REED_WORDS, "and Reed End comes back to its own");
      NO_PRESENCE(state, "two households on one browser");
    } finally { await p.close(); }
  });

  test(`POS-1762 P2 (${how}, ${width} wide): a refusal, a say that never reached the office and a 401 keep the words; a say that lands late keeps words typed since; a say that lands removes only what it said`, async () => {
    const WORDS = "invented words the office will not take yet", MORE = " and more, typed while it was out";
    const { b, base } = await boot();
    const state = { live: [thread()] };
    const p = await openPage(b, base, { office: makeOffice(state), width, height });
    const kept = async (why) => { await leave(p, how); await comeBack(p, how, width); assert.equal(await p.evalJs(BOX_TEXT), WORDS, why); };
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await atWidth(p, width);
      await press(p, `document.querySelector("[data-say-text]")`, how, "the box");
      await p.S("Input.insertText", { text: WORDS });
      // refused by the office
      state.refuseSay = true;
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`document.querySelector("[data-say-bounce] b")?.textContent === "you just spoke"`, "the office's refusal");
      await shot1762(p, `p2-refused-${width}`);
      assert.equal(await p.evalJs(BOX_TEXT), WORDS, "the refusal leaves the words in the box");
      // CAN FAIL: the page that came back started blank
      await kept("A REFUSED SAY'S WORDS ARE STILL THERE after leaving and coming back");
      // never reached the office
      state.refuseSay = false; state.failSay = true;
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`document.querySelector("[data-say-bounce] b")?.textContent === ${JSON.stringify(SAY_WORDS.unsure)}`, "the failed send");
      await kept("a say that never reached the office keeps its words");
      // the office no longer takes the sign-in: the page asks who is signed in again, and the words stay
      state.failSay = false; state.say401 = true;
      const asked = state.said.length;
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      for (const t0 = Date.now(); state.said.length === asked && Date.now() - t0 < 5000;) await new Promise((r) => setTimeout(r, 50));
      await p.until(`!document.querySelector("[data-say-send]").disabled`, "the 401 answered");
      await new Promise((r) => setTimeout(r, 300));          // the page asks /me again (boot), and stands
      assert.equal(state.said.length, asked + 1, "the say went out and was answered 401");
      assert.equal(await p.evalJs(BOX_TEXT), WORDS, "a 401 leaves the words in the box");
      await kept("a 401's words are kept");
      // a say whose success lands late: words typed while it was out are not what was said, and stay
      state.say401 = false;
      let open; state.okGate = new Promise((r) => { open = r; });
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`document.querySelector("[data-say-send]").disabled`, "the say out");
      await p.evalJs(`(() => { const t = document.querySelector("[data-say-text]"); t.setSelectionRange(t.value.length, t.value.length); return true; })()`);
      await press(p, `document.querySelector("[data-say-text]")`, how, "the box, while the say is out");
      await p.evalJs(`(() => { const t = document.querySelector("[data-say-text]"); t.setSelectionRange(t.value.length, t.value.length); return true; })()`);
      await p.S("Input.insertText", { text: MORE });
      state.okGate = null; open();
      await p.until(`${HEARD}.shown`, "the late success");
      assert.equal(state.said.at(-1).text, WORDS, "what was said");
      assert.equal(await p.evalJs(BOX_TEXT), WORDS + MORE, "WORDS TYPED WHILE THE SAY WAS OUT ARE KEPT in the box");
      assert.ok(String(await p.evalJs(KEPT("tern-login"))).includes(WORDS + MORE), "and in this browser");
      await leave(p, how);
      await comeBack(p, how, width);
      assert.equal(await p.evalJs(BOX_TEXT), WORDS + MORE, "and still there after leaving and coming back");
      // a say that lands removes what it said
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`${HEARD}.shown && document.querySelector("[data-say-text]").value === ""`, "the say landed");
      assert.equal(state.said.at(-1).text, WORDS + MORE);
      assert.equal(await p.evalJs(KEPT("tern-login")), null, "nothing is kept once said");
      NO_PRESENCE(state, "refused, failed, 401 and late says");
    } finally { await p.close(); }
  });
}

for (const [how, width, height] of [["mouse", 1440, 900], ["touch", 390, 844]]) {
  test(`POS-1762 P2 (${how}, ${width} wide): a reply chosen in another conversation comes back as words only, and the box says so; nothing is sent to another line`, async () => {
    const TYPED = "an invented reply chosen in the lists";
    const { b, base } = await boot();
    const state = { live: [thread(DEEP_LINES())] };
    const p = await openPage(b, base, { office: makeOffice(state), width, height, init: CIRCLES });
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await atWidth(p, width);
      await press(p, FOLD, how, "the replies button");
      await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the lines");
      await press(p, `${ROW(61004)}.querySelector("[data-reply]")`, how, "Reply");
      await p.until(`!document.querySelector("[data-say-reply]").hidden`, "the reply target");
      await p.S("Input.insertText", { text: TYPED });
      // back to the one conversation's own view, not the lists the reply was chosen in
      await leave(p, how, "/conversations/#circle-61001");
      await comeBack(p, how, width);
      await AS_THE_SITE(p);
      if (READER_FILE) await p.until(`!!document.querySelector("[data-selected-card] li.cr-say[data-say='61001']")`, "the reader's lines");
      await p.evalJs(`(() => { document.querySelector("section[data-say]").scrollIntoView({ block: "center", behavior: "instant" }); return true; })()`);
      await shot1762(p, `p2-reply-left-behind-${width}`);
      assert.equal(await p.evalJs("location.hash"), "#circle-61001", "the one conversation's view");
      assert.equal(await p.evalJs(BOX_TEXT), TYPED, "the words came back");
      assert.equal((await p.evalJs(REPLY_ROW)).shown, false, "NOT AS A REPLY: it was chosen in another view");
      assert.match(await p.evalJs(STATUS), /^Your unsent words are back\. They answered (Moss Tern|moss-tern) in another conversation, so here they are not a reply: press Reply on that line to answer it\.$/, "and the box says so");
      // choosing a line here makes it a reply to that line, and the note is spent
      if (READER_FILE) {
        await p.until(`!!document.querySelector("[data-selected-card] li.cr-say[data-say='61001'] [data-reply]")`, "the reader's lines, with Reply");
        await press(p, `document.querySelector("[data-selected-card] li.cr-say[data-say='61001'] [data-reply]")`, how, "Reply in the one conversation");
        await p.until(`!document.querySelector("[data-say-reply]").hidden`, "the reply chosen here");
        assert.equal(await p.evalJs(STATUS), "", "the note is spent once a reply is chosen");
        assert.equal(await p.evalJs(BOX_TEXT), TYPED, "the words stay");
      }
      assert.equal(state.said.length, 0, "nothing was sent");
    } finally { await p.close(); }
  });
}

// ── POS-1762's own-review FIX (after ac83eab2) ──────────────────────────────────────────────────────────────────────────────────────────────────
// (1) A reply put back in the view it was chosen in stays when that view finishes arriving: the one conversation's reader says it is showing that
//     circle as it mounts, and a room link's view opens once the office has answered; neither is leaving it. Which comes first, the box's sign-in (/me,
//     where the words come back) or the reader's mount (on the circle read), is up to the network, so each order is made to happen here: `circleGate`
//     holds the circle read until the words are back, `meGate` holds /me until the reader has mounted. Two room links are two views, each its own.
// (2) A say whose success lands after the reader chose another line keeps the newer draft: its words, the same or not, and the reply it has now.
// (3) In the one conversation, a press that opens a thread keeps the place when a control of the reader's held the focus from before.
// Presses, typing and leaving are as above (real input; a link away and back). Gates are the invented office's; a focus put somewhere by script is said so.
const IN_VIEW = (id) => `document.querySelector("[data-selected-card] li.cr-say[data-say='${id}']")`;
// on a timeout in the one conversation or a room link's view: what the page holds, printed, so a red says where the box and the lines were
const DUMP = (p) => p.evalJs(`JSON.stringify({ hash: location.hash, sel: !!document.querySelector("[data-selected-card]"), selBoxHidden: document.querySelector("[data-selected]")?.hidden, note: document.querySelector("[data-room-link-note]")?.textContent, selNote: document.querySelector("[data-selected-note]")?.textContent, state: document.querySelector("[data-selected-card] [data-state]")?.getAttribute("data-state"), says: [...document.querySelectorAll("[data-say]")].map((e) => e.tagName + "." + e.className + "=" + e.getAttribute("data-say") + (e.getClientRects().length ? "" : " (no box)")).slice(0, 12), boxParent: document.querySelector("section[data-say]")?.parentElement?.tagName + "." + document.querySelector("section[data-say]")?.parentElement?.className, card: document.querySelector("[data-selected-card]")?.textContent.slice(0, 300) })`).then((s) => console.log("DUMP", s)).catch((e) => console.log("DUMP failed", e.message));
const hold = () => { let open; const gate = new Promise((r) => { open = r; }); return { gate, open }; };
// the page laid out as the site lays it out FROM ITS FIRST PAINT (these tests restore a reply while the page is still arriving, so where the box docks
// depends on what is visible then): the stylesheet, the site's viewport and the body without the harness's `convo` class (AS_THE_SITE), put in as the
// document is made rather than after it has loaded, as styled() and atWidth() do
const EARLY_SITE = `(() => { const css = ${JSON.stringify(STYLE)};
  const go = () => { if (!document.head || !document.body) return false;
    if (!document.querySelector("style[data-early-site]")) { const s = document.createElement("style"); s.setAttribute("data-early-site", ""); s.textContent = css; document.head.appendChild(s);
      const v = document.createElement("meta"); v.name = "viewport"; v.content = "width=device-width, initial-scale=1"; document.head.prepend(v); document.body.style.margin = "0"; }
    document.body.classList.remove("convo"); return true; };
  if (!go()) { const mo = new MutationObserver(() => { if (go()) mo.disconnect(); }); mo.observe(document, { childList: true, subtree: true }); } })();`;
const keptReply = async (p, login = "tern-login") => { const k = await p.evalJs(KEPT(login)); return k ? (JSON.parse(k).reply?.id ?? null) : undefined; };

for (const [how, width, height] of [["mouse", 1440, 900], ["touch", 390, 844]]) {
  test(`POS-1762 FIX (${how}, ${width} wide, ${READER_FILE ? "the pinned World reader" : "NO reader"}): a reply in the one conversation comes back to it and stays, whichever arrives first, the box's sign-in or the reader`, async () => {
    if (!READER_FILE) return;
    const TYPED = "an invented reply, written in the one conversation";
    const { b, base } = await boot();
    const state = { live: [thread(DEEP_LINES())] };
    const p = await openPage(b, base, { office: makeOffice(state), hash: "#circle-61001", width, height, init: EARLY_SITE });
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await AS_THE_SITE(p);
      await atWidth(p, width);
      await p.until(`!!${IN_VIEW(61001)}?.querySelector("[data-reply]")`, "the reader's line, with Reply");
      await press(p, `${IN_VIEW(61001)}.querySelector("[data-reply]")`, how, "Reply in the one conversation");
      await p.until(`${BOX}.closest("li.cr-say")?.dataset.say === "61001"`, "the box under the reader's line");
      await p.S("Input.insertText", { text: TYPED });
      // (a) THE WORDS FIRST: the circle read is held, so the box's sign-in puts the reply back before the reader mounts and says what it shows
      const circle = hold(); state.circleGate = circle.gate;
      await leave(p, how, "/conversations/#circle-61001");
      await comeBack(p, how, width);
      await AS_THE_SITE(p);
      assert.equal((await p.evalJs(REPLY_ROW)).shown, true, "control: the reply is back before the reader has mounted");
      assert.equal(await p.evalJs(`!!${IN_VIEW(61001)}`), false, "control: the reader has not drawn the circle yet");
      state.circleGate = null; circle.open();
      await p.until(`!!${IN_VIEW(61001)}`, "the reader mounted, on the same circle");
      await new Promise((r) => setTimeout(r, 400));
      await p.evalJs(`(() => { document.querySelector("section[data-say]").scrollIntoView({ block: "center", behavior: "instant" }); return true; })()`);
      await shot1762(p, `fix1-words-first-${width}`);
      // CAN FAIL: the reader's mount said "selected-change" and the restored reply was cleared, its words kept as a plain say
      const a = { reply: await p.evalJs(REPLY_ROW), kept: await keptReply(p) };
      assert.equal(a.reply.shown, true, "THE REPLY STAYS once the reader has mounted on the same conversation");
      assert.match(a.reply.words, /^replying to (Pica|pica): Has anyone seen the ferry this morning\?$/, `to the line it answers (${a.reply.words})`);
      assert.equal(a.kept, 61001, "and it is kept with the words");
      await p.until(`${BOX}.closest("li.cr-say")?.dataset.say === "61001"`, "the box back under its line").catch(async (e) => { await DUMP(p); throw e; });
      // (b) THE READER FIRST: /me is held, so the reader mounts and says what it shows before the box's sign-in puts the reply back
      const me = hold(); state.meGate = me.gate;
      await leave(p, how, "/conversations/#circle-61001");
      await press(p, `document.querySelector("[data-back]")`, how, "the link back to Conversations");
      await p.until(`location.pathname === "/conversations/" && !!${IN_VIEW(61001)}`, "the reader mounted, before the sign-in");
      assert.equal(await p.evalJs(SAY), false, "control: the box has not booted yet");
      state.meGate = null; me.open();
      await p.until(SAY, "the box, after the reader");
      await p.styled();
      await AS_THE_SITE(p);
      await atWidth(p, width);
      await new Promise((r) => setTimeout(r, 400));
      assert.equal((await p.evalJs(REPLY_ROW)).shown, true, "the reply is back when the sign-in comes second, too");
      await p.until(`${BOX}.closest("li.cr-say")?.dataset.say === "61001"`, "the box under its line");
      assert.equal(await p.evalJs(BOX_TEXT), TYPED, "with its words");
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`${HEARD}.shown`, "the say landed");
      assert.deepEqual({ text: state.said.at(-1).text, reply_to: state.said.at(-1).reply_to }, { text: TYPED, reply_to: 61001 }, "SAID AS THE REPLY IT WAS WRITTEN AS");
      NO_PRESENCE(state, "a reply restored in the one conversation");
    } finally { await p.close(); }
  });

  test(`POS-1762 FIX (${how}, ${width} wide, ${READER_FILE ? "the pinned World reader" : "NO reader"}): a real move inside the one conversation (its Back to the room) still lets the reply go, and keeps the words`, async () => {
    if (!READER_FILE) return;
    const TYPED = "an invented reply, left behind by a move";
    const { b, base } = await boot();
    const state = { live: [thread(DEEP_LINES())], rooms: { [ROOM]: FULL_ROOM_ANSWER() } };
    const p = await openPage(b, base, { office: makeOffice(state), hash: "#circle-61001", width, height, init: EARLY_SITE });
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await AS_THE_SITE(p);
      await atWidth(p, width);
      await p.until(`!!${IN_VIEW(61001)}?.querySelector("[data-reply]")`, "the reader's line, with Reply");
      await press(p, `${IN_VIEW(61001)}.querySelector("[data-reply]")`, how, "Reply in the one conversation");
      await p.until(`!document.querySelector("[data-say-reply]").hidden`, "the reply target");
      await p.S("Input.insertText", { text: TYPED });
      await press(p, `document.querySelector("[data-selected-card] [data-back]")`, how, "the reader's Back to the room");
      await p.until(`document.querySelector("[data-selected-card]")?.classList.contains("is-room-step")`, "the room step");
      await new Promise((r) => setTimeout(r, 300));
      assert.equal((await p.evalJs(REPLY_ROW)).shown, false, "the reply belongs to the circle the reader left: it goes, as ever");
      assert.equal(await p.evalJs(BOX_TEXT), TYPED, "the words stay");
      assert.equal(await keptReply(p), null, "and are kept answering nothing");
      assert.equal(state.said.length, 0, "nothing was sent");
    } finally { await p.close(); }
  });

  test(`POS-1762 FIX (${how}, ${width} wide, ${READER_FILE ? "the pinned World reader" : "NO reader"}): two room links are two views: a reply comes back to its own room link, and in another it is words only, with the note`, async () => {
    if (!READER_FILE) return;
    const TYPED = "an invented reply to the Reed Quay";
    const roomAnswer = (id, place, lines) => ({ now: 1, find: { room: { id, live: true, place, at: { x: 40, y: 40 }, participants: [...new Set(lines.map((l) => l.handle))], voice_count: lines.length, started: lines[0].at, latest: lines.at(-1).at },
      // `yours`: the room's read for a signed-in reader serves their own path first (the reader draws the room's lines under it, with Reply)
      history: "complete", source: "record", circles: { room: { says: lines.length, people: 2, top_circles: lines.length }, yours: lines[0].id, lines, folded: [], elsewhere: [], more_circles: [], counts: { lines: lines.length, folded_branches: 0, folded_says: 0, elsewhere: 0 }, budget: { bytes: 8192, used: 1 } } } });
    const { b, base } = await boot();
    const state = { live: [thread()], rooms: {
      "t2-reed-quay": roomAnswer("t2-reed-quay", "the Reed Quay", [line(62001, "pica", "The tide is turning at the Reed Quay.", 1, { circle: 62001 })]),
      "t3-far-pier": roomAnswer("t3-far-pier", "the Far Pier", [line(63001, "moss-tern", "Nobody fishes off the Far Pier today.", 2, { circle: 63001 })]) } };
    const p = await openPage(b, base, { office: makeOffice(state), hash: "#t2-reed-quay", width, height, init: EARLY_SITE });
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await AS_THE_SITE(p);
      await atWidth(p, width);
      await p.until(`!!${IN_VIEW(62001)}?.querySelector("[data-reply]")`, "the Reed Quay's line, with Reply").catch(async (e) => { await DUMP(p); throw e; });
      await press(p, `${IN_VIEW(62001)}.querySelector("[data-reply]")`, how, "Reply in the Reed Quay's room");
      await p.until(`!document.querySelector("[data-say-reply]").hidden`, "the reply target");
      await p.S("Input.insertText", { text: TYPED });
      // another room link: another view. /me is held until the Far Pier's room is open, so the words come back into that view as it stands
      const me = hold(); state.meGate = me.gate;
      await leave(p, how, "/conversations/#t3-far-pier");
      await press(p, `document.querySelector("[data-back]")`, how, "the link back to Conversations");
      await p.until(`location.pathname === "/conversations/" && !!${IN_VIEW(63001)}`, "the Far Pier's room, opened from its link, before the sign-in");
      state.meGate = null; me.open();
      await p.until(SAY, "the box, after the room");
      await p.styled();
      await AS_THE_SITE(p);
      await atWidth(p, width);
      await new Promise((r) => setTimeout(r, 400));
      await p.evalJs(`(() => { document.querySelector("section[data-say]").scrollIntoView({ block: "center", behavior: "instant" }); return true; })()`);
      await shot1762(p, `fix1-other-room-link-${width}`);
      // CAN FAIL: every room link was the view "room:null", so the Reed Quay's reply came back in the Far Pier's room
      assert.equal(await p.evalJs(BOX_TEXT), TYPED, "the words came back");
      assert.equal((await p.evalJs(REPLY_ROW)).shown, false, "NOT AS A REPLY IN ANOTHER ROOM LINK'S VIEW");
      assert.match(await p.evalJs(STATUS), /^Your unsent words are back\. They answered (Pica|pica) in another conversation/, "and the box says so");
      // its own room link again: the room's read is held, so the words and the reply come back first, and the link's view opens after them
      const room = hold(); state.roomGate = room.gate;
      await leave(p, how, "/conversations/#t2-reed-quay");
      await comeBack(p, how, width);
      await AS_THE_SITE(p);
      assert.equal((await p.evalJs(REPLY_ROW)).shown, true, "control: the reply is back before the link's view has opened");
      state.roomGate = null; room.open();
      await p.until(`!!${IN_VIEW(62001)}`, "the Reed Quay's room, opened from its link");
      await new Promise((r) => setTimeout(r, 400));
      await shot1762(p, `fix1-own-room-link-${width}`);
      // CAN FAIL: the link's view opening said "selected-change" and the restored reply was cleared
      assert.equal((await p.evalJs(REPLY_ROW)).shown, true, "THE REPLY IS BACK IN ITS OWN ROOM LINK'S VIEW, and stays as it opens");
      await p.until(`${BOX}.closest("li.cr-say")?.dataset.say === "62001"`, "the box under the line it answers");
      assert.equal(state.said.length, 0, "nothing was sent");
    } finally { await p.close(); }
  });

  test(`POS-1762 FIX (${how}, ${width} wide): a say that lands late keeps the newer draft: another reply chosen meanwhile, with the same words or more, stays that reply`, async () => {
    const WORDS = "invented words, first meant for Moss Tern", MORE = " and a little more, for the opening line";
    const { b, base } = await boot();
    const state = { live: [thread(DEEP_LINES())] };
    landInRoom(state);
    const p = await openPage(b, base, { office: makeOffice(state), width, height, init: CIRCLES });
    const replyTo = async (id, what) => { await p.until(`!!${ROW(id)}?.querySelector("[data-reply]")`, `Reply on ${id}`); await press(p, `${ROW(id)}.querySelector("[data-reply]")`, how, what); await p.until(`${BOX}.closest(".c-voice")?.dataset.say === "${id}"`, `the box under ${id}`); };
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await atWidth(p, width);
      await press(p, FOLD, how, "the replies button");
      await replyTo(61004, "Reply to Moss Tern");
      await p.S("Input.insertText", { text: WORDS });
      // (a) THE SAME WORDS, ANOTHER LINE: the say to Moss Tern is out when Rowan's line is chosen
      let g = hold(); state.okGate = g.gate;
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`document.querySelector("[data-say-send]").disabled`, "the say out");
      await replyTo(61002, "Reply to Rowan, while the say is out");
      state.okGate = null; g.open();
      await p.until(`${HEARD}.shown`, "the late success");
      await shot1762(p, `fix2-same-words-new-reply-${width}`);
      assert.deepEqual({ text: state.said.at(-1).text, reply_to: state.said.at(-1).reply_to }, { text: WORDS, reply_to: 61004 }, "what was said: to Moss Tern");
      // CAN FAIL: the box matched the words said, so it was emptied, and its new reply cleared
      const a = { words: await p.evalJs(BOX_TEXT), reply: await p.evalJs(REPLY_ROW), kept: await keptReply(p) };
      assert.equal(a.words, WORDS, "THE NEWER DRAFT KEEPS ITS WORDS, the same words as were said");
      assert.equal(a.reply.shown, true, "AND THE REPLY CHOSEN SINCE");
      assert.match(a.reply.words, /^replying to Rowan.*: It came in an hour ago\.$/, `to Rowan's line (${a.reply.words})`);
      assert.equal(a.kept, 61002, "kept as it stands");
      assert.equal(await p.evalJs(`${BOX}.closest(".c-voice")?.dataset.say ?? null`), "61002", "the box stays under Rowan's line");
      // (b) MORE WORDS, ANOTHER LINE: the say to Rowan is out when the opening line is chosen and more is typed
      g = hold(); state.okGate = g.gate;
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`document.querySelector("[data-say-send]").disabled`, "the say out");
      await replyTo(61001, "Reply to the opening line, while the say is out");
      await p.evalJs(`(() => { const t = document.querySelector("[data-say-text]"); t.setSelectionRange(t.value.length, t.value.length); return true; })()`);
      await p.S("Input.insertText", { text: MORE });
      state.okGate = null; g.open();
      await p.until(`${HEARD}.shown`, "the late success");
      assert.deepEqual({ text: state.said.at(-1).text, reply_to: state.said.at(-1).reply_to }, { text: WORDS, reply_to: 61002 }, "what was said: to Rowan");
      // CAN FAIL: the words were kept but the reply chosen since was cleared, so the draft became a plain say
      const c = { words: await p.evalJs(BOX_TEXT), reply: await p.evalJs(REPLY_ROW), kept: await keptReply(p) };
      assert.equal(c.words, WORDS + MORE, "the newer words, as typed");
      assert.equal(c.reply.shown, true, "STILL A REPLY: the one chosen since, never a plain say");
      assert.match(c.reply.words, /^replying to (Pica|pica): Has anyone seen the ferry this morning\?$/, `to the opening line (${c.reply.words})`);
      assert.equal(c.kept, 61001, "kept as it stands");
      // (c) an ordinary say: what was said goes, its reply with it
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`${HEARD}.shown && document.querySelector("[data-say-text]").value === ""`, "the say landed");
      assert.deepEqual({ text: state.said.at(-1).text, reply_to: state.said.at(-1).reply_to }, { text: WORDS + MORE, reply_to: 61001 });
      assert.equal((await p.evalJs(REPLY_ROW)).shown, false, "the reply answered goes with its draft");
      assert.equal(await p.evalJs(KEPT("tern-login")), null, "and nothing is kept");
      NO_PRESENCE(state, "late successes with a newer draft");
    } finally { await p.close(); }
  });
}

test("POS-1762 P2 (mouse, 1440 wide): a browser that keeps nothing still lets the reader write and speak: storage that throws breaks nothing, and a refusal still says Not said", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()] };
  const THROWS = `(() => { const S = Storage.prototype, set = S.setItem, get = S.getItem, del = S.removeItem, mine = (k) => String(k).startsWith("pm.conversations.draft");
    S.setItem = function (k, v) { if (mine(k)) throw new DOMException("full", "QuotaExceededError"); return set.call(this, k, v); };
    S.getItem = function (k) { if (mine(k)) throw new DOMException("denied", "SecurityError"); return get.call(this, k); };
    S.removeItem = function (k) { if (mine(k)) throw new DOMException("denied", "SecurityError"); return del.call(this, k); };
    window.__errs = []; addEventListener("error", (e) => __errs.push(String(e.message))); addEventListener("unhandledrejection", (e) => __errs.push(String(e.reason))); })();`;
  const p = await openPage(b, base, { office: makeOffice(state), width: 1440, height: 900, init: THROWS });
  try {
    await p.until(SAY, "the speak box");
    await p.styled();
    await atWidth(p, 1440);
    await press(p, `document.querySelector("[data-say-text]")`, "mouse", "the box");
    await p.S("Input.insertText", { text: "words this browser cannot keep" });
    state.refuseSay = true;
    await press(p, `document.querySelector("[data-say-send]")`, "mouse", "Speak");
    await p.until(`document.querySelector("[data-say-bounce] b")?.textContent === "you just spoke"`, "the refusal");
    assert.match(await p.evalJs(`document.querySelector("[data-say-bounce]").textContent`), /^Not said\. /, "a refusal still says Not said");
    assert.equal(await p.evalJs(`${HEARD}.shown`), false, "and never Said");
    state.refuseSay = false;
    await press(p, `document.querySelector("[data-say-send]")`, "mouse", "Speak");
    await p.until(`${HEARD}.shown`, "the say landed");
    assert.equal(await p.evalJs(BOX_TEXT), "", "the box empties once said, as ever");
    assert.equal(state.said.at(-1).text, "words this browser cannot keep");
    assert.deepEqual(await p.evalJs("window.__errs"), [], "nothing threw");
  } finally { await p.close(); }
});

// P3: a long circle (an opening message and twelve answers) whose newest answer lands after the reader arrived, so the circle holds a reply they have not
// been shown: the case where the replies button used to bring that reply into view. "N new" is the other control on a folded circle; it asks to be
// shown what is new, and still does (test/conversations-circles.test.mjs § B · N NEW). In the one conversation the World's reader draws "View N replies"
// (the tester's words): a pressed control's focus was carried to the thread's circle, at the opened thread's midpoint, and the page scrolled to it.
const P3_LINES = () => [line(70001, "pica", "An invented question that gathers many answers.", 1, { circle: 70001 }),
  ...Array.from({ length: 12 }, (_, i) => line(70002 + i, i % 2 ? "moss-tern" : "ink-wren", `An invented answer, number ${i + 1}, long enough to take a line or two of the pane.`, 2 + i, { reply_to: 70001, circle: 70001 }))];
const P3_NEW = () => line(70020, "pica", "An invented answer that landed after the reader arrived.", 30, { reply_to: 70001, circle: 70001 });
const FOLD3 = `${CARD}.querySelector('button.c-fold[data-fold="s70001"]')`;
// where the reader is: the page's scroll, the pane's, and where the opening message and its replies button stand on screen
const PLACE3 = `(() => { const pane = ${CARD}.querySelector(".c-voices");
  return { page: Math.round(scrollY), pane: Math.round(pane.scrollTop), opener: Math.round(${ROW(70001)}.getBoundingClientRect().top), button: Math.round(${FOLD3}.getBoundingClientRect().top) }; })()`;
// a real press at a control's centre that does not first bring it into view (press above does), so what is measured before it is the reader's place
// (`nearTop`: a point just inside the control's top, for a tall one whose centre is off the screen, as a thread's line is once its thread is open)
async function pressWhereItIs(p, sel, how, what, { nearTop = false } = {}) {
  const at = await p.evalJs(`(() => { const el = ${sel}; const r = el.getBoundingClientRect(); const x = Math.round(r.left + r.width / 2), y = Math.round(${nearTop} ? Math.max(r.top, 0) + 6 : r.top + r.height / 2);
    const hit = document.elementFromPoint(x, y); let why = "";
    for (let e = el; e && !why; e = e.parentElement) { const cs = getComputedStyle(e); if (e.hidden || cs.display === "none" || cs.visibility === "hidden") why = e.tagName + "." + e.className + (e.hidden ? " [hidden]" : " " + cs.display + "/" + cs.visibility); }
    return { x, y, w: Math.round(r.width), h: Math.round(r.height), why, hit: hit ? hit.tagName + "." + hit.className : null, inside: !!hit && (hit === el || el.contains(hit)) }; })()`);
  assert.equal(at.inside, true, `${what}: the centre of the control (${at.x}, ${at.y}; ${at.w}x${at.h}${at.why ? "; not laid out under " + at.why : ""}; hit ${at.hit}) is inside it, on screen`);
  if (how === "touch") {
    await p.S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] });
    await p.S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await p.S("Input.dispatchMouseEvent", { type: "mousePressed", x: at.x, y: at.y, button: "left", clickCount: 1 });
    await p.S("Input.dispatchMouseEvent", { type: "mouseReleased", x: at.x, y: at.y, button: "left", clickCount: 1 });
  }
}

for (const [how, width, height] of [["mouse", 1440, 900], ["touch", 390, 844]]) {
  test(`POS-1762 P3 (${how}, ${width} wide): opening a circle's replies keeps the reader's place, an unseen reply in it too: neither the page nor the pane moves, and the message it opens stays where it was read`, async () => {
    const { b, base } = await boot();
    const state = { live: [thread(P3_LINES())] };
    const p = await openPage(b, base, { office: makeOffice(state), width, height, init: CIRCLES });
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await atWidth(p, width);
      await p.until(`!!${FOLD3}`, "the circle's replies button");
      // an answer lands while the circle is folded: it holds a reply the reader has not been shown
      state.live = [thread([...P3_LINES(), P3_NEW()])];
      await p.poll();
      await p.until(`!!${CARD}.querySelector('[data-new="s70001"]')`, "the folded circle offers what is new");
      // the reader is reading the opening message, its replies button in view (put there before anything is measured)
      await p.evalJs(`(() => { ${FOLD3}.scrollIntoView({ block: "center", behavior: "instant" }); return true; })()`);
      await new Promise((r) => setTimeout(r, 300));
      const before = await p.evalJs(PLACE3);
      await shot1762(p, `p3-before-${width}`);
      await pressWhereItIs(p, FOLD3, how, "the replies button");
      await p.until(`!!${ROW(70020)}`, "the circle opened, its unseen reply drawn");
      await new Promise((r) => setTimeout(r, 600));
      await shot1762(p, `p3-after-${width}`);
      const after = await p.evalJs(PLACE3);
      const fresh = await p.evalJs(`(() => { const row = ${ROW(70020)}, r = row.getBoundingClientRect(), pane = ${CARD}.querySelector(".c-voices").getBoundingClientRect();
        return { isNew: row.classList.contains("is-new"), offScreen: r.top >= Math.min(pane.bottom, innerHeight) - 1 }; })()`);
      assert.equal(await p.evalJs(`${FOLD3}.getAttribute("aria-expanded")`), "true", "the circle is open");
      assert.equal(fresh.isNew, true, "its unseen reply is drawn, marked new");
      // CAN FAIL: the old press brought the unseen reply into view, moving the pane (and the page) off the message being read
      assert.deepEqual(after, before, "OPENING THE REPLIES KEEPS THE READER'S PLACE: the page, the pane, the opening message and its button stand where they were");
      assert.equal(fresh.offScreen, true, "control: the unseen reply sits below what is on screen, so a press that brought it into view would have moved them");
      // folded and opened again, with nothing unseen: in place as well
      await pressWhereItIs(p, FOLD3, how, "the replies button, folding");
      await p.until(`${FOLD3}.getAttribute("aria-expanded") === "false"`, "folded");
      const folded = await p.evalJs(PLACE3);
      await pressWhereItIs(p, FOLD3, how, "the replies button, opening again");
      await p.until(`${FOLD3}.getAttribute("aria-expanded") === "true"`, "open again");
      await new Promise((r) => setTimeout(r, 300));
      assert.deepEqual(await p.evalJs(PLACE3), folded, "a circle with nothing unseen opens in place too");
    } finally { await p.close(); }
  });

  test(`POS-1762 P3 (${how}, ${width} wide, ${READER_FILE ? "the pinned World reader" : "NO reader: the pinned World predates it"}): in the one conversation, "View N replies" keeps the reader's place too`, async () => {
    if (!READER_FILE) return;
    const { b, base } = await boot();
    const state = { live: [thread([...P3_LINES(), P3_NEW()])] };
    const p = await openPage(b, base, { office: makeOffice(state), hash: "#circle-70001", width, height });
    const VIEW = `document.querySelector("[data-selected-card] [data-thread='t-70001'] [data-thread-view]")`;
    const OPENER = `document.querySelector("[data-selected-card] li.cr-say[data-say='70001']")`;
    const PLACE = `(() => { let n = ${OPENER}, s = []; for (let e = n.parentElement; e; e = e.parentElement) if (e.scrollTop) s.push(Math.round(e.scrollTop));
      return { page: Math.round(scrollY), scrolled: s, opener: Math.round(n.getBoundingClientRect().top) }; })()`;
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await AS_THE_SITE(p);
      await atWidth(p, width);
      await p.until(`!!${VIEW}`, "the reader's 'View N replies'");
      await p.evalJs(`(() => { ${VIEW}.scrollIntoView({ block: "center", behavior: "instant" }); return true; })()`);
      await new Promise((r) => setTimeout(r, 300));
      const before = await p.evalJs(PLACE);
      await shot1762(p, `p3-reader-before-${width}`);
      await pressWhereItIs(p, VIEW, how, "View N replies");
      await p.until(`!!document.querySelector("[data-selected-card] li.cr-say[data-say='70020']")`, "the replies, open");
      await new Promise((r) => setTimeout(r, 600));
      await shot1762(p, `p3-reader-after-${width}`);
      // CAN FAIL: the reader carried the pressed control's focus to the thread's circle, at the opened thread's midpoint, and the page scrolled to it
      assert.deepEqual(await p.evalJs(PLACE), before, "\"VIEW N REPLIES\" KEEPS THE READER'S PLACE: the page and the opening message stand where they were");
      // folded again with its line (a real press near the line's top: the open thread is taller than the screen, its circle below it): in place too
      const LINE = `document.querySelector("[data-selected-card] [data-thread='t-70001'] > [data-thread-line]")`;
      await pressWhereItIs(p, LINE, how, "the thread's line, folding", { nearTop: true });
      await p.until(`!!${VIEW}`, "folded");
      await new Promise((r) => setTimeout(r, 300));
      assert.deepEqual(await p.evalJs(PLACE), before, "folding keeps it too");
      // the keyboard is unchanged: Enter on a focused "View N replies" (focused by script here, then a real key) carries focus to the circle, as the reader means it to
      await p.evalJs(`(() => { ${VIEW}.focus({ preventScroll: true }); return true; })()`);
      await p.S("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
      await p.S("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
      await p.until(`!!document.querySelector("[data-selected-card] li.cr-say[data-say='70020']")`, "opened by the keyboard");
      assert.equal(await p.evalJs(`document.activeElement?.hasAttribute("data-thread-dot") === true`), true, "the keyboard's focus followed to the circle");
    } finally { await p.close(); }
  });

  // POS-1762's own-review FIX (3): a control of the reader's that held the focus from before (the keyboard reached it, then the reader scrolled away
  // from it) is put back in focus by the reader's redraw, which scrolled the page to it. Two answers in the long circle have replies of their own,
  // the first answer's near the top, the eleventh's far below.
  test(`POS-1762 FIX (${how}, ${width} wide, ${READER_FILE ? "the pinned World reader" : "NO reader"}): opening a thread keeps the place when another of the reader's controls held the focus from before`, async () => {
    if (!READER_FILE) return;
    const NESTED = () => [...P3_LINES(), P3_NEW(),
      line(70030, "pica", "An invented answer to the first answer.", 40, { reply_to: 70002, circle: 70001 }), line(70031, "ink-wren", "And another, to the first answer.", 41, { reply_to: 70002, circle: 70001 }),
      line(70032, "pica", "An invented answer to the eleventh answer.", 42, { reply_to: 70012, circle: 70001 }), line(70033, "moss-tern", "And another, to the eleventh answer.", 43, { reply_to: 70012, circle: 70001 })];
    const { b, base } = await boot();
    const state = { live: [thread(NESTED())] };
    const p = await openPage(b, base, { office: makeOffice(state), hash: "#circle-70001", width, height });
    const VIEW_OF = (id) => `document.querySelector("[data-selected-card] [data-thread='t-${id}'] > [data-thread-view]")`;
    const PLACE = `(() => { const n = ${IN_VIEW(70002)}, s = []; for (let e = n.parentElement; e; e = e.parentElement) if (e.scrollTop) s.push(Math.round(e.scrollTop));
      return { page: Math.round(scrollY), scrolled: s, answer: Math.round(n.getBoundingClientRect().top) }; })()`;
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await AS_THE_SITE(p);
      await atWidth(p, width);
      await p.until(`!!${VIEW_OF(70001)}`, "the reader's 'View N replies'");
      await pressWhereItIs(p, VIEW_OF(70001), how, "View N replies");
      await p.until(`!!${VIEW_OF(70002)} && !!${VIEW_OF(70012)}`, "the circle open, each answer's own replies folded under it");
      // SET UP BY SCRIPT: the eleventh answer's thread circle holds the focus, as the keyboard leaves it (a "View N replies" focus the reader moves to the
      // thread being opened, so it is not this case), and the reader is at the first answer, far above it
      const DOT_OF = (id) => `document.querySelector("[data-selected-card] [data-thread='t-${id}'] > [data-thread-dot]")`;
      await p.evalJs(`(() => { ${DOT_OF(70012)}.focus({ preventScroll: true }); ${VIEW_OF(70002)}.scrollIntoView({ block: "center", behavior: "instant" }); return true; })()`);
      await new Promise((r) => setTimeout(r, 300));
      const away = await p.evalJs(`(() => { const r = ${DOT_OF(70012)}.getBoundingClientRect(); return { focused: document.activeElement === ${DOT_OF(70012)}, below: r.top >= innerHeight }; })()`);
      assert.deepEqual(away, { focused: true, below: true }, "control: the focused control is out of sight below the reader");
      const before = await p.evalJs(PLACE);
      await shot1762(p, `fix3-prior-focus-before-${width}`);
      await pressWhereItIs(p, VIEW_OF(70002), how, "the first answer's View 2 replies");
      await p.until(`!!${IN_VIEW(70030)}`, "the first answer's replies, open");
      await new Promise((r) => setTimeout(r, 600));
      await shot1762(p, `fix3-prior-focus-after-${width}`);
      // CAN FAIL: the reader put the focus back on the eleventh answer's control, far below, and the page scrolled to it
      assert.deepEqual(await p.evalJs(PLACE), before, "OPENING A THREAD KEEPS THE PLACE when another control held the focus: the page and the answer stand where they were");
    } finally { await p.close(); }
  });
}

// ── POS-1835: the reader keeps their place in the conversation after a reply is sent ─────────────────────────────────────────────────────────────
// Erin Donovan (week 53): "Keep your place in the conversation after you've sent a reply." Leo Hart's diagnosis: sending sends the box home, the pane
// it had opened closes and nothing puts the page back; a pinned room is painted twice on one answer and jumps to its newest line; and `land.own` is "the
// last new reply to arrive, not necessarily yours". So a LONG room (a circle of 25 lines in a pane the page caps), pinned or not, and the answer to the
// reply carries a neighbour's reply too, landing after the reader's in another circle at the room's end. Reply and Speak are REAL input (a mouse click
// at a desk, a touch tap on a phone); Tab and Shift-Tab are real keys. The office's answer is held while the place is read, so the place is the one the
// reader had when they pressed Speak. POS1835_SHOTS (a directory) saves the deciding frames, before and after the send, ahead of the assertions.
const LONG = () => [
  line(61001, "pica", "Has anyone seen the ferry this morning?", 1),
  ...Array.from({ length: 24 }, (_, i) => line(61010 + i, i % 2 ? "moss-tern" : "pica", `Line ${i + 1} of a long morning at the Swallets.`, 2 + i, { reply_to: 61001 })),
  line(61005, "pica", "A second circle, opened here.", 30),
];
async function shot1835(p, name) {
  if (!process.env.POS1835_SHOTS) return;
  const { data } = await p.S("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(process.env.POS1835_SHOTS, `${name}.png`), Buffer.from(data, "base64"));
}
const key = (p, k, shift = false) => ["keyDown", "keyUp"].reduce((q, type) => q.then(() => p.S("Input.dispatchKeyEvent", { type, key: k, code: k, windowsVirtualKeyCode: k === "Tab" ? 9 : 0, modifiers: shift ? 8 : 0 })), Promise.resolve());
// where a line is: its top on the screen, and whether it is on screen (ON_SCREEN: at least its first line, inside its pane and the viewport)
const PLACE = (id) => `(() => { const r = ${ROW(id)}; if (!r) return null; return { top: Math.round(r.getBoundingClientRect().top), shown: ${ON_SCREEN(id)} }; })()`;
const FOCUS = `(() => { const a = document.activeElement; return { reply: a?.getAttribute("data-reply") ?? null, line: a?.closest(".c-voice")?.dataset.say ?? null, inCard: !!${CARD}?.contains(a), body: a === document.body }; })()`;

// Both of the page's views (POS-1666): WITHOUT CIRCLES (the page's first view) a reply lands at the room's end, so the room stays where the reader had it
// on the page, opened at the answered line, and its pane then shows the reader's reply as it always has (POS-1726, "the speaker watches their own voice
// arrive"); WITH CIRCLES the reply lands under the answered line, which stays exactly where the reader had it, the reply showing under it.
for (const view of ["flat", "circles"]) for (const pinned of [false, true]) for (const [how, width, height] of [["mouse", 1440, 900], ["touch", 390, 844]]) {
  const where = pinned ? "a PINNED room" : "a room in the list";
  test(`POS-1835 (${view}, ${how}, ${width} wide, ${where}): after a reply is sent the reader keeps their place in the room, their own reply shows, and the keyboard stays on the answered line`, async () => {
    const { b, base } = await boot();
    // and a quieter room below it, as the page has: the page does not end with the reader's room, so nothing excuses a moved line
    const quay = { ...thread([line(62001, "pica", "Quiet on the Quay.", 1), line(62002, "ink-wren", "The gulls are back.", 2, { reply_to: 62001, circle: 62001 })]), id: "t2-the-quay", place: "the Quay" };
    const state = { live: [thread(LONG()), quay] };
    // the answer brings the reader's reply under line 11 AND a neighbour's reply to the room's last circle, said after it
    state.onSaid = (body, id) => { state.live = [thread([...LONG(), line(id, "human-of-tern-hollow", body.text, 31, { reply_to: body.reply_to, speaker: "Rowan, of Tern Hollow", house: "Tern Hollow", house_slug: "tern-hollow", beside: "moss-tern" }),
      line(id + 50, "ink-wren", "A neighbour answers the second circle at the same moment.", 32, { reply_to: 61005, circle: 61005 })]), quay]; };
    const office = makeOffice(state);
    let release = null;
    const gate = { on: false };
    const held = (method, path, body) => (gate.on && path === "/world/say" && method === "POST" ? new Promise((ok) => { release = ok; }).then(() => office(method, path, body)) : office(method, path, body));
    const pin = pinned ? `if (!sessionStorage.getItem("pos1835.pin")) { localStorage.setItem("pm.conversations.pinned", ${JSON.stringify(ROOM)}); sessionStorage.setItem("pos1835.pin", "1"); }` : FRESH;
    const init = pin + (view === "circles" ? CIRCLES : `localStorage.removeItem("pm.conversations.view");`);
    const p = await openPage(b, base, { office: held, actAs: "moss-tern", width, height, init });
    const name = (when) => `${view}-${pinned ? "pinned" : "list"}-${when}-${width}`;
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await atWidth(p, width);
      if (pinned) await p.until(`!!document.querySelector('[data-held] [data-thread="${ROOM}"]')`, "the room in the pinned box");
      await asHuman(p);
      await p.until(`${BESIDE}.value === "moss-tern" && ${BESIDE}.send`, "the shoulder");
      if (view === "circles") { await p.until(`!!${FOLD}`, "the replies button"); await press(p, FOLD, how, "the replies button"); }
      await p.until(`!!${ROW(61020)}?.querySelector("[data-reply]")`, "Reply on line 11");
      await press(p, `${ROW(61020)}.querySelector("[data-reply]")`, how, "Reply");
      await p.until(`${BOX}.closest(".c-voice")?.dataset.say === "61020"`, "the box under line 11");
      const order = await p.evalJs(`(() => { const words = ${ROW(61020)}.querySelector(".c-said").getBoundingClientRect(); return { words: Math.round(words.bottom), box: Math.round(${BOX}.getBoundingClientRect().top) }; })()`);
      assert.ok(order.box >= order.words, `the box is UNDER the line's words, at a phone's width too (words end at ${order.words}px, the box begins at ${order.box}px)`);
      await p.S("Input.insertText", { text: "it did, I saw it go" });
      gate.on = true;
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      const before = await p.evalJs(PLACE(61020));
      await shot1835(p, name("before-send"));
      // the hold lifts only once it has caught the say: one that leaves the page after the picture would pass a lifted hold unseen, and read as never sent
      for (const t0 = Date.now(); !release && Date.now() - t0 < 5000;) await new Promise((r) => setTimeout(r, 20));
      assert.ok(release, "the say reached the office");
      gate.on = false;
      release();
      await p.until(`${BOX}.parentElement.matches("main") &&!document.querySelector("[data-say-dock]") && !!${ROW(61101)}`, "the box home and the reply drawn");      await new Promise((r) => setTimeout(r, 600));          // every paint of the one answer (a pinned room is painted once per list)
      await shot1835(p, name("after-send"));
      const after = await p.evalJs(PLACE(61020));
      assert.equal(state.said.length, 1); assert.equal(state.said[0].reply_to, 61020, "the reply answered line 11");
      assert.ok(before.shown, `line 11, with the box under it, was on the screen when Speak was pressed (${JSON.stringify(before)})`);
      // the one limit: this room is the page's last, so the page (shorter once the pane closes) and the pane may have no further to scroll
      const ends = await p.evalJs(`(() => { const l = ${CARD}.querySelector(".c-voices"), r = l.getBoundingClientRect(); return { page: Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 1,
        pane: Math.ceil(l.scrollTop + l.clientHeight) >= l.scrollHeight - 1, top: Math.round(r.top), bottom: Math.round(r.bottom) }; })()`);
      if (view === "circles") {
        const held = Math.abs(after.top - before.top) <= 2 || (ends.page && ends.pane && after.top > before.top);
        assert.ok(held, `THE FALSIFIER: line 11 stays where the reader had it (${before.top}px from the top before the send, ${after.top}px after; page at its end ${ends.page}, pane at its end ${ends.pane})`);
      } else {
        // the pane, closed back to its height, opens at the answered line where the reader had it (and then shows the reply at the room's end)
        const held = (ends.top <= Math.max(before.top, 0) + 8 || ends.page) && ends.bottom >= Math.min(before.top + 48, height);
        assert.ok(held, `THE FALSIFIER: the room's pane is still where the reader was reading (line 11 at ${before.top}px before the send, the pane ${ends.top}px to ${ends.bottom}px after; page at its end ${ends.page})`);
      }
      const mine = await p.evalJs(PLACE(61101));
      assert.ok(mine.shown, `the reader's own reply shows, in the pane, on the screen (${JSON.stringify(mine)})`);
      if (view === "circles") assert.ok(mine.top > after.top, "under the line it answers");
      assert.equal(await p.evalJs(`${ROW(61101)}.classList.contains("is-mine")`), true, "and it is marked theirs");
      const focus = await p.evalJs(FOCUS);
      assert.deepEqual({ reply: focus.reply, line: focus.line }, { reply: "61020", line: "61020" }, "the keyboard is on the answered line's Reply, not the top of the page");
      await key(p, "Tab");
      const onward = await p.evalJs(FOCUS);
      assert.ok(onward.inCard && !onward.body, `Tab goes on within the conversation (${JSON.stringify(onward)})`);
      await key(p, "Tab", true);
      assert.deepEqual(await p.evalJs(FOCUS).then((f) => f.reply), "61020", "and Shift-Tab comes back to the line's Reply");
      NO_PRESENCE(state, "Reply, send");
    } finally { await p.close(); }
  });
}

// ── AFTER A SAY THAT WENT TO ANOTHER ROOM (POS-2111) ─────────────────────────
//
// Crimson Lace, testing week 54, 30 December 2026: "When a test message was sent from the conversation page, the 'Show my line' control did not visibly
// take me to the message." They read one conversation and spoke beside a resident who stood in another place, so the line was said there. In a room's
// own tab, and in the one-conversation view, every other room is out of sight, and the button found no line to show.
const AWAY = "t9-aboard-the-post-office";
const away = (lines) => ({ ...thread(lines), id: AWAY, place: "aboard the Post Office", at: { x: 1400, y: 5600 } });
/** The office with that other room in it: the say lands there, and its named reads (`?circle=`, `?room=`) answer for the room that holds the line. */
function officeWithAway(state) {
  state.onSaid = (body, id) => { state.live = [away([line(id, body.handle, body.text, 9)]), thread()]; };
  const office = makeOffice(state);
  return (method, path, body) => {
    const m = /^\/world\/conversations\?(circle|room)=([^&]+)/.exec(path);
    if (!m) return office(method, path, body);
    const want = decodeURIComponent(m[2]), t = state.live.find((x) => (m[1] === "room" ? x.id === want : x.voices.some((v) => String(v.id) === want)));
    if (state.noRead || !t) return { status: 200, body: { now: 1, find: { [m[1]]: want, history: "unavailable", source: "record", note: "no conversation in the record holds it" } } };
    const { voices, ...room } = t, lines = voices.filter((v) => String(v.circle) === want).map((v) => ({ ...v, depth: v.reply_to ? 1 : 0 }));
    return { status: 200, body: { now: 1, find: { circle: Number(want), history: "complete", source: "record", room,
      circle_read: { circle: Number(want), path: [Number(want)], says: lines.length, people: 1, lines, next: null, complete: true, budget: { bytes: 8192, used: 1 } }, sparks: null } } };
  };
}
// the browser's profile is this whole file's, and an earlier test may have left it on "Show circles": each of these sets the plain view itself
const PLAIN = `localStorage.removeItem("pm.conversations.view");`;
const FULL_MODE = `${PLAIN} if (document.documentElement) { document.documentElement.classList.add("c-full"); } else { const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); document.documentElement.classList.add("c-full"); } }); mo.observe(document, { childList: true }); }`;
const VIEWS = { "a room's own tab": { hash: `?room=${encodeURIComponent(ROOM)}&full=1`, init: FULL_MODE }, "the one-conversation view": { hash: "#circle-61001", init: PLAIN }, "the list of every room": { init: PLAIN } };
/** The line, wherever the page draws it: is it on the screen, and is it marked as the reader's? */
const LINE_SEEN = (id) => `(() => { const r = [...document.querySelectorAll('[data-say="${id}"]')].find((x) => x.tagName === "LI" && x.getClientRects().length); if (!r) return null;
  const a = r.getBoundingClientRect(); return { on: a.bottom > 0 && a.top < innerHeight, marked: r.classList.contains("is-mine-flash"), words: r.textContent }; })()`;
/** Ink Wren, who stands aboard the Post Office, says a line while the page shows the Swallets; answers its id. */
async function sayAway(p, state, how, width) {
  await p.until(SAY, "the speak box");
  await p.styled();
  await AS_THE_SITE(p);
  await atWidth(p, width);
  await p.until(`document.querySelector("[data-say-text]").getClientRects().length > 0`, "the box, laid out where this view puts it");
  await chooseVoice(p, "ink-wren");
  await press(p, `document.querySelector("[data-say-text]")`, how, "the box");
  await p.S("Input.insertText", { text: "A line said aboard, while the Swallets is on the screen." });
  await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
  await p.until(`${HEARD}.shown`, "the success");
  return 61100 + state.said.length;
}

for (const [how, width, height] of [["mouse", 1440, 900], ["touch", 390, 844]]) for (const [view, open] of Object.entries(VIEWS)) {
  test(`POS-2111 (${how}, ${width} wide, from ${view}): Show my line opens the conversation the line went to, at the line`, async () => {
    const { b, base } = await boot();
    const state = { live: [thread()] };
    const p = await openPage(b, base, { office: officeWithAway(state), width, height, ...open });
    try {
      const MINE = await sayAway(p, state, how, width);
      assert.match((await p.evalJs(HEARD)).text, /^Said\. Heard aboard the Post Office — one within earshot\./, "the page says where it was heard");
      await press(p, `document.querySelector("[data-say-heard] .c-say-find")`, how, "Show my line");
      await new Promise((r) => setTimeout(r, 900));
      await shot1762(p, `2111-${Object.keys(VIEWS).indexOf(view)}-${width}`);
      await p.until(`${LINE_SEEN(MINE)}?.on && ${LINE_SEEN(MINE)}.marked`, "THE LINE, on the screen and marked", 6000);
      assert.match((await p.evalJs(LINE_SEEN(MINE))).words, /A line said aboard/);
      assert.equal(await p.evalJs(`!!document.querySelector("[data-say-elsewhere]")`), false, "found, so nothing says where else it is");
      // the browser's Back returns to what was being read (the list was never left)
      if (open.hash) {
        const now = await p.evalJs("location.pathname + location.search + location.hash");
        assert.equal(now, view === "a room's own tab" ? `/conversations/?room=${AWAY}&full=1` : "/conversations/", "the address says what is on the screen");
        await p.evalJs("history.back(); true");
        await p.until(`location.search + location.hash === ${JSON.stringify(open.hash)} && !document.querySelector('[data-say="${MINE}"]')?.getClientRects().length`, "Back: the conversation that was being read");
      }
    } finally { await p.close(); }
  });
}

/** A link that opens a tab of its own, pressed: the address the new tab is at (and the tab closed again). */
async function pressNewTab(b, p, sel, how, what) {
  const tabs = async () => (await b.send("Target.getTargets", {})).targetInfos.filter((t) => t.type === "page");
  const had = new Set((await tabs()).map((t) => t.targetId));
  await press(p, sel, how, what);
  for (const t0 = Date.now(); Date.now() - t0 < 6000; await new Promise((r) => setTimeout(r, 100))) {
    const t = (await tabs()).find((x) => !had.has(x.targetId) && /^http/.test(x.url));
    if (t) { await b.send("Target.closeTarget", { targetId: t.targetId }); const u = new URL(t.url); return u.pathname + u.search + u.hash; }
  }
  throw new Error(`${what}: no new tab opened`);
}
for (const [how, width, height] of [["mouse", 1440, 900], ["touch", 390, 844]]) {
  test(`POS-2111 (${how}, ${width} wide): a line the page is never told of is not a press answered by nothing: the box says where it is, with a link to its conversation`, async () => {
    const { b, base } = await boot();
    const state = { live: [thread()] };
    const office = officeWithAway(state);
    state.onSaid = () => {};                                 // the lists never bring the line
    const p = await openPage(b, base, { office, width, height, ...VIEWS["a room's own tab"] });
    try {
      const MINE = await sayAway(p, state, how, width);
      await press(p, `document.querySelector("[data-say-heard] .c-say-find")`, how, "Show my line");
      const ELSE = `document.querySelector("[data-say-elsewhere]")`;
      await p.until(`!!${ELSE}`, "where the line is", 8000);
      await shot1762(p, `2111-nowhere-${width}`);
      assert.match(await p.evalJs(`${ELSE}.textContent`), /^Your line was said aboard the Post Office\. This page can't show it just now\. Open that conversation/);
      assert.deepEqual(await p.evalJs(`(() => { const a = ${ELSE}.querySelector("a"); return [a.getAttribute("href"), a.target, a.getAttribute("aria-label")]; })()`),
        [`/conversations/?full=1#circle-${MINE}`, "_blank", "Open that conversation, in a new tab"]);
      assert.equal(await p.evalJs("location.search"), `?room=${ROOM}&full=1`, "the reader is still where they were reading");
      await press(p, `document.querySelector("[data-say-heard] .c-say-find")`, how, "Show my line, again");
      await new Promise((r) => setTimeout(r, 4600));
      assert.equal(await p.evalJs(`document.querySelectorAll("[data-say-elsewhere]").length`), 1, "said once, however often it is pressed");
      assert.equal(await pressNewTab(b, p, `${ELSE}.querySelector("a")`, how, "Open that conversation"), `/conversations/?full=1#circle-${MINE}`);
    } finally { await p.close(); }
  });

  // POS-2101 (Emily and Kogane of Shard House, testing week 54): "A human on the page has no reply_to and no braces to type."
  test(`POS-2101 (${how}, ${width} wide): a reply to a closed conversation is refused in a person's words, with a press that clears the reply and a link to the closed one; Speak sends`, async () => {
    const { b, base } = await boot();
    const state = { live: [thread()], refuseClosed: true };
    const p = await openPage(b, base, { office: makeOffice(state), width, height, init: PLAIN });
    try {
      await p.until(SAY, "the speak box");
      await p.styled();
      await atWidth(p, width);
      await chooseVoice(p, "moss-tern");
      await OPEN(p);
      await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the line");
      await press(p, `${ROW(61004)}.querySelector("[data-reply]")`, how, "Reply");
      await p.until(`!document.querySelector("[data-say-reply]").hidden`, "the reply target");
      await p.S("Input.insertText", { text: "An answer that came too late." });
      await press(p, `document.querySelector("[data-say-send]")`, how, "Speak");
      await p.until(`!document.querySelector("[data-say-bounce]").hidden`, "the refusal");
      await shot1762(p, `2101-${width}`);
      const said = (await p.evalJs(BOUNCE)).all;
      assert.match(said, /^Not said\. That conversation has closed — it can still be read, but not answered\. To say this as something new where you're speaking now, clear the reply, then press Speak\. Your words are still in the box\./);
      assert.doesNotMatch(said, /reply_to|[{}]|61004/, "no field, no braces, no number");
      assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "An answer that came too late.", "the draft is kept");
      const LINK = `document.querySelector("[data-say-bounce] a")`, FRESH = `document.querySelector("[data-say-bounce] button")`;
      assert.deepEqual(await p.evalJs(`[${LINK}.getAttribute("href"), ${LINK}.target, ${LINK}.getAttribute("aria-label")]`), ["/conversations/?full=1#circle-61004", "_blank", "Read the closed conversation, in a new tab"]);
      assert.equal(state.said.at(-1).reply_to, 61004);
      assert.equal(await pressNewTab(b, p, LINK, how, "Read the closed conversation"), "/conversations/?full=1#circle-61004");
      assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "An answer that came too late.", "and the draft is still here");
      const before = state.said.length;
      assert.equal(await p.evalJs(`${FRESH}.textContent`), "Clear reply");
      await press(p, FRESH, how, "Clear reply");
      await p.until(`document.querySelector("[data-say-reply]").hidden`, "the reply let go");
      const SPEAK = `document.querySelector("[data-say-send]")`;
      assert.deepEqual(await p.evalJs(`[document.querySelector("[data-say-text]").value, document.querySelector("[data-say-bounce]").hidden, document.activeElement === ${SPEAK}]`),
        ["An answer that came too late.", true, true], "the words stay, the refusal goes with the reply, and the keyboard is on Speak");
      assert.equal(await p.evalJs(`(() => { const r = ${SPEAK}.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()`), true, "Speak, which is what to press next, is on the screen");
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(state.said.length, before, "clearing the reply sends nothing: Speak is the one thing that sends");
      await press(p, SPEAK, how, "Speak");
      await p.until(`${HEARD}.shown`, "said");
      assert.deepEqual(state.said.slice(before), [{ handle: "moss-tern", text: "An answer that came too late." }], "the same words, once, answering nothing");
      assert.equal(await p.evalJs(`document.querySelector("[data-say-text]").value`), "", "the box is clean again");
      NO_PRESENCE(state, "a closed conversation, said fresh");
    } finally { await p.close(); }
  });
}

test(`POS-2111 (${READER_FILE ? "the pinned World reader" : "NO reader"}): in the one-conversation view, a reply said in that very conversation is reached too, though the reader keeps its replies folded`, async () => {
  const { b, base } = await boot();
  const state = { live: [thread()] };
  const office = makeOffice(state);
  state.onSaid = (body, id) => { state.live = [thread([...LINES(), line(id, body.handle, body.text, 9, { reply_to: 61001 })])]; };
  const p = await openPage(b, base, { office, width: 1440, height: 900, hash: "#circle-61001", init: PLAIN });
  try {
    await p.until(SAY, "the speak box");
    await p.styled(); await AS_THE_SITE(p); await atWidth(p, 1440);
    await p.until(`!!document.querySelector("[data-selected-card] li.cr-say[data-say='61001']")`, "the reader's conversation");
    await chooseVoice(p, "moss-tern");
    await sendSay(p, "Another answer, in the conversation on the screen.");
    await p.until(`${HEARD}.shown`, "the success");
    const MINE = 61100 + state.said.length;
    await press(p, `document.querySelector("[data-say-heard] .c-say-find")`, "mouse", "Show my line");
    await p.until(`${LINE_SEEN(MINE)}?.on && ${LINE_SEEN(MINE)}.marked`, "THE LINE, on the screen and marked", 6000);
    console.log("# reached at " + await p.evalJs("location.pathname + location.search + location.hash"));
  } finally { await p.close(); }
});

// the independent review of Site #801, F1: a paused page paints nothing, so the tab moved and the old room stayed on the screen
test("POS-2111: paused after speaking, a room's own tab still goes to the line; asking to see it resumes the page", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()] };
  const p = await openPage(b, base, { office: officeWithAway(state), width: 1440, height: 900, ...VIEWS["a room's own tab"] });
  try {
    const MINE = await sayAway(p, state, "mouse", 1440);
    const PAUSED = `document.querySelector("[data-pause]").getAttribute("aria-pressed")`;
    await new Promise((r) => setTimeout(r, 600));                       // the say's own poll has brought the line
    await press(p, `document.querySelector("[data-pause]")`, "mouse", "Pause updates");
    await p.until(`${PAUSED} === "true"`, "paused");
    await press(p, `document.querySelector("[data-say-heard] .c-say-find")`, "mouse", "Show my line");
    await p.until(`${LINE_SEEN(MINE)}?.on && ${LINE_SEEN(MINE)}.marked`, "THE LINE, on the screen and marked", 3000);
    assert.equal(await p.evalJs(PAUSED), "false", "the page updates again, as it does after speaking");
    assert.equal(await p.evalJs(`!!document.querySelector("[data-say-elsewhere]")`), false);
  } finally { await p.close(); }
});

// F2: "Clear reply" goes with the refusal as it is pressed; a keyboard's place is Speak's, not the top of the page
test("POS-2101: from the keyboard alone, 'Clear reply' and then Enter says the words as something new, once", async () => {
  const { b, base } = await boot();
  const state = { live: [thread()], refuseClosed: true };
  const p = await openPage(b, base, { office: makeOffice(state), width: 1440, height: 900, init: PLAIN });
  try {
    await p.until(SAY, "the speak box");
    await p.styled();
    await chooseVoice(p, "moss-tern");
    await p.until(`!!${ROW(61004)}?.querySelector("[data-reply]")`, "Reply on the line");
    await p.evalJs(`${ROW(61004)}.querySelector("[data-reply]").click(); true`);
    await p.until(`!document.querySelector("[data-say-reply]").hidden`, "the reply target");
    await sendSay(p, "An answer that came too late.");
    await p.until(`!!document.querySelector("[data-say-bounce] button")`, "the way to clear the reply");
    const enter = async () => { for (const type of ["keyDown", "keyUp"]) await p.S("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, ...(type === "keyDown" ? { text: "\r" } : {}) }); };
    await p.evalJs(`document.querySelector("[data-say-bounce] button").focus(); true`);
    await enter();
    await p.until(`document.activeElement === document.querySelector("[data-say-send]")`, "the keyboard, on Speak");
    assert.equal(state.said.length, 1, "nothing is sent by clearing the reply");
    await enter();
    await p.until(`${HEARD}.shown`, "said");
    assert.deepEqual(state.said.slice(1), [{ handle: "moss-tern", text: "An answer that came too late." }]);
  } finally { await p.close(); }
});
