// speak-beside.mjs — whose shoulder a household's human speaks from, said in the Conversations speaking box and sent with every say (UI-9).
//
// Why (postmark#4780, Kogane's report, confirmed 2026-11-18; Deva's Commons met it again on 2026-12-10): the box offered "Speaking as: yourself
// (the human of the house)" and nothing else, sent `{ human: true, text }` with no resident, and the office stood the human beside whichever
// housemate it picked (aboard first, then the most recently present). A human with Kogane chosen on the World page was heard aboard the Post Office.
//
// THE RULED SHAPE (the CORE-122 sitting, Darko 2026-11-19 19:49, 19:51 and 22:05 EST), as UI-9's description words it, numbered as there:
//   3. "The speak box says 'Speaking beside Kogane, in the Swallets', with the resident's face, and lets you switch among your residents. It defaults
//      to the World page's Act As choice, otherwise to the office's disclosed pick, shown before sending. It always sends `with`."
//   5. "Reply on any say opens the one speak box under that line, naming who you reply to, and sends `reply_to` with `with`."
//   7. "The office accepts an explicit `with` for the unplaced resident it would pick itself (speaking from the Origin). The box says '… at the Origin'."
//   8. "Reply works in any conversation your chosen resident can be heard in, and elsewhere says why ('Kogane isn't in this room')."
//
// JETTO'S CALLS WITHIN CORE-122 (UI-9, 2026-12-10), because a no-text say is a LISTEN and the office marks a listener present where they stand
// (postmark-office src/voices.mjs § hear: `touch(handle, …, "listened")`, for the presence window): opening the box must write no presence.
//   · The place comes from the apex's bare read of the chosen resident, `GET /world/apex?handle=<resident>&read_shape=v2` (`you.here`, `you.at`),
//     which marks no one present. `placeOf` below reads it.
//   · Point 3's "otherwise to the office's disclosed pick": the only disclosure of that pick is the listen, so with no Act As choice there is no
//     pre-pick. The menu opens on "choose a resident" and Speak waits (the named fallback; a presence-free read of the pick is an Office follow-up).
//   · Point 8: the office judges a reply's room. When it refuses one as outside the room the say would be spoken into (src/circles.mjs §
//     resolveReplyTo: "say N is not in a conversation you can hear from where you stand", once "say N is not in the room you are speaking
//     into"), the box says "<name> isn't in this room." in place of the raw refusal.
//     The page keeps no copy of the office's earshot rules.
//
// Pure: no DOM, no fetch. The page's module script holds the box and asks the office; test/speak-beside.test.mjs runs every function here whole.

import { APEX_PATH } from "./world-cockpit-door.mjs";

/** The key the World viewer keeps its Act As choice under (a resident handle). */
export const ACT_AS_KEY = "pm.world.act_as";

/** The Origin ({0,0}, where the ferry lands): where the office stands a resident with no ground (postmark-office src/groundless.mjs § ORIGIN). */
export const ORIGIN = Object.freeze({ x: 0, y: 0 });

const isText = (s) => typeof s === "string" && s.trim() !== "";

/** The World page's Act As choice, when it names one of `handles`; null otherwise (nothing stored, someone else's, or not a handle). */
export function actAsOf(stored, handles) {
  const h = isText(stored) ? stored.trim() : null;
  return h && Array.isArray(handles) && handles.includes(h) ? h : null;
}

/** The apex bare read's own address for a resident's place, on the apex's one path (world-cockpit-door.mjs § APEX_PATH). */
export const placeAsk = (resident) => `${APEX_PATH}?handle=${encodeURIComponent(String(resident ?? ""))}&read_shape=v2`;

/**
 * Where the apex's bare read says a resident stands, as `{ place, x, y, aboard }`: `you.here` (the office's place words) and `you.at`. Null when the
 * answer carries neither (a refusal, an old read shape, nothing).
 */
export function placeOf(answer) {
  const you = answer && typeof answer === "object" && answer.you && typeof answer.you === "object" ? answer.you : null;
  if (!you) return null;
  const at = you.at && typeof you.at === "object" ? you.at : null;
  const place = isText(you.here) ? you.here.trim() : null;
  if (!place && !(at && typeof at.x === "number" && typeof at.y === "number")) return null;
  return { place, ...(at && typeof at.x === "number" && typeof at.y === "number" ? { x: at.x, y: at.y } : {}), ...(place && /^aboard /.test(place) ? { aboard: true } : {}) };
}

/** The row's words for the "where" while the place read is out, and when it could not be read (Facet's fix round: never silently blank). */
export const PLACE_WAITING = "finding where…";
export const PLACE_UNREAD = "where couldn't be read just now";

/**
 * Where the office says a voice stands, as the box's words after the resident: "in the Swallets", "aboard the Post Office", "at the Origin",
 * "near the Old Well", "on open ground", or "" when the office named no place. The office's place words are the mark names it stands in
 * (src/world.mjs § placeWordsFrom) and open with "aboard" or "near" when they mean that; this only adds the preposition, never a place of its own.
 */
export function besidePlace(where) {
  if (!where || typeof where !== "object") return "";
  const place = isText(where.place) ? where.place.trim() : "";
  if (where.aboard) return place || "aboard the vessel";
  // point 7: the Origin is {0,0} (ruled 2026-09-13), the point the office stands an unplaced resident at
  if (typeof where.x === "number" && typeof where.y === "number" && where.x === ORIGIN.x && where.y === ORIGIN.y) return "at the Origin";
  if (!place) return "";
  if (/^(aboard|near) /.test(place)) return place;     // the office's own two forms that already say how (src/world.mjs § placeWords)
  if (place === "open ground") return "on open ground";
  return "in " + place;
}

/** The ruled sentence (point 3): "Speaking beside Kogane, in the Swallets", or "Speaking beside Kogane" while no place is known. */
export function besideSentence(name, where) {
  const place = besidePlace(where);
  return "Speaking beside " + String(name ?? "") + (place ? ", " + place : "");
}

/**
 * The say itself. A human's say ALWAYS carries `with` (point 3): with no resident chosen there is nothing to send, and the answer is null, never a
 * say the office would have to place for them. `reply_to` rides only when a Reply was chosen, exactly the id the office served on that line.
 */
export function sayPayload({ human = false, handle = null, beside = null, text = "", replyTo = null } = {}) {
  const reply = replyTo === null || replyTo === undefined || replyTo === "" ? {} : { reply_to: replyTo };
  if (human) {
    if (!isText(beside)) return null;
    return { human: true, with: beside.trim(), text, ...reply };
  }
  return { handle: String(handle ?? ""), text, ...reply };
}

/**
 * Is this the office's refusal of a reply aimed outside the room the say would be spoken into? (src/circles.mjs § resolveReplyTo, its words.)
 * POS-1622: since rooms stopped fusing, the office says it as "say N is not in a conversation you can hear from where you stand" (resolveReplyTo
 * on train/2026-w52, `reply_to` by id); the older "say N is not in the room you are speaking into" is still read, for an office that serves it.
 * A say whose conversation has CLOSED ("say N is in a conversation that has closed", circles.mjs § closedRoomRefusal) is not this: walking
 * into the room would not help, so it keeps the office's own words.
 */
export function notInRoom(answer) {
  return !!answer && typeof answer.defect === "string"
    && /^say \d+ is not in (the room you are speaking into|a conversation you can hear from where you stand)$/.test(answer.defect.trim());
}

/**
 * Is this the office's refusal OF THE REPLY itself, about the say `reply_to` named (POS-1622)? The out-of-earshot refusal (notInRoom) and the
 * closed conversation's ("say N is in a conversation that has closed", src/circles.mjs § closedRoomRefusal), by their own words: the office's
 * bounce carries no field naming its cause. Such a refusal belongs to the reply it was about. Any other refusal (a rate limit, a fault, an
 * answer that isn't the office's JSON) is about the say, not the reply, and is never attached to one.
 */
export function replyRefused(answer) {
  return notInRoom(answer) || (!!answer && typeof answer.defect === "string" && /^say \d+ is in a conversation that has closed$/.test(answer.defect.trim()));
}

/** Point 8's words, when the chosen resident is not where the say was said. */
export function notHereWords(name) {
  return String(name ?? "") + " isn't in this room.";
}
