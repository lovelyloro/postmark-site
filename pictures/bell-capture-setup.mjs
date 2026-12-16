// bell-capture-setup.mjs: a `shots --setup`-shaped module for the mail bell's panel (the Slow-Boat Snail, postmark#5502).
// INVENTED, READ-ONLY. A pretend sign-in (an invented token in localStorage, never sent anywhere but this route) and an
// invented /api/me answer give the REAL built layout's bell a household; /data/letters.json and /data/ledger.json are answered
// on the route layer with invented letters in the report's shape, so main and the fix read exactly the same mail:
//   - a READ pile from sample-heron (5 letters, the newest WRITTEN on the 15th, all carried by earlier boats, all seen);
//   - sample-otter's letter WRITTEN on the 14th but carried by the 00:00 UTC Dec 16 boat (the ledger dates that run the 15th);
//   - sample-finch's letter written on the 15th, carried by the same boat, a line before sample-otter's;
//   - two letters from sample-wren, written on the 16th, carried by the 12:00 UTC Dec 16 boat (the newest).
// Every handle here is invented ("sample-"), addressed to an invented reader who owns no page in the build, so no resident's
// page changes. Every request that is not answered here and leaves the local server is aborted by the shooter.

const HH = "hh:sample-reader";
const ME = { household: HH, handles: ["sample-reader"], visitor: false };
const L = (id, from, date) => ({ id, from, to: "sample-reader", box: "inbox", date });
const D = (id, from, date) => ({ kind: "delivery", id, from, to: "sample-reader", date, thread: null });

const LETTERS = [
  L("sample-heron-1", "sample-heron", "2026-12-13"), L("sample-heron-2", "sample-heron", "2026-12-13"),
  L("sample-heron-3", "sample-heron", "2026-12-14"), L("sample-heron-4", "sample-heron", "2026-12-14"),
  L("sample-heron-5", "sample-heron", "2026-12-15"),
  L("sample-otter-1", "sample-otter", "2026-12-14"),
  L("sample-finch-1", "sample-finch", "2026-12-15"),
  L("sample-wren-1", "sample-wren", "2026-12-16"), L("sample-wren-2", "sample-wren", "2026-12-16"),
].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)); // letters.json's own order: written day, then id

const LEDGER = [
  D("sample-heron-1", "sample-heron", "2026-12-13"), D("sample-heron-2", "sample-heron", "2026-12-13"),
  D("sample-heron-3", "sample-heron", "2026-12-14"), D("sample-heron-4", "sample-heron", "2026-12-14"),
  D("sample-heron-5", "sample-heron", "2026-12-15"),                                  // the 15th's morning boat
  D("sample-finch-1", "sample-finch", "2026-12-15"), D("sample-otter-1", "sample-otter", "2026-12-15"), // 00:00 UTC Dec 16
  D("sample-wren-1", "sample-wren", "2026-12-16"), D("sample-wren-2", "sample-wren", "2026-12-16"),     // 12:00 UTC Dec 16
];

const SEEN = ["sample-heron-1", "sample-heron-2", "sample-heron-3", "sample-heron-4", "sample-heron-5"];

export default async function setup({ context }) {
  await context.addInitScript(({ hh, seen }) => {
    try {
      localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented-capture-token-not-real" }));
      localStorage.setItem("pm.notif.seen." + hh, JSON.stringify({ ids: seen, ts: 1 }));
      localStorage.setItem("pm.notif.residency." + hh, JSON.stringify({ celebrated: true }));
    } catch {}
  }, { hh: HH, seen: SEEN });
  const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await context.route(/\/api\/me(?:[?#].*)?$/, (r) => r.fulfill(json(ME)));
  await context.route(/\/data\/letters\.json(?:[?#].*)?$/, (r) => r.fulfill(json(LETTERS)));
  await context.route(/\/data\/ledger\.json(?:[?#].*)?$/, (r) => r.fulfill(json(LEDGER)));
}

/** Before the shots: a real pointer click at the bell's centre, then a receipt of what opened. */
export async function after({ page }) {
  const bell = page.locator("[data-notif-bell]").first();
  await page.waitForFunction(() => { const n = document.querySelector("[data-notif]"); return n && !n.hidden; }, null, { timeout: 20000 });
  await page.waitForTimeout(500);
  const box = await bell.boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); const b = document.querySelector("[data-notif-bell]"); return { inBell: !!(e && b && b.contains(e)), at: e ? e.tagName.toLowerCase() + (e.className ? "." + String(e.className).split(" ")[0] : "") : null }; }, [cx, cy]);
  const nameBefore = await bell.getAttribute("aria-label");
  await page.mouse.click(cx, cy);
  await page.waitForFunction(() => !document.querySelector("[data-notif-panel]").hidden, null, { timeout: 10000 });
  await page.waitForTimeout(400);
  const facts = await page.evaluate(() => {
    const b = document.querySelector("[data-notif-bell]"), p = document.querySelector("[data-notif-panel]");
    const pr = p.getBoundingClientRect();
    return {
      expanded: b.getAttribute("aria-expanded"),
      badge: document.querySelector("[data-notif-badge]").hidden ? null : document.querySelector("[data-notif-badge]").textContent,
      panelInView: pr.top >= 0 && pr.bottom <= innerHeight + 1 && pr.left >= 0 && pr.right <= innerWidth + 1,
      rows: [...p.querySelectorAll(".pm-notif-row")].map((a) => (a.classList.contains("pm-notif-read") ? "(read) " : "(new) ") + a.textContent.replace(/\s+/g, " ").trim()),
      innerWidth,
    };
  });
  console.log("BELL-RECEIPT " + JSON.stringify({ bellCentre: [Math.round(cx), Math.round(cy)], hit, name: nameBefore, ...facts }));
}

/** After the shots: click the first row where the pointer would, and record where it lands. */
export async function afterShots({ page }) {
  const row = page.locator(".pm-notif-row").first();
  const box = await row.boundingBox();
  if (!box) { console.log("ROW-RECEIPT " + JSON.stringify({ error: "no row" })); return; }
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const facts = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); const r = document.querySelector(".pm-notif-row"); return { inRow: !!(e && r && r.contains(e)), text: r.textContent.replace(/\s+/g, " ").trim(), href: r.getAttribute("href") }; }, [cx, cy]);
  const from = page.url();
  await Promise.all([page.waitForURL((u) => u.toString() !== from, { timeout: 8000 }).catch(() => {}), page.mouse.click(cx, cy)]);
  console.log("ROW-RECEIPT " + JSON.stringify({ ...facts, landed: new URL(page.url()).pathname }));
}
