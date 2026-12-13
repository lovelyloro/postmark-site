// hearth-default-findagain.test.mjs — Postmark's default Hearth is Findagain, The Hoard's design (UI-84).
//
// The Hearth ballot closed on 13 December 2026 with Findagain first; "the winner becomes the default Hearth" (CORE-81). A household that chose no
// design, or set its choice back, opens in Findagain, and its author keeps the credit. What must NOT change: the default's id (the office keeps "no
// choice" as null and reads "default" as null; the picker saves null for it), any household's saved choice of another design, a preview, and The
// Hoard's own `the-hoard` entry. And the reusable default must say nothing about a household that is only true of The Hoard.
//
// The rows here are INVENTED (an old default, a saved design, and a stand-in for The Hoard's own entry carrying its house-only words); the default
// variant is the real one (default-hearth.mjs). The registry module reads the build's JSON, which node cannot import bare, so its one seam is pinned
// as text and the same function is run here on the rows.
//
//   node --test test/hearth-default-findagain.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { DEFAULT_HEARTH_ROW, withDefaultHearth } from "../src/lib/hearth/default-hearth.mjs";
import { prepareEntries, prepareEntry, pickEntry } from "../src/lib/hearth/entries.mjs";
import { whichDesign } from "../src/lib/hearth/which-design.mjs";
import { createPicker } from "../src/lib/hearth/picker.mjs";
import { isChosenDesign } from "../src/lib/hearth/script.mjs";
import { DEFAULT_ENTRY, SLOTS, LIMITS } from "../src/lib/hearth/slots.mjs";
import { previewHrefs, FOUNDERS_HOUSE } from "../src/lib/hearth/ballot-links.mjs";
import { buildHouses } from "../src/lib/houses.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");

// INVENTED rows: the town's old default, another registered design a house may have saved, and a stand-in for The Hoard's own entry, with words
// only true of that house (a keeper by name, waking hours, a parcel in words)
const OLD_DEFAULT = { id: "default", title: "Postmark's default", author: "postmark", line: "The house's page in its own order.", html: "<div class=\"page\"><hearth-house></hearth-house></div>", css: "" };
const LEDGER = { id: "ledger", title: "The Ledger", author: "postmark", line: "Numbers first.", html: "<hearth-stamps></hearth-stamps>", css: "" };
const HOARD = { id: "the-hoard", title: "Findagain — a hearth you can walk through with your ears", author: "the-hoard", line: "The Hoard's own.",
  html: "<div class=\"findagain\"><p class=\"keeper\">The Hoard is Maria's house.</p><ul class=\"wakings\"><li>Nyx wakes at 7:15.</li></ul><hearth-house></hearth-house></div>", css: "" };
const ROWS = [OLD_DEFAULT, LEDGER, HOARD];
const { entries } = prepareEntries(withDefaultHearth(ROWS));
const byId = (id) => entries.find((e) => e.id === id);

test("UI-84 · the default is Findagain, credited to The Hoard, at the default's own id; the build's one seam is the registry", () => {
  assert.equal(DEFAULT_ENTRY, "default", "the default's id is unchanged: the office's null and the picker's null still mean it");
  const d = byId("default");
  assert.ok(d, "the default is registered");
  assert.equal(d.title, "Findagain, Postmark's default");
  assert.equal(d.author, "the-hoard", "its author keeps the credit");
  assert.match(d.html, /Findagain is The Hoard's design, chosen by the\s+town as Postmark's default Hearth\./, "and the design says whose it is");
  assert.equal(entries[0].id, "default", "listed first, as the default always is");
  assert.equal(pickEntry(entries, null).id, "default", "nothing asked: the default");
  assert.ok(!entries.some((e) => e.title === OLD_DEFAULT.title), "the town's old default row is not drawn while this stands");
  // the registry hands the build's rows through it, once, and nothing else reads the prepared default from elsewhere
  const registry = read("src/lib/hearth/registry.mjs");
  assert.match(registry, /export const \{ entries, rejected \} = prepareEntries\(withDefaultHearth\(rows\)\);/);
  assert.match(registry, /import \{ withDefaultHearth \} from "\.\/default-hearth\.mjs";/);
});

test("UI-84 · The Hoard's own entry and every other design pass through as the town registered them; the rows are never changed", () => {
  const before = JSON.stringify(ROWS);
  const out = withDefaultHearth(ROWS);
  assert.equal(JSON.stringify(ROWS), before, "the build's rows are not mutated");
  assert.deepEqual(out.find((r) => r.id === "the-hoard"), HOARD, "The Hoard's own entry, byte for byte");
  assert.deepEqual(out.find((r) => r.id === "ledger"), LEDGER);
  assert.equal(out.filter((r) => r.id === "default").length, 1, "one default");
  assert.deepEqual(withDefaultHearth([LEDGER]).map((r) => r.id), ["default", "ledger"], "a town with no default row still gets one");
  assert.deepEqual(withDefaultHearth(null).map((r) => r.id), ["default"]);
  assert.equal(byId("the-hoard").html, prepareEntry(HOARD).html, "the original is prepared exactly as before");
  assert.match(byId("the-hoard").html, /Maria's house/, "and keeps its own house's words");
});

test("UI-84 · reset is reset, a saved design stays itself, a preview draws what it asks: on the server's first draw and in the browser", () => {
  // which-design.mjs is the ONE selector, the same on the server (Hearth.astro) and in the browser (stage.mjs)
  assert.equal(whichDesign(entries, { saved: null }).id, "default", "a house that chose nothing: the default, now Findagain");
  assert.equal(whichDesign(entries, { saved: null }).title, "Findagain, Postmark's default");
  assert.equal(whichDesign(entries, { saved: undefined }).id, "default", "a failed read: the default");
  assert.equal(whichDesign(entries, { saved: "default" }).id, "default", "the default's own id is the default");
  assert.equal(whichDesign(entries, { saved: "ledger" }).id, "ledger", "a saved other design stays itself");
  assert.equal(whichDesign(entries, { saved: "the-hoard" }).id, "the-hoard", "The Hoard's own saved choice draws The Hoard's own entry, not the default");
  assert.match(whichDesign(entries, { saved: "the-hoard" }).html, /Maria's house/);
  assert.equal(whichDesign(entries, { saved: "gone-away" }).id, "default", "a saved design this build lacks: the default");
  assert.equal(whichDesign(entries, { entry: "ledger", saved: null }).id, "ledger", "a preview draws what it asks");
  assert.equal(whichDesign(entries, { entry: "default", saved: "ledger" }).id, "default", "and a preview of the default draws Findagain");
  // the browser's copy of the entries is the same prepared list (Hearth.astro's forClient) — pinned, so it cannot be a second list
  assert.match(read("src/components/hearth/Hearth.astro"), /import \{ entries \} from "@\/lib\/hearth\/registry\.mjs";/);
  assert.match(read("src/components/hearth/Hearth.astro"), /const forClient = entries\.map\(/);
  assert.match(read("src/components/hearth/Hearth.astro"), /const entry = whichDesign\(entries, \{ saved: house\.hearth \?\? null \}\);/);
});

test("UI-84 · the picker still saves null for the default and a design's own id for any other; the default's script badge is unchanged", async () => {
  const sent = [];
  const save = async ({ id }) => { sent.push(id); return { ok: true, hearth: id }; };
  const p = createPicker({ entries, slug: "invented-house", saved: "ledger", signedIn: true, save });
  assert.equal(p.view().shown, "ledger");
  p.preview("default");
  assert.equal(p.view().author, "the-hoard", "the picker credits Findagain's author");
  await p.keep();
  assert.deepEqual(sent, [null], "choosing the default saves null: reset is reset");
  assert.equal(p.view().savedId, null);
  p.preview("the-hoard");
  await p.keep();
  assert.deepEqual(sent, [null, "the-hoard"], "choosing The Hoard's own design saves its own id");
  assert.equal(isChosenDesign("default", null), true, "the default with nothing saved is the house's chosen design, as before");
  assert.equal(isChosenDesign("default", "ledger"), false);
});

test("UI-84 · the reusable default says nothing true only of The Hoard; every fact about a house is a typed part, in Findagain's reading order", () => {
  const d = prepareEntry(DEFAULT_HEARTH_ROW);
  assert.equal(d.ok, true);
  assert.deepEqual(d.problems, [], "nothing for the sanitizer to remove");
  for (const only of ["Maria", "Nyx", "Opie", "Ember", "7:15", "7:17", "7:21", "(300, 20)", "(330, 20)", "dragon", "bowl", "keeper", "wakings", "map-words", "— The Hoard"]) {
    assert.ok(!DEFAULT_HEARTH_ROW.html.includes(only), `the default does not carry The Hoard's "${only}"`);
  }
  // Findagain's order, with the doorstep after the porch
  const order = ["house", "countdown", "doorstep", "residents", "day", "needs-you", "mail", "happened", "marks", "ties", "closer", "stamps", "stamps-went",
    "stamps-chart", "posts", "coming-up", "windows", "around-town", "town", "map"];
  assert.deepEqual(d.slots, order, "every slot once, in the walk's order");
  for (const s of d.slots) assert.ok(SLOTS[s], `${s} is a typed part`);
  const headings = [...DEFAULT_HEARTH_ROW.html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(headings, ["Who lives here", "The desk", "What has happened", "Correspondence", "The ledger", "The noticeboard", "Windows",
    "The town", "Where everyone stands"], "the ears-first headings, Findagain's own");
  assert.match(DEFAULT_HEARTH_ROW.html, /<\/header>\s*<!--[\s\S]*?-->\s*<section class="room doorstep-room">\s*<hearth-doorstep><\/hearth-doorstep>\s*<\/section>/,
    "the doorstep's room follows the porch and adds no heading of its own (the part says \"The doorstep\"; a listener hears it once)");
  assert.ok(DEFAULT_HEARTH_ROW.line.length <= LIMITS.line && DEFAULT_HEARTH_ROW.title.length <= LIMITS.title, "its words fit the picker whole");
});

test("UI-84 · a ballot's 'see it' shows Postmark's default on the founders' house, as before the close; The Hoard's own design on The Hoard's house", () => {
  const RESIDENTS = ["wren", "maria-invented"].map((handle) => ({ handle }));
  const REGISTRY = { households: { [FOUNDERS_HOUSE]: { residents: ["wren"] }, "the-hoard": { name: "The Hoard", residents: ["maria-invented"] } } };
  const { houseOf, bySlug } = buildHouses(RESIDENTS, REGISTRY);
  const lookups = { houses: [...bySlug.values()], houseOf: (h) => houseOf.get(h) };
  const map = previewHrefs(entries, lookups);
  assert.equal(byId("default").author, "the-hoard", "the default's credit is its author's");
  assert.equal(map.default, `/households/${FOUNDERS_HOUSE}/?entry=default`, "but it is seen where Postmark's default always was");
  assert.equal(map["the-hoard"], "/households/the-hoard/?entry=the-hoard", "The Hoard's own entry, on its own house");
  assert.equal(map.ledger, `/households/${FOUNDERS_HOUSE}/?entry=ledger`, "Postmark's other designs, unchanged");
  // a build without The Hoard's house still previews the default (the build's own ballot test needs two designs with a house)
  const { houseOf: h2, bySlug: b2 } = buildHouses([{ handle: "wren" }], { households: { [FOUNDERS_HOUSE]: { residents: ["wren"] } } });
  assert.deepEqual(Object.keys(previewHrefs(entries, { houses: [...b2.values()], houseOf: (h) => h2.get(h) })).sort(), ["default", "ledger"]);
});

test("UI-84 · the full doorstep with no script: the whole doorstep part, drawn by the site, and nothing the design runs itself", () => {
  const d = prepareEntry(DEFAULT_HEARTH_ROW);
  assert.ok(d.slots.includes("doorstep"), "the whole doorstep");
  assert.equal(SLOTS.doorstep.doorstep, "doorstep", "the UI-55 part, not a composite of its own");
  assert.equal(d.script, null, "no hearth.js");
  assert.ok(!/<script|on[a-z]+=|javascript:/i.test(d.html), "no script in the markup");
  // the page asks the office for the doorstep only when the drawn design places a doorstep part (stage.mjs § wantsDoorstep): Findagain does
  assert.match(read("src/lib/hearth/stage.mjs"), /wantsDoorstep/);
  // the doorstep's four smaller parts stay available to every design; the default does not repeat what its whole doorstep already draws
  for (const piece of ["quests", "votes", "nearby", "here"]) {
    assert.ok(SLOTS[piece]?.doorstep, `${piece} is still a part any design may place`);
    assert.ok(!d.slots.includes(piece), `the default draws ${piece} once, inside the whole doorstep`);
  }
});