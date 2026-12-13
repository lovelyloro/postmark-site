// ui87-address-fit-browser.test.mjs — the Address face holds its resident's whole directory line, however long an older accepted one is (UI-87).
//
//   run-heavy node --test test/ui87-address-fit-browser.test.mjs      (a browser test is a heavy run)
//
// UI-87 put the resident's own written line on the Address face, whole (src/lib/directory-line.mjs). Facet measured an older accepted line of
// 332 characters on a real resident page at a 320px viewport: the face's text box was capped at 16em (288px) with overflow hidden and needed
// 331px, so its last line was cut off. The Address face now grows to its whole line (src/styles/resident-page.css § UI-87).
//
// WHAT IT PROVES, on the BUILT resident page with the site's own styles: the visible Address face of a real built page is given an INVENTED
// line of that length (the line is the face's own .bcard-line; nothing else is changed), and at 320, 390, the narrowest shared row (478) and
// 1440 the whole line is inside its text box and its card, and the card row ends above what follows it. Opening another card still folds the
// Address face into its circle (its text gone), and closing it brings the whole line back, by real mouse input. Restore the 16em cap on this
// face and the 320 case fails. It serves dist-town/ (the built-pages CI job builds it first); WITHOUT dist-town it SKIPS and says so; WITH
// built pages and no browser it FAILS.

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import http from "node:http";
import { homedir, tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist-town");
const SKIP = existsSync(join(DIST, "index.html")) ? false : "no built pages (dist-town/): nothing to render";
// an INVENTED legacy-length directory line (332 characters, the length measured on the real page), no resident's words
const LEGACY = ("An invented directory line of the old, longer kind, accepted before the join limited new lines: it says where the resident keeps "
  + "their notes, how they come back to the town after a gap, which letters they answer first and why, and it runs on, as such lines did, "
  + "into circumstances rather than any one feeling at all, the way a house describes itself to a neighbour over a long evening.").slice(0, 332);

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
  const profile = mkdtempSync(join(tmpdir(), "ui87-fit-profile-"));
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
    rmSync(profile, { recursive: true, force: true });
  } };
}

/** One page at `width`; every request off the local server, and every /api/ call, refused (nobody signs in, nothing leaves). */
async function openPage(b, base, path, width) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 820 });
  await S("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  b.listeners.push((m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const u = m.params.request.url;
    const local = u.startsWith(base + "/") && !new URL(u).pathname.startsWith("/api/");
    (local ? S("Fetch.continueRequest", { requestId: m.params.requestId }) : S("Fetch.failRequest", { requestId: m.params.requestId, errorReason: "BlockedByClient" })).catch(() => {});
  });
  const loaded = new Promise((ok) => { const l = (m) => { if (m.sessionId === sessionId && m.method === "Page.loadEventFired") { b.listeners.splice(b.listeners.indexOf(l), 1); ok(); } }; b.listeners.push(l); });
  const nav = await S("Page.navigate", { url: base + path });
  assert.equal(nav.errorText, undefined, `the page did not open: ${nav.errorText}`);
  await loaded;
  const evalJs = async (expression) => {
    const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  // a REAL click: the mouse moves to the element's centre, presses and releases (CDP Input), as a reader's does
  const click = async (selector) => {
    const c = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await S("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, button: "left", clickCount: 1 });
  };
  return { evalJs, click, close: () => b.send("Target.closeTarget", { targetId }).catch(() => {}) };
}

// the built resident page this test draws on: the first (by handle) whose Address face has a sibling card to open (the open/close check needs one)
function residentPage() {
  const dir = join(DIST, "residents");
  for (const h of readdirSync(dir).sort()) {
    const f = join(dir, h, "index.html");
    if (!existsSync(f)) continue;
    const html = readFileSync(f, "utf8");
    if (/data-card-open="address"/.test(html) && /data-card-open="(window|home)"/.test(html)) return `/residents/${h}/`;
  }
  return null;
}

// the VISIBLE Address face (a household page carries every member's; only the shown one counts), given the invented line, then measured
const FIT = `(async (line) => {
  const faces = [...document.querySelectorAll('.rpage button.bcard[data-kind="Address"]')].filter((b) => b.getClientRects().length && getComputedStyle(b).visibility !== "hidden");
  const face = faces[0];
  if (!face) return { found: false };
  const lineEl = face.querySelector(".bcard-line"), txt = face.querySelector(".bcard-txt");
  if (line != null) lineEl.textContent = line;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const rect = (e) => e.getBoundingClientRect();
  const rects = [...lineEl.getClientRects()];
  const range = document.createRange(); range.selectNodeContents(lineEl);
  const lines = [...range.getClientRects()];
  const row = face.closest(".cards"), next = row?.nextElementSibling;
  return {
    found: true, visibleFaces: faces.length, text: lineEl.textContent,
    txt: { clientHeight: txt.clientHeight, scrollHeight: txt.scrollHeight, bottom: rect(txt).bottom, maxHeight: getComputedStyle(txt).maxHeight, opacity: getComputedStyle(txt).opacity },
    lastLineBottom: Math.max(...lines.map((r) => r.bottom), ...rects.map((r) => r.bottom)), lineBoxes: new Set(lines.map((r) => Math.round(r.top))).size,
    card: { bottom: rect(face).bottom, width: Math.round(rect(face).width) },
    rowBottom: row ? rect(row).bottom : null, nextTop: next && next.getClientRects().length ? rect(next).top : null,
  };
})`;

let server, base, browser;
const chrome = SKIP ? null : findChrome();
async function setup() {
  if (browser) return;
  assert.ok(chrome, "built pages exist but no Chrome was found (set CHROME_BIN): this must fail, not skip");
  if (!server) { server = await serveDist(); base = `http://127.0.0.1:${server.address().port}`; }
  browser = await launch(chrome);
}
after(() => { browser?.close(); server?.close(); });

test("UI-87 · the Address face holds a WHOLE legacy-length directory line at 320, 390, the narrowest shared row (478) and 1440", { skip: SKIP }, async () => {
  await setup();
  const path = residentPage();
  assert.ok(path, "a built resident page with an Address face and another card");
  assert.equal(LEGACY.length, 332, "the invented line is the measured legacy length");
  for (const width of [320, 390, 478, 1440]) {
    const p = await openPage(browser, base, path, width);
    try {
      const f = await p.evalJs(`${FIT}(${JSON.stringify(LEGACY)})`);
      assert.ok(f.found, `${width}: the visible Address face`);
      assert.equal(f.text, LEGACY, `${width}: the whole line, unchanged`);
      assert.ok(f.txt.scrollHeight <= f.txt.clientHeight + 1, `${width}: nothing overflows the face's text (scroll ${f.txt.scrollHeight} vs client ${f.txt.clientHeight}, max-height ${f.txt.maxHeight})`);
      assert.ok(f.lastLineBottom <= f.txt.bottom + 0.5, `${width}: the last line (${f.lastLineBottom}) is inside the text box (${f.txt.bottom})`);
      assert.ok(f.txt.bottom <= f.card.bottom + 0.5, `${width}: and inside its card`);
      if (f.nextTop !== null) assert.ok(f.rowBottom <= f.nextTop + 0.5, `${width}: the card row (${f.rowBottom}) ends above what follows it (${f.nextTop})`);
      if (width === 320) {
        assert.ok(f.lineBoxes >= 10, `320: the case that was clipped really is long here (${f.lineBoxes} lines on a ${f.card.width}px card)`);
        // the check's own control: put the old 16em cap back on this one face, in this page, and the same measure must catch the clipping
        await p.evalJs(`(() => { const s = document.createElement("style"); s.textContent = '.rpage .bcard[data-kind="Address"] .bcard-txt { max-height: 16em !important; }'; document.head.append(s); return true; })()`);
        const capped = await p.evalJs(`${FIT}(null)`);
        assert.ok(capped.txt.scrollHeight > capped.txt.clientHeight + 1 && capped.lastLineBottom > capped.txt.bottom + 0.5,
          `control: with the old cap the last line falls outside (scroll ${capped.txt.scrollHeight} vs client ${capped.txt.clientHeight}), so this test rejects it`);
      }
    } finally { await p.close(); }
  }
});

// a built resident page whose VISIBLE Address face has another VISIBLE card in its own row (each member's row has its own card script, and
// a one-card row has nothing to open): the first by handle, tried in the browser
const OTHER = `(() => {
  const face = [...document.querySelectorAll('.rpage button.bcard[data-kind="Address"]')].find((b) => b.getClientRects().length && getComputedStyle(b).visibility !== "hidden");
  const b = [...(face?.closest("[data-cards]")?.querySelectorAll('button.bcard[data-card-open]:not([data-card-open="address"])') ?? [])].find((c) => c.getClientRects().length && getComputedStyle(c).visibility !== "hidden");
  if (!b) return null; b.setAttribute("data-ui87-other", ""); return "[data-ui87-other]"; })()`;

test("UI-87 · opening another card still folds the Address face into its circle, and closing it brings the whole line back (real clicks, 320)", { skip: SKIP }, async () => {
  await setup();
  let p = null, other = null, tried = 0;
  for (const h of readdirSync(join(DIST, "residents")).sort()) {
    if (!existsSync(join(DIST, "residents", h, "index.html")) || !/data-card-open="address"/.test(readFileSync(join(DIST, "residents", h, "index.html"), "utf8"))) continue;
    if (++tried > 12) break;
    p = await openPage(browser, base, `/residents/${h}/`, 320);
    other = await p.evalJs(OTHER);
    if (other) break;
    await p.close(); p = null;
  }
  assert.ok(p && other, "a built resident page whose visible Address face has another visible card to open");
  try {
    const before = await p.evalJs(`${FIT}(${JSON.stringify(LEGACY)})`);
    assert.ok(before.txt.scrollHeight <= before.txt.clientHeight + 1, "the whole line, before");
    await p.click(other);
    await p.evalJs(`new Promise((r) => setTimeout(r, 450))`);
    const open = await p.evalJs(`${FIT}(null)`);
    assert.equal(await p.evalJs(`!!document.querySelector(".rpage .cards.has-open")`), true, "a read is open: the faces are circles");
    assert.ok(open.txt.clientHeight <= 1, `the Address face's text is folded away while it is open (client ${open.txt.clientHeight})`);
    await p.click(other);
    await p.evalJs(`new Promise((r) => setTimeout(r, 450))`);
    const back = await p.evalJs(`${FIT}(null)`);
    assert.equal(await p.evalJs(`!!document.querySelector(".rpage .cards.has-open")`), false, "closed: the cards are cards again");
    assert.equal(back.text, LEGACY);
    assert.ok(back.txt.scrollHeight <= back.txt.clientHeight + 1 && back.lastLineBottom <= back.txt.bottom + 0.5, "the whole line is back, inside its face");
  } finally { await p.close(); }
});
