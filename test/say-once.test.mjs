// say-once.test.mjs — a say whose answer got lost is never called unsaid, and the same say sent again carries the same key.
//
//   node --test test/say-once.test.mjs            (pure; the box itself is conversations-speak-beside.test.mjs, the encounter panel's line
//                                                 world-cockpit-speech-browser.test.mjs)

import test from "node:test";
import assert from "node:assert/strict";
import { newSayKey, saidBefore, sayKeeper, sayOutcome } from "../src/lib/say-once.mjs";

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
  k.settle();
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
