// say-once.test.mjs — a say whose answer got lost is never called unsaid, and the same say sent again carries the same key.
//
//   node --test test/say-once.test.mjs            (pure; the box itself is conversations-speak-beside.test.mjs, the encounter panel's line
//                                                 world-cockpit-speech-browser.test.mjs)

import test from "node:test";
import assert from "node:assert/strict";
import { SAY_WORDS, newSayKey, saidBefore, sayKeeper, sayOutcome, sayReply } from "../src/lib/say-once.mjs";

const SAY = { human: true, with: "moss-tern", text: "light them", reply_to: 61004 };
const counter = () => { let n = 0; return () => `k${++n}`; };

test("only the office's own readable refusal is a refusal; every answer that may have come after the voice landed is unsure", () => {
  for (const [r, want, why] of [
    [{ unreachable: true }, "unsure", "no answer came"],
    [null, "unsure", "nothing at all"],
    [{ ok: false, status: 502, body: null }, "unsure", "a gateway's page"],
    [{ ok: false, status: 504, body: null }, "unsure", "a gateway that gave up"],
    [{ ok: true, status: 200, body: null }, "unsure", "a 200 that can't be read"],
    [{ ok: true, status: 200, body: "<html>" }, "unsure", "a 200 that isn't an object"],
    [{ ok: true, status: 200, body: [] }, "unsure", "nor a list"],
    [{ ok: true, status: 200, body: {} }, "unsure", "an object that says nothing about the say is no receipt"],
    [{ ok: true, status: 200, body: { did: "say", said: { id: 5 } } }, "unsure", "nor is one that never says it was spoken"],
    [{ ok: true, status: 200, body: { spoke: "yes" } }, "unsure", "nor a word that isn't the office's own yes"],
    ...[null, [], {}, "said"].map((result) => [{ ok: true, status: 200, body: { did: "say", result } }, "unsure", `the apex's wrapper round ${JSON.stringify(result)}`]),
    [{ ok: false, status: 429, body: { message: "slow down" } }, "unsure", "JSON that isn't the office's: a proxy's, whatever it means"],
    [{ ok: false, status: 422, body: { spoke: true } }, "unsure", "an answer at odds with itself"],
    [{ ok: true, status: 200, body: { did: "say", result: { error: "bounce", defect: "you just spoke" } } }, "refused", "a refusal inside the wrapper"],
    [{ ok: false, status: 403, body: null }, "unsure", "a proxy's page, whatever its status"],
    [{ ok: false, status: 500, body: { error: "bounce", code: 500, defect: "the world door tripped" } }, "unsure", "the office can trip after the voice is written"],
    [{ ok: false, status: 422, body: { error: "bounce", defect: "you just spoke" } }, "refused", "the office's own refusal"],
    [{ ok: true, status: 200, body: { spoke: false } }, "refused", "the office says nothing was spoken"],
    [{ ok: true, status: 200, body: { defect: "the turn is not yours" } }, "refused", "a refusal wearing an OK"],
    [{ ok: true, status: 200, body: { spoke: true } }, "said", "said"],
    [{ ok: true, status: 200, body: { did: "say", result: { spoke: true } } }, "said", "the apex's wrapper"],
    [{ ok: true, status: 200, body: { spoke: true, duplicate: true } }, "said", "a spent key's receipt: it landed the first time"],
  ]) assert.equal(sayOutcome(r), want, why);
});

test("the very same say keeps its key until it is known to have landed; any difference, or a landing, makes a new one", () => {
  const k = sayKeeper(counter());
  assert.deepEqual(k.keyed(SAY), { ...SAY, nonce: "k1" }, "the say as it was, with its key beside it");
  assert.equal(k.keyed({ ...SAY }).nonce, "k1", "sent again");
  assert.equal(k.keyed(SAY).nonce, "k1", "and again");
  for (const told of ["unsure", "refused"]) assert.equal(k.answered("k1", told), "unsure", "one of the three was lost, so the say is unsure whatever the others were told");
  assert.equal(k.answered("k1", "said"), "said");
  assert.equal(k.keyed(SAY).nonce, "k2", "the same words said again on purpose, after a landing, are a new say");
  let last = "k2";
  for (const change of [{ text: "light them all" }, { with: "ink-wren" }, { reply_to: 61002 }]) {
    const n = k.keyed({ ...SAY, ...change }).nonce;
    assert.notEqual(n, last, `${Object.keys(change)[0]} differs: another say`);
    last = n;
  }
  const { reply_to: _r, ...plain } = SAY;
  assert.notEqual(k.keyed(plain).nonce, last, "a say that answers nobody is not the reply");
  assert.equal("nonce" in SAY, false, "the payload handed in is not touched");
});

test("each say has its own key: one sent while another waits neither takes it nor clears it, and a landing settles that say alone", () => {
  const k = sayKeeper(counter()), A = SAY, B = { ...SAY, text: "and the other one" };
  const a = k.keyed(A).nonce, b = k.keyed(B).nonce;
  assert.notEqual(a, b);
  assert.equal(k.keyed(A).nonce, a, "A's answer lost while B was out: sent again, it is still A");
  k.answered(a, "unsure"); k.answered(a, "said");
  assert.equal(k.keyed(B).nonce, b, "A lands late: B's key is B's, still held");
  assert.notEqual(k.keyed(A).nonce, a, "and A said again on purpose is a new say");
  assert.equal(k.answered(undefined, "said"), "said"); k.answered("nobody's", "said");
  assert.equal(k.keyed(B).nonce, b, "a key nobody holds settles nothing");
});

test("two tries of one say out at once: what is known of it is the best that is known, in either order, and its key outlives a landing until both are answered", () => {
  const ends = ["said", "refused", "unsure"];
  for (const one of ends) for (const two of ends) {
    const k = sayKeeper(counter()), n = k.keyed(SAY).nonce;
    assert.equal(k.keyed(SAY).nonce, n);
    assert.equal(k.answered(n, one), one, `${one} first: all that is known yet`);
    // between the two answers the key still holds, a landing included: a third try would be the same say
    const known = one === "said" || two === "said" ? "said" : one === "unsure" || two === "unsure" ? "unsure" : "refused";
    assert.equal(k.answered(n, two), known, `${one}, then ${two}`);
    assert.equal(k.keyed(SAY).nonce === n, known !== "said", `${one}, then ${two}: the key is let go only by a landing`);
  }
  // a third try sent between a landing and the answer still out is that same say
  const k = sayKeeper(counter()), n = k.keyed(SAY).nonce; k.keyed(SAY); k.answered(n, "said");
  assert.equal(k.keyed(SAY).nonce, n); k.answered(n, "unsure"); assert.equal(k.answered(n, "unsure"), "said");
  assert.notEqual(k.keyed(SAY).nonce, n, "all answered: said again on purpose, it is new");
});

test("one try after another, every run of three ends: once an answer was lost, only a receipt settles the say; a refusal judges its own try", () => {
  const ends = ["said", "refused", "unsure"];
  for (const a of ends) for (const b of ends) for (const c of ends) {
    const k = sayKeeper(counter()); let lost = false, first = null;
    for (const end of [a, b, c]) {
      const n = k.keyed(SAY).nonce;
      if (first) assert.equal(n, first, `${a}, ${b}, ${c}: the same say, the same key, until it lands`);
      if (end === "unsure") lost = true;
      assert.equal(k.answered(n, end), end === "said" ? "said" : lost ? "unsure" : "refused", `${a}, ${b}, ${c}: at ${end}`);
      first = end === "said" ? null : n; if (end === "said") lost = false;
    }
  }
});

test("a line the box no longer holds is told by its words, and by the door's reason when it gave one", () => {
  assert.equal(SAY_WORDS.other(true, "A line.", "the ring is quiet"), "Your other line wasn't said: “A line.” (The door's answer: the ring is quiet)");
  assert.equal(SAY_WORDS.other(false, "A line.", null), "Your other line may not have been said: “A line.”");
});

test("the promise goes no further than the key does: the office's 30 minutes, this page, this very say", () => {
  for (const w of [SAY_WORDS.again, SAY_WORDS.againByEnter]) {
    assert.match(w, /without changing anything\./);
    assert.match(w, /Within half an hour of first sending them, and without leaving or reloading this page, they won't be said twice\.$/);
  }
});

test("the say verb's own answer, through either door", () => {
  assert.deepEqual(sayReply({ spoke: true }), { spoke: true });
  assert.deepEqual(sayReply({ did: "say", result: { spoke: true } }), { spoke: true });
  for (const b of [null, undefined, [], "x", { did: "say", result: null }, { did: "say", result: [] }]) assert.equal(sayReply(b), null);
});

test("a key is the office's kind of key: its own, under 200 bytes, with or without randomUUID", () => {
  for (const c of [globalThis.crypto, {}, undefined, null]) {
    const a = newSayKey(c ?? {}), b = newSayKey(c ?? {});
    assert.notEqual(a, b);
    assert.ok(a.trim() && Buffer.byteLength(a) < 200);
  }
});

test("a spent key's receipt is known by the office's own field", () => {
  assert.equal(saidBefore({ duplicate: true }), true);
  for (const b of [{}, null, undefined, { duplicate: "true" }]) assert.equal(saidBefore(b), false);
});
