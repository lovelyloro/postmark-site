// spark-recounting-links-browser.test.mjs — UI-91: a plain https address in a Spark's recounting is a link, on its card and its page.
//
//   node --test test/spark-recounting-links-browser.test.mjs        (a browser test: run it through the heavy queue, `run-heavy`)
//
// LAW (Wright, UI-91): "On the spark's page and card, a plain `https://` address in a recounting becomes a link, the same way the event page now
// does, and nothing else: no markup, no embedded pictures. An address with a `#` in it is linked whole. The text around it is unchanged, and
// paragraphs stay apart." The event page's way is src/lib/text-links.mjs's linkedText (UI-85), and its own rules are test/text-links.test.mjs's.
//
// What can go wrong on a CARD and nowhere else: the whole card is one link (CORE-121), its headline anchor's ::after stretched over the card at
// z-index 1. An address under it would draw as a link and never take the pointer. So every card here is pressed with a REAL mouse at the address's
// own centre, which must be the address itself, and the new tab it opens is followed to the page it lands on, fragment included.
//
// The pages are the real ones (/sparks/, a Spark's own page, an event page), copied into a scratch Astro project inside node_modules with their
// data imports pointed at INVENTED data, and built with Astro's own programmatic build, as test/event-pages.test.mjs does. Every address is
// under .invalid and every request the browser makes for one is answered by this file; nothing real is read, and no resident acts.
// UI91_SHOTS=<folder> saves the card's and the page's full frames, at 390 and 1440, tagged UI91_SHOT_TAG.

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, launch } from "./helpers/chrome.mjs";
import { fetchSparks } from "../tools/lib/fetch-town-data.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

// ── the invented Sparks ──────────────────────────────────────────────────────────────────────────────────────────────────
const MAP = "https://maps.links.invalid/quay?walk=1&lamp=on#the-lamp";
const END = "https://second.links.invalid/end";
// a recounting with an address (query and fragment) early, so the compact card's three lines show it; a second paragraph with markup, the
// schemes that are NOT linked, and a second https address before a full stop
const RECOUNT = `The map is at ${MAP}, by the quay.\nA second paragraph: <b>not bold</b>, <img src="x" onerror="alert(1)">, http://plain.links.invalid/no and javascript:alert(1) stay text; ${END}.`;
const MAP_ID = "linkkeeper-test/the-map", PLAIN_ID = "linkkeeper-test/plain-words", BARE_ID = "linkkeeper-test/no-words";
const SLICE = "supperkeeper-test/the-last-slice", SUPPER = "supperkeeper-test/harvest-supper-test";

const FX = JSON.parse(readFileSync(join(ROOT, "test/fixtures/events.sample.json"), "utf8"));
// the supper's unpictured gallery Spark carries the same recounting on THIS file's parse (the fixture file is not touched)
const slice = FX.events.evidence[SUPPER].event.evidence.gallery.sparks.find((s) => s.id === SLICE);
slice.recounting = RECOUNT;

// the Spark register as the office serves it (GET /world2/marks?all=true&full=true), read by the build's own ingest
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, statusText: String(status), headers: { get: () => null }, json: async () => body });
const MARK = (slug, over = {}) => ({ id: `uuid-${slug}`, slug, kind: "spark", owner: slug.split("/")[0], household: `hh:${slug.split("/")[0]}-house`, status: "standing", locked_window: 55, parent: null, geometry: null, body: `${slug} (invented)`, data: {}, ...over });
const MARKS = [
  MARK(MAP_ID, { body: "The map to the lamp (invented)", data: { recounting: RECOUNT, experienced_at: "2026-11-10T20:00:00.000Z" } }),
  MARK(PLAIN_ID, { body: "Plain words (invented)", data: { recounting: "Nothing to follow here, only words.\nAnd a second line." } }),
  MARK(BARE_ID, { body: "No words (invented)", data: {} }),
];
const office = async (url) => { const u = new URL(url); return u.pathname === "/world2/marks" ? json(200, { what: "marks", count: MARKS.length, marks: MARKS }) : json(404, { error: "bounce", code: 404 }); };
const REGISTER = (await fetchSparks({ apiBase: "https://office.invalid", fetchImpl: office, retries: 1 })).sparks;

// ── the build ────────────────────────────────────────────────────────────────────────────────────────────────────────────
let OUT = null, DIST = null;
before(async () => {
  OUT = mkdtempSync(join(ROOT, "node_modules", ".ui91-spark-links-test-"));
  const src = join(OUT, "town", "pages"), data = join(OUT, "data");
  for (const d of [join(src, "events", "[host]"), join(src, "sparks"), data, join(OUT, "public")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(data, "calendar.json"), JSON.stringify(FX.calendar));
  writeFileSync(join(data, "events.json"), JSON.stringify(FX.events));
  writeFileSync(join(data, "sparks.json"), JSON.stringify(REGISTER));
  const point = (t) => t.replaceAll('"@/data/postmark/calendar.json"', JSON.stringify(join(data, "calendar.json"))).replaceAll('"@/data/postmark/events.json"', JSON.stringify(join(data, "events.json"))).replaceAll('"@/data/postmark/sparks.json"', JSON.stringify(join(data, "sparks.json")));
  for (const rel of ["events/[host]/[slug].astro", "sparks/index.astro", "sparks/[...id].astro"]) writeFileSync(join(src, rel), point(readFileSync(join(ROOT, "town/pages", rel), "utf8")));
  const { build } = await import("astro");
  await build({
    root: ROOT, configFile: false, srcDir: join(OUT, "town"), outDir: join(OUT, "dist"), publicDir: join(OUT, "public"), site: "https://postmark.town",
    logLevel: "silent", vite: { resolve: { alias: [{ find: "@", replacement: join(ROOT, "src") }] }, logLevel: "silent" },
  });
  DIST = join(OUT, "dist");
});
after(() => { if (OUT) rmSync(OUT, { recursive: true, force: true }); });   // the scratch folder this file made itself, and nothing else

const built = (...segs) => { const f = join(DIST, ...segs, "index.html"); assert.ok(existsSync(f), `${segs.join("/")} was not built`); return readFileSync(f, "utf8"); };
const cardOf = (html, id) => { const i = html.indexOf(`data-spark="${id}"`); assert.ok(i >= 0, `no card for ${id}`); return html.slice(i, html.indexOf("</article>", i)); };
const recountingOf = (card) => /<p class="spark-recounting"[^>]*data-spark-recounting[^>]*>([\s\S]*?)<\/p>/.exec(card)?.[1] ?? null;
const PAGES = {
  "the /sparks/ gallery's compact card": () => cardOf(built("sparks"), MAP_ID),
  "the Spark's own page": () => cardOf(built("sparks", ...MAP_ID.split("/")), MAP_ID),
  "the event page's gallery card": () => cardOf(built("events", ...SUPPER.split("/")), SLICE),
};

test("UI-91 BUILT: the recounting's https addresses are links, whole (query and # included), on the card, the compact card and the page; the words around them and the paragraph break are unchanged", () => {
  const A = (u) => `<a href="${u.replaceAll("&", "&amp;")}" rel="noopener noreferrer nofollow" target="_blank">${u.replaceAll("&", "&amp;")}</a>`;
  for (const [where, card] of Object.entries(PAGES)) {
    const r = recountingOf(card());
    assert.ok(r, `${where}: no recounting drawn`);
    assert.ok(r.includes(`The map is at ${A(MAP)}, by the quay.\nA second paragraph:`), `${where}: the first address, whole, with its words and the paragraph break as written: ${r}`);
    assert.ok(r.endsWith(`stay text; ${A(END)}.`), `${where}: the closing address, its full stop outside the link: ${r}`);
    assert.equal((r.match(/<a\b/g) ?? []).length, 2, `${where}: exactly the two https addresses are links`);
  }
});

test("UI-91 BUILT: nothing else becomes markup: tags stay literal text, and http:// and javascript: stay words", () => {
  for (const [where, card] of Object.entries(PAGES)) {
    const r = recountingOf(card());
    assert.ok(r.includes("&lt;b&gt;not bold&lt;/b&gt;"), `${where}: the writer's <b> is literal text`);
    assert.ok(r.includes("&lt;img src=&quot;x&quot; onerror=&quot;alert(1)&quot;&gt;"), `${where}: the writer's <img> is literal text, no picture`);
    assert.ok(r.includes("http://plain.links.invalid/no and javascript:alert(1) stay text"), `${where}: http:// and javascript: are not links`);
    assert.doesNotMatch(r, /<(?!a\b|\/a>)/, `${where}: no tag but the two links`);
  }
});

test("UI-91 BUILT: a recounting with no address is the same words, unlinked; a Spark with none draws no recounting", () => {
  const html = built("sparks");
  assert.equal(recountingOf(cardOf(html, PLAIN_ID)), "Nothing to follow here, only words.\nAnd a second line.", "plain words, as served");
  assert.equal(recountingOf(cardOf(built("sparks", ...PLAIN_ID.split("/")), PLAIN_ID)), "Nothing to follow here, only words.\nAnd a second line.", "and on its page");
  assert.equal(cardOf(html, BARE_ID).includes("data-spark-recounting"), false, "no recounting, no recounting paragraph");
  // the compact card is still the compact card: its recounting clamped by style, and the Spark's own page still has every word
  assert.match(cardOf(html, MAP_ID), /^data-spark="[^"]+"[^>]*\sdata-spark-compact[\s>=]/, "the gallery's card for it is compact");
});

// ── in a browser ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
function serveBuilt() {
  const server = http.createServer((req, res) => {
    let file = normalize(join(DIST, decodeURIComponent((req.url || "/").split("?")[0])));
    if (!file.startsWith(DIST + sep) && file !== DIST) { res.writeHead(403); return res.end(); }
    try { if (statSync(file).isDirectory()) file = join(file, "index.html"); } catch { /* maybe a file */ }
    if (!existsSync(file)) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("not found"); }
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" }); res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

const LANDED = "<!doctype html><title>an invented destination</title><p>UI-91: the address's own page (invented)</p>";

/** a page at `path`, `width` wide; every request off the local site is refused (the page's own office reads included) */
async function openPage(b, base, path, { width, height = 900 }) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  const listener = (m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    if (new URL(request.url).origin === base) return S("Fetch.continueRequest", { requestId }).catch(() => {});
    return S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }).catch(() => {});
  };
  b.listeners.push(listener);
  const loaded = new Promise((ok) => { const l = (m) => { if (m.sessionId === sessionId && m.method === "Page.loadEventFired") { b.listeners.splice(b.listeners.indexOf(l), 1); ok(); } }; b.listeners.push(l); });
  await S("Page.navigate", { url: base + path });
  await loaded;
  const js = async (expression) => { const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`); return r.result.value; };
  // the whole frame, as a PNG (its full scroll height, at the page's own CSS width)
  const shot = async (file) => {
    const m = await S("Page.getLayoutMetrics");
    const size = m.cssContentSize || m.contentSize;
    const { data } = await S("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 } });
    writeFileSync(file, Buffer.from(data, "base64"));
  };
  return { targetId, S, js, shot, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await b.send("Target.closeTarget", { targetId }).catch(() => {}); } };
}

/** Where the address in `cardSel`'s recounting stands: brought into view, the centre of its first line box, and what is under that point. */
const AIM = (cardSel, href) => `(() => {
  const a = [...document.querySelectorAll(${JSON.stringify(cardSel + " [data-spark-recounting] a")})].find((e) => e.href === ${JSON.stringify(href)});
  if (!a) return { missing: [...document.querySelectorAll(${JSON.stringify(cardSel + " [data-spark-recounting] a")})].map((e) => e.href) };
  a.scrollIntoView({ block: "center", behavior: "instant" });
  const r = a.getClientRects()[0], x = r.left + r.width / 2, y = r.top + r.height / 2;
  const hit = document.elementFromPoint(x, y);
  return { x, y, href: a.getAttribute("href"), target: a.target, rel: a.rel, text: a.textContent,
    hit: hit ? (hit === a || a.contains(hit) ? "the address" : (hit.closest("a")?.className || hit.tagName) + ":" + (hit.closest("a")?.getAttribute("href") ?? "")) : "nothing" };
})()`;

/**
 * Press the address with the real mouse, and follow the tab it opens to the page it lands on. The new tab is caught as it is created
 * (Target.setAutoAttach, waiting for the debugger), its request for the address answered with LANDED, and then let go; its location is read
 * once it has loaded. Returns the request the tab made (a request carries no fragment) and the address it landed at (with its fragment).
 */
async function pressAndFollow(b, p, at) {
  let caught = null;
  // auto-attach also attaches every tab already open (the page itself, the browser's first blank tab): only a page that is NOT one of these, and
  // was held at its start, is the tab the press opened
  const before = new Set((await b.send("Target.getTargets")).targetInfos.map((t) => t.targetId));
  const opened = new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error("no new tab within 10 s of the press")), 10_000);
    const l = async (m) => {
      if (m.sessionId || m.method !== "Target.attachedToTarget") return;
      const { sessionId: ts, targetInfo, waitingForDebugger } = m.params;
      const T = (meth, params) => b.send(meth, params, ts);
      if (targetInfo.type !== "page" || before.has(targetInfo.targetId) || !waitingForDebugger) { if (waitingForDebugger) T("Runtime.runIfWaitingForDebugger").catch(() => {}); return; }
      b.listeners.splice(b.listeners.indexOf(l), 1); clearTimeout(t);
      const asked = [];
      const fl = (e) => {
        if (e.sessionId !== ts || e.method !== "Fetch.requestPaused") return;
        asked.push(e.params.request.url);
        T("Fetch.fulfillRequest", { requestId: e.params.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "text/html; charset=utf-8" }], body: Buffer.from(LANDED).toString("base64") }).catch(() => {});
      };
      b.listeners.push(fl);
      caught = { ts, targetId: targetInfo.targetId, fl };
      await T("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
      await T("Runtime.runIfWaitingForDebugger").catch(() => {});
      ok({ T, asked });
    };
    b.listeners.push(l);
  });
  await b.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  try {
    for (const type of ["mousePressed", "mouseReleased"]) await p.S("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
    const { T, asked } = await opened;
    let landed = null;
    for (const t0 = Date.now(); Date.now() - t0 < 10_000;) {
      const r = await T("Runtime.evaluate", { expression: `document.readyState === "complete" && document.title === "an invented destination" ? location.href : null`, returnByValue: true }).catch(() => null);
      if ((landed = r?.result?.value)) break;
      await new Promise((r) => setTimeout(r, 80));
    }
    return { asked: asked[0] ?? null, landed, stayed: await p.js("location.pathname") };
  } finally {
    await b.send("Target.setAutoAttach", { autoAttach: false, waitForDebuggerOnStart: false, flatten: true }).catch(() => {});
    if (caught) { b.listeners.splice(b.listeners.indexOf(caught.fl), 1); await b.send("Target.closeTarget", { targetId: caught.targetId }).catch(() => {}); }
  }
}

const SHOTS = process.env.UI91_SHOTS || null, TAG = process.env.UI91_SHOT_TAG || "shot";
const PLACES = [
  { name: "sparks-card", where: "the /sparks/ gallery's compact card", path: "/sparks/", card: `[data-spark="${MAP_ID}"]`, home: "/sparks/" },
  { name: "spark-page", where: "the Spark's own page", path: `/sparks/${MAP_ID}/`, card: `[data-spark="${MAP_ID}"]`, home: `/sparks/${MAP_ID}/` },
  { name: "event-card", where: "the event page's gallery card", path: `/events/${SUPPER}/`, card: `[data-spark="${SLICE}"]`, home: `/events/${SUPPER}/` },
];
const RECEIPTS = [];

for (const width of [390, 1440]) {
  test(`UI-91 IN A BROWSER at ${width}: pressed with the real mouse, the address with a # under the card's whole-card link takes the press itself and its new tab lands at the whole address`, { timeout: 180_000 }, async () => {
    const chrome = findChrome();
    assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
    const server = await serveBuilt(), base = `http://127.0.0.1:${server.address().port}`;
    let b = null;
    try {
      b = await launch(chrome);
      // the pictures first, each its own page, so a run at a pin that fails below still frames the card and the page
      for (const place of SHOTS ? PLACES.filter((pl) => pl.name !== "event-card") : []) {
        const p = await openPage(b, base, place.path, { width });
        try { await p.shot(join(SHOTS, `ui91-${TAG}-${place.name}-${width}.png`)); } finally { await p.close(); }
      }
      for (const place of PLACES) {
        const p = await openPage(b, base, place.path, { width });
        try {
          const at = await p.js(AIM(place.card, MAP));
          assert.ok(!at.missing, `${place.where} at ${width}: the address is not a link (links: ${JSON.stringify(at.missing)})`);
          // THE FALSIFIER: the card's stretched whole-card link (or anything else) over the address takes the press instead
          assert.equal(at.hit, "the address", `${place.where} at ${width}: under the address's centre is ${at.hit}, not the address`);
          assert.equal(at.text, MAP, `${place.where}: the link's words are the whole address`);
          assert.equal(at.target, "_blank");
          assert.equal(at.rel, "noopener noreferrer nofollow");
          const went = await pressAndFollow(b, p, at);
          RECEIPTS.push({ where: place.where, width, href: at.href, hit: at.hit, point: [Math.round(at.x), Math.round(at.y)], asked: went.asked, landed: went.landed, stayed: went.stayed });
          assert.equal(went.landed, MAP, `${place.where} at ${width}: the new tab landed at ${went.landed}, not the whole address`);
          assert.equal(went.stayed, place.home, `${place.where} at ${width}: the press also moved the page itself (to ${went.stayed}), so the card's own link took it too`);
        } finally { await p.close(); }
      }
    } finally {
      await b?.close();
      await new Promise((ok) => server.close(ok));
    }
  });
}

after(() => { if (RECEIPTS.length) console.log(`# UI-91 receipts ${JSON.stringify(RECEIPTS)}`); });
