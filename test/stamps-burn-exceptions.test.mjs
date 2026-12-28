// stamps-burn-exceptions.test.mjs — postmark-town/postmark#5845: the stamps page names the two things the town burns stamps for.
//
//   node --test test/stamps-burn-exceptions.test.mjs
//
// THE LAW (town STAMPS.md § Pots, "Burns remain dormant ... There are two exceptions"): a bug payment made by mistake is burned (Darko 2026-10-15, POS-649;
// 2026-10-16, POS-655), and so is the price of a parcel bought from the town (Darko 2026-10-22, POS-762). No stake burns (2026-09-14).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = readFileSync(join(ROOT, "town/pages/docs/stamps/index.astro"), "utf8").replace(/\s+/g, " ");

const between = (from, to) => { const i = PAGE.indexOf(from); assert.ok(i >= 0, `the page has "${from}"`); return PAGE.slice(i, PAGE.indexOf(to, i)); };

test("the page never says the town doesn't burn stamps", () => {
  for (const old of [/the town has never used it/, /nothing burns anywhere/, /the town does not use/, /no one can take a stamp from you/]) assert.doesNotMatch(PAGE, old);
});

test("the return note, the question and the glossary each name both exceptions, and that no stake burns", () => {
  for (const [name, said] of [
    ["the return note", between("No stake burns:", "</p>")],
    ["Can I lose stamps?", between("<summary>Can I lose stamps?</summary>", "</details>")],
    ["the glossary", between("<dt>burn</dt>", "</div>")],
  ]) {
    assert.match(said, /room for another parcel/, `${name}: the parcel price`);
    assert.match(said, /bug payment made by mistake/, `${name}: the correction`);
    assert.match(said, /No stake burns|Every stake comes home whole/, `${name}: stakes come home`);
  }
});
