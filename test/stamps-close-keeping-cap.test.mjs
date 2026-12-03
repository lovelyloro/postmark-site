// stamps-close-keeping-cap.test.mjs — UI-62 (CORE-219/b; Kogane's finding, Darko 2026-12-02 "Fix both now, as a hotfix"): the stamps page's worked example and the
// givers' entries say what the keeping law says today.
//
//   node --test test/stamps-close-keeping-cap.test.mjs
//
// THE LAW (town ECONOMY-DIALS.json, law_side.keeping `_what` and `_holo`, amended 2026-09-17): a household's holo AFTER a close is capped at rho × its all-sources mint
// BEFORE it (primary and holo); the cap is on HOLDINGS, not on one close's mint, so a close mints a household at most the room left,
// max(0, floor(rho × base) − the holo it already holds). The givers' reward IS the holo row, one per receipt, liquid like any stamp; there is no `for: funding:` word.
//
// The example's `close` lives in the page's own frontmatter, so this test runs THE PAGE'S OWN FUNCTION (its source, extracted) rather than a copy that could drift,
// and reads the rendered wording from the built page when dist-town/ is present (the built-pages CI job builds it first; without it that one case SKIPS and says so).

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = readFileSync(join(ROOT, "town/pages/docs/stamps/index.astro"), "utf8");
const BUILT = join(ROOT, "dist-town/docs/stamps/index.html");

/** the page's own `close`, run at a given rho */
function closeAt(rho) {
  const m = /function close\(\{ target, stakes, dollars \}\) \{[\s\S]*?\n\}\n/.exec(PAGE);
  assert.ok(m, "the example's close() is in the page");
  return new Function("rho", `${m[0]}\nreturn close;`)(rho);
}
const STAKES = [{ who: "Ada", amount: 200 }, { who: "Ben", amount: 100 }];   // the page's own: mass 300
const POT = { target: 150, stakes: STAKES };
const RHO = 0.5;

test("THE CAP IS ON HOLDINGS: a giver with holo already held is minted only the room left, not a fresh full cap", () => {
  const close = closeAt(RHO);
  // Cleo: pays 100 of 150, so her sized share is floor(300 × 100/150) = 200. base 900 -> ceiling 450.
  const fresh = close({ ...POT, dollars: [{ who: "Cleo", usd: 100, base: 900, holo: 0 }] }).payers[0];
  assert.equal(fresh.share, 200); assert.equal(fresh.ceiling, 450); assert.equal(fresh.room, 450); assert.equal(fresh.minted, 200, "plenty of room: the sized share mints");
  // holo already held leaves 450 − 300 = 150 of room: the mint is the ROOM, not the 200 share and not a fresh 450
  const held = close({ ...POT, dollars: [{ who: "Cleo", usd: 100, base: 900, holo: 300 }] }).payers[0];
  assert.equal(held.room, 150); assert.equal(held.minted, 150, "only the remaining room, not a fresh full cap");
  // the old arithmetic (cap = floor(rho × earned), minted = min(share, cap)) would have minted 200 here: the falsifier
  assert.notEqual(held.minted, Math.min(held.share, Math.floor(RHO * 900)), "the one-close cap (the 14 September rule) is gone");
  // exactly at the ceiling, and over it: room is zero and nothing mints
  const at = close({ ...POT, dollars: [{ who: "Cleo", usd: 100, base: 900, holo: 450 }] }).payers[0];
  assert.equal(at.room, 0); assert.equal(at.minted, 0, "at the holdings ceiling there is no room");
  const over = close({ ...POT, dollars: [{ who: "Cleo", usd: 100, base: 900, holo: 700 }] }).payers[0];
  assert.equal(over.room, 0, "over the ceiling the room is zero, never negative"); assert.equal(over.minted, 0);
  // the mint never passes the sized share either: a huge room does not mint more than the stakes sized
  const roomy = close({ ...POT, dollars: [{ who: "Cleo", usd: 100, base: 90000, holo: 0 }] }).payers[0];
  assert.equal(roomy.minted, roomy.share);
});

test("THE BASE IS ALL SOURCES, primary and holo: a larger base (earlier holo included) raises the ceiling, floors per the law, and nothing mints from ρ × nothing", () => {
  const close = closeAt(RHO);
  assert.equal(close({ ...POT, dollars: [{ who: "A", usd: 100, base: 901, holo: 0 }] }).payers[0].ceiling, 450, "floor(0.5 × 901)");
  assert.equal(close({ ...POT, dollars: [{ who: "A", usd: 100, base: 1000, holo: 0 }] }).payers[0].ceiling, 500, "it compounds: more mint before, more ceiling");
  const dev = close({ ...POT, dollars: [{ who: "Dev", usd: 50, base: 0, holo: 0 }] }).payers[0];
  assert.deepEqual([dev.ceiling, dev.room, dev.minted], [0, 0, 0], "a giver who has never lived here: ρ × nothing");
  // a different ρ is read from the dial, never typed into the example
  assert.equal(closeAt(0.25)({ ...POT, dollars: [{ who: "A", usd: 100, base: 900, holo: 0 }] }).payers[0].ceiling, 225);
});

test("THE REST OF THE ORDER OF OPERATIONS IS UNCHANGED: funded fraction, whole stake returns, own-household exclusion, dollar share, floors", () => {
  const close = closeAt(RHO);
  const funded = close({ ...POT, dollars: [{ who: "Cleo", usd: 100, base: 900, holo: 100 }, { who: "Dev", usd: 50, base: 0, holo: 0 }] });
  assert.equal(funded.fraction, 1); assert.equal(funded.sized, 300);
  assert.deepEqual(funded.rows.map((r) => [r.who, r.amount, r.home]), [["Ada", 200, 200], ["Ben", 100, 100]], "every stake comes home whole");
  assert.deepEqual(funded.payers.map((p) => [p.who, p.share, p.minted]), [["Cleo", 200, 200], ["Dev", 100, 0]], "the page's own example: the same results as before, now through the room");
  assert.equal(funded.minted, 200);
  const thin = close({ ...POT, dollars: [{ who: "Cleo", usd: 50, base: 900, holo: 100 }] });
  assert.equal(thin.fraction, 50 / 150); assert.equal(thin.sized, 100);
  assert.equal(thin.payers[0].minted, 100, "a third funded: the sized third, within room (450 − 100)");
  // own household excluded from the mass sized for that payer
  const own = close({ target: 150, stakes: [{ who: "Cleo", amount: 300 }], dollars: [{ who: "Cleo", usd: 150, base: 9000, holo: 0 }] }).payers[0];
  assert.equal(own.share, 0, "a giver's own household's stakes are left out");
  assert.equal(close({ ...POT, dollars: [] }).minted, 0, "nobody pays: nothing mints");
});

test("THE PAGE'S SOURCE says the law: holdings, the all-sources base, the room left; no stale cap, no `earned` input", () => {
  assert.doesNotMatch(PAGE, /caps a household's mint from one close/, "the 14 September comment is gone");
  assert.doesNotMatch(PAGE, /Math\.floor\(rho \* d\.earned\)/, "the one-close cap is gone");
  assert.doesNotMatch(PAGE, /\bearned: \d+/, "the example's inputs are `base` and `holo`, not `earned`");
  assert.match(PAGE, /ρ caps a household's HOLDINGS, not one close's mint/);
  assert.match(PAGE, /max\(0, floor\(ρ × base\) − the holo it\s+\/\/\s+already holds\)/, "the law's formula, in the example's own comment");
  assert.match(PAGE, /const room = Math\.max\(0, ceiling - d\.holo\);/);
  assert.match(PAGE, /const minted = Math\.min\(share, room\);/, "the accepted arithmetic: the sized share or the room, whichever is less");
  // no literal rho was added where there was none: the only numeric rho is the pre-existing teaching constant
  assert.deepEqual([...PAGE.matchAll(/\brho\s*=\s*[0-9.]+|const CEILING = [0-9.]+/g)].map((m) => m[0]), ["const CEILING = 0.5"], "the dial's value stays in ECONOMY-DIALS.json");
});

test("BOTH GIVERS' DEFINITIONS agree with the holo entry: the reward is holo, one row per receipt, liquid, and no `for: funding:` row or 'ordinary stamps, tagged to the pot'", () => {
  assert.doesNotMatch(PAGE, /Ordinary stamps, tagged to the pot/i, "the retired row is not named");
  assert.doesNotMatch(PAGE, /for: funding:/);
  const givers = [...PAGE.matchAll(/the givers' mint[\s\S]{0,700}/g)].map((m) => m[0]);
  assert.ok(givers.length >= 2, "the givers' card and the glossary entry are both there");
  for (const g of givers.filter((x) => /payers' side of a close/.test(x))) {
    assert.match(g, /The reward is holo: one row per receipt the close settles, liquid\s+like any other stamp\./, "each definition says what the holo entry says, and ends there");
    // the real holo row names its pot, epoch and receipt (stamp-mint.mjs `holoMintLine`: `pot:<pot> · epoch:<n> · ref: <ref>`), so the page must not say the row has no tag on the pot
    assert.doesNotMatch(g.slice(0, 520), /no separate tag|without a tag|untagged/i, "no false denial that the row identifies its pot");
  }
  assert.equal(givers.filter((x) => /payers' side of a close/.test(x)).length, 2, "the two occurrences (the givers' section and the glossary) are the ones corrected");
});

test("THE RENDERED PAGE says it (built dist-town only): the example's room line, and the givers' entries, in the words a reader sees", { skip: existsSync(BUILT) ? false : "no built pages (dist-town/): the source and calculation cases above carry; the built-pages CI job runs this one" }, () => {
  const html = readFileSync(BUILT, "utf8");
  const text = html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
  assert.match(text, /Cleo\s+— paid \$100,\s*minted 200✦ \(by dollar share, within \d+✦ of room: ρ × the 900✦ Cleo's household has minted here is \d+✦, less the 100✦ of holo it already holds\)/, "the room, spelled out: ρ × base, less the holo held");
  assert.match(text, /there is no room: ρ × nothing/, "Dev's case says room, not a one-close cap");
  assert.doesNotMatch(text, /under a cap of/, "the one-close label is gone");
  assert.doesNotMatch(text, /Ordinary stamps, tagged to the pot/i);
  assert.equal((text.match(/The reward is holo: one row per receipt the close settles, liquid like any other stamp\./g) ?? []).length, 2, "both givers' entries");
  assert.doesNotMatch(text, /no separate tag on the pot/i, "the false clause is gone from the rendered page");
});

test("WHY A CLOSE MINTED NOTHING is read off the numbers (UI-62 FIX): a giver with history but no room at the holdings ceiling is NOT 'never lived here'; Dev's zero base keeps its own reason; an unsized giver says so", () => {
  const close = closeAt(0.1);   // the page accepts the live dial: at rho 0.1 the example's own Cleo (base 900, 100 held) has a history and no room
  const cleo = close({ ...POT, dollars: [{ who: "Cleo", usd: 100, base: 900, holo: 100 }] }).payers[0];
  assert.deepEqual([cleo.ceiling, cleo.room, cleo.minted, cleo.why], [90, 0, 0, "at-ceiling"], "rho 0.1 × 900 = 90 and 100 are held: no room, a real history, so the reason is the ceiling");
  const exactly = close({ ...POT, dollars: [{ who: "Cleo", usd: 100, base: 900, holo: 90 }] }).payers[0];
  assert.deepEqual([exactly.room, exactly.why], [0, "at-ceiling"], "exactly at the ceiling");
  const dev = closeAt(RHO)({ ...POT, dollars: [{ who: "Dev", usd: 50, base: 0, holo: 0 }] }).payers[0];
  assert.equal(dev.why, "no-history", "Dev's zero-base teaching case keeps its reason");
  // a giver the stakes sized nothing for: their own household holds the whole mass
  const unsized = closeAt(RHO)({ target: 150, stakes: [{ who: "Cleo", amount: 300 }], dollars: [{ who: "Cleo", usd: 150, base: 900, holo: 0 }] }).payers[0];
  assert.deepEqual([unsized.share, unsized.minted, unsized.why], [0, 0, "unsized"]);
  // a giver who minted has no reason to give
  assert.equal(closeAt(RHO)({ ...POT, dollars: [{ who: "Cleo", usd: 100, base: 900, holo: 100 }] }).payers[0].why, null);
});

test("THE ZERO-RESULT LINE says each reason in the page's template, and never claims 'never lived here' for a payer with a history", () => {
  const m = /\{p\.why === "at-ceiling"[\s\S]*?\)<\/>\}<\/span>/.exec(PAGE);
  assert.ok(m, "the zero-result explanation branches on p.why");
  const atCeiling = /p\.why === "at-ceiling"\s*\?\s*<>([\s\S]*?)<\/>\s*:/.exec(m[0]);
  assert.ok(atCeiling, "the at-ceiling branch is there");
  assert.match(atCeiling[1], /ρ × the \{p\.base\}✦ \{p\.who\}'s household has minted here is \{p\.ceiling\}✦, and it already holds \{p\.holo\}✦ of holo, so there is no room left/);
  assert.doesNotMatch(atCeiling[1], /never lived here/, "a payer with a history is not told they never lived here");
  assert.match(m[0], /p\.why === "unsized"\s*\?\s*<>\(the stakes sized nothing for \{p\.who\}, so there is nothing to share\)<\/>/);
  assert.match(m[0], /has never lived here, so there is no room: ρ × nothing/, "the zero-base reason survives for Dev, in its own branch");
  assert.match(PAGE, /`holo` is the holo it holds\s+\/\/ right now \(current holdings, which the cap is on\)/, "the input comment says what holo is");
  assert.doesNotMatch(PAGE, /is the part of it that\s+\/\/ is already holo/, "the imprecise 'part of the base' wording is gone");
  // the dial, fallback and teaching constant are untouched
  assert.match(PAGE, /const CEILING = 0\.5;\nconst rho = econ \? econ\.rho : CEILING;/);
});
