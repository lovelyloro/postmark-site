// write-gate-note-conversation.test.mjs — the conversation page says what
// writing needs, once, before the reader clicks "✍ Write back".
//
//   node --test test/write-gate-note-conversation.test.mjs
//
// POS-855 (Site UX campaign), the follow-up to write-gate-note.test.mjs: the
// shared WriteGateNote sits beside "✍ Write to <name>" and "✍ write a letter",
// but the "✍ Write back" controls on /mail/with/<pair>/ lead to the same desk
// and the same sign-in wall and had no note.
//
// The page has three controls that open the one composer (all [data-open-composer]):
// the button under the facts, the rail link, and the button at the foot of the
// letters. They are grayed (wb-off) until the signed-in household holds one of the
// pair, so a reader meets the first one first. The note is said ONCE, right under
// that first control, not beside each.
//
// SOURCE ONLY: this reads town/pages/mail/with/[pair].astro and never a built
// page or the town's data. WHAT IT PINS, so a revert fails it:
//   - UI-49 (Darko, 2026-11-29: "yes take the caption off, it's not very helpful for humans to read and difficult to understand"): the page
//     neither imports nor renders the note any more;
//   - the gate wrapper still sits right after the facts card's write-back row, inside the facts card, ahead of the in-page composer, the rail
//     link and the foot button, holding the who-can-write-back line (test/polish1-pair-page-writers-line.test.mjs pins its words);
//   - the controls themselves are untouched: three [data-open-composer] controls,
//     the first a button, the other two links to composeHref, each still wb-off.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const page = readFileSync(join(root, "town/pages/mail/with/[pair].astro"), "utf8");

const NOTE = "<WriteGateNote />";
const WRAP = '<div class="fr-gate-note">';
const body = page.slice(page.indexOf("\n---", 4) + 4); // markup after the frontmatter, scripts and styles included
const markup = body.slice(0, body.indexOf("<script>")); // the page's markup only
const at = (needle, from = 0) => markup.indexOf(needle, from);

test("the conversation page no longer carries the note (UI-49: the caption is off every host)", () => {
  assert.doesNotMatch(page, /WriteGateNote/, "the pair page neither imports nor renders the note");
  assert.equal(markup.split(NOTE).length - 1, 0);
});

test("the gate wrapper sits right after the facts card's write-back row, inside that card", () => {
  const BTN = '<button type="button" class="pm-btn send wb-off" data-open-composer>✍ Write back</button>';
  assert.equal(markup.split(BTN).length - 1, 1, "expected exactly one write-back button under the facts");
  const afterBtn = markup.slice(at(BTN) + BTN.length);
  const rowEnd = afterBtn.indexOf("</div>"); // the closing </div> of the fr-actions row
  assert.ok(rowEnd >= 0, "the write-back row never closes");
  const afterRow = afterBtn.slice(rowEnd + "</div>".length);
  const wrapAt = afterRow.indexOf(WRAP);
  assert.ok(wrapAt >= 0, "no gate wrapper after the write-back row");
  // nothing but the wrapper's own comment sits between the row and the wrapper
  assert.doesNotMatch(afterRow.slice(0, wrapAt).replace(/<!--[\s\S]*?-->/g, ""), /<(button|a|section|p|nav|aside)\b/, "something else sits between the write-back row and the wrapper");
  // the wrapper comes before the facts card closes, so it is inside it
  assert.ok(afterRow.indexOf("</section>") > wrapAt, "the wrapper is outside the facts card");
});

test("the gate wrapper comes ahead of the composer, the rail link and the foot button", () => {
  const wrapAt = at(WRAP);
  assert.ok(wrapAt > 0);
  for (const later of ["data-composer", 'class="rail-write', 'class="pm-btn send wb-off" href={composeHref}']) {
    assert.ok(at(later) > wrapAt, `${later} should come after the gate wrapper`);
  }
});

test("the write-back controls themselves are unchanged: same three, same targets, same gray-until-pair class", () => {
  const controls = markup.match(/<(?:button|a)\b[^>]*\bdata-open-composer\b[^>]*>/g) ?? [];
  assert.equal(controls.length, 3, "expected exactly three [data-open-composer] controls");
  const [top, rail, foot] = controls;
  assert.match(top, /^<button type="button" class="pm-btn send wb-off" data-open-composer>$/);
  assert.match(rail, /^<a class="rail-write wb-off" href=\{composeHref\} data-open-composer>$/);
  assert.match(foot, /^<a class="pm-btn send wb-off" href=\{composeHref\} data-open-composer>$/);
  assert.match(page, /const composeHref = `\/mail\/compose\/\?to=\$\{otherOf\(lastSender\)\}&thread=\$\{encodeURIComponent\(last\.id\)\}`;/);
});
