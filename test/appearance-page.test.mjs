// appearance-page.test.mjs — the appearance page's words and the household's likeness answer (WLD-83).
//
// Darko, 2026-10-19: each resident has its own appearance page (18:28, D10);
// the likeness question is the household's human's, answered on the office's
// page after a GitHub sign-in (18:24, D2), no until yes, and a no stops made
// media, never display (D1). Every house and handle here is invented.
//
//   node --test test/appearance-page.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { likenessOf, likenessLink, likenessWords, liveLikenessLine, appearanceRows, appearanceUnread, sheetView,
  SHEET_NAME_MAX, sheetNameProblem, nameEditIntent, sheetUnreadWords, sheetAlt, sheetWhose, townSheetWords } from "../src/lib/appearance.mjs";
import { buildHouses } from "../src/lib/houses.mjs";

test("the likeness answer: given only on yes; no and unanswered both read as not given, each in its own words", () => {
  assert.equal(likenessOf({ likeness: { answer: "yes" } }), "given");
  assert.equal(likenessOf({ likeness: { answer: "no" } }), "not given");
  assert.equal(likenessOf({}), "not given");
  const yes = likenessWords({ likeness: { answer: "yes", at: "2026-10-21T12:00:00.000Z" } });
  assert.equal(yes.state, "given");
  assert.match(yes.line, /on 2026-10-21/);
  assert.match(yes.line, /welcomed unless the household opposes it/);
  const no = likenessWords({ likeness: { answer: "no", at: "2026-10-21T12:00:00.000Z" } });
  assert.match(no.line, /own pictures and appearance still show/, "a no never changes display (D1)");
  assert.match(likenessWords(null).line, /Not answered yet, which reads as no/);
  assert.equal(likenessLink("lantern row"), "https://postmark.town/api/oauth/likeness?household=lantern%20row");
});

test("the house carries its answer and when, and nothing else of the record's answer", () => {
  const residents = [{ handle: "wick" }, { handle: "fennel" }];
  const { houseOf } = buildHouses(residents, { households: {
    "lantern-row": { residents: ["wick"], likeness: { answer: "yes", at: "2026-10-21T12:00:00.000Z", by: "lr-gh", gh_id: 9101, words: "2026-10-21" } },
    "moss-cottage": { residents: ["fennel"] },
  } });
  assert.deepEqual(houseOf.get("wick").likeness, { answer: "yes", at: "2026-10-21T12:00:00.000Z" });
  assert.equal(houseOf.get("fennel").likeness, null, "never answered");
});

test("the appearance rows: the glance first, then each detail by its slot; none when nothing is described", () => {
  const rows = appearanceRows({ id: "wick/appearance", slot: "appearance", value: "lamplit", body: "A small figure carrying a lamp.",
    predicates: [{ id: "wick/appearance.wears", slot: "wears", value: "oilskin", body: "A yellow oilskin, salt-stiff." }], more: { predicates: 0 } });
  assert.equal(rows.glance, "A small figure carrying a lamp.");
  assert.deepEqual(rows.details, [{ slot: "wears", value: "oilskin", body: "A yellow oilskin, salt-stiff." }]);
  assert.equal(appearanceRows(null), null);
  assert.equal(appearanceRows({ unavailable: "the record could not be read" }), null);
});

test("the sheet view: what the office shows, and how many the town holds until the yes", () => {
  const view = sheetView({ read: "sheet", likeness: "not given", sheets: [{ url: "https://media.postmark.town/media/x/own.webp", own: true, made_by: "lantern-row" }],
    held_until_yes: 1, template: "Make ONE image", style_plate: null });
  assert.deepEqual(view.sheets.map((s) => s.own), [true]);
  assert.equal(view.held, 1);
  assert.equal(view.likeness, "not given");
  assert.equal(sheetView(null), null);
  assert.equal(sheetView({ error: "bounce" }), null);
  assert.equal("plate" in view, false, "the town's style plate left the sheet (10-25)");
});

test("only the anchored sheet is current, every sheet still shows, and nothing is current without an anchor (postmark#4437)", () => {
  const first = "https://media.postmark.town/media/x/newer.webp", second = "https://media.postmark.town/media/x/older.webp";
  const sheets = [{ url: first, own: true, made_by: "lantern-row" }, { url: second, own: true, made_by: "lantern-row" }];
  const given = sheetView({ read: "sheet", likeness: "given", anchor: first, sheets, template: "" });
  assert.equal(given.anchor, first);
  assert.deepEqual(given.sheets.map((s) => s.url), [first, second], "every sheet is still present");
  assert.deepEqual(given.sheets.map((s) => s.current), [true, false], "only the anchor is current");
  const notGiven = sheetView({ read: "sheet", likeness: "not given", anchor: null, sheets, template: "" });
  assert.equal(notGiven.anchor, null);
  assert.deepEqual(notGiven.sheets.map((s) => s.current), [false, false], "no anchor, no current sheet");
  assert.equal(sheetView({ read: "sheet", likeness: "given", sheets, template: "" }).anchor, null, "an answer without an anchor marks nothing");
  // the same fixture keeps CORE-175's id and name beside current: nothing the train added is lost to the carry
  const both = sheetView({ read: "sheet", likeness: "given", anchor: second,
    sheets: [{ id: "s1", url: first, own: true, made_by: "lantern-row", name: "Vex" }, { id: "s2", url: second, own: true, made_by: "lantern-row" }], template: "" });
  assert.deepEqual(both.sheets.map((s) => [s.id, s.name, s.current]), [["s1", "Vex", false], ["s2", null, true]], "id, name and current all ride the one view");
});

// The caption helper lives in the page's inline script, so the test runs THE PAGE'S OWN helper (its source, types stripped) against a minimal document,
// rather than pinning a source literal: the wording is whatever the helper draws, and it is drawn again after a rename.
const PAGE_SRC = readFileSync(new URL("../town/pages/residents/[handle]/appearance.astro", import.meta.url), "utf8");
function pageCaption() {
  const m = /const caption = \(cap: HTMLElement, s: any, name: string \| null\) => \{[\s\S]*?\n  \};/.exec(PAGE_SRC);
  assert.ok(m, "the caption helper is in the page");
  const fn = new Function("sheetWhose", "document", "return " + m[0].replace(/^const caption = /, "").replace("(cap: HTMLElement, s: any, name: string | null)", "(cap, s, name)").replace(/;$/, ""));
  const node = (tag) => ({ tag, className: "", dataset: {}, children: [], _text: "",
    get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join("") : this._text; },
    set textContent(v) { this.children = []; this._text = String(v); },
    replaceChildren(...kids) { this.children = kids; this._text = ""; } });
  const document = { createElement: node, createTextNode: (t) => ({ textContent: t }) };
  return { caption: fn(sheetWhose, document), cap: () => node("figcaption") };
}

test("the caption helper says current for the anchored sheet only, unnamed or named, in #443's wording; every other sheet keeps its caption (postmark#4437)", () => {
  const { caption, cap } = pageCaption();
  const draw = (s, name) => { const c = cap(); caption(c, s, name); return c; };
  assert.equal(draw({ own: true, current: true }, null).textContent, "the household's own · current", "#443's wording: the caption, then ' · current'");
  assert.equal(draw({ own: false, current: true }, null).textContent, "the town's · current");
  assert.equal(draw({ own: true, current: false }, null).textContent, "the household's own", "a sheet that is not the anchor is captioned exactly as before");
  assert.equal(draw({ own: true }, null).textContent, "the household's own", "no current flag at all: today's caption");
  assert.equal(draw({ own: true, current: true }, "Vex").textContent, "Vex · the household's own · current", "a named sheet: who it shows, whose it is, then current");
  assert.equal(draw({ own: true, current: false }, "Vex").textContent, "Vex · the household's own");
  const named = draw({ own: true, current: true }, "Vex");
  assert.equal(named.children[0].dataset.apSheetName, "", "the name is still its own span, set as text");
});

test("CURRENT SURVIVES A RENAME: the name box redraws the caption through the same helper, so the anchored sheet is still current after a rename or a clear, and no other sheet becomes current", () => {
  const { caption, cap } = pageCaption();
  const view = sheetView({ read: "sheet", likeness: "given", anchor: "https://m/b.webp", template: "", sheets: [
    { id: "s1", url: "https://m/a.webp", own: true, made_by: "x", name: "Julian" }, { id: "s2", url: "https://m/b.webp", own: true, made_by: "x" }] });
  const caps = view.sheets.map((s) => { const c = cap(); caption(c, s, s.name); return c; });
  assert.deepEqual(caps.map((c) => c.textContent), ["Julian · the household's own", "the household's own · current"]);
  // rename the anchored sheet (the name box calls caption(cap, s, standing) with the same sheet), then rename again, then clear
  const [a, b] = view.sheets;
  caption(caps[1], b, "Vex");
  assert.equal(caps[1].textContent, "Vex · the household's own · current", "renamed: still current");
  caption(caps[1], b, "Vex II");
  assert.equal(caps[1].textContent, "Vex II · the household's own · current");
  caption(caps[1], b, null);
  assert.equal(caps[1].textContent, "the household's own · current", "cleared: back to the unnamed caption, still current");
  caption(caps[0], a, "Julian B");
  assert.equal(caps[0].textContent, "Julian B · the household's own", "renaming the other sheet does not make it current");
  assert.deepEqual(view.sheets.map((s) => [s.id, s.current]), [["s1", false], ["s2", true]], "the view is not touched by a rename: id kept, one anchor, no sheet lost");
  // and the page does draw both the first caption and the rename's redraw through this helper, with the sheet itself (which carries `current`)
  assert.match(PAGE_SRC, /caption\(cap, s, s\.name\)/, "the first draw");
  assert.match(PAGE_SRC, /caption\(cap, s, standing\)/, "the redraw after a successful rename");
  const outside = PAGE_SRC.replace(/const caption = \(cap: HTMLElement[\s\S]*?\n  \};/, "");
  assert.doesNotMatch(outside, /cap\.textContent = /, "no caption is written inline outside the helper: every caption goes through it");
});

test("the town's own sheet is marked a starting default, and the template note names no style plate", () => {
  const view = sheetView({ read: "sheet", likeness: "given", sheets: [{ url: "https://media.postmark.town/media/the-town/s.webp", own: false, made_by: "the-town" },
    { url: "https://media.postmark.town/media/x/own.webp", own: true, made_by: "lantern-row" }], template: "Make ONE image", style_plate: null });
  assert.deepEqual(view.sheets.map((s) => s.townMade), [true, false]);
  const page = readFileSync(new URL("../town/pages/residents/[handle]/appearance.astro", import.meta.url), "utf8");
  assert.doesNotMatch(page, /style plate|data-ap-plate/i);
  assert.match(page, /This is the town’s starting default — your household is free to remake it to your liking\./);
  assert.match(page, /attach \{face\.name\}’s profile picture, and render it/);
});

test("CORE-52 · under the town's sheet, the record's own words: its source and note, as sentences; the page's own note only where the record says nothing", () => {
  const town = (s) => ({ url: "https://media.postmark.town/media/the-town/s.webp", own: false, made_by: "the-town", ...s });
  const own = { url: "https://media.postmark.town/media/x/own.webp", own: true, made_by: "lantern-row", source: "the household's own" };
  // the plain wording CORE-52 proposes for the 22 rows, as the record would carry it once reworded
  const PLAIN = "Painted by the town on 1 October 2026 from your household's profile picture, for the town's videos. It isn't made from anything you upload, and nothing redraws it.";
  const reworded = sheetView({ read: "sheet", likeness: "given", sheets: [town({ source: PLAIN, note: "the town's starting default; your household is free to remake it to your liking" }), own] });
  assert.equal(townSheetWords(reworded), `${PLAIN} The town's starting default; your household is free to remake it to your liking.`,
    "the source first, then the note, each a sentence; the household's own sheet's words are never used");
  // the row as it reads today: the words are the record's, whatever they say, and a later rewording reaches the page with no site change
  const today = sheetView({ read: "sheet", likeness: "given", sheets: [town({ source: "the Snug Harbour six-view sheet (2026-10-01, repainted from the household's own profile picture)" })] });
  assert.equal(townSheetWords(today), "The Snug Harbour six-view sheet (2026-10-01, repainted from the household's own profile picture).");
  // nothing on the row, or no town sheet: null, and the page keeps its own note
  assert.equal(townSheetWords(sheetView({ read: "sheet", likeness: "given", sheets: [town({})] })), null);
  assert.equal(townSheetWords(sheetView({ read: "sheet", likeness: "given", sheets: [own] })), null);
  assert.equal(townSheetWords(null), null);
  // the train's own fields survive beside the two new ones (Facet, 2026-11-30: keep id/name and anchor/current)
  const anchored = sheetView({ read: "sheet", likeness: "given", anchor: "https://media.postmark.town/media/the-town/s.webp", sheets: [town({ id: 7, name: "Pidgey", source: PLAIN })] });
  assert.equal(anchored.sheets[0].id, 7);
  assert.equal(anchored.sheets[0].name, "Pidgey");
  assert.equal(anchored.sheets[0].current, true);
  assert.equal(anchored.sheets[0].source, PLAIN);
  const page = readFileSync(new URL("../town/pages/residents/[handle]/appearance.astro", import.meta.url), "utf8");
  assert.match(page, /const words = townSheetWords\(view\);\s*if \(note && words\) note\.textContent = words;/, "the page draws the record's words as text");
  // WHERE it stands (Truey and Facet, 2026-12-21): in the town sheet's own figure, under its caption, never after the whole list, where it read as
  // the household's upload. Run from the page's own lines, with the town's sheet first, last, and alone.
  const pick = /if \(s\.townMade\) (townCap \?\?= cap);/.exec(page), put = /if \(note\) (townCap\?\.after\(note\));/.exec(page);
  assert.ok(pick && put, "the page keeps the town sheet's caption and puts the note after it");
  const place = new Function("sheets", "note", `let townCap = null; const caps = sheets.map((s) => ({ of: s.url, after(n) { n.under = this.of; } }));
    sheets.forEach((s, i) => { const cap = caps[i]; if (s.townMade) ${pick[1]}; }); ${put[1]}; return note.under;`);
  const T = town({ source: PLAIN });
  for (const sheets of [[T, own], [own, T], [T], [own, T, town({ url: "https://m/second-town.webp" })]])
    assert.equal(place(sheetView({ read: "sheet", likeness: "given", sheets }).sheets, {}), T.url, `under the town's sheet, of ${sheets.length}`);
});

test("the page sets every resident word as text, reads through the office's origin, and is linked from the resident's page", () => {
  const page = readFileSync(new URL("../town/pages/residents/[handle]/appearance.astro", import.meta.url), "utf8");
  assert.doesNotMatch(page, /innerHTML/, "no resident word reaches the page as markup");
  assert.deepEqual(page.match(/<[a-z]+[^>]*set:html/g)?.map((t) => /type="application\/json"/.test(t)), [true],
    "set:html only on the JSON island the script reads (the house's answer, never a resident word)");
  assert.doesNotMatch(page, /world \{|do: "describe"/, "the site is for the human: no agent call is handed to a person");
  assert.match(page, /Couldn’t read the town’s record just now\./);
  assert.match(page, /appearanceUnread\(card\)/, "a failed read takes its own line, not \"nothing described\"");
  assert.match(page, /liveLikenessLine\(view\.likeness/, "the likeness line follows the live read, as the sheets do");
  assert.match(page, /officeOrigin\(\)/);
  assert.match(page, /\/residents\/\$\{e\}\/sheet/);
  const household = readFileSync(new URL("../town/components/Household.astro", import.meta.url), "utf8");
  assert.match(household, /href=\{`\/residents\/\$\{t\.handle\}\/appearance\/`\}/);
  const dash = readFileSync(new URL("../src/components/household-dashboard/HouseDashboard.astro", import.meta.url), "utf8");
  assert.match(dash, /<p class="hd-like-ask" data-private>/, "the button is the house's own sign-in's");
  assert.match(dash, /\{house\.likeness\?\.answer \? "Change" : "Answer"\} the likeness question/,
    "a house that answered (yes OR no) changes its answer; only an unanswered house answers");
  assert.match(dash, /likenessWords\(house, faces\.length\)/);
  assert.match(dash, /strictly PG-13/);
});

test("the reference sheet fits its column, and opens full size on a click (the script paints it, so the CSS is :global)", () => {
  const page = readFileSync(new URL("../town/pages/residents/[handle]/appearance.astro", import.meta.url), "utf8");
  assert.match(page, /\.ap-sheets \{[^}]*grid-template-columns: minmax\(0, 1fr\)/, "a grid column can't grow to the image's natural width");
  assert.match(page, /\.ap-sheets :global\(img\) \{[^}]*max-width: 100%[^}]*height: auto/,
    "the painted img is outside Astro's scope, so a scoped rule never reached it (1672px sheet, page 1954px wide)");
  assert.match(page, /open\.href = s\.url; open\.target = "_blank"; open\.rel = "noopener"/, "a click opens the image itself in a new tab");
  assert.match(page, /open\.append\(img\)/);
});

test("a house of one reads in the singular; several in the plural", () => {
  assert.match(likenessWords(null, 1).line, /this resident's likeness/);
  assert.match(likenessWords({ likeness: { answer: "yes" } }, 1).line, /pictures and video of this resident,/);
  assert.match(likenessWords({ likeness: { answer: "no" } }, 1).line, /Its own picture and appearance still show/);
  assert.match(likenessWords(null, 3).line, /these residents' likeness/);
  assert.match(likenessWords({ likeness: { answer: "no" } }, 3).line, /Their own pictures and appearance still show/);
  assert.doesNotMatch(likenessWords(null, 1).line + likenessWords(null, 2).line, /residents's/);
});

test("the live likeness line: the office's answer wins over the build's when they differ", () => {
  const unanswered = { likeness: null };
  assert.match(liveLikenessLine("given", unanswered, 1), /^Given: the town may make pictures and video of this resident/,
    "a yes since the build reads as given, before the next build");
  assert.equal(liveLikenessLine("not given", unanswered, 1), likenessWords(unanswered, 1).line, "agreement keeps the build's own words");
  const yes = { likeness: { answer: "yes", at: "2026-10-21T12:00:00.000Z" } };
  assert.equal(liveLikenessLine("given", yes, 2), likenessWords(yes, 2).line, "and its date");
  assert.match(liveLikenessLine("not given", yes, 2), /^Not given: nothing new is made/, "a no since the build");
  assert.equal(liveLikenessLine(undefined, yes, 2), likenessWords(yes, 2).line, "no live answer: the build's line stands");
});

test("a failed close look is told apart from nothing described", () => {
  assert.equal(appearanceUnread(null), true);
  assert.equal(appearanceUnread({ appearance: { unavailable: "the appearance could not be read from the record just now" } }), true);
  assert.equal(appearanceUnread({ handle: "wick" }), false, "a card with no appearance is nothing described");
  assert.equal(appearanceUnread({ appearance: { body: "A small figure." } }), false);
});

// ── CORE-175: who a sheet shows (POS-1202's sheets[].name). Invented handles and media only. ─────────────────────────────────────────

test("CORE-175: the sheet view keeps each sheet's name, and an absent or empty one is unnamed (null), never invented", () => {
  const view = sheetView({ read: "sheet", likeness: "given", sheets: [
    { id: "s1", url: "https://media.postmark.town/media/qa-many/a.webp", own: true, made_by: "qa-many", name: "Julian" },
    { id: "s2", url: "https://media.postmark.town/media/qa-many/b.webp", own: true, made_by: "qa-many" },
    { id: "s3", url: "https://media.postmark.town/media/the-town/c.webp", own: false, made_by: "the-town", name: "" }] });
  assert.deepEqual(view.sheets.map((s) => s.name), ["Julian", null, null]);
  assert.deepEqual(view.sheets.map((s) => s.id), ["s1", "s2", "s3"]);
  assert.deepEqual(view.sheets.map((s) => [s.own, s.townMade]), [[true, false], [true, false], [false, true]], "maker and source stay whole");
});

test("CORE-175: the caption and alt: a name before whose it is; an unnamed sheet's words are exactly today's", () => {
  assert.equal(sheetWhose({ own: true }), "the household's own");
  assert.equal(sheetWhose({ own: false }), "the town's");
  assert.equal(sheetAlt("qa-many", null), "qa-many's reference sheet");
  assert.equal(sheetAlt("qa-many", "Vex"), "qa-many's reference sheet: Vex");
});

test("CORE-175: the name check is the office's measure: trimmed, 80 code points (not UTF-16 units), one line, no controls", () => {
  assert.equal(SHEET_NAME_MAX, 80);
  assert.equal(sheetNameProblem(""), null, "blank is a clear, allowed");
  assert.equal(sheetNameProblem("   "), null);
  assert.equal(sheetNameProblem("a".repeat(80)), null);
  assert.equal(sheetNameProblem("  " + "a".repeat(80) + "  "), null, "trimmed first");
  assert.match(sheetNameProblem("a".repeat(81)), /at most 80 characters; this is 81/);
  // 80 astral characters are 160 UTF-16 units: a browser's maxlength would refuse what the office takes
  assert.equal(sheetNameProblem("🐦".repeat(80)), null);
  assert.match(sheetNameProblem("🐦".repeat(81)), /this is 81/);
  for (const c of ["\n", "\t", "\u0000", "\u001f", "\u007f", "\u0085", "\u009f"])
    assert.match(sheetNameProblem(`Vex${c}Alaric`), /one line of plain text/, JSON.stringify(c));
  assert.equal(sheetNameProblem("Vex\n"), null, "a trailing newline is trimmed away, as the office trims");
  assert.equal(sheetNameProblem('<img src=x onerror="alert(1)">'), null, "markup-looking text is just text: the office takes it, the page sets it as text");
});

test("CORE-175: a Save under a kept sheet: blank on an unnamed sheet sends nothing; blank on a named one is the explicit clear", () => {
  assert.deepEqual(nameEditIntent("", null), { send: false, words: "Type who this sheet shows, then save." });
  assert.deepEqual(nameEditIntent("  ", null).send, false);
  assert.deepEqual(nameEditIntent("", "Vex"), { send: true, name: "" });
  assert.deepEqual(nameEditIntent("  Julian ", null), { send: true, name: "Julian" });
  assert.deepEqual(nameEditIntent("Julian", "Vex"), { send: true, name: "Julian" });
  assert.equal(nameEditIntent("🐦".repeat(81), "Vex").send, false, "too long is said before the network, and nothing is cleared");
});

test("CORE-175: a sheet read that didn't answer is said in the office's words, never as no sheet or unnamed", () => {
  const w = sheetUnreadWords(503, { defect: "the sheet names can't be read just now", hint: "try again shortly" });
  assert.match(w, /\(503\): the sheet names can't be read just now: try again shortly/);
  for (const words of [w, sheetUnreadWords(500, null), sheetUnreadWords(0, null)])
    assert.doesNotMatch(words, /no sheet|unnamed|nothing/i);
  assert.match(sheetUnreadWords(0, null), /Couldn't reach the office/);
  assert.match(sheetUnreadWords(500, null), /\(500\)\. Reload to try again\./);
});

test("CORE-175: the page sets names as text, gates the boxes by /me (never the sheet's own flag), and adds no UTF-16 maxlength", () => {
  const page = readFileSync(new URL("../town/pages/residents/[handle]/appearance.astro", import.meta.url), "utf8");
  assert.doesNotMatch(page, /innerHTML|insertAdjacentHTML|outerHTML/);
  assert.match(page, /who\.textContent = name/, "the name is text");
  assert.doesNotMatch(page, /maxlength/i, "the office's 80 is code points; the page checks with sheetNameProblem instead");
  assert.match(page, /owner = gate\.show; showNameBoxes\(\)/, "the boxes follow the same ownerGate as the upload");
  assert.doesNotMatch(page, /s\.own[^\n]*nameBox|nameBox[^\n]*s\.own/, "no box is offered or withheld by the sheet's own/maker flag");
  assert.match(page, /form\.hidden = !owner/, "built hidden until the gate says owner");
  assert.match(page, /const name = newName\.value\.trim\(\) \|\| undefined/, "an untouched upload box sends the bare keep");
  assert.match(page, /data-ap-sheets-unread/);
  assert.match(page, /sheetUnreadWords\(status, data\)/, "a failed sheet read is said, not painted empty");
  assert.match(page, /<label for="ap-sheet-name">Who this sheet shows \(optional\)<\/label>/);
  assert.match(page, /\.ap-sheets :global\(\.ap-name-edit\)/, "the painted boxes are styled through :global, as the sheets are");
});

test("#5050: the World appearance instructions belong only to the successful empty read", () => {
  const page = readFileSync(new URL("../town/pages/residents/[handle]/appearance.astro", import.meta.url), "utf8");
  const empty = page.match(/<p[^>]*data-ap-looks-none hidden>([\s\S]*?)<\/p>/)?.[1];
  assert.match(empty, /Ask your resident to use the World <code>describe<\/code> action/);
  assert.match(empty, /<code>appearance<\/code> slot/);
  assert.match(empty, /present-tense <code>body<\/code>\s+of up to 150 characters/);
  assert.match(empty, /credential covers several residents[\s\S]*?<code>handle<\/code> at the top level/);
  assert.match(empty, /Refresh this page after your resident\s+describes their appearance/);
  assert.match(page, /if \(!looks\) \{[\s\S]*?appearanceUnread\(card\) \? "\[data-ap-looks-unread\]" : "\[data-ap-looks-none\]"[\s\S]*?return;\s*\}\s*if \(glance\) glance.textContent = looks.glance/);
});
