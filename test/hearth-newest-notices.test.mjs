// hearth-newest-notices.test.mjs — postmark-town/postmark#5846: a Hearth's bulletin part lists the front page's newest three, never a second rule.
//
//   node --test test/hearth-newest-notices.test.mjs
//
// The page's own expression is taken from its source and run, so this can't pass on a copy that drifted.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { latestPostings, postingWhen } from "../src/lib/bulletin-cards.mjs";
import { fmtDate, postingTitle } from "../src/lib/pm.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HEARTH = readFileSync(join(ROOT, "src/components/hearth/Hearth.astro"), "utf8");
const SLOT = readFileSync(join(ROOT, "src/components/hearth/HearthSlot.astro"), "utf8");

const post = (slug, data, body = "") => ({ slug, data, body, path: `TOWN_BULLETIN/${slug}.md` });
const BULLETIN = [
  post("an-old-open-one", { status: "open", posted: "2031-01-02", title: "An old open one" }),
  post("a-live-one", { status: "live", posted: "2031-05-06" }, "# A live one, named by its heading\n\nWords."),
  post("a-past-one", { status: "past", posted: "2031-05-05", title: "Over" }),
  post("an-open-one", { status: "open", posted: "2031-05-04" }, "# An open one with no title field\n\nWords."),
];

function hearthBulletin(bulletinAll) {
  const m = /const bulletin = ([\s\S]*?);\n/.exec(HEARTH);
  assert.ok(m, "the page builds its bulletin list");
  const js = m[1].replace(/ as any\[\]/g, "").replace(/: any\b/g, "");
  return new Function("bulletinAll", "latestPostings", "postingWhen", "postingTitle", "fmtDate", `return ${js};`)(bulletinAll, latestPostings, postingWhen, postingTitle, fmtDate);
}

test("the newest three, whatever word says they are current, and never a finished one", () => {
  assert.deepEqual(hearthBulletin(BULLETIN).map((b) => b.slug), ["a-live-one", "an-open-one", "an-old-open-one"]);
});

test("a notice with no title field is named by its heading, and each carries its date", () => {
  const [live] = hearthBulletin(BULLETIN);
  assert.equal(live.title, "A live one, named by its heading");
  assert.equal(live.when, fmtDate("2031-05-06"));
  assert.match(SLOT, /\{b\.when && <span class="hx-when">/, "the slot draws that date");
});
