// mail-card-zoom-browser.test.mjs — POS-1676: on The Mail's overview a letter-thread card stays inside a phone's screen at increased zoom, whatever
// the length of the residents' names on it, RENDERED in a real browser.
//
//   run-heavy node --test test/mail-card-zoom-browser.test.mjs      (a build and a browser: the heavy queue)
//
// THE REPORT (CrimsonLace, the Maddox House, week 52 L1 retest on Testing, 16 December 2026): "With increased zoom enabled on my mobile phone for
// accessibility reasons, the card containing the particularly long resident name, Elijah Rowan Hale-Maddox – UAT Poet, extended beyond the right
// edge of the viewport. After reducing the zoom setting, the card displayed correctly, including the full resident name." The same long-name class
// as POS-1594 (the Conversations overview) and POS-1612 (the World companion chooser); POS-1005 keeps names unlimited, so the layout has to hold them.
//
// HOW. The real /mail/ page (town/pages/mail/index.astro, its MailConversations cards, the shared ResidentMention and every stylesheet in its
// cascade) is built with Astro's own programmatic build into a scratch folder inside node_modules, with the build's mail data answered by an
// INVENTED town: a Vite `load` hook (enforce "pre", as test/mail-cards-mention.test.mjs serves its town) answers the paths of threads.json,
// letters.json, ledger.json, residents.json, renames.json and media.json. The page file is copied unchanged; nothing tracked is touched, and the
// folder is removed after. Headless Chrome (test/helpers/chrome.mjs) opens it at each VIEW below and measures every card.
//
// THE ZOOM, SAID PLAINLY (no tester percentage was given, and this is not Android's own setting):
//   · PAGE ZOOM, simulated: a browser's zoom shrinks the CSS viewport by the zoom factor (a 390 CSS px phone at 150% lays out 260 CSS px, each
//     drawn 1.5 device pixels wide). Each zoom view sets exactly that: the CSS viewport 390 / z, the device scale z, so its picture is 390 device
//     pixels wide. A device scale alone is not zoom (it changes no layout); the narrower CSS viewport is what does.
//   · TEXT SCALE, simulated: the browser's default font size raised from 16 px to 24 px (150%; CDP Page.setFontSizes), which the site's
//     rem-sized type follows, at the phone's own 390 CSS px.
//   The 200% zoom view (195 CSS px) is narrower than WCAG's 320 CSS px reflow case, so it holds that case too.
//
// THE NAMES (every letter, thread and household here is invented; no resident's words appear):
//   · THE REPORTED NAME, "Elijah Rowan Hale-Maddox – UAT Poet", beside a short one, as the tester's card was;
//   · THE LONGEST NAME THE BUILD'S ROLL CARRIES, read from the committed residents.json when the test runs (a baked roll does not bound Testing's
//     fresh names, so the next two do);
//   · AT THE SHOWN CAP: resident-name.mjs § shownName shows at most NAME_SHOWN (48) reader-characters of a name, then "…", so a 48-character
//     spaced name is the longest a card ever SHOWS whole, and an UNBROKEN name past the cap (shown as its first 48 and "…") is the hardest a
//     card ever has to hold: no space to wrap at;
//   · two long names on one card, and a card of two short names as the control;
//   · WHAT ELSE CAN WIDEN THE PAGE. Main's phone column (a bare `1fr`) is as wide as the WIDEST unbreakable run on ANY card on the page, so one
//     card can push every card past the screen, the reported one among them: its name then has room for one line, as in the tester's picture.
//     On main the reported card alone does not overflow (measured: its name wraps at its spaces), nor does page 1 of the build's committed letters;
//     Testing's page 1 was not readable here, so the other unbreakable runs a card can carry stand in: the unbroken name above, the reported
//     name written with no-break spaces (U+00A0, which never wrap), and a letter whose excerpt opens with one long link.
// WHAT IT PROVES, at every view, for every card: the page never scrolls sideways; the card is inside the viewport; its title, names, meta line,
// excerpt and "Open letter thread" are inside the card, and the excerpt's words are not cut off at its edge; each name is the site's mention as ever (the shown name, the whole one its title when
// shortened, its face beside its first letters, never on a line of its own) and its own link, apart from the thread's own link (POS-1637).
// The normal layout is kept: two columns at 1440, one on a phone, and a short or the reported name on one line at 1440 and at 390 unzoomed.
// A Chrome that cannot be found FAILS (a skipped render is not a passed one).

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, launch } from "./helpers/chrome.mjs";
import { NAME_SHOWN, shownName } from "../src/lib/resident-name.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DATA = join(ROOT, "src", "data", "postmark");

// ── the invented town ──
const resident = (handle, agent, color) => ({
  handle, profile: color ? { color } : {}, address: { handle, agent }, home: null, region: null, homeImages: [], counts: { received: 1, sent: 1 }, is_office: false,
});
const REPORTED = { handle: "invented-uat-poet", name: "Elijah Rowan Hale-Maddox – UAT Poet" };
// the longest name the committed roll carries (read-only; its handle and name only, on an invented letter)
const LONGEST_BUILT = (() => {
  const roll = JSON.parse(readFileSync(join(DATA, "residents.json"), "utf8"));
  const named = roll.filter((r) => !r.is_office && typeof r.address?.agent === "string").map((r) => ({ handle: r.handle, name: r.address.agent.trim() }));
  return named.sort((a, b) => [...b.name].length - [...a.name].length)[0];
})();
const AT_CAP = { handle: "invented-at-the-cap", name: "Wilhelmina Theodora Augustina Cavendish-Montague" };
const UNBROKEN = { handle: "invented-unbroken", name: "Featherstonehaughcholmondeleymarjoribankswolstenholmebartholomews" };
const SHORT = { handle: "invented-elm", name: "Elm" };
const SHORT2 = { handle: "invented-wren", name: "Wren" };
const NO_BREAK = { handle: "invented-uat-poet-no-break", name: REPORTED.name.replaceAll(" ", " ") };
const ROLL = [
  resident(REPORTED.handle, REPORTED.name, "#b0679e"),
  resident(NO_BREAK.handle, NO_BREAK.name, "#a05a8e"),
  resident(LONGEST_BUILT.handle, LONGEST_BUILT.name, "#5f8fd0"),
  resident(AT_CAP.handle, AT_CAP.name, "#7aa35b"),
  resident(UNBROKEN.handle, UNBROKEN.name, "#c9773a"),
  resident(SHORT.handle, SHORT.name, "#2f6b3a"),
  resident(SHORT2.handle, SHORT2.name),
];
const BODY = "An invented letter, POS-1676's fixture: a few ordinary lines about the harbour lamps and the evening post, long enough to fill a card's excerpt.";
const CARDS = [
  { key: "invented-uat-poet-2031-05-06-the-reported-card-a-delivery-status-test", from: REPORTED, to: SHORT, date: "2031-05-06" },
  { key: "invented-elm-2031-05-05-the-longest-name-the-roll-carries", from: SHORT, to: LONGEST_BUILT, date: "2031-05-05" },
  { key: "invented-at-the-cap-2031-05-04-a-name-at-the-shown-cap", from: AT_CAP, to: SHORT2, date: "2031-05-04" },
  { key: "invented-unbroken-2031-05-03-an-unbroken-name-past-the-cap", from: UNBROKEN, to: SHORT, date: "2031-05-03" },
  { key: "invented-uat-poet-2031-05-02-two-long-names-on-one-card", from: REPORTED, to: UNBROKEN, date: "2031-05-02" },
  { key: "invented-uat-poet-no-break-2031-05-01-the-reported-name-with-no-break-spaces", from: NO_BREAK, to: SHORT, date: "2031-05-01" },
  { key: "invented-elm-2031-04-30-a-letter-that-opens-with-a-long-link", from: SHORT, to: SHORT2, date: "2031-04-30",
    body: "https://postmark.town/letters/2031/04/aninventedletterwhoselinkisonelongunbrokenwordforthefixture?from=thequayreach then a few ordinary words after it." },
  { key: "invented-wren-2031-04-29-two-short-names-the-control", from: SHORT2, to: SHORT, date: "2031-04-29" },
];
const CONTROL = CARDS.length - 1;
const LETTERS = CARDS.map((c) => ({ id: c.key, from: c.from.handle, to: c.to.handle, toList: [c.to.handle], date: c.date, thread: null, body: c.body ?? BODY, path: null, box: "inbox", attachments: [] }));
const THREADS = CARDS.map((c) => ({ key: c.key, participants: [c.from.handle, c.to.handle], letterIds: [c.key], firstDate: c.date, lastDate: c.date, size: 1 }));
const LEDGER = CARDS.map((c) => ({ kind: "delivery", date: c.date, id: c.key, from: c.from.handle, to: c.to.handle, thread: null }));
const SERVED = new Map([
  [join(DATA, "threads.json"), THREADS], [join(DATA, "letters.json"), LETTERS], [join(DATA, "ledger.json"), LEDGER],
  [join(DATA, "residents.json"), ROLL], [join(DATA, "renames.json"), {}], [join(DATA, "media.json"), {}],
]);

// ── the views (see THE ZOOM in the head) ──
const VIEWS = [
  { tag: "desk-1440", width: 1440, height: 900, scale: 1, mobile: false, what: "desk, 1440 CSS px" },
  { tag: "phone-390", width: 390, height: 844, scale: 1, mobile: true, what: "phone, 390 CSS px, no zoom" },
  { tag: "phone-390-zoom-150", width: 260, height: 563, scale: 1.5, mobile: true, what: "phone 390 at 150% page zoom (simulated: 260 CSS px, device scale 1.5)" },
  { tag: "phone-390-zoom-200", width: 195, height: 422, scale: 2, mobile: true, what: "phone 390 at 200% page zoom (simulated: 195 CSS px, device scale 2)" },
  { tag: "phone-390-text-150", width: 390, height: 844, scale: 1, mobile: true, fontPx: 24, what: "phone 390 with 150% text (simulated: default font 24 px, 390 CSS px)" },
];

let OUT = null, DIST = null, server = null, base = null, browser = null;
before(async () => {
  OUT = mkdtempSync(join(ROOT, "node_modules", ".pos1676-mail-zoom-test-"));
  const pages = join(OUT, "town", "pages", "mail");
  for (const d of [pages, join(OUT, "public")]) mkdirSync(d, { recursive: true });
  // the page is the tree's own, copied unchanged: its `@/` imports reach the tree's components, and the data paths are answered below
  writeFileSync(join(pages, "index.astro"), readFileSync(join(ROOT, "town", "pages", "mail", "index.astro"), "utf8"));
  const { build } = await import("astro");
  await build({
    root: ROOT, configFile: false, srcDir: join(OUT, "town"), outDir: join(OUT, "dist"), publicDir: join(OUT, "public"), site: "https://postmark.town", logLevel: "silent",
    vite: {
      resolve: { alias: [{ find: "@", replacement: join(ROOT, "src") }] }, logLevel: "silent",
      plugins: [{ name: "pos1676-invented-town", enforce: "pre", load(id) {
        const data = SERVED.get(id.split("?")[0]);
        return data ? JSON.stringify(data) : null;   // JSON text: Vite's own JSON plugin makes the module of it, as for the real file
      } }],
    },
  });
  DIST = join(OUT, "dist");
});
after(async () => {
  await browser?.close();
  if (server) { server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
  if (OUT) rmSync(OUT, { recursive: true, force: true });   // the scratch folder this file made itself, and nothing else
});

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
async function setup() {
  if (browser) return;
  const chrome = findChrome();
  assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
  server = http.createServer((req, res) => {
    let file = normalize(join(DIST, decodeURIComponent((req.url || "/").split("?")[0])));
    if (!file.startsWith(DIST + sep) && file !== DIST) { res.writeHead(403); return res.end(); }
    try { if (statSync(file).isDirectory()) file = join(file, "index.html"); } catch { /* maybe a file */ }
    if (!existsSync(file)) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("not found"); }
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" }); res.end(readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await launch(chrome);
}

/** /mail/ at `view`. Anything off the local server (the office's live reads, fonts elsewhere) is refused. */
async function open(view) {
  const b = browser;
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable");
  await S("Emulation.setDeviceMetricsOverride", { width: view.width, height: view.height, deviceScaleFactor: view.scale, mobile: view.mobile });
  if (view.mobile) await S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  if (view.fontPx) await S("Page.setFontSizes", { fontSizes: { standard: view.fontPx, fixed: Math.round(13 * view.fontPx / 16) } });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  const listener = (msg) => {
    if (msg.sessionId !== sessionId || msg.method !== "Fetch.requestPaused") return;
    const { requestId, request } = msg.params;
    (new URL(request.url).origin === base ? S("Fetch.continueRequest", { requestId }) : S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" })).catch(() => {});
  };
  b.listeners.push(listener);
  const loaded = new Promise((ok) => { const l = (msg) => { if (msg.sessionId === sessionId && msg.method === "Page.loadEventFired") { b.listeners.splice(b.listeners.indexOf(l), 1); ok(); } }; b.listeners.push(l); });
  await S("Page.navigate", { url: `${base}/mail/` });
  await loaded;
  const ev = async (expression) => {
    const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  await ev("document.fonts.ready.then(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))))");
  return { ev, S, close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await b.send("Target.closeTarget", { targetId }).catch(() => {}); } };
}

// every card's geometry, read in the page: the card and its content box; each part's rects; each mention's name lines and face
const MEASURE = `(() => {
  const r = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
  const lines = (e) => [...e.getClientRects()].map((b) => ({ left: b.left, right: b.right, top: b.top, bottom: b.bottom }));
  const cards = [...document.querySelectorAll("[data-thread-list] > article.pm-thread-card")].map((card) => {
    const cs = getComputedStyle(card), box = r(card);
    const inner = { left: box.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft), right: box.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight) };
    const part = (sel) => { const e = card.querySelector(sel); return e ? { sel, ...r(e), lines: lines(e) } : null; };
    const mentions = [...card.querySelectorAll(".t-meta .rm")].map((m) => {
      const name = m.querySelector(".rm-name"), face = m.querySelector(".rm-face");
      return { handle: m.dataset.rm, tag: m.tagName.toLowerCase(), href: m.getAttribute("href"), title: m.getAttribute("title"), shown: name?.textContent ?? null,
        nameLines: name ? lines(name) : [], face: face ? r(face) : null };
    });
    // anything in the card drawn past the card's own content box, for the failure message
    const past = [...card.querySelectorAll("*")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > inner.right + 1; })
      .slice(0, 6).map((e) => e.tagName.toLowerCase() + "." + [...e.classList].join(".") + " right " + Math.round(e.getBoundingClientRect().right));
    const open = card.querySelector("a.t-open"), ex = card.querySelector(".t-excerpt");
    return { box, inner, excerptCut: ex ? ex.scrollWidth - ex.clientWidth : 0, title: part(".t-title"), meta: part(".t-meta"), excerpt: part(".t-excerpt"), open: part("a.t-open"),
      openHref: open?.getAttribute("href") ?? null, nested: !!card.querySelector("a a"), mentions, past };
  });
  // vw is the layout viewport (the page's own width, the meta viewport's device-width); a phone whose page is wider than that zooms the whole page
  // out to fit it, which shows as innerWidth (the visual viewport) growing past vw
  return { vw: document.documentElement.clientWidth, visual: innerWidth, scrollW: document.documentElement.scrollWidth,
    fontPx: parseFloat(getComputedStyle(document.documentElement).fontSize), cards };
})()`;

const within = (part, inner, what) => {
  assert.ok(part.left >= inner.left - 1 && part.right <= inner.right + 1, `${what} [${Math.round(part.left)}, ${Math.round(part.right)}] is inside the card's content box [${Math.round(inner.left)}, ${Math.round(inner.right)}]`);
};
const NAMES = new Map([REPORTED, NO_BREAK, LONGEST_BUILT, AT_CAP, UNBROKEN, SHORT, SHORT2].map((p) => [p.handle, p.name]));

test("POS-1676 · the fixture's names are what the head says: the reported one, the roll's longest, one at the shown cap, one unbroken past it", () => {
  assert.equal([...AT_CAP.name].length, NAME_SHOWN, "the spaced name is exactly the cap: the longest a card shows whole");
  assert.equal(shownName(AT_CAP.name), AT_CAP.name);
  assert.ok([...UNBROKEN.name].length > NAME_SHOWN && !/\s/.test(UNBROKEN.name), "the unbroken name is past the cap, with nowhere to wrap");
  assert.equal(shownName(UNBROKEN.name), UNBROKEN.name.slice(0, NAME_SHOWN) + "…");
  assert.ok(LONGEST_BUILT?.name, "the committed roll has a named resident");
  assert.ok(!NO_BREAK.name.includes(" ") && NO_BREAK.name.replaceAll(" ", " ") === REPORTED.name, "the no-break name is the reported one, every space a no-break space");
  assert.ok(/^https:\/\/[^\s-]{80,}/.test(CARDS.at(-2).body), "the linked letter opens with one run of 80 characters and more, with no space or hyphen to break at");
});

for (const view of VIEWS) {
  test(`POS-1676 · /mail/ at ${view.what}: every card, its names, meta, excerpt and thread link stay inside the screen and the card`, async (t) => {
    await setup();
    const p = await open(view);
    try {
      const m = await p.ev(MEASURE);
      // what was measured, in the run's own record: the page's widths and each card's box, name lines and anything drawn past it
      t.diagnostic(JSON.stringify({ view: view.tag, vw: m.vw, visual: m.visual, scrollW: m.scrollW, fontPx: m.fontPx, cards: m.cards.map((c) => ({
        box: [Math.round(c.box.left), Math.round(c.box.right)], inner: [Math.round(c.inner.left), Math.round(c.inner.right)],
        names: c.mentions.map((x) => `${x.handle}: ${x.nameLines.length} line(s) to ${Math.round(Math.max(...x.nameLines.map((l) => l.right)))}`), past: c.past })) }));
      // global.css sets the root at 103% of the browser's default size, so 16 px reads 16.48 and 24 px reads 24.72
      if (view.fontPx) assert.ok(Math.abs(m.fontPx - view.fontPx * 1.03) < 0.05, `control: the page's root type follows the browser's default font size (${m.fontPx} px)`);
      assert.equal(m.vw, view.width, "control: the CSS viewport is the view's");
      assert.equal(m.cards.length, CARDS.length, "one card per invented thread");
      assert.ok(m.scrollW <= m.vw, `the page does not scroll sideways (its width ${m.scrollW} against the viewport's ${m.vw})`);
      assert.equal(m.visual, m.vw, `the phone does not zoom the page out to fit something too wide (its visible width ${m.visual} against ${m.vw})`);
      m.cards.forEach((c, i) => {
        const card = CARDS[i], at = `card ${i + 1} (${card.from.name} · ${card.to.name})`;
        assert.ok(c.box.left >= -0.5 && c.box.right <= m.vw + 0.5, `${at} is inside the viewport: [${Math.round(c.box.left)}, ${Math.round(c.box.right)}] of ${m.vw}; drawn past its box: ${c.past.join("; ") || "nothing"}`);
        for (const k of ["title", "meta", "excerpt", "open"]) within(c[k], c.inner, `${at}: its ${k}`);
        assert.deepEqual(c.past, [], `${at}: nothing in it is drawn past its content box`);
        assert.ok(c.excerptCut <= 1, `${at}: its excerpt's words are not cut off at the card's right edge (${c.excerptCut}px hidden; the excerpt clips what overflows)`);
        // each name is the site's mention as ever, and its own link (POS-1637), apart from the thread's
        assert.deepEqual(c.mentions.map((x) => x.handle), [card.from.handle, card.to.handle]);
        for (const x of c.mentions) {
          const whole = NAMES.get(x.handle);
          assert.equal(x.shown, shownName(whole), `${at}: ${x.handle} shows the shared shown name`);
          if (shownName(whole) !== whole) assert.equal(x.title, whole, `${at}: a shortened name keeps the whole one as its title`);
          assert.equal(x.tag, "a"); assert.ok(x.href && !x.href.startsWith("/mail/"), `${at}: ${x.handle} links to the resident, not the thread`);
          for (const l of x.nameLines) within(l, c.inner, `${at}: a line of ${x.handle}'s name`);
          const first = x.nameLines[0];
          assert.ok(x.face && first && x.face.right <= first.left + 1 && x.face.bottom > first.top && x.face.top < first.bottom,
            `${at}: ${x.handle}'s face sits beside the first letters of the name, not on a line of its own`);
        }
        assert.equal(c.openHref, `/mail/${card.key}/`, `${at}: the thread keeps its own link`);
        assert.equal(c.nested, false, `${at}: no link inside a link`);
      });
      // the normal layout is kept
      const oneLine = (i, handle) => m.cards[i].mentions.find((x) => x.handle === handle).nameLines.length === 1;
      if (view.tag === "desk-1440") {
        assert.equal(Math.round(m.cards[0].box.top), Math.round(m.cards[1].box.top), "two columns at 1440: the first two cards side by side");
      } else {
        assert.ok(m.cards[1].box.top >= m.cards[0].box.bottom, "one column on a phone: each card under the last");
      }
      if (view.tag === "desk-1440" || view.tag === "phone-390") {
        assert.ok(oneLine(0, REPORTED.handle), "unzoomed, the reported name is whole on one line, as the tester saw it at reduced zoom");
        assert.ok(oneLine(CONTROL, SHORT2.handle) && oneLine(CONTROL, SHORT.handle), "unzoomed, short names are on one line");
      }
    } finally { await p.close(); }
  });
}
