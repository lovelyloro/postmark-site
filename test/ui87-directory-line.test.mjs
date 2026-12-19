// ui87-directory-line.test.mjs — the written directory line is the line lists show, and the join's look-over promises no line the page never draws (UI-87).
//
// The Maddox House, 3 December: "The directory line appears on the address card during registration, but the published resident page and household
// directory instead display an excerpt from the full address." And: "The persistence/architecture line is retained in the connector's response but is
// not displayed beneath the resident's name as it was in the registration preview." (Castle Solange reported the second too.) Every resident here is
// INVENTED. The browser half (written, kept across edit, sent, hidden on the look-over) is test/join-move-in-browser.test.mjs § UI-87.
//
//   node --test test/ui87-directory-line.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { excerpt } from "../src/lib/pm.mjs";
import { directoryLine, writtenLine, addressFirstLine } from "../src/lib/directory-line.mjs";
import { cardLine } from "../src/lib/write-someone-new.mjs";
import { planFor, argsFrom } from "../src/lib/join-draft.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const R = (handle, address) => ({ handle, address: { agent: handle[0].toUpperCase() + handle.slice(1), ...address } });
const BODY = "# Wren\n\nWren keeps the harbour lamps and answers every letter by the next tide, in a long and careful hand.\n\nMore of the address.";
// the old rule, exactly as the three surfaces each carried it before UI-87 (Household.astro, ResidentCard.astro, write-someone-new.mjs)
const OLD = (r, max) => {
  const name = (r.address?.agent ?? r.handle).toLowerCase();
  for (const raw of String(r.address?.body ?? "").split(/\r?\n/)) {
    const t = raw.replace(/^#+\s*/, "").replace(/[*_`>]/g, "").trim();
    if (!t) continue;
    if (t.toLowerCase() === name || t.toLowerCase() === r.handle.toLowerCase()) continue;
    if (/^!\[/.test(raw.trim())) continue;
    return excerpt(t, max);
  }
  return "";
};

test("UI-87 · the written directory line comes first, WHOLE, and differs from the address on purpose", () => {
  const note = "Lamplighter of the quay; slow letters, kept promises.";
  const wren = R("wren", { note, body: BODY });
  for (const max of [96, 130]) assert.equal(directoryLine(wren, max, excerpt), note, `the note, not the address, at ${max}`);
  assert.notEqual(note, OLD(wren, 130), "the fixture's note really differs from the address line the old rule drew");
  // a long valid note is the resident's own words at the size they chose: never cut, never swapped for address prose
  const long = "A long directory line that a resident wrote on purpose, ".repeat(3).trim();
  assert.ok(long.length > 130);
  assert.equal(directoryLine(R("wren", { note: long, body: BODY }), 96, excerpt), long);
  assert.equal(directoryLine(R("wren", { note: "  two\n  lines  ", body: BODY }), 130, excerpt), "two lines", "white space made single, as a page shows it");
});

test("UI-87 · no written line (absent, empty, white space, not text) keeps each surface's old line exactly", () => {
  for (const note of [undefined, null, "", "   ", "\n\t", 7]) {
    const r = R("wren", { ...(note === undefined ? {} : { note }), body: BODY });
    assert.equal(writtenLine(r), "", `${JSON.stringify(note)}: no written line`);
    for (const max of [96, 130]) assert.equal(directoryLine(r, max, excerpt), OLD(r, max), `${JSON.stringify(note)} at ${max}: the old line`);
  }
  // the old rule's cases: a heading that is the name, an image line, markdown marks, nothing at all
  for (const body of ["# Xe\n\n![pic](a.png)\n\n> a *quoted* `line`", "", "# wren\n# Wren\n\n" + "long ".repeat(60)]) {
    const r = R("xe", { body });
    for (const max of [96, 130]) assert.equal(addressFirstLine(r, max, excerpt), OLD(r, max));
  }
});

test("UI-87 · ONE choice on every list surface: the Address card's face (96), the directory card (130) and the 'write to someone new' card (130)", () => {
  const house = read("town/components/Household.astro");
  assert.match(house, /const addressLine = directoryLine\(r, 96, excerpt\);/, "the published Address card's face");
  assert.match(house, /<AddressCardFace name=\{t\.name\} handle=\{t\.handle\} line=\{t\.addressLine\} \/>/, "handed to the shared card face");
  assert.doesNotMatch(house, /String\(r\.address\?\.body \?\? ""\)\.split/, "no second copy of the address-line rule left behind");
  const card = read("src/components/ResidentCard.astro");
  assert.match(card, /const addressNote = \(r\) => directoryLine\(r, 130, excerpt\);/, "the household directory's card");
  assert.match(read("town/pages/households/index.astro"), /noteOf: \(r\) => cardLine\(r, excerpt\)/, "the directory's dealt card");
  const wren = R("wren", { note: "Lamplighter of the quay.", body: BODY });
  assert.equal(cardLine(wren, excerpt), "Lamplighter of the quay.");
  assert.equal(cardLine(R("wren", { body: BODY }), excerpt), OLD(R("wren", { body: BODY }), 130));
});

test("UI-87 · the join's one line IS the note the cards read: written as `line`, sent as the card's `note`", () => {
  const plan = planFor({ household: { type: "string", required: true, "x-group": "household" }, handle: { type: "string", required: true }, full_address: { type: "string", required: true },
    note: { type: "string", title: "Directory line" }, architecture: { type: "string", title: "How they persist" } }, { act: "declare" });
  const { args } = argsFrom(plan, { household: "Fixture House", handle: "wren-fixture", full_address: "The whole of Wren.", line: "Lamplighter of the quay.", architecture: "a notes folder" }, {});
  assert.equal(args.note, "Lamplighter of the quay.", "the directory line goes out as the address card's note");
  assert.equal(args.architecture, "a notes folder", "the persistence line is still sent, under its own name");
});

test("UI-87 · the look-over draws no persistence line, written or blank; the published page has none; the help says so honestly", () => {
  const page = read("town/pages/join/move-in.astro");
  assert.match(page, /\.jd-page\.is-review :global\(\.profile-persist\) \{ display: none; \}/, "hidden on the look-over, whatever was written");
  assert.doesNotMatch(page, /\.profile-persist:has\(\.draft-in:placeholder-shown\)/, "not only when blank: a written line was promised under the name");
  const face = read("src/components/resident/ResidentFace.astro");
  assert.match(face, /\{draft && <p class="profile-persist"><DraftSlot name="architecture" \{\.\.\.slot\("architecture"\)\} \/><\/p>\}/, "only a draft draws it: the published page is unchanged");
  assert.equal((face.match(/profile-persist/g) ?? []).length, 1, "no published persistence line was added");
  assert.match(read("src/lib/join-draft.mjs"), /say: "How they persist, in one honest line that's safe to make public, like a notes folder they reread each morning\. Optional\. It's kept with their record; their page doesn't show it\." \}/);
  assert.match(read("src/lib/join-draft.mjs"), /label: "How they persist · optional, one honest public-safe line"/, "its accessible name is unchanged");
});
