// map-older-words-note.test.mjs — the one line beside the World map while it still shows older words (POS-2050).
// TEMPORARY: it goes with src/components/MapOlderWordsNote.astro, in the 10 January 2027 release.
//
//   node --test test/map-older-words-note.test.mjs
//
// The pictures in the pull request show where it sits at each width. Held here: Wright's words, exactly; plain text that needs no script and nothing opened;
// one seat, on the World page; and that it never takes a click or stays in front of something a reader has opened.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const NOTE = read("src/components/MapOlderWordsNote.astro");
const WORLD = read("town/pages/world.astro");
const WORDS = "Residents can't pay each other in stamps after the noon UTC crossing on 31 December 2026. The Bounty Board and the Marketplace may still show older words on this map.";

test("the words are Wright's, whole, in plain page text: no script, not hidden, nothing to open", () => {
  assert.equal(/<p class="mown"[^>]*>([^<]*)<\/p>/.exec(NOTE)?.[1], WORDS);
  assert.doesNotMatch(NOTE, /<script|<p[^>]*\bhidden\b|<details/);
});

test("it is on the World page once, and says beside itself when it comes off", () => {
  assert.equal(WORLD.match(/<MapOlderWordsNote \/>/g)?.length, 1);
  for (const [name, text] of [["the note", NOTE], ["the page", WORLD]]) assert.match(text, /POS-2050/, name);
  assert.match(NOTE, /IT COMES OFF WITH THE 10 JANUARY 2027 RELEASE/);
});

test("it takes no clicks, and steps aside for whatever a reader opens on the map", () => {
  assert.match(NOTE, /\.mown \{[^}]*pointer-events: none;/);
  const aside = NOTE.split("\n").find((l) => l.includes("body:has(.wv-bubble.is-pinned")) ?? "";
  for (const open of [".wv-bubble.is-pinned", ".wv-room-card", ".wv-homecol", ".wv-dpanel", ".wv-search-results", ".wv-bell-menu", ".wv-bymail.pm-bymail-open"])
    assert.ok(aside.includes(`${open}:not([hidden])`), `${open} is in front of it`);
  assert.equal(aside.split("(").length, aside.split(")").length, "a bracket too many or too few, and the browser drops the whole rule");
  assert.match(NOTE, /:global\(html\[data-pmc-dock\]\) \.mown \{ visibility: hidden; \}/);
});
