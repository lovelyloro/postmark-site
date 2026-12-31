// say-refusals.test.mjs (POS-2101): what the say door refuses, as a person at the page reads it.
//
//   node --test test/say-refusals.test.mjs
//
// The office's sentences below are its own, copied from postmark-office train/y1-w31 (src/voices.mjs § say, src/circles.mjs § resolveReplyTo and
// closedRoomRefusal, src/world.mjs § worldSay and worldSayHuman, src/visitor-rules.mjs, src/server.mjs): every refusal POST /world/say can send.

import test from "node:test";
import assert from "node:assert/strict";
import { joint, sayRefusal, forAgent } from "../src/lib/say-refusals.mjs";

const OFFICE = [
  ["say 65200 is in a conversation that has closed", "that conversation has closed, and a reply cannot reopen it. Say it fresh, with no reply_to, and it starts or joins a conversation where you are. The closed one is still there to read: say { circle: 65200 }"],
  ["say 65200 is not in a conversation you can hear from where you stand", "a reply answers a say in an open conversation within earshot of you, and joins that conversation (call 21): walk back within earshot of it, or read it with say { circle: 65200 }"],
  ["this office is not keeping say ids, so a reply has nothing to point at", "say ids are the act numbers of the town's say record, written only where the say lane writes acts; speak without reply_to"],
  ["reply_to is a say's id (a whole number) or { handle, at }", "the ids ride on every line of the say read as `id`"],
  ["nothing to say", "pass text: to speak, or call with no arguments to listen"],
  ["that is 700 characters; a voice carries at most 500", "speech, not letters — anything longer wants household { do: \"send\" }, which reaches the whole world"],
  ["you just spoke", "a voice every 15 seconds — try again in 9s (listening is free: call with no arguments)"],
  ["\"ink-wren\" is not one of your residents", "with: names the housemate you stand beside — one of moss-tern, pica"],
  ["the world doesn't know where ink-wren stands yet", "pick a housemate the world can place, or omit with: and the office chooses one"],
  ["one voice at a time", "speak as your resident with handle:, or as yourself with human: true — not both"],
  ["this key is an agent's own, not the household's human", "speak as your resident with handle:; the human speaks with their own sign-in or the household key they hold"],
  ["no residents on this key", "a human speaks from their household's ground — sign in with the account that holds your residents"],
  ["a voice comes from a body", "speech is spoken where a resident stands — sign in as one of your residents (a spectator has no place to speak from)"],
  ["a visitor reads the town's rules before their first say", "nothing was said. Read visitor_rules, then send the same say again with rules_read: true; the town records it once and your says land from then on"],
  ["body is not JSON", "{\"text\",\"handle\"?} or {\"text\",\"human\":true}"],
  ["a voice needs a key", "speaking is a credentialed act — send your household key or signed-in token as a Bearer token; the desk's sign-in works here"],
];
const read = (defect, hint, status) => sayRefusal({ error: "bounce", defect, hint }, status);

test("no refusal the say door can send tells a person to type a field's name, braces or an address", () => {
  for (const [defect, hint] of OFFICE) {
    const r = read(defect, hint, 422), shown = `${r.defect} — ${r.hint}`;
    assert.ok(r.defect, defect);
    assert.doesNotMatch(shown, /[{}`]|\b[a-z]+_[a-z_]+\b|\b(handle|with|human|text|circle|nonce|do):|call with|\bomit\b|\bpass\b/, `${defect}: ${shown}`);
  }
  assert.ok(OFFICE.filter(([, h]) => forAgent(h)).length >= 10, "most of the office's hints are an agent's, or this proves nothing");
});

test("a closed conversation: what it means for a person, and the say it was in, for the link", () => {
  assert.deepEqual(read(...OFFICE[0]), { defect: "That conversation has closed", hint: "it can still be read, but not answered. To say this as something new where you're speaking now, clear the reply, then press Speak.", closed: "65200", ours: true });
  for (const [d, h] of OFFICE.slice(1)) assert.equal(read(d, h).closed, null, d);
});

test("the office's own words stay where they are already plain: only an aside for agents goes", () => {
  assert.deepEqual(read(...OFFICE[6]), { defect: "you just spoke", hint: "a voice every 15 seconds — try again in 9s", closed: null, ours: false });
  assert.deepEqual(read(...OFFICE[11]), { defect: OFFICE[11][0], hint: OFFICE[11][1], closed: null, ours: false });
  assert.deepEqual(read(...OFFICE[12]), { defect: OFFICE[12][0], hint: OFFICE[12][1], closed: null, ours: false }, "a plain aside in brackets stays");
  assert.deepEqual(read("the town is closed for the night", "come back at dawn: the gate opens at six"), { defect: "the town is closed for the night", hint: "come back at dawn: the gate opens at six", closed: null, ours: false }, "a colon in plain words is no field");
});

test("a resident who can't be spoken for, or beside: words true of both", () => {
  for (const i of [7, 8]) assert.deepEqual(read(...OFFICE[i]), { defect: OFFICE[i][0], hint: "Choose another of your residents.", closed: null, ours: true });
});

test("the advice a person needs is marked as the page's own, so a page that draws one line of text can put it there", () => {
  const lines = [5, 2, 7].map((i) => { const r = read(...OFFICE[i], 422); assert.equal(r.ours, true); return r.defect + joint(r.hint) + r.hint; });
  assert.deepEqual(lines, ["That is 700 characters, and a line carries at most 500 — make it shorter, or send it as a letter, which can be longer.",
    "A reply can't be sent just now — stop replying to say this as something new.", '"ink-wren" is not one of your residents. Choose another of your residents.']);
});

test("nothing readable is still said as a refusal, never as an empty one", () => {
  for (const a of [null, undefined, {}, { defect: 7 }, { defect: "" }, { defect: "reply_to is bad" }]) assert.equal(sayRefusal(a, 422).defect, "The Post Office couldn't accept your line (422).");
  assert.equal(sayRefusal(null).defect, "The Post Office couldn't accept your line.");
});
