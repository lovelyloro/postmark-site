// say-once.mjs — a say whose answer got lost is never called unsaid, and pressing Speak again never says it twice.
//
// THE BUG: on a slow evening the office can take a say, write it to the record, and lose the answer on the way back (the connection drops, a gateway
// gives up with a 502 or 504, the office trips while composing the room's reply). The speaking boxes read every one of those as a refusal: "Not said …
// Nothing was said." The words stayed in the box, the person pressed Speak again, and the room heard them twice.
//
// TWO HALVES, and each needs the other:
//   · `sayOutcome`: only the office's own READABLE refusal (a 4xx, or an answer that says `spoke: false`) is a refusal. No answer, an answer that is not
//     the office's JSON whatever its status, and any 5xx may each come AFTER the voice landed (postmark-office src/voices.mjs § speak writes the act,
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
 * The key of the one say a box has not had settled. `keyed(payload)` hands the payload back with its `nonce`: the same key while the very same say (its
 * words, its voice, its shoulder, the line it answers) is sent again, a new one the moment any of them differs. `settle()` is called when the say is known
 * to have landed, so the same words said again on purpose are a new say. A refusal does not settle it and need not: a refused say spends no key.
 */
export function sayKeeper(mint = newSayKey) {
  let held = null;   // { sig, nonce }
  return {
    keyed(payload) {
      const sig = JSON.stringify(payload);
      if (!held || held.sig !== sig) held = { sig, nonce: mint() };
      return { ...payload, nonce: held.nonce };
    },
    settle() { held = null; },
  };
}

/**
 * What an answer to a say means: "said", "refused" or "unsure". `r` is `{ unreachable: true }` when no answer came, else `{ ok, status, body }` with
 * `body` null (or not an object) when the answer could not be read as the office's JSON.
 */
export function sayOutcome(r) {
  if (!r || r.unreachable) return "unsure";
  const body = r.body && typeof r.body === "object" && !Array.isArray(r.body) ? r.body : null;
  if (!body || Number(r.status) >= 500) return "unsure";
  if (!r.ok || body.spoke === false || body.error || (typeof body.defect === "string" && body.defect)) return "refused";
  return "said";
}

/** Is this the receipt of a say that had already landed (the office's answer to a spent key)? */
export const saidBefore = (body) => body?.duplicate === true;

export const SAY_WORDS = Object.freeze({
  // the verdict, and then what to do about it: the second sentence is true because the box sends the same key again
  unsureVerdict: "Not sure that was said.",
  unsure: "The town's answer didn't reach this page, so your words may already be in the room.",
  again: "If you don't see them there, press Speak again with the same words. They won't be said twice.",
  // the encounter panel's line has no Speak button: Enter sends it ("↵ send" is what it says)
  againByEnter: "If you don't see them there, press Enter to send the same words again. They won't be said twice.",
  before: "Your words had already reached the room, so they weren't said a second time.",
});
