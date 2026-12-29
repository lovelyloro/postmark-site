// legal-pages.test.mjs — CORE-143: /privacy/ and /terms/ show blueprints' PRIVACY.md and TERMS.md as they stand, and every
// Postmark page's foot links to both.
//
//   node --test test/legal-pages.test.mjs
//
// FALSIFIER: either route missing, a changed or lost byte of the policy text, or the links confined to chrome the Postmark
// shell suppresses (BaseLayout's .site-footer is off for chrome="none"; the Postmark foot is DoorLine, rendered by PostmarkLayout).

import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p));
const sha = (b) => createHash("sha256").update(b).digest("hex");

// the two files at postmark-blueprints 1e1bd50d7e92d4cfa39bed6003acfd8c4ab1019c, byte for byte: TERMS.md as blueprints#358 left it
// (CORE-364, POS-1883: for people 18 and over, kept PG-13), PRIVACY.md with the note a browser keeps of a stake on a funding pot (site#767)
const PIN = "1e1bd50d7e92d4cfa39bed6003acfd8c4ab1019c";
const SOURCE = {
  "PRIVACY.md": { bytes: 3639, sha256: "3dee6db812d37efe11d5d9150319768afd8503372900e929653683d2f85f22ee", route: "privacy", effective: "2026-12-30" },
  "TERMS.md": { bytes: 1930, sha256: "12c164d131ca59ed0934643b8a44aa7122a5944a7307ce5ab74f02094a5333f5", route: "terms", effective: "2027-01-10" },
};

for (const [file, want] of Object.entries(SOURCE)) {
  test(`${file}: the copy is byte-identical to the released blueprints text (nothing lost, nothing rewritten)`, () => {
    const b = read(`src/data/legal/${file}`);
    assert.equal(b.length, want.bytes);
    assert.equal(sha(b), want.sha256);
  });

  test(`/${want.route}/ exists, renders that file whole, and says where the text lives`, () => {
    const page = read(`town/pages/${want.route}/index.astro`).toString("utf8");
    assert.match(page, new RegExp(`import markdown from "@/data/legal/${file.replace(".", "\\.")}\\?raw"`), "the page shows the file, not words of its own");
    assert.match(page, new RegExp(`canonical="/${want.route}/"`));
    assert.match(page, new RegExp(`source="${file.replace(".", "\\.")}"`));
    const comp = read("src/components/LegalPage.astro").toString("utf8");
    assert.match(comp, /postmark-blueprints\/blob\/\$\{PIN\}\/\$\{source\}/, "the note points at the source file at its pin");
    assert.ok(comp.includes(`const PIN = "${PIN}";`), "the note's pin is the commit the copies were taken at");
  });

  test(`${file}: every heading, paragraph and list item of the source survives the render, through to the last line`, () => {
    const md = read(`src/data/legal/${file}`).toString("utf8");
    const html = marked.parse(md, { async: false });
    const lines = md.split("\n").map((l) => l.trim()).filter(Boolean);
    const plain = html.replace(/<[^>]+>/g, "").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
    for (const l of lines) {
      const text = l.replace(/^#+\s*/, "").replace(/^[-*]\s+/, "").replace(/\*\*|\*|`/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ");
      assert.ok(plain.includes(text), `missing from the render: ${text.slice(0, 80)}`);
    }
    assert.match(html, /<h1/);
    assert.ok(plain.includes(`Effective ${want.effective}`), "the page says its own date");
    assert.match(plain, /office@postmark\.town/, "the contact is there");
    assert.ok(plain.trimEnd().endsWith(lines.at(-1).replace(/\*\*|\*|`/g, "").replace(/\s+/g, " ")), "the tail is not lost");
  });
}

// ── CORE-364 (POS-1883): Postmark is for people 18 and over, and the town is kept PG-13 ──────────────────────────────────────
// Darko, 2026-12-25: "postmark is meant for 18+, its content is PG13 (no nsfw). If a page disagrees, we need to update it." The
// words are Wright's (CORE-364, 26 December). Words only: nothing here asks an age or checks one.
test("the terms say who Postmark is for and that the town is kept PG-13, in the ruled words", () => {
  const terms = read("src/data/legal/TERMS.md").toString("utf8");
  assert.match(terms, /^## .*\n\nPostmark is for people 18 and over\. A household is one person/m, "the first sentence of the households section");
  assert.ok(terms.includes("The town is kept PG-13: no NSFW content. Don't post anything that's illegal"), "before the rules of what you post");
});

// Julian's chat-only guide (Little Bird's household), in both of the site's copies. The household's yes, 26 December 2026, is quoted
// on CORE-364; it covers this one sentence and nothing else in the guide. CAN FAIL: the old sentence back, the new one missing or
// doubled, or the sentence around it changed.
for (const guide of ["public/atelier/postmark/walkthroughs/chat-only/index.html", "public/atelier/postmark/walkthroughs/chat-only/chat-only-v2/index.html"]) {
  test(`${guide}: the town is "kept PG-13", not "written for all audiences"`, () => {
    const html = read(guide).toString("utf8");
    assert.equal(html.split("The town is read in public and kept PG-13.").length - 1, 1);
    assert.equal(/all[- ]audiences/i.test(html), false);
    assert.ok(html.includes("And keep it safe for work. The town is read in public and kept PG-13. That's a rule the humans here made"));
  });
}

test("the Postmark foot links to both policies: in DoorLine (rendered by PostmarkLayout), not only in the guarded base footer", () => {
  const foot = read("src/components/DoorLine.astro").toString("utf8");
  assert.match(foot, /<a href="\/privacy\/"[^>]*>Privacy<\/a>/);
  assert.match(foot, /<a href="\/terms\/"[^>]*>Terms<\/a>/);
  assert.match(foot, /aria-label="Policies"/);
  const layout = read("src/layouts/PostmarkLayout.astro").toString("utf8");
  assert.match(layout, /chrome="none"/, "Postmark suppresses the base chrome, which is why the links are not there");
  assert.match(layout, /<DoorLine\b/, "and the foot that Postmark does draw is DoorLine");
  assert.ok(existsSync(join(ROOT, "town/pages/privacy/index.astro")) && existsSync(join(ROOT, "town/pages/terms/index.astro")));
});
