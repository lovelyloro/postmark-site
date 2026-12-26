// resident-opening.test.mjs — POS-1886: a bare resident address opens at the top, your own included.
//
//   run-heavy node --test test/resident-opening.test.mjs      (a browser test is a heavy run)
//
// CrimsonLace (postmark-blueprints discussion 100, 26 December 2026): "Opening a resident profile should normally begin at the top unless an
// intentional section anchor was requested." The accepted choice (POS-1886): "top-of-page for a bare resident URL … Keep the owner's window card
// open, without the automatic jump. Explicit `#window` and the other card fragments should keep their current opening and scrolling. A name link
// should start the profile at the same place for its owner and everyone else."
//
// It serves the built site (dist-town/) and drives headless Chrome over CDP with the shared launcher (test/helpers/chrome.mjs; its close is
// awaited). The page and its startup script are the build's own (town/components/Household.astro); the town inputs are the build's saved ones.
// INVENTED, AND SAID SO: the sign-in is the lens's own sessionStorage list of held handles (`pm.oauth.handles`), put there before any script
// runs; no token, and every office request is refused, so nothing leaves the machine. THE NAME LINK IS REAL INPUT: a mouse press at the
// centre of a link to the resident on another page of the build, and the page it opens.
//
// WHAT IT PROVES, at 1440 and 390:
//   · your own resident, by a bare address and by a name link: the page is at the top, and your window card is open;
//   · signed out, and signed in as someone else: the top, nothing open (unchanged);
//   · #window (yours too), #address, #home and #region: that card open, scrolled to; a later hash change opens and scrolls to its card;
//   · an unknown fragment opens nothing and moves nothing; a rail chip switches the tab in place, and Back returns (unchanged).
// NOT HERE: the household seat (an undeclared shared house's own tab, whose #window steps to the first member). No page of this build's saved
// inputs opens on a seat, and a declared house's page is its Hearth, not this component; goCard's seat step is untouched by this change.
// THE FLIP: until 26 December 2026 the bare own arrival scrolled to the window card (goCard's scrollIntoView); on that build the two own cases fail.
//
// WITHOUT dist-town the test SKIPS and says so; WITH built pages and no browser it FAILS.

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, launch } from "./helpers/chrome.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist-town");
const SKIP = existsSync(join(DIST, "residents")) ? false : "no built pages (dist-town/): nothing to render";

// THE HOUSE: a declared house of several residents whose pages the build made (Starforge, the founders', when it is one)
const SCENE = SKIP ? null : (() => {
  const page = (p) => { const f = join(DIST, p, "index.html"); return existsSync(f) ? readFileSync(f, "utf8") : null; };
  const reg = JSON.parse(readFileSync(join(ROOT, "src", "data", "postmark", "households.json"), "utf8"));
  const houses = Object.entries(reg.households ?? reg).sort(([a], [b]) => (a === "starforge" ? -1 : b === "starforge" ? 1 : a.localeCompare(b)));
  for (const [slug, row] of houses) {
    const members = (row?.residents ?? []).map(String).filter((h) => (page(`residents/${h}`) ?? "").includes('data-card-open="window"'));
    if (members.length < 2) continue;
    const others = JSON.parse(readFileSync(join(ROOT, "src", "data", "postmark", "residents.json"), "utf8")).map((r) => r.handle).filter((h) => !(row.residents ?? []).includes(h));
    return { slug, resident: members[0], second: members[1], stranger: others[0] };
  }
  return null;
})();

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

let browser = null, server = null, base = null;
after(async () => { await browser?.close(); if (server) { server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); } });
async function setup() {
  if (browser) return;
  const chrome = findChrome();
  assert.ok(chrome, "built pages but no Chrome/Chromium: set CHROME_BIN (this fails rather than skips)");
  assert.ok(SCENE, "the build has a declared house of several residents with pages");
  server = await serveDist(); base = `http://127.0.0.1:${server.address().port}`;
  browser = await launch(chrome);
}

/** A fresh tab at `url`, signed in as `held` (the lens's handles; [] is signed out), every office request refused. */
async function open(url, { width, held = [] }) {
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => browser.send(m, p, sessionId);
  const refuse = (m) => { if (m.sessionId === sessionId && m.method === "Fetch.requestPaused") S("Fetch.failRequest", { requestId: m.params.requestId, errorReason: "BlockedByClient" }).catch(() => {}); };
  browser.listeners.push(refuse);
  const js = async (expr) => { const r = await S("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); return r.result?.value; };
  const settle = async () => {
    for (const t0 = Date.now(); Date.now() - t0 < 15000;) { if (await js(`document.readyState === "complete" && !!document.querySelector("[data-cards]")`)) break; await new Promise((r) => setTimeout(r, 100)); }
    await js("new Promise((r) => setTimeout(r, 700))");     // the page's own startup has run, and a smooth scroll has ended
  };
  try {
    await S("Page.enable"); await S("Runtime.enable");
    await S("Emulation.setDeviceMetricsOverride", { width, height: width < 600 ? 844 : 900, deviceScaleFactor: 1, mobile: width < 600 });
    // PROGRAMMATIC SIGN-IN (set-up, not input): the lens's handles, in this tab's storage before any script runs, on every page it opens
    await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.removeItem("pm.oauth.token"); sessionStorage.setItem("pm.oauth.handles", ${JSON.stringify(JSON.stringify(held))}); } catch {}` });
    await S("Fetch.enable", { patterns: [{ urlPattern: "*/api/*", requestStage: "Request" }] });
    await S("Page.navigate", { url: base + url });
    await settle();
  } catch (e) { browser.listeners.splice(browser.listeners.indexOf(refuse), 1); await browser.send("Target.closeTarget", { targetId }).catch(() => {}); throw e; }
  return { S, js, settle, close: async () => { browser.listeners.splice(browser.listeners.indexOf(refuse), 1); await browser.send("Target.closeTarget", { targetId }).catch(() => {}); } };
}

// what the page shows now: how far it is scrolled, the tab showing, its open cards, and where its card row stands
const NOW = `(() => {
  const rest = [...document.querySelectorAll(".res-rest[data-member]")].find((e) => !e.hidden) ?? null;
  const wrap = rest?.querySelector("[data-cards]") ?? null;
  return { y: Math.round(scrollY), max: Math.round(document.documentElement.scrollHeight - innerHeight), path: location.pathname, hash: location.hash,
    tab: rest?.getAttribute("data-member") ?? null, open: rest ? [...rest.querySelectorAll('[data-card-open][aria-expanded="true"]')].map((c) => c.getAttribute("data-card-open")) : [],
    shownDetail: rest ? [...rest.querySelectorAll("[data-card-detail]")].filter((d) => !d.hidden).map((d) => d.getAttribute("data-card-detail")) : [],
    cards: rest ? [...rest.querySelectorAll("[data-card-open]")].filter((c) => !c.hidden).map((c) => c.getAttribute("data-card-open")) : [],
    wrapTop: wrap ? Math.round(wrap.getBoundingClientRect().top) : null, vh: innerHeight,
    ...(() => { const d = rest ? [...rest.querySelectorAll("[data-card-detail]")].find((e) => !e.hidden) : null; const r = d?.getBoundingClientRect();
      return { detailTop: r ? Math.round(r.top) : null, detailBottom: r ? Math.round(r.bottom) : null }; })() };
})()`;
// scrolled to the card: the page has moved down, and the card row has come up to the top quarter of the window or past it (a suppressed
// anchor would leave the page at the top, with the row below). How far past is the page's own: a fragment that is also an element's id (#home)
// is the browser's own jump to that read, which ended 444px past the row on the Actions build at 390 as the long page laid out, and the row can
// settle a little below the top. All of this was so before POS-1886, which changes no fragment's path.
const scrolledTo = (n) => n.y > 0 && n.wrapTop !== null && n.wrapTop <= n.vh / 4;

for (const width of [1440, 390]) {
  test(`POS-1886 (${width} wide): YOUR OWN resident, by its bare address and by a name link, opens at the top with your window card open`, { skip: SKIP }, async (t) => {
    await setup();
    const { resident } = SCENE;
    const p = await open(`/residents/${resident}/`, { width, held: [resident] });
    try {
      const n = await p.js(NOW);
      assert.equal(n.tab, resident);
      assert.equal(n.y, 0, `a bare address opens at the top (scrolled ${n.y}px; card row at ${n.wrapTop}px)`);
      assert.deepEqual([n.open, n.shownDetail], [["window"], ["window"]], "your window card is open, as before");
      t.diagnostic(`direct: ${JSON.stringify(n)}`);
    } finally { await p.close(); }
    // THE NAME LINK: a page of the build that links to the resident by name, the link pressed with the real mouse, and the page it opens
    const from = ["/households/", "/residents/", "/"].find((u) => { const f = join(DIST, u, "index.html"); return existsSync(f) && readFileSync(f, "utf8").includes(`href="/residents/${resident}/"`); });
    assert.ok(from, `a page of the build links to /residents/${resident}/`);
    const q = await open(from, { width, held: [resident] });
    try {
      const at = await q.js(`(() => { const a = [...document.querySelectorAll('a[href="/residents/${resident}/"]')].find((e) => e.getClientRects().length); if (!a) return null;
        a.scrollIntoView({ block: "center", behavior: "instant" }); const r = a.getClientRects()[0], x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
        return { x, y, hit: !!hit && (hit === a || a.contains(hit)), text: a.textContent.trim().slice(0, 40) }; })()`);
      assert.ok(at?.hit, `the name link stands where it can be pressed on ${from}: ${JSON.stringify(at)}`);
      for (const type of ["mousePressed", "mouseReleased"]) await q.S("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
      for (const t0 = Date.now(); Date.now() - t0 < 15000;) { if (await q.js(`location.pathname === "/residents/${resident}/"`).catch(() => false)) break; await new Promise((r) => setTimeout(r, 100)); }
      await q.settle();
      const n = await q.js(NOW);
      assert.equal(n.path, `/residents/${resident}/`, "the name link opened the resident's page");
      assert.equal(n.y, 0, `from a name link it opens at the top too (scrolled ${n.y}px; card row at ${n.wrapTop}px)`);
      assert.deepEqual(n.open, ["window"], "with your window card open");
      t.diagnostic(`name link "${at.text}" on ${from}, pressed at (${at.x.toFixed(1)}, ${at.y.toFixed(1)}): ${JSON.stringify(n)}`);
    } finally { await q.close(); }
  });

  test(`POS-1886 (${width} wide): signed out, or signed in as someone else, a bare address opens at the top with nothing open (unchanged)`, { skip: SKIP }, async () => {
    await setup();
    const { resident, stranger } = SCENE;
    for (const held of [[], [stranger]]) {
      const p = await open(`/residents/${resident}/`, { width, held });
      try {
        const n = await p.js(NOW);
        assert.deepEqual([n.y, n.open], [0, []], `${held.length ? "someone else" : "signed out"}: ${JSON.stringify(n)}`);
      } finally { await p.close(); }
    }
  });

  test(`POS-1886 (${width} wide): an explicit fragment, your own #window included, opens that card and scrolls to it; a later hash change does too (unchanged)`, { skip: SKIP }, async () => {
    await setup();
    const { resident } = SCENE;
    for (const [frag, held] of [["window", [resident]], ["window", []], ["address", []], ["home", []], ["region", []]]) {
      const p = await open(`/residents/${resident}/#${frag}`, { width, held });
      try {
        const n = await p.js(NOW);
        if (!n.cards.includes(frag)) { assert.deepEqual(n.open, [], `#${frag}: this resident has no ${frag} card, so nothing opens`); continue; }
        assert.deepEqual(n.open, [frag], `#${frag}${held.length ? " (your own)" : ""}: that card is open`);
        assert.ok(scrolledTo(n), `#${frag}${held.length ? " (your own)" : ""}: scrolled to the card row: ${JSON.stringify(n)}`);
      } finally { await p.close(); }
    }
    // LATER: your own page at the top with its window open, then the address takes a fragment (an in-page link)
    const p = await open(`/residents/${resident}/`, { width, held: [resident] });
    try {
      const target = (await p.js(NOW)).cards.find((c) => c !== "window");
      await p.js(`location.hash = ${JSON.stringify(target)}`);
      await p.js("new Promise((r) => setTimeout(r, 1200))");      // a smooth scroll
      const n = await p.js(NOW);
      assert.deepEqual(n.open, [target], `a later #${target} opens its card`);
      assert.ok(scrolledTo(n), `and scrolls to it: ${JSON.stringify(n)}`);
    } finally { await p.close(); }
  });

  test(`POS-1886 (${width} wide): an unknown fragment, a rail chip in place and Back behave as before`, { skip: SKIP }, async () => {
    await setup();
    const { resident, second } = SCENE;
    // an unknown fragment: nothing opens and nothing moves, yours too (a fragment is never the lens)
    for (const held of [[], [resident]]) {
      const p = await open(`/residents/${resident}/#no-such-card`, { width, held });
      try { const n = await p.js(NOW); assert.deepEqual([n.y, n.open], [0, []], `unknown fragment${held.length ? " (your own)" : ""}: ${JSON.stringify(n)}`); }
      finally { await p.close(); }
    }
    // a rail chip: the tab switches in place (no new page, no jump), the address moves, and Back returns
    const r = await open(`/residents/${resident}/`, { width });
    try {
      const at = await r.js(`(() => { const b = document.querySelector('[data-rail-chip="${second}"]'); if (!b) return null; b.scrollIntoView({ block: "nearest", behavior: "instant" });
        const q = b.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, hit = document.elementFromPoint(x, y); return { x, y, hit: !!hit && (hit === b || b.contains(hit)), y0: Math.round(scrollY) }; })()`);
      assert.ok(at?.hit, `the rail chip for ${second} can be pressed: ${JSON.stringify(at)}`);
      await r.js("window.__samePage = true");
      for (const type of ["mousePressed", "mouseReleased"]) await r.S("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
      await r.js("new Promise((r) => setTimeout(r, 500))");
      const n = await r.js(NOW);
      assert.deepEqual([n.tab, n.path, await r.js("window.__samePage === true"), n.y], [second, `/residents/${second}/`, true, at.y0], `switched in place, no jump: ${JSON.stringify(n)}`);
      await r.js("history.back()");
      await r.js("new Promise((r) => setTimeout(r, 500))");
      const b = await r.js(NOW);
      assert.deepEqual([b.tab, b.path, await r.js("window.__samePage === true")], [resident, `/residents/${resident}/`, true], `Back returns in place: ${JSON.stringify(b)}`);
    } finally { await r.close(); }
  });
}
