// letter-fits-paper-browser.test.mjs: whatever a letter holds stays on its paper, on the BUILT mail page.
//
//   node --test test/letter-fits-paper-browser.test.mjs
//
// Why: .pm-paper hides what runs past its edge and nothing limited a letter's own content, so a 1024 px picture on the 735 px paper lost its
// right side, and on a phone a long address lost its end, with no way to scroll to either.
//
// It serves a built correspondence page (dist-town/), swaps that page's letters for one INVENTED letter drawn by the site's own letterHtml, and
// measures it in headless Chrome. Every picture is an invented one served from here; nothing off this machine is asked. Without dist-town it
// SKIPS and says so; with built pages and no browser it FAILS.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { letterHtml } from "../src/lib/mail-letter.mjs";
import { findChrome, launch } from "./helpers/chrome.mjs";

const DIST = join(fileURLToPath(new URL("..", import.meta.url)), "dist-town");
const PAIRS = join(DIST, "mail", "with");
const pair = existsSync(PAIRS) ? readdirSync(PAIRS).find((d) => existsSync(join(PAIRS, d, "index.html"))) : null;
const SKIP = pair ? false : "no built pages (dist-town/): nothing to render";

const ADDRESS = "https://postmark.example/data/doorstep/an-invented-resident-with-a-long-name.md";
const BODY = [
  "An invented letter.", "![tall](/invented/tall.svg)", "![wide](/invented/wide.svg)", "![small](/invented/small.svg)",
  `Go to ${ADDRESS} first.`, `Or \`${ADDRESS}\`.`, `- [${ADDRESS}](${ADDRESS})`, `> ${ADDRESS}`,
  "```\nconst invented = \"a line of code much longer than any phone is wide, and than the paper too, so it has to go somewhere\";\n```",
  "| Resident | Household | Correspondence | Neighbourhood |\n|---|---|---|---|\n| Invented | Somewhere | Seventeen | Riverside |",
].join("\n\n");
const LETTER = letterHtml({ id: "invented-2026-01-01-to-nobody-a-picture", from: "invented", to: "nobody", date: "2026-01-01", body: BODY, path: "" });
const SIZES = { tall: [1024, 1536], wide: [2400, 900], small: [120, 80] };
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };

let server, browser, origin;
before(async () => {
  if (SKIP) return;
  server = http.createServer((req, res) => {
    const path = decodeURIComponent((req.url || "/").split("?")[0]);
    const pic = /^\/invented\/(\w+)\.svg$/.exec(path);
    if (pic && SIZES[pic[1]]) {
      const [w, h] = SIZES[pic[1]];
      res.writeHead(200, { "content-type": "image/svg+xml" });
      return res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#2E4A6B"/></svg>`);
    }
    let file = normalize(join(DIST, path));
    if (!file.startsWith(DIST + sep)) { res.writeHead(403); return res.end(); }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  origin = `http://127.0.0.1:${server.address().port}`;
  const chrome = findChrome();
  assert.ok(chrome, "built pages are here but no Chrome is: set CHROME_BIN");
  browser = await launch(chrome);
});
after(async () => { await browser?.close(); server?.closeAllConnections?.(); server?.close(); });

async function measure(width, height, then = null) {
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => browser.send(m, p, sessionId);
  const run = async (expression) => {
    const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    assert.equal(r.exceptionDetails, undefined, JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  try {
    await s("Page.enable"); await s("Network.enable");
    await s("Network.setBlockedURLs", { urls: ["https://*"] });
    await s("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await s("Page.navigate", { url: `${origin}/mail/with/${encodeURIComponent(pair)}/` });
    for (let i = 0; ; i++) {
      if (await run(`location.href !== "about:blank" && document.readyState !== "loading" && !!document.querySelector(".mail-letters")`)) break;
      assert.ok(i < 100, "the built page never loaded");
      await new Promise((ok) => setTimeout(ok, 100));
    }
    const measured = await run(`(async () => {
      const box = document.querySelector(".mail-letters");
      box.innerHTML = ${JSON.stringify(LETTER)};
      await Promise.all([...box.querySelectorAll("img")].map((i) => i.complete ? 0 : new Promise((ok, no) => { i.onload = ok; i.onerror = () => no(new Error(i.src)); })));
      const paper = box.querySelector(".pm-letter").getBoundingClientRect(), body = box.querySelector(".pm-letterbody"), t = body.querySelector("table");
      const pad = getComputedStyle(body), room = body.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight);
      const past = [...body.querySelectorAll("*")].filter((e) => !e.closest("table") || e === t).filter((e) => e.getBoundingClientRect().right > paper.right + 0.5).map((e) => e.tagName);
      const word = (c) => { const r = document.createRange(); r.selectNodeContents(c); return r.getClientRects().length; };
      return { room, past, rem: parseFloat(getComputedStyle(document.documentElement).fontSize), sideways: document.documentElement.scrollWidth - innerWidth,
        pics: Object.fromEntries([...body.querySelectorAll("img")].map((i) => { const r = i.getBoundingClientRect(); return [i.alt, { w: r.width, h: r.height }]; })),
        table: { cut: t.scrollWidth - t.clientWidth, scrolls: getComputedStyle(t).overflowX, brokenWords: [...t.querySelectorAll("th,td")].filter((c) => word(c) > 1).length } };
    })()`);
    return then ? await then(s, run) : measured;
  } finally { await browser.send("Target.closeTarget", { targetId }); }
}

for (const [width, height] of [[1440, 820], [1000, 820], [720, 410], [390, 844], [320, 640]]) {
  test(`at ${width} x ${height}, everything in a letter stays on its paper`, { skip: SKIP }, async () => {
    const m = await measure(width, height);
    assert.deepEqual(m.past, [], "nothing runs past the paper's edge, where it is hidden");
    assert.ok(m.sideways <= 0, "the page does not scroll sideways");
    for (const [name, [w, h]] of Object.entries(SIZES)) {
      const p = m.pics[name];
      assert.ok(p.w <= m.room + 0.5, `the ${name} picture (${p.w}) fits the letter (${m.room})`);
      assert.ok(Math.abs(p.w / p.h - w / h) < 0.02, `the ${name} picture keeps its shape`);
    }
    assert.ok(m.pics.tall.h <= Math.max(height * 0.85, 32 * m.rem) + 0.5, "all of a tall picture shows at once");
    assert.deepEqual(m.pics.small, { w: 120, h: 80 }, "a small picture is never enlarged");
    assert.equal(m.table.brokenWords, 0, "a table's words stay whole");
    if (m.table.cut > 0) assert.equal(m.table.scrolls, "auto", "a table too wide for the paper scrolls to its end");
  });
}

test("browser zoom still enlarges a tall picture", { skip: SKIP }, async () => {
  const at100 = await measure(1440, 820), at200 = await measure(720, 410);   // 200% zoom halves the page's own pixels
  assert.ok(at200.pics.tall.h * 2 > at100.pics.tall.h * 1.2, `${at200.pics.tall.h * 2} on the glass at 200%, ${at100.pics.tall.h} at 100%`);
});

test("the keyboard reaches a table that scrolls, moves it, and its ring shows on the paper", { skip: SKIP }, async () => {
  const k = await measure(390, 844, async (s, run) => {
    await run(`document.querySelector(".pm-letterbody table").previousElementSibling.setAttribute("tabindex", "-1"); document.querySelector(".pm-letterbody table").previousElementSibling.focus()`);
    const press = async (key, code) => { for (const type of ["rawKeyDown", "keyUp"]) await s("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: code }); };
    await press("Tab", 9);
    const ring = await run(`(() => { const e = document.activeElement, c = getComputedStyle(e), p = document.createElement("i"); p.style.color = "var(--pm-accent)"; e.closest(".pm-letter").append(p); return { tag: e.tagName, color: c.outlineColor, accent: getComputedStyle(p).color, style: c.outlineStyle }; })()`);
    await press("ArrowRight", 39);
    await new Promise((ok) => setTimeout(ok, 600));
    return { ...ring, moved: await run(`document.querySelector(".pm-letterbody table").scrollLeft`) };
  });
  assert.equal(k.tag, "TABLE");
  assert.equal(k.style, "solid");
  assert.equal(k.color, k.accent, "the ring wears the paper's accent");
  assert.ok(k.moved > 0, "the arrow key scrolls it");
});
