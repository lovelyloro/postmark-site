// Photographs the mail bell's open panel from each real build (main, and the Snail's head) at a 390 px phone and a 1440 px
// desktop viewport, through bell-capture-setup.mjs (a pretend sign-in and invented letters on the route layer). Every request
// that leaves the local server is aborted. Whole-frame viewport pictures plus full-page ones, and the module's BELL-RECEIPT and
// ROW-RECEIPT lines, go to frames/.
import http from "node:http";
import { readFileSync, existsSync, statSync, mkdirSync, appendFileSync } from "node:fs";
import { join, extname } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(new URL("./package.json", import.meta.url));
const { chromium } = require("playwright");

const PAGE = process.env.BELL_PAGE || "/residents/alden/";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".ico": "image/x-icon" };
const serve = (root, port) => new Promise((ok) => {
  const s = http.createServer((req, res) => {
    const p = decodeURIComponent((req.url || "/").split("?")[0]);
    let f = join(root, p);
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("not in this build"); }
    res.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(readFileSync(f));
  }).listen(port, "127.0.0.1", () => ok(s));
});

mkdirSync("frames", { recursive: true });
const mod = await import(new URL("./bell-capture-setup.mjs", import.meta.url));
const VIEWS = [[390, 844, "phone"], [1440, 900, "desktop"]];
const browser = await chromium.launch();
let port = 8900;
for (const tree of ["main", "snail"]) {
  const server = await serve(`trees/${tree}/dist-town`, ++port);
  for (const [w, h, label] of VIEWS) {
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) });
    await context.route((url) => !url.href.startsWith(`http://127.0.0.1:${port}/`), (r) => r.abort());
    await mod.default({ context });
    const page = await context.newPage();
    const logs = [];
    const orig = console.log; console.log = (...a) => { logs.push(a.join(" ")); orig(...a); };
    await page.goto(`http://127.0.0.1:${port}${PAGE}`, { waitUntil: "networkidle" }).catch((e) => orig("goto:", e.message));
    await mod.after({ page });
    const name = `${tree}-bell-${label}`;
    await page.screenshot({ path: `frames/${name}.png` });
    await page.screenshot({ path: `frames/${name}-fullpage.png`, fullPage: true });
    if (mod.afterShots) await mod.afterShots({ page });
    console.log = orig;
    appendFileSync("frames/receipts.txt", `${name}  ${logs.filter((l) => /^(BELL|ROW)-RECEIPT/.test(l)).join("  ")}\n`);
    await context.close();
  }
  server.close();
}
await browser.close();
