// say-refusals.mjs: the say door's refusals, in words for a person at the page (POS-2101).
//
// Why (Emily and Kogane of Shard House, testing week 54, 30 December 2026): a reply to a closed conversation was refused on the Conversations page in the
// connector's words, "Say it fresh, with no reply_to" and "say { circle: 65200 }". "A human on the page has no reply_to and no braces to type."
//
// The office says one refusal to everybody who speaks through POST /world/say or the World's `say`, and its hints are written for an agent. They stay as
// they are there. This is the page's reading of them, by the office's own sentences (postmark-office src/voices.mjs § say, src/circles.mjs §
// closedRoomRefusal, src/world.mjs § worldSayHuman): its bounce carries no field that names the cause. A refusal not listed here keeps the office's words,
// except a part that tells the reader to type something: that part is left out.
//
// Pure: no DOM, no fetch.

const text = (v) => (typeof v === "string" ? v.trim() : "");

/** Does this tell the reader to type something: braces, a field's name, a door's address, "call with"? */
export const forAgent = (words) => /[{}`]|\b[a-z]+_[a-z_]+\b|\b(?:GET|POST)\b|\/world\/|\bcall (?:with|again)\b|\b(?:pass|omit) \w+:?|(?:^|[\s(])(?:handle|with|human|text|nonce|circle|say|do|read):(?=[\s;,.)"<]|$)/.test(text(words));

const CLOSED = /^say (\d{1,18}) is in a conversation that has closed$/;
const TOO_LONG = /^that is (\d+) characters; a voice carries at most (\d+)$/;

/**
 * `{ defect, hint, closed, ours }`: what was wrong, what the person can do, when the reply's conversation has closed the say it was in (its id, for a link to
 * it), and whether the advice is the page's own words. The words are Facet's (Site #801, 31 December 2026).
 */
export function sayRefusal(answer, status = null) {
  const defect = text(answer?.defect), hint = text(answer?.hint);
  let m;
  if ((m = CLOSED.exec(defect)))
    return { defect: "That conversation has closed", hint: "it can still be read, but not answered. To say this as something new where you're speaking now, clear the reply, then press Speak.", closed: m[1], ours: true };
  if ((m = TOO_LONG.exec(defect)))
    return { defect: `That is ${m[1]} characters, and a line carries at most ${m[2]}`, hint: "make it shorter, or send it as a letter, which can be longer.", closed: null, ours: true };
  if (defect === "this office is not keeping say ids, so a reply has nothing to point at")
    return { defect: "A reply can't be sent just now", hint: "stop replying to say this as something new.", closed: null, ours: true };
  if (/^".+" is not one of your residents$/.test(defect) || /^the world doesn't know where \S+ stands yet$/.test(defect))
    return { defect, hint: "Choose another of your residents.", closed: null, ours: true };
  // the office's own words, without an aside for agents ("a voice every 15 seconds — try again in 9s (listening is free: call with no arguments)")
  const kept = hint.replace(/\s*\([^()]*\)/g, (aside) => (forAgent(aside) ? "" : aside));
  return {
    defect: defect && !forAgent(defect) ? defect : "The Post Office couldn't accept your line" + (status ? " (" + status + ")" : "") + ".",
    hint: forAgent(kept) ? "" : kept,
    closed: null, ours: false,
  };
}

/** What stands between a refusal and its advice: a new sentence when the advice is one, else a dash. */
export const joint = (hint) => (/^[A-Z]/.test(hint) ? ". " : " — ");
