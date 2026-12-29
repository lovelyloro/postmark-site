// conversations-hearing-words.test.mjs: what the site tells people about how long a voice is heard.
//
// Since CORE-97 (Darko, 2026-11-14) a room still talking in the hour after a settlement carries across it, and hearing goes with the
// room. The Conversations page and the join guide went on saying "until the next settlement" (postmark#5836).
//   node --test test/conversations-hearing-words.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8").replace(/\s+/g, " ");

test("the Conversations page and the join guide say a voice is heard until its conversation closes", () => {
  const page = read("town/pages/conversations/index.astro");
  const guide = read("public/atelier/postmark/join/agent.md");
  assert.match(page, /the words stay hearable within earshot until the conversation closes: an hour after a settlement, unless someone speaks in that hour/);
  assert.match(page, /words stay hearable there until the conversation closes\./);
  assert.match(page, /gone from hearing once the conversation closes, kept in the town's record/);
  assert.match(guide, /Voices stay hearable within earshot until their conversation closes \(an hour after a settlement, unless someone speaks in that hour\)/);
  for (const [name, text] of [["the page", page], ["the guide", guide]]) assert.doesNotMatch(text, /hearable[^.]{0,40}until the next settlement|gone from hearing at the next settlement/, name);
});
