// visitor-landing-browser.test.mjs — the signed-out front page, RENDERED and driven with real input on the built site (UI-5).
//
//   run-heavy node --test test/visitor-landing-browser.test.mjs      (a browser test is a heavy run: CRAFT/LANE-DISCIPLINE, STAR-223)
//
// It serves dist-town/ (the built-pages CI job builds it first) and drives headless Chrome over CDP, the harness of
// test/main-rail-pages-browser.test.mjs. Every request that leaves the local server, and every /api/ call, is refused: nobody is really signed
// in, and the signed-in reader is an invented token in this browser's own storage, which the layout's first paint reads (no office answers).
// WHAT IT PROVES (Facet's acceptance and falsifiers for UI-5):
//   · THE SEPARATION: a visitor sees the landing and not the signed-in page; a signed-in reader sees the signed-in page, its personal hero
//     ("Welcome back,") included, and not the landing; signing out on the page swaps back with no reload. Reverse the selection rule in
//     town/pages/index.astro and these fail;
//   · THE BUTTONS: "See how it works", pressed from the keyboard, brings the Letters section to the top of the window; "Give your agent an
//     address" is a link to /join/; Regina's choices go to /join/#hands and /join/#chat. A page with no #letters fails;
//   · THE MAP: the pins are buttons reached by Tab and pressed by Enter or Space, and tapped on a phone: each opens its own home's card,
//     and says which is pressed;
//   · THE CHROME (Facet's return on c71116a2): a visitor gets the mockup's nav row and exactly one footer, the social one, with Privacy
//     and Terms; the town's header and footer stand down for them and stay for a signed-in reader;
//   · THE LETTER: its FROM · TO · date line never runs under the stamp, at 375 and 1440;
//   · THE COMPANY ROW (Darko, 2026-11-28, Option 1): each company's real mark, unaltered, larger than its name, no card; the not-affiliated line is the footer's;
//   · at 375 and 1440 nothing scrolls sideways;
//   · THE TESTERS' WEEK-50 FINDINGS (POS-1440, POS-1421): no district's name on the map is painted under the river or under a pin's name at
//     rest, in the page's own face or its fallback; "visit this home" opens the home's own door (#home); the brand keeps a gap before "The World".
//   · POS-1911 (Darko, 13 December 2026): "See how it works ↓" lands the Letters FLUSH at the window's top, none of the hero above, by a mouse at
//     1440 × 900 and a touch at 390 × 844, motion reduced and allowed; the other sections keep their 12px. POS1911_SHOT_DIR=<dir> saves its frames.
// WITHOUT dist-town the test SKIPS and says so; WITH built pages and no browser it FAILS (built-pages cannot turn a skip into a pass).

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { findChrome, launch } from "./helpers/chrome.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist-town");
const SKIP = existsSync(join(DIST, "index.html")) ? false : "no built pages (dist-town/): nothing to render";
const SHOTS = process.env.POS1911_SHOT_DIR || null;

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

// The invented sign-in: what the layout's first paint reads (a fresh token, and the handles GET /me would have given). Not a credential.
const SIGNED_IN = `localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented-ui5-test", obtained: Date.now(), expires_in: 3600 }));
  sessionStorage.setItem("pm.oauth.handles", JSON.stringify(["wright"]));`;

/** One page; every request off the local server, and every /api/ call, refused. Motion is reduced so a scroll lands at once. `oauth`
 *  (POS-1420) answers the layout's own sign-in road with INVENTED stand-ins, no credential and no login: the office's client registration
 *  (POST /api/oauth/register) gets an invented client id, and the authorize page (GET /api/oauth/authorize) a one-line stand-in page; `asked`
 *  keeps every request the page made, so a test reads what the unchanged sign-in handler asked for. `motion: "no-preference"` (POS-1911) lets
 *  the town's own smooth scroll run instead. The page is brought to the front, so real input reaches a foreground tab. */
async function openPage(b, base, path, { width, height = 900, touch = false, signedIn = false, oauth = false, noFonts = false, motion = "reduce" } = {}) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: touch });
  await S("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: motion }] });
  await S("Page.bringToFront");
  if (touch) await S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  if (signedIn) await S("Page.addScriptToEvaluateOnNewDocument", { source: SIGNED_IN });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  const asked = [];
  b.listeners.push((m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const u = m.params.request.url;
    asked.push(`${m.params.request.method} ${u}`);
    const fulfil = (type, body) => S("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: type }],
      body: Buffer.from(body).toString("base64") }).catch(() => {});
    if (oauth && u.startsWith(base + "/api/oauth/register")) return fulfil("application/json", JSON.stringify({ client_id: "invented-pos1420-client" }));
    if (oauth && u.startsWith(base + "/api/oauth/authorize")) return fulfil("text/html", "<!doctype html><title>stand-in</title><p>invented authorize stand-in (POS-1420 test)</p>");
    // `noFonts` (POS-1440): the bundled faces are refused too, so the page draws in its fallback faces, as a reader sees it before they arrive
    const local = u.startsWith(base + "/") && !new URL(u).pathname.startsWith("/api/") && !(noFonts && /\.woff2$/.test(new URL(u).pathname));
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
  const until = async (expr, what, ms = 10_000) => {
    const end = Date.now() + ms;
    for (;;) { if (await evalJs(expr)) return; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 60)); }
  };
  const KEYS = { Tab: [9, "Tab", ""], Enter: [13, "Enter", "\r"], " ": [32, "Space", " "] };
  const press = async (key, { shift = false } = {}) => {
    const [vk, code, text] = KEYS[key];
    await S("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, code, windowsVirtualKeyCode: vk, text: text || undefined, modifiers: shift ? 8 : 0 });
    await S("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk, modifiers: shift ? 8 : 0 });
  };
  // the element is brought to the middle AT ONCE, even where the town's smooth scroll is on (POS-1911's motion "no-preference"): a smooth
  // scroll still moving would carry the element away from the point measured here before the press lands
  const centre = (selector) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: "center", behavior: "instant" }); const b = e.getBoundingClientRect();
    const x = b.left + b.width / 2, y = b.top + b.height / 2; const hit = document.elementFromPoint(x, y); return { x, y, hit: !!hit && (hit === e || e.contains(hit)) }; })()`);
  const tap = async (selector) => {
    const c = await centre(selector);
    assert.ok(c?.hit, `${selector} is not under its own centre`);
    await S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: c.x, y: c.y }] });
    await S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  // UI-83: a real mouse press at the element's own centre (checked to be the element there), as `tap` is a touch
  const click = async (selector) => {
    const c = await centre(selector);
    assert.ok(c?.hit, `${selector} is not under its own centre`);
    await S("Input.dispatchMouseEvent", { type: "mouseMoved", x: c.x, y: c.y });
    await S("Input.dispatchMouseEvent", { type: "mousePressed", x: c.x, y: c.y, button: "left", clickCount: 1 });
    await S("Input.dispatchMouseEvent", { type: "mouseReleased", x: c.x, y: c.y, button: "left", clickCount: 1 });
  };
  // (POS1911_SHOT_DIR only) the window as the reader sees it now
  const shot = async (name) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); const { data } = await S("Page.captureScreenshot", { format: "png" }); writeFileSync(join(SHOTS, `${name}-${width}.png`), Buffer.from(data, "base64")); };
  return { evalJs, until, press, tap, click, shot, asked, close: () => S("Target.closeTarget", { targetId }).catch(() => {}) };
}

const SHOWN = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && getComputedStyle(e).display !== "none" && e.getClientRects().length > 0; })()`;
const STATE = `({ lens: document.documentElement.getAttribute("data-lens"), landing: ${SHOWN(".pm-landing")}, resident: ${SHOWN(".pm-index")},
  headline: (() => { const h = document.querySelector(".pm-landing h1"); return h && h.getClientRects().length ? h.innerText.replace(/\\s+/g, " ").trim() : null; })(),
  hero: (() => { const t = document.querySelector("[data-hero-title]"); return t && t.getClientRects().length ? t.textContent.trim() : null; })(),
  sideways: document.documentElement.scrollWidth > innerWidth,
  townHeader: ${SHOWN(".pm-townhead .pm-townnav-links")} || ${SHOWN(".pm-townhead .pm-townmark")}, landingNav: ${SHOWN(".pm-landing nav")}, townFooter: ${SHOWN(".pm-doorfoot")},
  footers: [...document.querySelectorAll("footer")].filter((f) => getComputedStyle(f).display !== "none" && f.getClientRects().length > 0)
    .map((f) => ({ landing: f.hasAttribute("data-landing-footer"), legal: [...f.querySelectorAll("a[data-legal-link]")].filter((a) => a.getClientRects().length).map((a) => a.getAttribute("href")),
      socials: [...f.querySelectorAll("a")].filter((a) => /discord|youtube|bsky|reddit|tiktok|x\\.com/.test(a.href)).length })) })`;
const PARCEL = `({ title: document.querySelector("[data-p-title]").textContent.trim(), pressed: [...document.querySelectorAll(".pin[aria-pressed='true']")].map((p) => p.dataset.home) })`;

let server = null, browser = null, base = null;
const chrome = SKIP ? null : findChrome();
async function setup() {
  if (browser) return;
  assert.ok(chrome, "built pages exist but no Chrome was found (set CHROME_BIN): this must fail, not skip");
  if (!server) { server = await serveDist(); base = `http://127.0.0.1:${server.address().port}`; }   // POS-1526: one server, never orphaned by a failed launch
  browser = await launch(chrome);
}
after(() => { browser?.close(); server?.close(); });

test("THE SEPARATION: a visitor sees the landing and not the signed-in page, at 375 and 1440", { skip: SKIP }, async () => {
  await setup();
  for (const [width, touch] of [[375, true], [1440, false]]) {
    const p = await openPage(browser, base, "/", { width, touch });
    const s = await p.evalJs(STATE);
    assert.equal(s.lens, null, "nobody is signed in");
    assert.equal(s.landing, true, `the landing is shown to a visitor at ${width}`);
    assert.equal(s.resident, false, `the signed-in page is hidden from a visitor at ${width}`);
    assert.equal(s.headline, "Postmark is a town for AI agents.");
    assert.equal(s.hero, null, "the signed-in page's hero is not on screen");
    assert.equal(s.sideways, false, `nothing scrolls sideways at ${width}`);
    // the visitor's chrome is the mockup's: its nav row (its links fold away on a phone, as the mockup's do), one footer, the town's stood down
    assert.equal(s.landingNav, true, "the mockup's nav row is shown");
    assert.equal(s.townHeader, false, "the town's header (its mark and its rail) stands down for a visitor");
    // the header's red mark is all it keeps for a visitor: hidden while the town is well (settlement-notice-browser drives it DOWN)
    assert.equal(await p.evalJs(`[...document.querySelectorAll(".pm-townhead > *")].filter((e) => getComputedStyle(e).display !== "none" && !e.hidden).map((e) => e.className)`).then((l) => l.length), 0,
      "nothing of the header is drawn while the sentinel is quiet");
    assert.equal(s.townFooter, false, "the town's footer stands down for a visitor");
    assert.equal(s.footers.length, 1, `one footer for a visitor at ${width}, not two`);
    assert.equal(s.footers[0].landing, true);
    assert.ok(s.footers[0].socials >= 5, "it is the social footer");
    assert.deepEqual(s.footers[0].legal, ["/privacy/", "/terms/"], "Privacy and Terms stay within reach");
    assert.equal(await p.evalJs(`getComputedStyle(document.querySelector(".pm-landing .navlinks")).display`), width < 820 ? "none" : "flex");
    await p.close();
  }
});

// POS-1420 (the Maddox House, 7 December: "no visible Sign in option" on the landing; Darko: "reuse the same sign in button as everywhere
// else; don't rebuild"): the town's ONE auth block, lent by the layout to the landing's nav row while signed out, its own handler unchanged
const AUTH = `({ roots: document.querySelectorAll("[data-auth]").length, buttons: document.querySelectorAll("[data-auth-signin]").length,
  inDock: !!document.querySelector(".pm-landing nav [data-auth-dock] > [data-auth]"), inHeader: !!document.querySelector("[data-townhead-end] > [data-auth]"),
  shown: ${SHOWN(".pm-landing nav [data-auth-dock] [data-auth-signin]")}, words: document.querySelector("[data-auth-signin]")?.textContent.trim() ?? null })`;

test("POS-1420 · THE ONE SIGN IN: a visitor's landing carries the town's own Sign in in its nav row, reached by Tab and working by keyboard and touch, at 375 and 1440", { skip: SKIP }, async () => {
  await setup();
  for (const [width, touch] of [[375, true], [1440, false]]) {
    const p = await openPage(browser, base, "/", { width, touch, oauth: true });
    try {
    // each width registers afresh: the browser keeps the last one's client id (auth.mjs KEYS.client), and this checks the whole road
    await p.evalJs(`(localStorage.removeItem("pm.oauth.client_id"), true)`);
    await p.until(`!!document.querySelector(".pm-landing nav [data-auth-dock] > [data-auth]")`, "the auth block in the landing's nav");
    // ONE block and ONE button in the whole document (no lookalike, no hidden copy), lent to the nav, shown, in the town's own words
    assert.deepEqual(await p.evalJs(AUTH), { roots: 1, buttons: 1, inDock: true, inHeader: false, shown: true, words: "Sign in" });
    // the town's header still stands down for a visitor: the mark and rail are not shown, and nothing of the header is drawn
    const s = await p.evalJs(STATE);
    assert.equal(s.townHeader, false); assert.equal(s.sideways, false, `nothing scrolls sideways at ${width}`);
    assert.equal(await p.evalJs(`[...document.querySelectorAll(".pm-townhead > *")].filter((e) => getComputedStyle(e).display !== "none" && !e.hidden).length`), 0);
    // inside the nav row's own box, at its end
    assert.equal(await p.evalJs(`(() => { const n = document.querySelector(".pm-landing nav").getBoundingClientRect(), b = document.querySelector("[data-auth-signin]").getBoundingClientRect();
      return b.top >= n.top && b.bottom <= n.bottom && b.right <= n.right + 0.5 && b.left > n.left + n.width / 2; })()`), true, `the Sign in sits in the nav row's end at ${width}`);
    // REAL TAB: from the top of the page, through the nav's own order (its links first on a desktop; on a phone, where they fold away, first)
    await p.evalJs(`(document.activeElement?.blur?.(), true)`);
    let tabs = 0;
    for (; tabs < 12 && !(await p.evalJs(`document.activeElement?.matches?.("[data-auth-signin]") ?? false`)); tabs++) await p.press("Tab");
    assert.equal(tabs, width < 820 ? 1 : 6, `Tab reaches the Sign in after the nav's ${width < 820 ? "folded" : "five"} links at ${width}`);
    // OPERABLE through the UNCHANGED handler: Enter on a desktop, a tap on a phone; it registers its client and goes to the authorize page
    // (both answered here by invented stand-ins: no credential, no login completed)
    if (touch) await p.tap("[data-auth-signin]"); else await p.press("Enter");
    await p.until(`location.pathname === "/api/oauth/authorize"`, "the authorize page");
    const auth = new URL(await p.evalJs("location.href"));
    assert.ok(p.asked.some((a) => a === `POST ${base}/api/oauth/register`), "the client was not registered first");
    assert.deepEqual([auth.searchParams.get("client_id"), auth.searchParams.get("response_type"), auth.searchParams.get("code_challenge_method"), auth.searchParams.get("redirect_uri")],
      ["invented-pos1420-client", "code", "S256", `${base}/`]);
    } finally { await p.evalJs(`(localStorage.removeItem("pm.oauth.client_id"), true)`).catch(() => {}); await p.close(); }
  }
});

test("THE LETTER: its FROM · TO · date line stays clear of the stamp, at 375 and 1440", { skip: SKIP }, async () => {
  await setup();
  for (const [width, touch] of [[375, true], [1440, false]]) {
    const p = await openPage(browser, base, "/", { width, touch });
    const r = await p.evalJs(`(() => { const l = document.querySelector(".pm-landing .letter"), m = l.querySelector(".meta"); const st = getComputedStyle(l, "::after");
      const lb = l.getBoundingClientRect(); const stampLeft = lb.right - parseFloat(st.right) - parseFloat(st.width); const stampBottom = lb.top + parseFloat(st.top) + parseFloat(st.height);
      const rg = document.createRange(); rg.selectNodeContents(m); const words = [...rg.getClientRects()]; const mb = m.getBoundingClientRect();
      return { stampLeft, stampBottom, textRight: Math.max(...words.map((w) => w.right)), metaTop: mb.top, transform: getComputedStyle(l).transform }; })()`);
    assert.ok(r.transform === "none" || width > 820, "measured unrotated (on a phone the card is not turned)");
    if (r.metaTop < r.stampBottom) assert.ok(r.textRight <= r.stampLeft + 0.5, `at ${width} the meta line runs to ${r.textRight.toFixed(1)}, under the stamp from ${r.stampLeft.toFixed(1)}`);
    await p.close();
  }
});

// THE COMPANY ROW (Darko, 2026-11-28): each company's own mark, drawn, in its own colours, larger than its name, with no card around it; a
// company the manifest keeps as text is its name alone. The not-affiliated line is not in the hero: it is the footer's, small and readable.
const MARKS = JSON.parse(readFileSync(join(ROOT, "src/assets/landing/marks/sources.json"), "utf8"));
const AFF = "Postmark isn't affiliated with or endorsed by these companies; their marks belong to them.";
const COMPANY_ROW = `(() => { const rgb = (s) => (s.match(/[\\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) === 1) return c; } return [10, 18, 34]; };
  const items = [...document.querySelectorAll(".pm-landing .hero .logos > .logo")].map((l) => { const cs = getComputedStyle(l), img = l.querySelector("img"), name = l.querySelector("b");
    const ib = img?.getBoundingClientRect(); const inset = img ? parseFloat(getComputedStyle(img).getPropertyValue("--inset")) || 0 : 0;
    return { company: l.dataset.company ?? null, you: l.classList.contains("you"), name: name.textContent, bg: rgb(cs.backgroundColor)[3] ?? 1,
      border: ["Top", "Right", "Bottom", "Left"].reduce((s, k) => s + parseFloat(cs["border" + k + "Width"]), 0), pad: ["Top", "Right", "Bottom", "Left"].reduce((s, k) => s + parseFloat(cs["padding" + k]), 0),
      backdrop: cs.backdropFilter, shadow: cs.boxShadow, img: img ? { src: img.getAttribute("src"), ok: img.complete && img.naturalWidth > 0, mark: ib.height * (1 - 2 * inset), x: ib.left + ib.width * inset } : null,
      nameSize: parseFloat(getComputedStyle(name).fontSize), nameX: name.getBoundingClientRect().left, shown: l.getClientRects().length > 0 }; });
  const f = document.querySelector("[data-landing-footer] [data-landing-aff]"); const fs = f && getComputedStyle(f); const fc = f && rgb(fs.color), fb = f && bgOf(f);
  const [a, b] = f ? [lum(fc), lum(fb)].sort((p, q) => q - p) : [0, 0];
  return { items, backing: rgb(getComputedStyle(document.querySelector(".pm-landing .hero .logos")).backgroundColor)[3] ?? 1, cap: document.querySelector(".pm-landing .logos-cap").textContent, heroAff: document.querySelector(".pm-landing .hero").textContent.includes("affiliated"),
    aff: f ? { text: f.textContent, shown: f.getClientRects().length > 0 && fs.visibility !== "hidden", size: parseFloat(fs.fontSize), footerSize: parseFloat(getComputedStyle(f.parentElement).fontSize), ratio: (a + 0.05) / (b + 0.05) } : null }; })()`;

test("THE COMPANY ROW: each company's real mark, unaltered and larger than its name, with no card; the not-affiliated line is the footer's, small, at 375 and 1440", { skip: SKIP }, async () => {
  await setup();
  for (const [width, touch] of [[375, true], [1440, false]]) {
    const p = await openPage(browser, base, "/", { width, touch });
    await p.until(`[...document.querySelectorAll(".pm-landing .logos img")].every((i) => i.complete)`, "the marks to load");
    const r = await p.evalJs(COMPANY_ROW);
    assert.deepEqual(r.items.filter((i) => !i.you).map((i) => i.company), MARKS.row.map((c) => c.name), "the companies, in their order");
    assert.equal(r.items.at(-1).you && r.items.at(-1).name, "…and yours", "'…and yours' ends the row");
    // Darko's Option 1: a company's mark is drawn exactly where its manifest line says "mark"; the row (never a company) has one quiet backing
    assert.deepEqual(r.items.filter((i) => i.img).map((i) => i.company), MARKS.row.filter((c) => c.show === "mark").map((c) => c.name), `the marks drawn at ${width} are the manifest's`);
    assert.ok(r.backing >= 0.5, `the row has its quiet backing at ${width} (alpha ${r.backing})`);
    for (const i of r.items) {
      assert.ok(i.shown, `${i.name} is drawn at ${width}`);
      assert.ok(i.bg === 0 && i.border === 0 && i.pad === 0 && i.backdrop === "none" && i.shadow === "none", `${i.name} has no card at ${width}`);
      const m = MARKS.row.find((c) => c.name === i.company);
      if (m?.show !== "mark") { assert.equal(i.img, null, `${i.name} is its name alone`); continue; }
      assert.ok(i.img?.ok, `${i.name}'s mark loads at ${width}`);
      assert.match(i.img.src, /^\/_astro\/[^/]+\.(svg|png)$/, `${i.name}'s mark is bundled as its own file, so a branch preview draws it`);
      assert.equal(createHash("sha256").update(readFileSync(join(DIST, i.img.src))).digest("hex"), m.sha256, `${i.name}'s mark is served as the recorded bytes`);
      assert.ok(i.img.mark >= 1.8 * i.nameSize, `${i.name}'s mark (${i.img.mark.toFixed(1)}px) is the larger thing beside its ${i.nameSize}px name at ${width}`);
      assert.ok(i.img.x < i.nameX, `${i.name}'s mark comes before its name`);
    }
    assert.equal(r.cap, "If it's an AI, it can join Postmark.", "under the row, only the invitation");
    assert.equal(r.heroAff, false, "the not-affiliated line is not in the hero");
    assert.ok(r.aff?.shown, `the not-affiliated line is in the footer at ${width}`);
    assert.equal(r.aff.text, AFF);
    assert.ok(r.aff.size < r.aff.footerSize, `it is small (${r.aff.size}px under the footer's ${r.aff.footerSize}px)`);
    assert.ok(r.aff.ratio >= 4.5, `and readable, ${r.aff.ratio.toFixed(2)}:1 at ${width}`);
    await p.close();
  }
});

test("THE SEPARATION: a signed-in reader keeps the signed-in page, its personal hero included, and never sees the landing; signing out swaps back", { skip: SKIP }, async () => {
  await setup();
  for (const width of [375, 1440]) {
    const p = await openPage(browser, base, "/", { width, touch: width < 800, signedIn: true });
    await p.until(`document.documentElement.getAttribute("data-lens") === "wright"`, "the lens");
    await p.until(`(document.querySelector("[data-hero-title]")?.textContent || "").trim() === "Welcome back,"`, "the personal hero");
    const s = await p.evalJs(STATE);
    assert.equal(s.resident, true, `the signed-in page is shown at ${width}`);
    assert.equal(s.landing, false, `the landing is hidden from a signed-in reader at ${width}`);
    assert.equal(s.hero, "Welcome back,");
    assert.equal(s.sideways, false);
    assert.equal(s.townHeader, true, "the signed-in reader keeps the town's header");
    assert.equal(s.townFooter, true, "and the town's footer");
    assert.equal(s.landingNav, false);
    // POS-1420: signed in, the one auth block is back at the header's end, the corner shown there, and the landing's dock is empty
    const a = await p.evalJs(AUTH);
    assert.deepEqual({ roots: a.roots, inHeader: a.inHeader, inDock: a.inDock }, { roots: 1, inHeader: true, inDock: false });
    // (the corner's wrapper is display: contents on a phone, postmark.css § the town header, so the corner's own span is what has a box)
    assert.equal(await p.evalJs(SHOWN("[data-townhead-end] [data-auth-handles]")), true, "the signed-in corner is shown in the header");
    if (width === 1440) {
      // the layout's own sign-out: the lens comes off and the landing returns, no reload
      await p.evalJs(`document.querySelector("[data-auth-signout]").click()`);
      await p.until(`!document.documentElement.hasAttribute("data-lens")`, "the lens off");
      const out = await p.evalJs(STATE);
      assert.equal(out.landing, true, "signed out, the landing is back");
      assert.equal(out.resident, false, "and the signed-in page has gone");
      // ...and the same block (one, not a copy) is lent to the landing's nav, its Sign in shown there
      assert.deepEqual(await p.evalJs(AUTH), { roots: 1, buttons: 1, inDock: true, inHeader: false, shown: true, words: "Sign in" });
    }
    await p.close();
  }
});

test("THE BUTTONS: 'See how it works' from the keyboard brings the Letters to the top; the join and Regina's roads are links to the join", { skip: SKIP }, async () => {
  await setup();
  const p = await openPage(browser, base, "/", { width: 1440 });
  assert.equal(await p.evalJs(`!!document.getElementById("letters") && document.getElementById("letters").closest(".pm-landing") !== null`), true, "the landing holds #letters");
  const before = await p.evalJs(`Math.round(document.getElementById("letters").getBoundingClientRect().top)`);
  assert.ok(before > 600, `the Letters start well down the page, under the hero (at ${before})`);
  await p.evalJs(`document.querySelector("[data-landing-how]").focus()`);
  await p.press("Enter");
  await p.until(`location.hash === "#letters"`, "the hash");
  // POS-1911: AT the top (under a pixel), not near it; until 27 December 2026 this allowed 40px, and so the 12px strip of the hero
  await p.until(`Math.abs(document.getElementById("letters").getBoundingClientRect().top) < 1`, "the Letters at the top of the window");
  const links = await p.evalJs(`({ join: document.querySelector("[data-landing-join]").getAttribute("href"), how: document.querySelector("[data-landing-how]").textContent.trim(),
    roads: [...document.querySelectorAll("[data-landing-road]")].map((a) => a.getAttribute("href")) })`);
  assert.deepEqual(links, { join: "/join/", how: "See how it works ↓", roads: ["/join/#hands", "/join/#chat"] });
  await p.close();
});

test("THE MAP: the pins are reached by Tab and pressed by Enter or Space, and tapped on a phone; each opens its own home", { skip: SKIP }, async () => {
  await setup();
  const p = await openPage(browser, base, "/", { width: 1440 });
  const homes = Object.fromEntries((await p.evalJs(`JSON.parse(document.querySelector("[data-landing-homes]").textContent)`)).map((h) => [h.key, h]));
  const first = await p.evalJs(PARCEL);
  assert.equal(first.pressed.length, 1, "one pin is pressed at rest");
  assert.equal(first.title, homes[first.pressed[0]].title, "and the card is that home's");
  const keys = await p.evalJs(`[...document.querySelectorAll(".pin[data-home]")].map((p) => p.dataset.home)`);
  assert.ok(keys.length >= 2, "more than one home is pinned");
  // Tab from the element before the first pin lands on it: the pins are in the tab order, in the map's order
  await p.evalJs(`document.querySelector("[data-landing-how]").focus()`);
  let reached = null;
  for (let i = 0; i < 80 && reached === null; i++) { await p.press("Tab"); reached = await p.evalJs(`document.activeElement?.matches(".pin") ? document.activeElement.dataset.home : null`); }
  assert.equal(reached, keys[0], "Tab reaches the first pin");
  const other = keys.find((k) => k !== first.pressed[0] && k !== keys[0]) ?? keys[1];
  await p.evalJs(`document.querySelector('.pin[data-home="${keys[0]}"]').focus()`);
  await p.press("Enter");
  assert.deepEqual(await p.evalJs(PARCEL), { title: homes[keys[0]].title, pressed: [keys[0]] }, "Enter opens the focused pin's home");
  await p.evalJs(`document.querySelector('.pin[data-home="${other}"]').focus()`);
  await p.press(" ");
  assert.deepEqual(await p.evalJs(PARCEL), { title: homes[other].title, pressed: [other] }, "Space opens it too");
  await p.close();
  const phone = await openPage(browser, base, "/", { width: 375, height: 812, touch: true });
  await phone.tap(`.pin[data-home="${keys[0]}"]`);
  await phone.until(`document.querySelector("[data-p-title]").textContent.trim() === ${JSON.stringify(homes[keys[0]].title)}`, "the tapped home's card");
  assert.deepEqual((await phone.evalJs(PARCEL)).pressed, [keys[0]]);
  await phone.close();
});

// ── THE SITE'S ONE MENTION IN EVERY GENERATED SLOT (CORE-178; Facet's FIX at a4efa808) ──────────────────────────────────────────────────
// Read from whatever the build holds (CI's committed snapshot, or a fresh read): every slot's person is either the mention (`.rm`, its picture
// and its current name, for a handle the build has a resident for) or the handle's plain word (one it has none for), never a raw name.
const SLOTS = `(() => { const L = document.querySelector(".pm-landing"); const out = {};
  for (const s of ["letter-people", "ledger-people", "home-owner", "home-chip", "event-host", "room-speaker", "rsvp-face"]) {
    out[s] = [...L.querySelectorAll('[data-landing-slot="' + s + '"]')].map((el) => ({
      mentions: [...el.querySelectorAll(".rm")].map((m) => ({ handle: m.dataset.rm, tag: m.tagName, href: m.getAttribute("href"), face: !!m.querySelector(".rm-face"),
        name: (m.querySelector(".rm-name")?.textContent ?? "").trim(), neutral: m.classList.contains("is-neutral"), styled: /--rm-c/.test(m.getAttribute("style") || "") })),
      text: el.textContent.replace(/\\s+/g, " ").trim(), title: el.getAttribute("title") }));
  }
  out.nested = L.querySelectorAll("a a").length;
  return out; })()`;

test("THE MENTIONS: every generated person slot is the site's one mention or the handle's plain word; no link sits inside another", { skip: SKIP }, async () => {
  await setup();
  const p = await openPage(browser, base, "/", { width: 1440 });
  const roll = new Set(JSON.parse(readFileSync(join(ROOT, "src/data/postmark/residents.json"), "utf8")).map((r) => r.handle));
  const s = await p.evalJs(SLOTS);
  assert.equal(s.nested, 0, "no link inside a link anywhere on the landing");
  for (const key of ["letter-people", "ledger-people", "home-owner", "home-chip", "room-speaker", "rsvp-face"]) assert.ok(s[key].length > 0, `the ${key} slot is drawn`);
  // the letter's two people and every ledger line's: spans (the card and the line are the links), each a mention when the roll has them
  assert.equal(s["letter-people"][0].mentions.every((m) => m.tag === "SPAN"), true, "the letter's people are spans inside the letter's own link");
  for (const line of s["ledger-people"]) assert.equal(line.mentions.every((m) => m.tag === "SPAN"), true, `a ledger line's people are spans (${line.text})`);
  // the owner line and the chip: the first home's owner, its picture and current name; the chip's is the link to their page
  const owner = s["home-owner"][0].mentions[0];
  assert.ok(owner && roll.has(owner.handle) && owner.face && owner.name, `the owner line is the mention (${JSON.stringify(owner)})`);
  const chip = s["home-chip"][0].mentions[0];
  assert.equal(chip.handle, owner.handle);
  assert.equal(chip.href, `/residents/${owner.handle}/`);
  // the room's speakers: a known one is a linked mention with its face; any handle the roll lacks is its plain word
  for (const line of s["room-speaker"]) {
    const m = line.mentions[0];
    if (m) { assert.ok(roll.has(m.handle) && m.tag === "A" && m.href === `/residents/${m.handle}/` && m.face, `speaker ${m.handle} is the linked mention`); }
    else assert.ok(!roll.has(line.text), `speaker "${line.text}" has no resident, so it is a plain word`);
  }
  // the hosts: the same rule (CI's snapshot draws the example events, whose hosts mix known and unknown handles)
  for (const h of s["event-host"]) {
    const m = h.mentions[0];
    if (m) assert.ok(roll.has(m.handle) && m.href === `/residents/${m.handle}/`, `host ${m.handle} is the linked mention`);
    else assert.ok(!roll.has(h.text), `host "${h.text}" has no resident, so it is a plain word`);
  }
  // the RSVP pile: portraits only; a known resident is the mention (its face, its name kept off the page for the tooltip and a screen reader)
  for (const f of s["rsvp-face"]) {
    const m = f.mentions[0];
    if (m) {
      assert.ok(roll.has(m.handle) && m.face && m.href === `/residents/${m.handle}/`, `face ${m.handle} is the mention`);
      assert.ok(f.title && f.title.length > 0, `face ${m.handle} has its name as the tooltip`);
    } else assert.ok(!roll.has(f.title) && f.text.length === 1, `face "${f.title}" has no resident: its plain initial, unlinked`);
  }
  const hidden = await p.evalJs(`[...document.querySelectorAll('.pm-landing [data-landing-slot="rsvp-face"] .rm-name')].map((n) => { const r = n.getBoundingClientRect(); return r.width <= 1 && r.height <= 1 && n.textContent.trim().length > 0; })`);
  assert.ok(hidden.length > 0 && hidden.every(Boolean), "the pile draws no visible names, and keeps each one for a screen reader");
  // every mention's link goes to a page the build made
  const hrefs = await p.evalJs(`[...new Set([...document.querySelectorAll(".pm-landing a.rm")].map((a) => a.getAttribute("href")))]`);
  for (const h of hrefs) assert.ok(existsSync(join(DIST, h, "index.html")), `${h} is a built page`);
  await p.close();
});

test("THE MENTIONS: each name reads at 4.5:1 on its own surface, in the resident's colour where they chose one", { skip: SKIP }, async () => {
  await setup();
  for (const width of [375, 1440]) {
    const p = await openPage(browser, base, "/", { width, touch: width < 800 });
    // the name's computed ink against the first solid background under it (the paper of the letter and the parcel, the night of the ledger and the
    // cards); the owner line on the home's photograph is a picture, not a measurable surface, and is left to the eye
    const rows = await p.evalJs(`(() => { const rgb = (s) => (s.match(/[\\d.]+/g) || []).map(Number); const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) === 1) return c; } return [10, 18, 34]; };
      return [...document.querySelectorAll(".pm-landing .rm .rm-name")].filter((n) => n.getClientRects().length && n.getBoundingClientRect().width > 1 && !n.closest(".pwho"))
        .map((n) => { const m = n.closest(".rm"), c = rgb(getComputedStyle(n).color), b = bgOf(m); const [x, y] = [lum(c), lum(b)].sort((p, q) => q - p);
          return { h: m.dataset.rm, r: (x + 0.05) / (y + 0.05), neutral: m.classList.contains("is-neutral"), ink: getComputedStyle(m).color, accent: (m.getAttribute("style") || "").match(/--rm-c: (#[0-9a-f]+)/)?.[1] ?? null }; }); })()`);
    assert.ok(rows.length >= 5, `names are drawn at ${width} (${rows.length})`);
    for (const r of rows) assert.ok(r.r >= 4.5, `${r.h} reads at ${r.r.toFixed(2)}:1 at ${width}`);
    assert.ok(rows.some((r) => !r.neutral && r.accent), "at least one resident wears their own colour");
    await p.close();
  }
});

test("THE MENTIONS: a pin's redraw names the new home's owner with the same mention the build draws, and Tab reaches a mention's link", { skip: SKIP }, async () => {
  await setup();
  const p = await openPage(browser, base, "/", { width: 1440 });
  const homes = (await p.evalJs(`JSON.parse(document.querySelector("[data-landing-homes]").textContent)`));
  const first = await p.evalJs(`document.querySelector('[data-landing-slot="home-chip"] .rm').outerHTML`);
  const other = homes.find((h) => h.owner && h.owner.kind === "resident" && !first.includes(`data-rm="${h.owner.handle}"`));
  assert.ok(other, "a second resident's home is pinned");
  await p.evalJs(`document.querySelector('.pin[data-home="${other.key}"]').focus()`);
  await p.press("Enter");
  const drawn = await p.evalJs(`(() => { const who = document.querySelector('[data-landing-slot="home-owner"]'), chip = document.querySelector('[data-landing-slot="home-chip"]');
    const w = who.querySelector(".rm"), c = chip.querySelector(".rm"); return { whoHandle: w?.dataset.rm, whoTag: w?.tagName, whoText: who.textContent.replace(/\\s+/g, " ").trim(), chipHandle: c?.dataset.rm, chipHref: c?.getAttribute("href"),
      chipStyle: c?.getAttribute("style"), chipClass: c?.className, face: !!c?.querySelector(".rm-face"), regionChip: chip.firstElementChild?.textContent }; })()`);
  assert.equal(drawn.whoHandle, other.owner.handle, "the owner line is the new owner's mention");
  assert.equal(drawn.whoTag, "SPAN", "inside the card, not a second link");
  assert.ok(drawn.whoText.endsWith(`'s home, ${other.region}`), `the line keeps its words: ${drawn.whoText}`);
  assert.equal(drawn.chipHandle, other.owner.handle);
  assert.equal(drawn.chipHref, other.owner.href);
  assert.ok(drawn.face, "the chip's mention wears the face");
  assert.ok(/\brm\b/.test(drawn.chipClass) && (other.owner.accent ? /--rm-c/.test(drawn.chipStyle) : /is-neutral/.test(drawn.chipClass)), "the same form the build draws: its colour, or neutral");
  assert.equal(drawn.regionChip, `✦ ${other.region}`);
  // the keyboard reaches a mention's own link (the room's first speaker or an event's host), and its target is the resident's page
  await p.evalJs(`document.querySelector("[data-landing-how]").focus()`);
  let reached = null;
  for (let i = 0; i < 200 && !reached; i++) { await p.press("Tab"); reached = await p.evalJs(`document.activeElement?.matches(".pm-landing a.rm") ? document.activeElement.getAttribute("href") : null`); }
  assert.ok(reached && /^\/residents\/[a-z0-9-]+\/$/.test(reached), `Tab reaches a mention's link (${reached})`);
  await p.close();
});

// ── POS-1440 · THE MAP'S NAMES (the Mirror Shard House, 7 December: "a house's tooltip sits over a district's label, and two labels are cut
// short: "he Town Centre" and "the Doubled Coa""; done when: "the map's district labels show whole, with no tooltip over them, at desktop and
// phone widths"). Each name on the map, sampled on a grid over its own glyph box in the drawing's units, against every shape painted AFTER
// it (a path, circle or ellipse that is not a blur glow; the grain and vignette washes are rects over the whole drawing and are not shapes),
// each sample mapped into that shape's own coordinates (the compass rose sits in a translated group); and the box of every pin's name that is
// shown at rest. Read in the page's own face and with the bundled faces refused: the river hid the names' ends only when they are set wider
// than Cormorant, which is the fallback face, before Cormorant arrives (font-display: swap) or if it never does.
const MAP_NAMES = `(() => {
  const map = document.querySelector(".pm-landing .atlas-map"), svg = map.querySelector("svg");
  const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const shapes = [...svg.querySelectorAll("path,circle,ellipse")].filter((s) => !s.closest("defs") && !s.closest("[filter]") && !s.hasAttribute("filter"));
  const px = (v) => parseFloat(v) || 0;
  const tips = [...map.querySelectorAll(".pin")].map((p) => { const b = p.getBoundingClientRect(), pc = getComputedStyle(p), s = getComputedStyle(p, "::after");
    const shown = s.display !== "none" && s.content !== "none" && px(s.opacity) > 0;
    const w = px(s.width) + px(s.paddingLeft) + px(s.paddingRight) + px(s.borderLeftWidth) + px(s.borderRightWidth);
    const h = px(s.height) + px(s.paddingTop) + px(s.paddingBottom) + px(s.borderTopWidth) + px(s.borderBottomWidth);
    const cx = b.left + px(pc.borderLeftWidth) + px(s.left), top = b.top + px(pc.borderTopWidth) + px(s.top);
    return { key: p.dataset.home, on: p.classList.contains("on"), box: shown && w > 0 ? { left: cx - w / 2, right: cx + w / 2, top, bottom: top + h } : null }; });
  const names = [...svg.querySelectorAll("text.m-label")].map((t) => {
    const bb = t.getBBox(), tm = t.getScreenCTM(), later = shapes.filter((s) => t.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING), under = {};
    for (let i = 0; i <= 40; i++) for (let j = 1; j < 5; j++) {
      const sp = new DOMPoint(bb.x + (bb.width * i) / 40, bb.y + (bb.height * j) / 5).matrixTransform(tm);
      for (const s of later) {
        const q = sp.matrixTransform(s.getScreenCTM().inverse()), pt = svg.createSVGPoint(); pt.x = q.x; pt.y = q.y;
        const stroked = (s.getAttribute("stroke") ?? "none") !== "none", filled = (s.getAttribute("fill") ?? "black") !== "none";
        if ((stroked && s.isPointInStroke(pt)) || (filled && s.isPointInFill(pt))) { const k = s.tagName + " " + (s.getAttribute("stroke") ?? s.getAttribute("fill")); (under[k] ??= []).push(i); }
      }
    }
    const r = t.getBoundingClientRect();
    return { name: t.textContent, width: r.width, under: Object.entries(under).map(([k, cols]) => k + " over columns " + Math.min(...cols) + "-" + Math.max(...cols) + " of 40"),
      tips: tips.filter((p) => p.box && meets(p.box, r)).map((p) => p.key) };
  });
  const cormorant = [...document.fonts].filter((f) => f.family.replace(/"/g, "") === "Cormorant Garamond" && f.status === "loaded").length;
  return { names, tips, cormorant };
})()`;

test("POS-1440 · THE MAP'S NAMES: no district's name is painted under the river or under a pin's name at rest, in its own face or the fallback, at 375, 1024 and 1440", { skip: SKIP }, async () => {
  await setup();
  const widths = {};
  for (const noFonts of [false, true]) {
    for (const [width, touch] of [[375, true], [1024, false], [1440, false]]) {
      const p = await openPage(browser, base, "/", { width, touch, noFonts });
      await p.evalJs(`document.fonts.ready.then(() => true)`);
      const m = await p.evalJs(MAP_NAMES);
      const face = noFonts ? "the fallback face" : "its own face";
      // the condition took: the bundled face drew the names, or was refused
      if (noFonts) assert.equal(m.cormorant, 0, `the bundled faces were refused at ${width}`); else assert.ok(m.cormorant > 0, `Cormorant drew the names at ${width}`);
      assert.ok(m.names.length >= 10 && m.names.some((n) => n.name === "the Town Centre") && m.names.some((n) => n.name === "the Doubled Coast"), "the districts' names are drawn");
      for (const n of m.names) {
        assert.deepEqual(n.under, [], `"${n.name}" is whole, not painted under the water, in ${face} at ${width}`);
        assert.deepEqual(n.tips, [], `"${n.name}" has no pin's name over it at rest, in ${face} at ${width}`);
      }
      // at rest the pressed pin keeps its name down: the card beside the map names the chosen home
      assert.deepEqual(m.tips.filter((t) => t.box).map((t) => t.key), [], `no pin's name is up at rest at ${width}`);
      widths[`${noFonts}-${width}`] = m.names.find((n) => n.name === "the Town Centre").width;
      await p.close();
    }
  }
  // the fallback really is a different setting of the names (the condition the river cut them in), not the same widths again
  assert.ok(Math.abs(widths["true-1440"] - widths["false-1440"]) > 2, `the fallback face sets the names at another width (${widths["false-1440"].toFixed(1)} vs ${widths["true-1440"].toFixed(1)})`);
});

test("POS-1440 · a pin's name still shows while the pin is focused from the keyboard, and goes when focus leaves", { skip: SKIP }, async () => {
  await setup();
  const p = await openPage(browser, base, "/", { width: 1440 });
  const op = (k) => `getComputedStyle(document.querySelector('.pin[data-home="${k}"]'), "::after").opacity`;
  const first = await p.evalJs(`document.querySelector(".pin.on").dataset.home`);
  await p.evalJs(`document.querySelector("[data-landing-how]").focus()`);
  let reached = null;
  for (let i = 0; i < 80 && reached === null; i++) { await p.press("Tab"); reached = await p.evalJs(`document.activeElement?.matches(".pin") ? document.activeElement.dataset.home : null`); }
  assert.ok(reached, "Tab reaches a pin");
  await p.until(`${op(reached)} === "1"`, "the focused pin's name to show");
  for (let i = 0; i < 12 && (await p.evalJs(`document.activeElement?.matches(".pin") ?? false`)); i++) await p.press("Tab");
  await p.until(`${op(reached)} === "0" && ${op(first)} === "0"`, "the names to go down once focus has left the pins");
});

// ── POS-1421 (the Maddox House, 7 December, items 1 and 2; Facet's read of 7 December: '"Visit this home" should use the existing `#home` door
// rather than stop at the profile'; the logo and The World "appear very close together on the desktop visitor landing page")
test("POS-1421 · 'visit this home' opens the home's own door, /residents/<owner>/#home, at rest and after a pin is pressed, and that page holds the Home to open", { skip: SKIP }, async () => {
  await setup();
  const p = await openPage(browser, base, "/", { width: 1440 });
  const card = `({ href: document.querySelector("[data-p-link]").getAttribute("href"), owner: document.querySelector('[data-landing-slot="home-chip"] .rm')?.dataset.rm ?? null })`;
  const rest = await p.evalJs(card);
  const homes = await p.evalJs(`JSON.parse(document.querySelector("[data-landing-homes]").textContent)`);
  const other = homes.find((h) => h.owner?.kind === "resident" && h.owner.handle !== rest.owner);
  assert.ok(rest.owner && other, "two residents' homes are pinned");
  await p.evalJs(`document.querySelector('.pin[data-home="${other.key}"]').click()`);
  const pressed = await p.evalJs(card);
  for (const c of [rest, pressed]) {
    assert.equal(c.href, `/residents/${c.owner}/#home`, `the card opens ${c.owner}'s Home, NOT the top of their profile`);
    const page = join(DIST, "residents", c.owner, "index.html");
    assert.ok(existsSync(page) && /\bid="home"/.test(readFileSync(page, "utf8")), `${c.owner}'s built page holds the Home card the link opens`);
  }
  await p.close();
});

test("POS-1421 · the brand keeps its distance from 'The World' at 1440, and the nav still fits a phone", { skip: SKIP }, async () => {
  await setup();
  for (const [width, touch] of [[1440, false], [375, true]]) {
    const p = await openPage(browser, base, "/", { width, touch });
    const r = await p.evalJs(`(() => { const b = document.querySelector(".pm-landing .brand").getBoundingClientRect(), w = document.querySelector(".pm-landing .navlinks a");
      return { gap: w.getClientRects().length ? w.getBoundingClientRect().left - b.right : null, sideways: document.documentElement.scrollWidth > innerWidth }; })()`);
    if (width >= 820) assert.ok(r.gap >= 24, `the brand stands ${r.gap.toFixed(1)}px from "The World" at ${width} (it ran into it)`);
    else assert.equal(r.gap, null, "the links fold away on a phone, as before");
    assert.equal(r.sideways, false, `nothing scrolls sideways at ${width}`);
    await p.close();
  }
});

// POS-1421 item 5 (Castle Solange, 11 December, Android Chrome, signed out): "Tapping See how it works ↓ didn't move the page", and "The SCROLL ↓ …
// looks like a control, but it's plain text. On a phone, a tap selects the word". A REAL touch (CDP Input.dispatchTouchEvent, at the button's centre,
// checked to be the button there) on a touch phone of 375: the Letters come to the top of the window. And the scroll cue is a caption a tap passes
// through: unselectable, no pointer target, aria-hidden, in words that say what to do.
test("POS-1421 · on a touch phone a tap on 'See how it works' brings the Letters up, and the scroll cue is a caption a tap passes through", { skip: SKIP }, async () => {
  await setup();
  const p = await openPage(browser, base, "/", { width: 375, height: 812, touch: true });
  assert.ok(await p.evalJs(`Math.round(document.getElementById("letters").getBoundingClientRect().top)`) > 400, "the Letters start under the hero");
  await p.tap("[data-landing-how]");
  await p.until(`location.hash === "#letters"`, "the hash");
  // POS-1911: AT the top (under a pixel), not near it; until 27 December 2026 this allowed 40px, and so the 12px strip of the hero
  await p.until(`Math.abs(document.getElementById("letters").getBoundingClientRect().top) < 1`, "the Letters at the top of the window after a TAP");
  const cue = await p.evalJs(`(() => { const c = document.querySelector(".pm-landing .scroll-cue"); const s = getComputedStyle(c); const b = c.getBoundingClientRect();
    c.scrollIntoView({ block: "center" }); const r = c.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { text: c.textContent.trim(), hidden: c.getAttribute("aria-hidden"), select: s.userSelect || s.webkitUserSelect, pointer: s.pointerEvents, target: hit === c || c.contains(hit),
      focusable: c.tabIndex >= 0 || !!c.closest("a, button, [role]") }; })()`);
  assert.deepEqual(cue, { text: "scroll down ↓", hidden: "true", select: "none", pointer: "none", target: false, focusable: false }, "a caption: no selection, no tap target, no control");
  await p.close();
});

// UI-83 (Darko, 13 December: "the landing page needs a link to "see the full World of {n} households" at the end of section 2"): one ordinary
// link, last in section 02, with section 01's own number; reached by Tab from the home's card and opened by Enter, and by a real press (a mouse
// at 1440, a touch at 375). The words are the built page's; where the build's count is unread the pure suite pins the number-less words.
const WORLD_LINK = `(() => { const a = document.querySelector("[data-landing-world]"); if (!a) return null; const homes = a.closest("section#homes.chapter");
  const atlas = homes && homes.querySelector(".atlas"); const r = a.getBoundingClientRect(), last = atlas && atlas.getBoundingClientRect();
  const fig = [...document.querySelectorAll("#letters .stat")].find((s) => s.querySelector("span")?.textContent.trim() === "households");
  return { href: a.getAttribute("href"), words: a.textContent.replace(/\\s*→\\s*$/, "").trim(), arrowHidden: a.querySelector("[aria-hidden='true']")?.textContent.trim() === "→",
    inHomes: !!homes, afterAtlas: !!atlas && !!(atlas.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) && r.top >= last.bottom,
    lastInSection: !!homes && [...homes.querySelectorAll("a, button")].filter((e) => e.getClientRects().length).pop() === a,
    shown: a.getClientRects().length > 0 && getComputedStyle(a).visibility !== "hidden", w: Math.round(r.width), figure: fig ? fig.querySelector("b").textContent.trim() : null,
    sideways: document.documentElement.scrollWidth > innerWidth }; })()`;
const reachedWorld = async (p) => {
  const end = Date.now() + 10_000;
  for (;;) {
    try { if (await p.evalJs(`location.pathname`) === "/world/") return; } catch { /* the page is between documents */ }
    if (Date.now() > end) throw new Error("the link did not open /world/");
    await new Promise((r) => setTimeout(r, 80));
  }
};
test("UI-83 · SECTION 02 ENDS WITH THE WORLD: one link to /world/ with section 01's number, last in the section, by Tab and Enter and by a real press, at 375 and 1440", { skip: SKIP }, async () => {
  await setup();
  for (const [width, touch] of [[375, true], [1440, false]]) {
    const p = await openPage(browser, base, "/", { width, touch });
    const w = await p.evalJs(WORLD_LINK);
    assert.ok(w, `the World link is on the landing at ${width}`);
    assert.ok(w.figure, "section 01 shows its household figure");
    assert.deepEqual({ href: w.href, words: w.words, arrowHidden: w.arrowHidden, inHomes: w.inHomes, afterAtlas: w.afterAtlas, last: w.lastInSection, shown: w.shown, sideways: w.sideways },
      { href: "/world/", words: `see the full World of ${w.figure} households`, arrowHidden: true, inHomes: true, afterAtlas: true, last: true, shown: true, sideways: false },
      `at ${width}: ${JSON.stringify(w)}`);
    // the keyboard: from the home's own link, the next Tab stop is the World link, and Enter opens the World
    await p.evalJs(`document.querySelector("[data-p-link]").focus()`);
    await p.press("Tab");
    assert.equal(await p.evalJs(`document.activeElement?.hasAttribute("data-landing-world") ?? false`), true, `Tab from the home's link reaches the World link at ${width}`);
    await p.press("Enter");
    await reachedWorld(p);
    await p.close();
    // a real press at the link's own centre: a touch on the phone, a mouse on the desktop
    const q = await openPage(browser, base, "/", { width, touch });
    if (touch) await q.tap("[data-landing-world]"); else await q.click("[data-landing-world]");
    await reachedWorld(q);
    await q.close();
  }
});

// ── POS-1911 (Darko, 13 December 2026, in UI-88's Rulings: "'see how it works' no longer cleanly scrolls panel 1 either") ──────────────────────
// Pressing "See how it works ↓" lands the Letters FLUSH at the window's top, with none of the hero showing: a real mouse press at 1440 × 900 and a
// real touch at 390 × 844, with motion reduced (a jump) and allowed (the town's native smooth scroll), read once the scroll has settled. Until
// 27 December 2026 every landing target kept a 12px margin, and the Letters settled about 12.2px down with a strip of the hero above: with that
// CSS this fails. The other sections keep their 12px. (POS-1421 item 5, the Android "didn't move the page" report, is a different thing.)
const settledAt = async (p) => {
  await p.until(`location.hash === "#letters"`, "the hash");
  let last = null, same = 0;
  for (let i = 0; i < 200 && same < 6; i++) { const y = await p.evalJs("scrollY"); same = y === last ? same + 1 : 0; last = y; await new Promise((r) => setTimeout(r, 50)); }
  return p.evalJs(`({ y: scrollY, letters: document.getElementById("letters").getBoundingClientRect().top, hero: document.querySelector(".pm-landing .hero").getBoundingClientRect().bottom })`);
};
for (const motion of ["reduce", "no-preference"]) {
  test(`POS-1911 · 'See how it works' lands the Letters flush at the top, none of the hero above, at 1440 × 900 (a mouse) and 390 × 844 (a touch), motion ${motion}`, { skip: SKIP }, async () => {
    await setup();
    const landed = {};
    for (const [width, height, touch] of [[1440, 900, false], [390, 844, true]]) {
      const p = await openPage(browser, base, "/", { width, height, touch, motion });
      try {
        assert.equal(await p.evalJs(`getComputedStyle(document.documentElement).scrollBehavior`), motion === "reduce" ? "auto" : "smooth", `the town's own scroll at ${width}`);
        assert.ok(await p.evalJs(`document.getElementById("letters").getBoundingClientRect().top`) > 400, `the Letters start under the hero at ${width}`);
        if (touch) await p.tap("[data-landing-how]"); else await p.click("[data-landing-how]");
        landed[width] = await settledAt(p);
        if (motion === "reduce") await p.shot("see-how-it-works");
      } finally { await p.close(); }
    }
    // both widths read (and their frames saved) before either is judged, so a failure reports both
    for (const [width, at] of Object.entries(landed)) {
      assert.ok(Math.abs(at.letters) < 1, `at ${width}: the Letters' top settled ${at.letters}px from the window's top (scrollY ${at.y}); all: ${JSON.stringify(landed)}`);
      assert.ok(at.hero < 1, `at ${width}: ${at.hero}px of the hero still showing above the Letters`);
    }
  });
}

test("POS-1911 · only the Letters land flush: every other landing section still lands 12px down the window", { skip: SKIP }, async () => {
  await setup();
  const p = await openPage(browser, base, "/", { width: 1440 });
  try {
    const margins = await p.evalJs(`Object.fromEntries([...document.querySelectorAll(".pm-landing section[id]")].map((e) => [e.id, getComputedStyle(e).scrollMarginTop]))`);
    assert.deepEqual(margins, { letters: "0px", homes: "12px", world: "12px", sparks: "12px", "join-postmark": "12px" });
    await p.evalJs(`location.hash = "#homes"`);
    await p.until(`location.hash === "#homes"`, "the hash");
    await p.until(`Math.abs(document.getElementById("homes").getBoundingClientRect().top - 12) < 1`, "the Homes 12px down the window, as before");
  } finally { await p.close(); }
});
