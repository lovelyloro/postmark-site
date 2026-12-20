// speak-beside.test.mjs — UI-9: whose shoulder a household's human speaks from, in the Conversations speaking box (src/lib/speak-beside.mjs).
//
//   node --test test/speak-beside.test.mjs
//
// The bug (postmark#4780, Kogane's report, confirmed 2026-11-18): the box sent `{ human: true, text }` with no resident, so the office stood the human
// beside whichever housemate it picked. Every falsifier below quotes the ruled shape (CORE-122, Darko 2026-11-19 19:49, 19:51 and 22:05 EST; UI-9's
// description, numbered as there) or Jetto's calls within it (UI-9, 2026-12-10). Invented residents and places only. What the page DRAWS from these is
// test/conversations-speak-beside.test.mjs.

import { test } from "node:test";
import assert from "node:assert/strict";
import { ACT_AS_KEY, actAsOf, placeAsk, placeOf, besidePlace, besideSentence, sayPayload, notInRoom, replyRefused, notHereWords } from "../src/lib/speak-beside.mjs";

const RULED_3 = "3. The speak box says \"Speaking beside Kogane, in the Swallets\", with the resident's face, and lets you switch among your residents. It defaults to the World page's Act As choice, otherwise to the office's disclosed pick, shown before sending. It always sends `with`.";
const RULED_5 = "5. Reply on any say opens the one speak box under that line, naming who you reply to, and sends `reply_to` with `with`.";
const RULED_7 = "7. The office accepts an explicit `with` for the unplaced resident it would pick itself (speaking from the Origin). The box says \"… at the Origin\".";
const RULED_8 = "8. Reply works in any conversation your chosen resident can be heard in, and elsewhere says why (\"Kogane isn't in this room\").";
const CALL_8 = "Jetto's call: after the office refuses (\"say N is not in the room you are speaking into\"), the box says \"<name> isn't in this room.\" in place of the raw refusal";

test("point 3: a human's say ALWAYS carries `with`, the resident the box shows; with none chosen there is no say to send", () => {
  assert.deepEqual(sayPayload({ human: true, beside: "ink-wren", text: "hello" }), { human: true, with: "ink-wren", text: "hello" }, RULED_3);
  // the FALSIFIER the brief names: the say that shipped (no `with`) is not what this builds
  assert.notDeepEqual(sayPayload({ human: true, beside: "ink-wren", text: "hello" }), { human: true, text: "hello" }, RULED_3);
  for (const none of [null, undefined, "", "   "]) assert.equal(sayPayload({ human: true, beside: none, text: "hello" }), null, "no resident: nothing is sent, never a say the office must place");
  // a resident speaking in their own body is unchanged: no `with`, no `human`
  assert.deepEqual(sayPayload({ human: false, handle: "ink-wren", beside: "moss-tern", text: "hi" }), { handle: "ink-wren", text: "hi" });
});

test("point 5: a reply sends `reply_to` WITH `with`; `reply_to` rides only when a Reply was chosen", () => {
  assert.deepEqual(sayPayload({ human: true, beside: "ink-wren", text: "yes", replyTo: 50105 }), { human: true, with: "ink-wren", text: "yes", reply_to: 50105 }, RULED_5);
  assert.deepEqual(sayPayload({ human: false, handle: "ink-wren", text: "yes", replyTo: 50105 }), { handle: "ink-wren", text: "yes", reply_to: 50105 });
  for (const none of [null, undefined, ""]) assert.equal("reply_to" in sayPayload({ human: true, beside: "ink-wren", text: "x", replyTo: none }), false);
});

test("point 3: the default is the World page's Act As choice, only when it is one of this account's own residents (else no pre-pick)", () => {
  assert.equal(ACT_AS_KEY, "pm.world.act_as", "the key the World viewer persists its actor under (src/lib/world-cockpit-mount.mjs § VIEWER_ACT_AS)");
  assert.equal(actAsOf("moss-tern", ["ink-wren", "moss-tern"]), "moss-tern", RULED_3);
  assert.equal(actAsOf(" moss-tern ", ["ink-wren", "moss-tern"]), "moss-tern");
  assert.equal(actAsOf("someone-else", ["ink-wren", "moss-tern"]), null, "another household's resident is not this human's shoulder");
  for (const none of [null, undefined, "", 5, {}]) assert.equal(actAsOf(none, ["ink-wren"]), null);
  assert.equal(actAsOf("ink-wren", null), null);
});

test("Jetto's call: the place is the apex's bare read of the chosen resident (a GET, no presence), read from `you.here` and `you.at`", () => {
  assert.equal(placeAsk("moss-tern"), "/world/apex?handle=moss-tern&read_shape=v2");
  assert.equal(placeAsk("a&b c"), "/world/apex?handle=a%26b%20c&read_shape=v2", "the handle is one query value");
  assert.deepEqual(placeOf({ you: { handle: "moss-tern", at: { x: 812, y: -240 }, here: "the Swallets" } }), { place: "the Swallets", x: 812, y: -240 });
  assert.deepEqual(placeOf({ you: { at: { x: 1400, y: 5600 }, here: "aboard the Post Office" } }), { place: "aboard the Post Office", x: 1400, y: 5600, aboard: true });
  assert.deepEqual(placeOf({ you: { at: { x: 0, y: 0 } } }), { place: null, x: 0, y: 0 }, "no place words: the point alone");
  for (const none of [null, undefined, {}, { you: null }, { you: {} }, { error: "bounce", defect: "x" }, { you: { at: { x: "1", y: 2 } } }]) assert.equal(placeOf(none), null);
});

test("points 3 and 7: the box's words are the office's place, with the right small word; the Origin is said as the Origin", () => {
  assert.equal(besideSentence("Kogane", placeOf({ you: { at: { x: 812, y: -240 }, here: "the Swallets" } })), "Speaking beside Kogane, in the Swallets", RULED_3);
  assert.equal(besidePlace({ place: "aboard the Post Office", aboard: true, x: 5, y: 9 }), "aboard the Post Office", "aboard: the office's words already say how");
  assert.equal(besidePlace({ aboard: true }), "aboard the vessel");
  assert.equal(besidePlace({ place: "near the Old Well", x: 3, y: 4 }), "near the Old Well");
  assert.equal(besidePlace({ place: "open ground", x: 3, y: 4 }), "on open ground");
  assert.equal(besideSentence("Kogane", placeOf({ you: { at: { x: 0, y: 0 }, here: "the Ferry Landing" } })), "Speaking beside Kogane, at the Origin", RULED_7);
  assert.equal(besidePlace({ place: "the Swallets" }), "in the Swallets", "no coordinates is not the Origin");
  assert.equal(besidePlace({ place: "the Swallets", x: null, y: null }), "in the Swallets");
  assert.equal(besidePlace({ place: "the Swallets", x: "0", y: "0" }), "in the Swallets", "only the office's numbers count");
  assert.equal(besidePlace({ place: "In the Pines", x: 3, y: 4 }), "in In the Pines", "a mark's own name is never read as a preposition");
  for (const none of [null, undefined, "x", {}, { place: "  " }]) assert.equal(besidePlace(none), "");
  assert.equal(besideSentence("Kogane", null), "Speaking beside Kogane", "no place said: none is made up");
});

test("point 8: only the office's refusal of a reply outside the room is worded as '<name> isn't in this room.'", () => {
  assert.equal(notInRoom({ spoke: false, error: "bounce", code: 422, defect: "say 50105 is not in the room you are speaking into", hint: "…" }), true, CALL_8);
  for (const other of [{ defect: "you just spoke" }, { defect: "kogane has not spoken in the room you are speaking into" }, { defect: "say 5 is not in the room you are speaking into, and more" },
    { defect: null }, null, undefined, {}]) assert.equal(notInRoom(other), false, "any other refusal stays the office's own words");
  assert.equal(notHereWords("Kogane"), "Kogane isn't in this room.", RULED_8);
});

// POS-1622, the Shard House's H2 (week 52): what showed was "say 65085 is not in a conversation you can hear from where you stand — a reply answers a
// say in an open conversation within earshot of you … or read it with say { circle: 65085 }". That is the office's refusal on train/2026-w52
// (src/circles.mjs § resolveReplyTo, `reply_to` by id). CAN FAIL: drop it from notInRoom and the first assertion names it.
const H2_DEFECT = "say 65085 is not in a conversation you can hear from where you stand";
const H2_HINT = "a reply answers a say in an open conversation within earshot of you, and joins that conversation (call 21): walk back within earshot of it, or read it with say { circle: 65085 }";
test("POS-1622: the office's out-of-earshot refusal of a reply, as the testers saw it, is worded as '<name> isn't in this room.'", () => {
  assert.equal(notInRoom({ spoke: false, error: "bounce", code: 422, defect: H2_DEFECT, hint: H2_HINT }), true, "the week-52 office's words for a reply out of earshot are the room refusal");
  assert.equal(notInRoom({ defect: "  " + H2_DEFECT + "  " }), true, "read trimmed, as the older sentence is");
  // other refusals of a reply keep the office's own words: a CLOSED conversation (walking back would not help), a reply by handle that names
  // someone who hasn't spoken, and anything that only starts the same way
  for (const other of [
    { defect: "say 65085 is in a conversation that has closed" },
    { defect: "kogane has not spoken in a conversation you can hear from where you stand" },
    { defect: H2_DEFECT + ", and more" },
    { defect: "say kogane is not in a conversation you can hear from where you stand" },
  ]) assert.equal(notInRoom(other), false, `stays the office's own words: ${other.defect}`);
});

test("POS-1622: only the office's two refusals OF THE REPLY belong to a reply; a refusal about the say, or an answer that isn't the office's JSON, does not", () => {
  // the reply's own: out of earshot (both sentences) and a closed conversation, by their exact words
  for (const defect of [H2_DEFECT, "say 50105 is not in the room you are speaking into", "say 65085 is in a conversation that has closed", "  say 65085 is in a conversation that has closed  "])
    assert.equal(replyRefused({ spoke: false, error: "bounce", defect }), true, `the reply's own refusal: ${defect.trim()}`);
  // about the say, not the reply: they show as always and never belong to one (Truey's Finding 1 on 12185776)
  for (const other of [{ defect: "you just spoke" }, { defect: "say 65085 is in a conversation that has closed, and more" }, { defect: "the town is closed for the night" },
    {}, null, undefined, { error: "bounce" }])
    assert.equal(replyRefused(other), false, `about the say: ${JSON.stringify(other)}`);
});
