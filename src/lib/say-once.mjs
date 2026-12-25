// say-once.mjs — a say whose answer got lost is never called unsaid, and pressing Speak again never says it twice.
//
// THE BUG: on a slow evening the office can take a say, write it to the record, and lose the answer on the way back (the connection drops, a gateway
// gives up with a 502 or 504, the office trips while composing the room's reply). The speaking boxes read every one of those as a refusal: "Not said …
// Nothing was said." The words stayed in the box, the person pressed Speak again, and the room heard them twice.
//
// TWO HALVES, and each needs the other:
//   · `sayOutcome`: only the office's own receipt (`spoke: true`) is a success, and only its own READABLE refusal (a bounce, a `defect`, `spoke: false`) is
//     a refusal. No answer, an answer that is neither (JSON that parses is not yet an answer: `null`, `[]`, `{}`), and any 5xx may each come AFTER the voice
//     landed (postmark-office src/voices.mjs § speak writes the act,
//     then composes the reply), so each is `unsure`. The same reading src/lib/event-host.mjs § receiptOf makes for a host's acts.
//   · `sayKeeper`: the say's retry key (postmark-office src/voices.mjs § THE RETRY KEY, POS-265). The same say sent again carries the same `nonce`, and
//     the office answers with the first one's receipt (`duplicate: true`) and says nothing a second time. The office holds a key for 30 minutes.
//
// Pure: no DOM, no fetch.

/** A fresh retry key: unguessable, and well under the office's 200 bytes. */
export function newSayKey(c = globalThis.crypto) {
  if (typeof c?.randomUUID === "function") return "site-say-" + c.randomUUID();
  return "site-say-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

/**
 * The keys of the says a box has not had settled. `keyed(payload)` hands the payload back with its `nonce`: the same key while the very same say (its
 * words, its voice, its shoulder, the line it answers) is sent again, another for a say that differs in any of them. EACH SAY HAS ITS OWN: a second say
 * sent while the first still waits neither takes nor clears the first one's key. `settle(nonce)` is called when the say that carried it is known to have
 * landed: that key goes and no other, so the same words said again on purpose are a new say. A refusal does not settle it and need not: a refused say
 * spends no key.
 */
export function sayKeeper(mint = newSayKey) {
  const held = new Map();   // the say, as sent → its key
  return {
    keyed(payload) {
      const sig = JSON.stringify(payload);
      if (!held.has(sig)) held.set(sig, mint());
      return { ...payload, nonce: held.get(sig) };
    },
    settle(nonce) { for (const [sig, key] of held) if (key === nonce) held.delete(sig); },
  };
}

const record = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null);

/** The say verb's own answer: the flat say door's body as it is, or the `result` the apex wraps it in (`{ did, …, result }`). Null when there is none. */
export function sayReply(body) {
  const b = record(body);
  return b && "result" in b ? record(b.result) : b;
}

/**
 * What an answer to a say means: "said", "refused" or "unsure". `r` is `{ unreachable: true }` when no answer came, else `{ ok, status, body }` with
 * `body` null (or not an object) when the answer could not be read as the office's JSON. Either door's body: see sayReply.
 */
export function sayOutcome(r) {
  if (!r || r.unreachable || Number(r.status) >= 500) return "unsure";
  const refusal = (b) => !!b && (b.error === "bounce" || (typeof b.defect === "string" && !!b.defect) || b.spoke === false);
  const reply = sayReply(r.body);
  if (refusal(record(r.body)) || refusal(reply)) return "refused";
  return r.ok && reply?.spoke === true ? "said" : "unsure";
}

/** Is this the receipt of a say that had already landed (the office's answer to a spent key)? */
export const saidBefore = (body) => body?.duplicate === true;

const BOUND = "Within half an hour of first sending them, and without leaving or reloading this page, they won't be said twice.";
export const SAY_WORDS = Object.freeze({
  // the verdict, and then what to do about it. The promise goes only as far as the key does: the office keeps it 30 minutes, the page keeps it until it is
  // left or reloaded, and a say changed in any way (its words, its voice, the line it answers) is another say
  unsureVerdict: "Not sure that was said.",
  unsure: "This page got no clear answer from the town, so your words may already be in the room.",
  again: "If you don't see them there, press Speak again without changing anything. " + BOUND,
  // the encounter panel's line has no Speak button: Enter sends it ("↵ send" is what it says)
  againByEnter: "If you don't see them there, press Enter without changing anything. " + BOUND,
  before: "Your words had already reached the room, so they weren't said a second time.",
});
