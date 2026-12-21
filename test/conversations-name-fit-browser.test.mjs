// conversations-name-fit-browser.test.mjs — POS-1594: on the Conversations overview a message keeps a readable width whatever the length of the names
// attributed to it (the human, the household and the resident beside them), RENDERED on the built site.
//
//   run-heavy node --test test/conversations-name-fit-browser.test.mjs      (a browser test is a heavy run: CRAFT/LANE-DISCIPLINE, STAR-223)
//
// THE BUG (CrimsonLace, week 52 H1 on the Testing site, 14 December 2026): "The published message was compressed into an extremely narrow column,
// wrapping almost one character per line despite substantial unused space within the conversation card." A message row is a grid (conversation-host.css
// § READING A ROOM): who · what they said · when. The names' column was `minmax(8.5rem, auto)`: an auto track grows to the names' whole one-line width
// before the message's `1fr` is given anything, and a message that may break anywhere then has a single character's width left.
//
// WHY A BUILT PAGE: the row's look is three stylesheets together (conversation-host.css, the page's own style island and resident-mention.css, whose
// `.rm` names do not wrap), so this serves dist-town/, where the cascade is the real one (conversations-pause-column-browser.test.mjs's harness).
// THE OFFICE AND THE ROLL ARE INVENTED, in the browser's own requests: GET /api/world/conversations (two rooms talking) and the residents' faces
// (/world-engine/residents-meta.json). Nothing leaves the local server; no resident speaks.
// THE NAMES:
//   · THE REPORTED ATTRIBUTION, as the tester's screenshots show it: "Crimson Lace, of The Maddox House UAT Retest" · beside "Elijah Rowan
//     Hale-Maddox – UAT Poet", and the reported message;
//   · THE LONGEST NAMES THIS BUILD CARRIES (its committed roll, read-only: residents-meta's longest is "Elijah Alistair Ashcroft", 24 characters; its
//     baked human names are none, so a human's caption is the say record's own `speaker`, as on Testing). Testing's own roster was not readable
//     (its /build.json answered an anonymous read 403), so these stand in, and the next ones are longer;
//   · LONGER: a human caption at the page's own 120-character cap, beside a long spaced resident name; and an UNBROKEN stress: a 64-character name
//     with no break in it, as a speaker and beside a human;
//   · NESTED REPLIES (the tester's H2 witness, the same day: "The previously reported desktop narrow-column formatting defect also affects nested
//     replies on the main Conversations page"): the reported human's reply beside the same resident, and the unbroken human's, each set in under
//     the message it answers, opened as a reader opens them (a real press on "1 reply").
// WHAT IT PROVES, at 1440 and at 390, for every message: the whole authored message is drawn (never cut), inside its row and its card, at a READABLE
// width (desktop: at least half the row and 22em, some 50 characters of the page's face, inside the usual 45–75 of a readable line; the old
// layout left these messages 0 px, an opening row with the build's longest real name has 26em, and a reply is set in by its circle's line;
// phone: the row's whole width, as before); every name is inside the row, each face beside its own name (never on a line of its own) and
// "· beside" never broken; a resident's name is the site's mention as ever (resident-name.mjs's shortened name when it is long, the whole one its
// title: the identity rules are not this repair's); a row with a normal name keeps its 8.5rem name column at 1440 (the rows still line up), and
// the build's longest real name stays whole on one line there; the time stays on the message's first line at the row's right; Reply and Open stay
// under the message; the beside resident keeps its face and its name.
// WITHOUT dist-town the test SKIPS and says so; WITH built pages and no browser it FAILS (built-pages cannot turn a skip into a pass).

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, launch } from "./helpers/chrome.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist-town");
const SKIP = existsSync(join(DIST, "conversations", "index.html")) ? false : "no built pages (dist-town/): nothing to render";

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

// THE NAMES (see the head)
const REPORTED = { human: "human-of-the-maddox-house-uat-retest", speaker: "Crimson Lace, of The Maddox House UAT Retest", beside: "elijah-rowan-hale-maddox", besideName: "Elijah Rowan Hale-Maddox – UAT Poet",
  said: "Good morning from the Town Centre. Standing beside Elijah today as we begin our Week 52 testing." };
const LONGEST_BUILT = { handle: "the-stone-and-the-lark", name: "Elijah Alistair Ashcroft" };
const CAP_CAPTION = ("Marigold Seraphina Beaumont-Featherstonehaugh, of The Very Long and Winding House at the Far End of the Lantern Quay Retest").slice(0, 120);
const LONG_SPACED = { handle: "wilhelmina-long-name", name: "Wilhelmina Theodora Augustina Cavendish-Montgomery of the Upper Lantern Quay – Poet" };
const UNBROKEN = { handle: "unbroken-name", name: "Featherstonehaughcholmondeleymarjoribankswolstenholmebartholomews" };   // 64 characters, no break in it
const NORMAL = { handle: "elm-e", name: "Elm" };
const ROLL = Object.fromEntries([[REPORTED.beside, REPORTED.besideName], [LONGEST_BUILT.handle, LONGEST_BUILT.name], [LONG_SPACED.handle, LONG_SPACED.name], [UNBROKEN.handle, UNBROKEN.name], [NORMAL.handle, NORMAL.name]]
  .map(([h, name], i) => [h, { name, avatar: null, color: ["#c9773a", "#5f8fd0", "#7aa35b", "#b0679e", "#c4a35a"][i], household: "Invented House", home: null }]));

const MIN = 60_000;
const SAID = "A line of ordinary length, the kind a resident says on a quay in the evening, long enough to need a few lines on a phone and one or two on a desk.";
function townAnswer() {
  const T0 = Date.now() - 30 * MIN;
  let vid = 94000;
  const voice = (handle, said, k, extra = {}) => ({ id: ++vid, handle, standing: /^human-of-/.test(handle) ? "household/human" : "the-town/resident", said, at: new Date(T0 + k * MIN).toISOString(), ...extra });
  const room = (id, place, voices) => ({ id, live: true, place, at: { x: 0, y: 0 }, started: voices[0].at, latest: voices.at(-1).at, voice_count: voices.length, participants: [...new Set(voices.map((v) => v.handle))], voices });
  return { now: 1, earshot_m: 60, settlement_since: new Date(Date.now() - 6 * 60 * MIN).toISOString(), closed: [], pinned: [], earlier: { source: "memory", remaining: 0, before: null },
    live: [
      room("t-quay", "the Quay Reach, the Town Centre", [
        voice(NORMAL.handle, SAID, 1),
        voice(REPORTED.human, REPORTED.said, 2, { speaker: REPORTED.speaker, house: "The Maddox House UAT Retest", house_slug: "the-maddox-house-uat-retest", beside: REPORTED.beside }),
        voice(LONGEST_BUILT.handle, SAID, 3),
        // H2's witness: the human's reply beneath the original message, beside the same resident (a NESTED reply, drawn when its circle opens)
        voice(REPORTED.human, REPLY_SAID, 3.5, { speaker: REPORTED.speaker, house: "The Maddox House UAT Retest", house_slug: "the-maddox-house-uat-retest", beside: REPORTED.beside, reply_to: 94001 }),
      ]),
      room("t-long", "the Far End of the Lantern Quay", [
        voice("human-of-very-long-house", SAID, 4, { speaker: CAP_CAPTION, house: "The Very Long House", house_slug: "very-long-house", beside: LONG_SPACED.handle }),
        voice(UNBROKEN.handle, SAID, 5),
        // the unbroken names on a nested reply too
        voice("human-of-unbroken-house", SAID, 6, { speaker: `${UNBROKEN.name}, of ${UNBROKEN.name}`.slice(0, 120), house: UNBROKEN.name, house_slug: "unbroken-house", beside: UNBROKEN.handle, reply_to: 94006 }),
        voice(NORMAL.handle, SAID, 7),
      ]),
    ] };
}
const REPLY_SAID = "Replying beneath the first message, still beside Elijah, to see how a reply sits in the overview on a desk and on a phone.";
const ROOT_ROWS = 6, ALL_ROWS = 8;

// POS-1666: `view` is the page's one choice as this browser keeps it ("circles", or "flat": without circles, the page's first view)
async function openPage(b, base, { width, height, mobile, view }) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("pm.conversations.view", ${JSON.stringify(view)}); } catch (e) { /* about:blank has none */ }` });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  const json = (requestId, value) => S("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "cache-control", value: "no-store" }],
    body: Buffer.from(JSON.stringify(value)).toString("base64") }).catch(() => {});
  const listener = (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    const u = new URL(request.url);
    if (u.origin === base && u.pathname === "/api/world/conversations" && request.method === "GET" && !/[?&](room|circle|before)=/.test(u.search)) return json(requestId, townAnswer());
    if (u.origin === base && u.pathname === "/world-engine/residents-meta.json") return json(requestId, { residents: ROLL });
    const local = u.origin === base && !u.pathname.startsWith("/api/");
    (local ? S("Fetch.continueRequest", { requestId }) : S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" })).catch(() => {});
  };
  b.listeners.push(listener);
  const loaded = new Promise((ok) => { const l = (m) => { if (m.sessionId === sessionId && m.method === "Page.loadEventFired") { b.listeners.splice(b.listeners.indexOf(l), 1); ok(); } }; b.listeners.push(l); });
  const nav = await S("Page.navigate", { url: base + "/conversations/" });
  assert.equal(nav.errorText, undefined, `the page did not open: ${nav.errorText}`);
  await loaded;
  const evalJs = async (expression) => {
    const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const until = async (expr, what, ms = 15_000) => {
    const end = Date.now() + ms;
    for (;;) { if (await evalJs(expr)) return; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 80)); }
  };
  if (mobile) await S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  /** A real press at the centre of the element `expr` finds, which must be the thing under it: a mouse press at a desk, a touch tap on a phone.
   *  It is measured after the scroll that brings it into view has settled. The page measures in the layout viewport and input lands in the
   *  visual one, which on a phone can sit lower (seen: 230 px), so the press is placed in the visual viewport's own coordinates. */
  const click = async (expr, what) => {
    await evalJs(`(() => { const e = ${expr}; if (e) e.scrollIntoView({ block: "center", behavior: "instant" }); return !!e; })()`);
    await evalJs(`new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))))`);
    const c = await evalJs(`(() => { const e = ${expr}; if (!e || !e.getClientRects().length) return null;
      const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y);
      const vv = window.visualViewport; return { x: x - (vv ? vv.offsetLeft : 0), y: y - (vv ? vv.offsetTop : 0), hit: !!hit && (hit === e || e.contains(hit)) }; })()`);
    assert.ok(c?.hit, `${what} is not under its own centre`);
    if (mobile) {
      await S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: c.x, y: c.y }] });
      await S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else for (const type of ["mousePressed", "mouseReleased"]) await S("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, button: "left", clickCount: 1 });
  };
  return { evalJs, until, click, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await S("Target.closeTarget", { targetId }).catch(() => {}); } };
}

// every drawn message, measured: its row, its card, its words, its names, its time and its actions, in CSS px
const ROWS = `(() => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  return [...document.querySelectorAll("[data-live] .c-thread li.c-voice")].map((li) => {
    const said = li.querySelector(":scope > .c-said"), who = li.querySelector(":scope > .c-voice-who"), ago = li.querySelector(":scope > .c-ago"), acts = li.querySelector(":scope > .c-acts");
    const card = li.closest(".c-thread"), beside = who.querySelector(".c-beside");
    const names = [...who.querySelectorAll(".c-who")].map((n) => ({ text: n.textContent.trim(), box: box(n), rm: n.classList.contains("rm"), lines: (n.querySelector(".rm-name") ?? n).getClientRects().length }));
    return { key: li.getAttribute("data-key"), nested: !!li.closest(".c-kids"), row: box(li), card: box(card), said: { text: said.textContent, box: box(said), scroll: said.scrollWidth, client: said.clientWidth, em: parseFloat(getComputedStyle(said).fontSize),
        lineHeight: parseFloat(getComputedStyle(said).lineHeight) },
      who: box(who), names, ago: ago && box(ago), acts: acts && { box: box(acts), words: [...acts.querySelectorAll(".c-act")].map((a) => (a.getAttribute("aria-label") || a.textContent).trim().split(" ")[0]) },   // each by its name's first word (POS-1726: Open is an icon)
      beside: beside && { lead: beside.firstChild.textContent.trim(), name: beside.querySelector(".c-who")?.textContent.trim() ?? null, title: beside.querySelector(".c-who")?.getAttribute("title") ?? null,
        face: !!beside.querySelector(":scope > .c-face"), handle: beside.getAttribute("data-beside"),
        // the lead's own lines ("· beside" must not break) and the resident's face against their name
        leadLines: (() => { const rg = document.createRange(); rg.selectNodeContents(beside.firstChild); return new Set([...rg.getClientRects()].map((q) => Math.round(q.top))).size; })(),
        faceBox: beside.querySelector(":scope > .c-face") && box(beside.querySelector(":scope > .c-face")), nameBox: beside.querySelector(".c-who") && box(beside.querySelector(".c-who")),
        // POS-1548: the first line the beside name's text is drawn on (on a phone the name runs on under the caption and wraps back to its edge, so the
        // face is beside the name's first letters, not left of its whole box; a desk keeps the name's column and is held to its box, as before)
        nameFirst: (() => { const n = beside.querySelector(".c-who"); if (!n) return null; const rg = document.createRange(); rg.selectNodeContents(n.querySelector(".rm-name") ?? n);
          const q = [...rg.getClientRects()].find((x) => x.width > 0); return q ? { left: q.left, right: q.right, top: q.top, bottom: q.bottom } : null; })() },
      // the speaker's face against the speaker's name (the face rides beside the name, never on a line of its own)
      speakerFace: who.querySelector(":scope > .c-face") && box(who.querySelector(":scope > .c-face")), speakerName: who.querySelector(":scope > .c-who") && box(who.querySelector(":scope > .c-who")),
      // POS-1666: without circles a reply says whom it answers under its name ("↩ to …"), in the names' cell
      marker: who.querySelector(":scope > .c-reply-to") && box(who.querySelector(":scope > .c-reply-to")),
      padRight: parseFloat(getComputedStyle(li).paddingRight),
      pane: (() => { const p = li.closest(".c-voices"); return { scroll: p.scrollWidth, client: p.clientWidth }; })() };
  });
})()`;
const AUTHORED = (() => { const t = townAnswer(); return new Set(t.live.flatMap((r) => r.voices.map((v) => v.said))); })();
const inside = (inner, outer, slack = 0.5) => inner.left >= outer.left - slack && inner.right <= outer.right + slack;

let server = null, browser = null, base = null;
const chrome = SKIP ? null : findChrome();
async function setup() {
  if (browser) return;
  assert.ok(chrome, "built pages exist but no Chrome was found (set CHROME_BIN): this must fail, not skip");
  if (!server) { server = await serveDist(); base = `http://127.0.0.1:${server.address().port}`; }   // POS-1526: one server, never orphaned by a failed launch
  browser = await launch(chrome);
}
after(async () => { await browser?.close(); server?.close(); });

// POS-1666: in both of the page's views. With circles, as POS-1594 measured it (the replies opened by a real press); without circles (the page's first
// view), every message at once, each reply in its place in time with "↩ to …" under its name, which must squeeze neither its words nor its names
for (const [label, width, height, mobile, view] of [["1440", 1440, 900, false, "circles"], ["390", 390, 844, true, "circles"], ["1440", 1440, 900, false, "flat"], ["390", 390, 844, true, "flat"]]) {
  const flat = view === "flat";
  test(`at ${label}${flat ? ", without circles" : ""}: every message keeps a readable width beside the reported, the longest and an unbroken name, inside its card, with its names, time and actions in place`, { skip: SKIP }, async () => {
    await setup();
    const p = await openPage(browser, base, { width, height, mobile, view });
    try {
      // the rows, and the faces landed (the beside resident is drawn as the site's mention, .rm, as on the town)
      await p.until(`document.querySelectorAll("[data-live] .c-thread li.c-voice").length === ${flat ? ALL_ROWS : ROOT_ROWS} && document.querySelectorAll("[data-live] .c-beside .rm").length === ${flat ? 4 : 2}`, flat ? "every message, with the beside residents as mentions" : "the opening messages, with the beside residents as mentions");
      // each room's replies, opened as a reader opens them: a real press on its "1 reply" (without circles there is nothing to open)
      if (!flat) for (const room of ["t-quay", "t-long"]) {
        const fold = `[...document.querySelectorAll("[data-live] .c-thread")].find((t) => t.textContent.includes(${JSON.stringify(room === "t-quay" ? "the Quay Reach" : "the Far End")}))?.querySelector("button.c-fold[aria-expanded='false']")`;
        await p.click(fold, `${room}'s replies button`);
      }
      const drawn = `({ rows: document.querySelectorAll("[data-live] .c-thread li.c-voice").length, nested: document.querySelectorAll("[data-live] .c-kids li.c-voice").length,
        mentions: document.querySelectorAll("[data-live] .c-beside .rm").length, folds: [...document.querySelectorAll("[data-live] button.c-fold")].map((b) => b.getAttribute("aria-expanded")) })`;
      await p.until(`(() => { const d = ${drawn}; return d.rows === ${ALL_ROWS} && d.nested === ${flat ? 0 : 2} && d.mentions === 4; })()`, flat ? "every message, none set in" : "the two nested replies drawn")
        .catch(async (e) => { throw new Error(`${e.message}: ${JSON.stringify(await p.evalJs(drawn))}`); });
      const rows = await p.evalJs(ROWS);
      assert.equal(rows.length, ALL_ROWS);
      if (!flat) {
        assert.equal(rows.filter((r) => r.nested).length, 2, "two nested replies measured");
        assert.ok(rows.filter((r) => r.nested).every((r) => r.row.left > rows.find((x) => !x.nested).row.left + 4), `at ${label}: the nested replies are not set in`);
      } else {
        // the same two replies, in their place in time, each saying whom it answers; nothing set in
        assert.equal(rows.filter((r) => r.marker).length, 2, "two replies, each with its marker");
        assert.ok(rows.every((r) => Math.abs(r.row.left - rows[0].row.left) <= 0.5), `at ${label}: without circles nothing is set in`);
        for (const r of rows.filter((x) => x.marker)) assert.ok(inside(r.marker, r.row) && inside(r.marker, r.who), `at ${label}: a reply's marker runs out of its names' cell`);
      }
      for (const r of rows) r.nested = r.nested || !!r.marker;      // a reply, either way: Open sits on an opening message only
      for (const r of rows) {
        const why = `at ${label}, the row of ${r.names.map((n) => JSON.stringify(n.text)).join(" · ")}`;
        assert.ok(AUTHORED.has(r.said.text), `${why}: the message drawn is not the whole authored one`);
        assert.ok(r.said.scroll <= r.said.client + 1, `${why}: the message's words run past their own box`);
        assert.ok(inside(r.said.box, r.row) && inside(r.said.box, r.card), `${why}: the message is not inside its row and card`);
        assert.ok(r.pane.scroll <= r.pane.client + 1, `${why}: the pane scrolls sideways (${r.pane.scroll} > ${r.pane.client})`);
        // READABLE: the width the words are given, measured
        const floor = mobile ? 0.9 * r.row.width : Math.max(0.5 * r.row.width, 22 * r.said.em);
        assert.ok(r.said.box.width >= floor, `${why}: THE MESSAGE IS SQUEEZED to ${r.said.box.width.toFixed(0)} px (${(r.said.box.width / r.said.em).toFixed(1)}em) of a ${r.row.width.toFixed(0)} px row; it needs ${floor.toFixed(0)}`);
        for (const n of r.names) assert.ok(inside(n.box, r.row), `${why}: the name ${JSON.stringify(n.text)} runs out of the row (${n.box.left.toFixed(0)}–${n.box.right.toFixed(0)} in ${r.row.left.toFixed(0)}–${r.row.right.toFixed(0)})`);
        assert.ok(inside(r.who, r.row), `${why}: the names' cell runs out of the row`);
        // TIDY NAMES: each face beside its own name (it shares the name's lines, to the right of it nothing, to its left the name), and "· beside" whole
        const beside = (face, name) => face && name && face.bottom > name.top + 1 && face.top < name.bottom - 1 && face.right <= name.left + 1;
        assert.ok(beside(r.speakerFace, r.speakerName), `${why}: the speaker's face is not beside the speaker's name`);
        if (r.beside) {
          assert.equal(r.beside.leadLines, 1, `${why}: "· beside" is broken across lines`);
          // (POS-1548: on a phone beside the name's first letters, the name running on under the caption; at a desk beside its column, as ever)
          assert.ok(mobile ? beside(r.beside.faceBox, r.beside.nameFirst) : beside(r.beside.faceBox, r.beside.nameBox), `${why}: the beside resident's face is not beside ${mobile ? "the first letters of " : ""}their name`);
          assert.ok(inside(r.beside.nameBox, r.who), `${why}: the beside name runs out of the names' cell`);
        }
        // the time on the message's first line, at the row's right; Reply and Open under the words
        assert.ok(r.ago, `${why}: no time`);
        assert.ok(Math.abs(r.ago.right - (r.row.right - r.padRight)) <= 1, `${why}: the time is not at the row's right`);
        assert.ok(r.ago.top < r.said.box.top + r.said.lineHeight, `${why}: the time fell below the message's first line`);
        // an opening message carries Open under its words; a nested reply carries none (Open sits on an opening message; Reply needs a signed-in
        // reader), and whatever it carries sits under its words too
        if (!r.nested) assert.ok(r.acts && r.acts.words.includes("Open"), `${why}: no Open`);
        if (r.acts) assert.ok(r.acts.box.top >= r.said.box.bottom - 1 && inside(r.acts.box, r.row), `${why}: the actions are not under the message, inside the row`);
      }
      // the beside attribution: its words, its resident's face and name (the mention)
      const besides = rows.filter((r) => r.beside).map((r) => r.beside);
      // the whole name, shown, or (the mention's own rule for a long one) shortened with its whole name as the title
      const wholeOrShortened = (b, whole) => b.name === whole || (b.name.endsWith("…") && b.title === whole && whole.startsWith(b.name.slice(0, -1).trimEnd()));
      // in drawing order: the reported human's nested reply (its circle sits under the message it answers), their opening message, the long
      // caption's, and the unbroken human's nested reply
      // (POS-1666: without circles each reply is in its place in time, so the drawing order is the order said; the same four are drawn)
      if (flat) besides.sort((x, y) => [REPORTED.beside, LONG_SPACED.handle, UNBROKEN.handle].indexOf(x.handle) - [REPORTED.beside, LONG_SPACED.handle, UNBROKEN.handle].indexOf(y.handle));
      assert.deepEqual(besides.map((b) => [b.handle, b.lead, b.face]), [[REPORTED.beside, "· beside", true], [REPORTED.beside, "· beside", true], [LONG_SPACED.handle, "· beside", true], [UNBROKEN.handle, "· beside", true]]);
      for (const [b, whole] of [[besides[0], REPORTED.besideName], [besides[1], REPORTED.besideName], [besides[2], LONG_SPACED.name], [besides[3], UNBROKEN.name]])
        assert.ok(wholeOrShortened(b, whole), `at ${label}: the beside resident is named ${JSON.stringify(b.name)} (title ${JSON.stringify(b.title)}), not ${JSON.stringify(whole)}`);
      assert.equal(besides[0].name, REPORTED.besideName, "the reported beside name is short enough to be shown whole, as on Testing");
      assert.ok(rows.some((r) => r.names.some((n) => n.text === REPORTED.speaker)), "the reported human's caption is drawn");
      // a normal name keeps the column it had (8.5rem at a desk: the rows' messages still start together)
      if (!mobile) {
        const rem = await p.evalJs(`parseFloat(getComputedStyle(document.documentElement).fontSize)`);
        const normal = rows.filter((r) => r.names.length === 1 && r.names[0].text === NORMAL.name);
        assert.equal(normal.length, 2);
        for (const r of normal) assert.ok(Math.abs(r.who.width - 8.5 * rem) <= 1, `at ${label}: a normal name's column is ${r.who.width} px, not 8.5rem`);
        // and the town's longest real name is still drawn whole, on one line
        const longest = rows.flatMap((r) => r.names).find((n) => n.text === LONGEST_BUILT.name);
        assert.ok(longest, "the build's longest real name is drawn whole");
        assert.equal(longest.lines, 1, `at ${label}: the build's longest real name wraps (${longest.lines} lines)`);
      }
    } finally { await p.close(); }
  });
}
