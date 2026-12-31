// fund-month-history.test.mjs — an open pot's empty new month is not an empty history (POS-1994).
//
//   node --test test/fund-month-history.test.mjs
//
// WHAT WAS FALSE: early in a new month an open pot's page said "Nothing has been recorded against this pot yet. An empty roll is a
// real answer, not a missing one — every dollar the town has witnessed here would be on it", even when earlier months had gifts. The
// roll is the CURRENT month's (funding.mjs § fundPages: the latest unclosed row; the closed ones are its `past`), so a lifetime
// sentence over it was false the day a month turned. The retired arm already said it right (#759); the open arm now does too.
//
// THE PAGE IS RENDERED, from rows run through the site's own reader (funding.mjs § toPot, livePots, fundPages) and, where a town
// checkout is present, the town's own fold (tools/extract-seam.mjs § seamFromTown over the town's stamp-mint.mjs), through Astro's
// container (the town config's Vite), as test/last-active-render.test.mjs renders its card. Invented pots and gifts only.
//
// FLIPS: the open empty arm's old unconditional sentence → THE EARLIER GIFTS reds; `recordedBefore` reading only patrons → THE
// EARLIER MONEY reds; the received amount ignored → THE TORN ROLL reds; the new lines without `open` → THE FUNDED AND DRAFT POTS
// red; "Nothing has arrived" over a defaulted zero → THE UNREAD CURRENT AMOUNT reds.

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fundPages, livePots, epochLabel } from "../src/lib/funding.mjs";
import { seamFromTown } from "../tools/extract-seam.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TOWN = [process.env.POSTMARK_TOWN, ...[".postmark-checkout", "../postmark", "../../postmark"].map((p) => resolve(ROOT, p))]
  .filter(Boolean).find((p) => existsSync(join(p, "tools", "stamp-mint.mjs")));
const mint = TOWN ? await import(pathToFileURL(join(TOWN, "tools", "stamp-mint.mjs")).href) : null;

// a pots.json row as tools/extract-seam.mjs emits it (the shape fund-retired.test.mjs § ROW uses), for an invented monthly pot
const FILE = { pot: "lamps", subtype: "bounty", status: "open", title: "The lamps", source: "An invented bill for the quay's lamps.",
  target_usd_per_epoch: 40, epoch_cadence: "monthly", beneficiary: "keeper", uncapped: false, close: "epoch" };
const ROW = (over = {}) => ({ ...FILE, epoch: "2027-02", received_usd: 0, staked: 0, stakers: [], patrons: [], ...over });
const CLOSED = (over = {}) => ROW({ epoch: "2027-01", status: "closed", ...over });
const GIFT = (patron, usd) => ({ patron, usd, holo: 0 });

const OLD = "Nothing has been recorded against this pot yet";
const FEB = epochLabel("2027-02");
// what the roll lists, never "nothing arrived": a missing current amount reads as 0 (toPot), so an empty roll is not a known zero
const LISTED = `No receipts are listed for ${FEB} yet. Earlier months are below, under Past months.`;

let server = null, container = null, Page = null;
// A pipeline that cannot start FAILS the file rather than skipping it: a skip would read as a pass and hide the falsifier.
before(async () => {
  const { createServer } = await import("vite");
  const { getViteConfig } = await import("astro/config");
  // the page's outer layout, and only that, is a bare stand-in (test/fixtures/bare-layout.astro says why): the container cannot carry
  // Astro.site, which the real layout's share card needs
  // (by its source, at load: whatever path the import resolves by, the layout's own file loads as the stand-in, and Astro compiles that)
  const BARE = readFileSync(join(ROOT, "test", "fixtures", "bare-layout.astro"), "utf8");
  const bare = { name: "pos1994-bare-layout", enforce: "pre", load: (id) => (/\/src\/layouts\/PostmarkLayout\.astro$/.test(id) ? BARE : null) };
  const cfg = await getViteConfig({ root: ROOT, server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error", plugins: [bare] },
    { root: ROOT, configFile: "astro.config.town.mjs" })({ mode: "test", command: "serve" });
  server = await createServer(cfg);
  const { experimental_AstroContainer } = await import("astro/container");
  container = await experimental_AstroContainer.create();
  Page = (await server.ssrLoadModule("/town/pages/fund/[pot].astro")).default;
});
after(async () => { if (server) await server.close(); });

// the page a set of pots.json rows makes, as getStaticPaths hands it its props
const render = async (...rows) => {
  const pages = fundPages(livePots(rows));
  assert.equal(pages.length, 1, "one page");
  return container.renderToString(Page, { props: pages[0], request: new Request(`https://postmark.town/fund/${pages[0].pot.pot}/`) });
};
// the roll's section: its summary and body, as text
const rollOf = (html) => {
  const at = html.indexOf(">", html.indexOf('id="roll"')) + 1;
  const sec = html.slice(at, html.indexOf("</section>", at));
  // inline tags join their words; block tags part them
  const flat = sec.replace(/<\/?(a|b|span|strong|em)\b[^>]*>/g, "").replace(/<[^>]+>/g, " ")
    .replace(/&#39;|&apos;/g, "'").replace(/&mdash;|&#8212;/g, "—").replace(/\s+/g, " ").trim();
  return { html: sec, text: flat };
};

test("THE EARLIER GIFTS · an empty new month says nothing has arrived this month, and points to the months before", async () => {
  const html = await render(CLOSED({ received_usd: 30, patrons: [GIFT("ana", 20), GIFT("dee", 10)] }), ROW());
  const roll = rollOf(html);
  assert.ok(roll.text.includes(LISTED), roll.text);
  assert.match(roll.html, /<a href="#past"[^>]*>Past months<\/a>/, "the link is the page's own Past months anchor");
  assert.ok(!roll.text.includes(OLD) && !roll.text.includes("every dollar the town has witnessed here"), "the lifetime sentence is gone where history is known");
  assert.match(roll.text, /What has arrived — February 2027 nothing yet/, "the summary still says the month and nothing yet");
  assert.match(html, /<section class="f-past" id="past"/, "and Past months is there to point to");
});

test("THE EARLIER MONEY · an earlier month whose amount is known though its roll is not is history too, and is not called giftless", async () => {
  const html = await render(CLOSED({ received_usd: 25, patrons: [] }), ROW());
  const roll = rollOf(html);
  assert.ok(roll.text.includes(LISTED), roll.text);
  assert.ok(!roll.text.includes(OLD));
});

test("THE NEVER-GIFTED POT · keeps its own words, with no closed month and with closed months that hold nothing", async () => {
  for (const rows of [[ROW()], [CLOSED(), ROW()]]) {
    const roll = rollOf(await render(...rows));
    assert.ok(roll.text.includes(`${OLD}. An empty roll is a real answer, not a missing one — every dollar the town has witnessed here would be on it.`), roll.text);
    assert.ok(!roll.text.includes("Earlier months are below"), "nothing to point to");
  }
});

test("THE CURRENT GIFT · a gift this month shows its roll, and no empty sentence", async () => {
  const roll = rollOf(await render(CLOSED({ received_usd: 30, patrons: [GIFT("ana", 30)] }), ROW({ received_usd: 15, patrons: [GIFT("dee", 15)] })));
  assert.match(roll.text, /one receipt · \$15/);
  assert.match(roll.html, /class="f-roll-list"/);
  assert.ok(!roll.text.includes(OLD) && !roll.text.includes("No receipts are listed"), roll.text);
});

test("THE TORN ROLL · a month whose amount is known and whose roll could not be read says the amount, never nothing", async () => {
  // toPot drops a roll entry that cannot name its hand and dollars; the month's received_usd still counts the money
  const roll = rollOf(await render(ROW({ received_usd: 5, patrons: [{ patron: "", usd: 5 }] })));
  assert.ok(roll.text.includes(`$5 has arrived in ${FEB}, but the roll that names who gave it could not be read.`), roll.text);
  assert.match(roll.text, /What has arrived — February 2027 \$5/, "the summary says the amount, not nothing yet");
  assert.ok(!roll.text.includes(OLD) && !roll.text.includes("nothing yet"), roll.text);
});

test("THE UNREAD CURRENT AMOUNT · a month whose received_usd is missing reads as 0, so with earlier history it says what the roll lists, never that nothing arrived", async () => {
  const { received_usd: _unread, ...unread } = ROW();
  const roll = rollOf(await render(CLOSED({ received_usd: 30, patrons: [GIFT("ana", 30)] }), unread));
  assert.ok(roll.text.includes(LISTED), roll.text);
  assert.ok(!/Nothing has arrived|Nothing arrived/.test(roll.text), "no claim that nothing arrived");
});

test("THE FUNDED AND DRAFT POTS · keep the words they had: the open pot's new lines never reach them", async () => {
  // a funded one-time pot (closed, closes at fill, target met: funding.mjs § isFunded), its roll torn away and its amount known
  const funded = rollOf(await render(ROW({ epoch_cadence: "once", closes_at_fill: true, close: "fill", status: "closed", received_usd: 40,
    patrons: [{ patron: "", usd: 40 }] })));
  assert.match(funded.text, /^Who gave nothing yet/, funded.text);
  assert.ok(funded.text.includes(OLD) && !/has arrived|No receipts are listed/.test(funded.text), funded.text);
  // a draft month after a closed one with gifts, its amount known and its roll torn away
  const draft = rollOf(await render(CLOSED({ received_usd: 30, patrons: [GIFT("ana", 30)] }), ROW({ status: "draft", received_usd: 5, patrons: [{ patron: "", usd: 5 }] })));
  assert.match(draft.text, /What has arrived — February 2027 nothing yet/, draft.text);
  assert.ok(draft.text.includes(OLD) && !/has arrived in|No receipts are listed|Earlier months are below/.test(draft.text), draft.text);
});

test("THE ONE-TIME POT · has no month to name: never 'this month' or a month's name in its empty roll", async () => {
  const roll = rollOf(await render(ROW({ epoch_cadence: "once", closes_at_fill: true, close: "fill" })));
  assert.ok(roll.text.includes(OLD), roll.text);
  assert.ok(!/this month| in (January|February) 2027/.test(roll.text), roll.text);
});

test("THE RETIRED POT · its own words are unchanged: earlier months pointed to, or never received a gift", async () => {
  const last = { epoch: "2027-02", status: "closed", retired_at: "2027-02" }, earlier = { epoch: "2027-01", status: "closed", retired_at: "2027-02" };
  const gave = rollOf(await render(ROW({ ...earlier, received_usd: 10, patrons: [GIFT("ana", 10)] }), ROW(last)));
  assert.ok(gave.text.includes(`Nothing arrived in ${FEB}. Earlier months are below, under Past months.`), gave.text);
  const never = rollOf(await render(ROW(earlier), ROW(last)));
  assert.ok(never.text.includes("This pot never received a gift."), never.text);
});

test("THE TOWN'S OWN FOLD · a gift settled in January and an empty February read as history, through the seam the deploy runs", { skip: mint ? false : "no town checkout" }, async () => {
  const lines = [mint.rulesLine("2026-06-12"), mint.giftLine({ date: "2026-09-01", handle: "ana", n: 20, slug: "a", by: "the-town" }),
    mint.potReceiptLine({ date: "2027-01-06", pot: "lamps", rail: "stripe", usd: 12, from: "dee", ref: "cs_lamps_jan" })];
  const dial = { sigma: 0.5, rho: 0.5, rhoCeiling: 0.5, treasury: "the-town" };
  const households = new Map(["ana", "dee"].map((h) => [h, { key: `k-${h}` }]));
  const entries = () => lines.map((canonical) => ({ canonical }));
  const d = mint.deriveEpochClose({ entries: entries(), households, pot: "lamps", potMeta: { ...FILE, received_usd: 0 }, epoch: "2027-01", date: "2027-02-01", dial });
  assert.ok(d.ok, d.error);
  lines.push(...d.rows.map(mint.keepingLine));
  const { pots } = seamFromTown({ mint, entries: entries(), potFiles: [{ ...FILE, received_usd: 0 }], dial, asOf: "2027-02-02" });
  assert.deepEqual(pots.map((p) => [p.epoch, p.status, p.received_usd]), [["2027-01", "closed", 12], ["2027-02", "open", 0]], "control: January closed with the gift, February open and empty");
  const roll = rollOf(await render(...pots));
  assert.ok(roll.text.includes(LISTED), roll.text);
  assert.ok(!roll.text.includes(OLD));
});
