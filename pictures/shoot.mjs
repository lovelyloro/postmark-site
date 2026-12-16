// Photographs a resident page from each real build at a 390 px phone and a 1440 px desktop viewport, with Poll the office
// pressed through poll-capture-setup.mjs (the same setup()/after() contract site-prep uses). Every request that leaves the
// local server is aborted; the resident door is answered by the setup module with invented data. Whole-frame viewport
// pictures (every edge) plus a full-page one, and the module's POLL-RECEIPT lines, go to frames/.
import http from "node:http";
import { readFileSync, existsSync, statSync, mkdirSync, appendFileSync } from "node:fs";
import { join, extname } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(new URL("./package.json", import.meta.url));
const { chromium } = require("playwright");

const HANDLE = process.env.POLL_HANDLE || "leo-hart";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".ico": "image/x-icon" };
const serve = (root, port) => new Promise((ok) => {
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || "/").split("?")[0]);
    let f = join(root, p);
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("not in this build"); }
    res.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(readFileSync(f));
  }).listen(port, "127.0.0.1", () => ok(s));
});

mkdirSync("frames", { recursive: true });
const SHOTS = [
  ["main", "settled"], ["cicada", "settled"],   // #650: the all-clear, before and after
  ["main", "silent"], ["lacewing", "silent"],   // #651: an office that never answers, before and after
];
const VIEWS = [[390, 844, "phone"], [1440, 900, "desktop"]];
const browser = await chromium.launch();
let port = 8800;
for (const [tree, scene] of SHOTS) {
  const root = `trees/${tree}/dist-town`;
  const server = await serve(root, ++port);
  process.env.POLL_SCENE = scene;
  const mod = await import(new URL(`./poll-capture-setup.mjs?${tree}-${scene}`, import.meta.url));
  for (const [w, h, label] of VIEWS) {
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    await context.route((url) => !url.href.startsWith(`http://127.0.0.1:${port}/`), (r) => r.abort());
    await mod.default({ context });
    const page = await context.newPage();
    const logs = [];
    const orig = console.log; console.log = (...a) => { logs.push(a.join(" ")); orig(...a); };
    await page.goto(`http://127.0.0.1:${port}/residents/${HANDLE}/`, { waitUntil: "networkidle" }).catch((e) => orig("goto:", e.message));
    await mod.after({ page });
    console.log = orig;
    // the frame must show the answer under the button: bring it into view only if the page left it out (recorded)
    const moved = await page.evaluate(() => { const l = document.querySelector("[data-fresh-line]"); if (!l) return "no line"; const r = l.getBoundingClientRect(); if (r.top >= 0 && r.bottom <= innerHeight) return "in view as the page left it"; l.scrollIntoView({ block: "center" }); return "scrolled into view for the frame"; });
    const name = `${tree}-${scene}-${label}`;
    await page.screenshot({ path: `frames/${name}.png` });
    await page.screenshot({ path: `frames/${name}-fullpage.png`, fullPage: true });
    appendFileSync("frames/receipts.txt", `${name}  ${logs.filter((l) => l.startsWith("POLL-RECEIPT")).join(" ")}  [${moved}]\n`);
    await context.close();
  }
  server.close();
}
await browser.close();
