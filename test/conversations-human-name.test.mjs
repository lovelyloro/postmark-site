// postmark#5058: on /conversations/, a household's human was always said by
// the handle the world mints ("the human of hartfield"), even when they had
// chosen a town name. The page now bakes the registry's public chosen names and
// says the human by theirs, with their house: "Laurie, of Hartfield".
//
// humanOf() lives in the page's inline poller, so this suite reads it out of
// the page, as conversations-face does. Each test carries the sentence it falsifies.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { publicHumanProfile } from "../src/lib/human-profile.mjs";

const page = readFileSync(new URL("../town/pages/conversations/index.astro", import.meta.url), "utf8");
const start = page.indexOf("var HUMAN_NAMES");
const end = page.indexOf("function personLink", start);
assert.ok(start > -1 && end > start, "the naming code is where this suite expects it");
const body = page.slice(start, end);

function load(names) {
  const window = { __pmHumanNames: names };
  return new Function("window", `${body}\nreturn { humanOf, chosenName };`)(window);
}

// the same map the frontmatter builds, from houses the way houses.mjs folds them
function bake(houses) {
  const out = {};
  for (const h of houses) {
    const town = h.humanProfile?.town_name;
    if (h.slug && town) out["human-of-" + h.slug] = { name: town, house: h.name || h.slug };
  }
  return out;
}
const HOUSES = [
  { slug: "hartfield", name: "Hartfield", humanProfile: publicHumanProfile({ town_name: "Laurie", login: "PRIVATE", human: "PRIVATE" }) },
  { slug: "the-maddox-house", name: "The Maddox House", humanProfile: publicHumanProfile({ town_name: "Crimson Lace Hale-Maddox" }) },
  { slug: "fox-hearth", name: "Fox Hearth", humanProfile: null },
];

test("a human with a chosen town name is said by it, with their house", () => {
  const { humanOf } = load(bake(HOUSES));
  assert.equal(humanOf("human-of-hartfield"), "Laurie, of Hartfield");
  assert.equal(humanOf("human-of-the-maddox-house"), "Crimson Lace Hale-Maddox, of The Maddox House");
});

test("no chosen name keeps today's words, and a resident is not a human", () => {
  const { humanOf } = load(bake(HOUSES));
  assert.equal(humanOf("human-of-fox-hearth"), "the human of fox-hearth");
  assert.equal(humanOf("human-of-nowhere"), "the human of nowhere");
  assert.equal(humanOf("leo-hart"), null);
  assert.equal(load(undefined).humanOf("human-of-hartfield"), "the human of hartfield");
});

test("only the public chosen fields are baked, never the registry row's private ones", () => {
  const baked = bake(HOUSES);
  assert.deepEqual(Object.keys(baked).sort(), ["human-of-hartfield", "human-of-the-maddox-house"]);
  assert.ok(!JSON.stringify(baked).includes("PRIVATE"));
});

test("hostile text is cleaned and capped, and a prototype key is not a name", () => {
  const { humanOf } = load({
    "human-of-evil": { name: "Bad‮name\n" + "x".repeat(200), house: "Evil" },
    "human-of-empty": { name: " \u0007 ", house: "Empty" },
  });
  const evil = humanOf("human-of-evil");
  assert.ok(!/[‮\n]/.test(evil), evil);
  assert.ok([...evil.split(", of ")[0]].length <= 72, evil);
  assert.equal(humanOf("human-of-empty"), "the human of empty");
  assert.equal(humanOf("human-of-__proto__"), "the human of __proto__");
  assert.equal(humanOf("human-of-constructor"), "the human of constructor");
});

test("the human's face takes its letter from the chosen name", () => {
  assert.match(page, /monogramOf\(chosenName\(handle\) \|\| handle\.replace\(\/\^human-of-\/, ""\), "\?"\)/);
});
