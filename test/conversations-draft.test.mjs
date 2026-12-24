// conversations-draft.test.mjs — the Conversations box's unsent words, kept under the signed-in login and gone once said (POS-1762, P2).
//
// WHY (CrimsonLace, week 53, on Android): a reply draft "disappeared after leaving Conversations and returning". THE RULING (Darko, 23 December,
// POS-1762/keep-the-draft-and-the-place, "yes to both"; Jetto): "the half-written reply is still there when you come back … Drafts are kept apart
// between households, as you proposed, and gone once sent."
//
// BEHAVIOUR of the pure module (src/lib/conversations-draft.mjs), on invented logins, words and lines. It imports nothing and touches no storage: the
// page reads and writes the browser's storage, which test/conversations-speak-beside.test.mjs drives in a real browser.
//
//   node --test test/conversations-draft.test.mjs

import test from "node:test";
import assert from "node:assert/strict";

import { DRAFT_KEY, DRAFT_MAX, draftKey, draftText, restoredDraft, keptIsSaid } from "../src/lib/conversations-draft.mjs";

const LINE = { id: 61004, handle: "moss-tern", said: "And it left again at noon." };

test("one entry per login, and none without a login to keep it under", () => {
  assert.equal(draftKey("tern-login"), DRAFT_KEY + ":tern-login");
  assert.notEqual(draftKey("tern-login"), draftKey("reed-login"), "each household's own");
  for (const none of [null, undefined, "", 7, {}]) assert.equal(draftKey(none), null, `no key for ${JSON.stringify(none)}: never one shared guest key`);
});

test("what is kept: the words as typed, the line they answer as the office served it, and the view it was chosen in; nothing else", () => {
  const kept = JSON.parse(draftText({ login: "tern-login", text: "  half a reply\n", reply: { ...LINE, line: { a: "DOM node" }, token: "x" }, view: "circle:61001" }));
  assert.deepEqual(kept, { login: "tern-login", text: "  half a reply\n", reply: LINE, view: "circle:61001" }, "only these, the words untrimmed");
  assert.deepEqual(JSON.parse(draftText({ login: "tern-login", text: "no reply" })), { login: "tern-login", text: "no reply" }, "no reply, no view");
  assert.equal(draftText({ login: "tern-login", text: "   \n " }), null, "words that are all space are none: the page removes the entry");
  assert.equal(draftText({ login: null, text: "words" }), null, "no login, nothing kept");
  assert.equal(JSON.parse(draftText({ login: "tern-login", text: "x".repeat(DRAFT_MAX + 40) })).text.length, DRAFT_MAX, "no more than the box holds");
  assert.equal(JSON.parse(draftText({ login: "tern-login", text: "w", reply: { id: "not an id", handle: "pica" } })).reply, undefined, "a reply without an office id is not kept");
});

test("only this login's entry comes back: another household's never does", () => {
  const tern = draftText({ login: "tern-login", text: "Tern Hollow's words" });
  assert.deepEqual(restoredDraft(tern, { login: "tern-login", view: "" }), { text: "Tern Hollow's words", reply: null, lost: null });
  assert.equal(restoredDraft(tern, { login: "reed-login", view: "" }), null, "Reed End never gets Tern Hollow's words");
  assert.equal(restoredDraft(tern, { login: null, view: "" }), null, "nor does no one");
  for (const junk of [null, "", "{", "[]", JSON.stringify({ text: "no login" }), JSON.stringify({ login: "tern-login", text: "   " }), JSON.stringify({ login: "tern-login" })]) {
    assert.equal(restoredDraft(junk, { login: "tern-login", view: "" }), null, `nothing back from ${JSON.stringify(junk)}`);
  }
});

test("a reply comes back only to the view it was chosen in; elsewhere the words come back alone, naming the reply they were for", () => {
  const kept = draftText({ login: "tern-login", text: "half a reply", reply: LINE, view: "" });
  assert.deepEqual(restoredDraft(kept, { login: "tern-login", view: "" }), { text: "half a reply", reply: LINE, lost: null }, "the same view: the reply too");
  assert.deepEqual(restoredDraft(kept, { login: "tern-login", view: "circle:61001" }), { text: "half a reply", reply: null, lost: { handle: "moss-tern", said: LINE.said } },
    "another view: never retargeted, never sent as a reply there");
});

test("a say's success removes only what it said, its words and its reply, under the login it was said under", () => {
  const kept = draftText({ login: "tern-login", text: "what was said" });
  assert.equal(keptIsSaid(kept, "tern-login", "what was said"), true);
  // the reply is part of the draft: another reply chosen since, even with the same words, is a newer draft (POS-1762's own-review FIX, item 2)
  const toA = draftText({ login: "tern-login", text: "what was said", reply: LINE, view: "" });
  const toB = draftText({ login: "tern-login", text: "what was said", reply: { id: 61002, handle: "pica", said: "It came in an hour ago." }, view: "" });
  assert.equal(keptIsSaid(toA, "tern-login", "what was said", 61004), true, "the same words to the same line: what was said");
  assert.equal(keptIsSaid(toA, "tern-login", "what was said", "61004"), true, "an id as served, number or digits");
  assert.equal(keptIsSaid(toB, "tern-login", "what was said", 61004), false, "THE SAME WORDS TO ANOTHER LINE, CHOSEN SINCE, STAY");
  assert.equal(keptIsSaid(toA, "tern-login", "what was said"), false, "a reply chosen since a plain say stays");
  assert.equal(keptIsSaid(kept, "tern-login", "what was said", 61004), false, "words whose reply was let go since stay");
  assert.equal(keptIsSaid(draftText({ login: "tern-login", text: "what was said, and more typed since" }), "tern-login", "what was said"), false, "words typed since stay");
  assert.equal(keptIsSaid(kept, "reed-login", "what was said"), false, "another household's entry stays");
  assert.equal(keptIsSaid(null, "tern-login", "what was said"), false, "nothing kept, nothing to remove");
  assert.equal(keptIsSaid("{", "tern-login", "what was said"), false);
});
