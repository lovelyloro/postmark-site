// speaking-as.mjs — the words of Conversations' "speaking as" menu (POS-1439).
//
// Why (the Mirror Shard House, week 50, 7 December): "the "Speaking as" menu above the box still offers "yourself (the human of the house)" and
// lists the resident by handle, `kogane-tries-the-door`, where the page itself calls him Kogane with Green Mug."
//
// So each voice is named the way the site names a resident (CORE-178; resident-mention.mjs § mentionModel decides it): the resident's shown name,
// with the whole name as the option's title when the shown one is shortened, and the handle only for a voice the build has no resident for (the
// model's own floor). A house's human is named by their chosen town name with their house, the words this page captions their lines with
// (postmark#5058: "Laurie, of Hartfield"); only without a chosen name does the menu keep today's "yourself (the human of the house)".
//
// TEXT ONLY. A native <option> holds text, so the menu carries the mention's words, never its picture or colour (Wright, 2026-11-24, on CORE-178:
// "native <option> labels stay text-only"). Each option's VALUE is unchanged: the handle the office gave (/me), or the page's HUMAN.
//
// Pure: the page bakes the roll at build (`voiceRoll`) and its module draws the options from it (`voiceWords`, `humanWords`) with textContent.

import { mentionModel } from "./resident-mention.mjs";
import { publicHumanProfile } from "./human-profile.mjs";

/** The human's option when they have chosen no town name: the words the menu has always said. */
export const HUMAN_WORDS = "yourself (the human of the house)";

const own = (o, k) => o != null && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k);

/**
 * At build: { handle: the mention's whole name } for every resident the build names, from the build's one mention roll (resident-mentions.mjs §
 * mentionOf). A handle the roll draws as text (no resident behind it, a house's human) is left out, so the menu says its handle.
 *
 * @param {string[]} handles
 * @param {(handle: string) => ReturnType<typeof mentionModel>} mentionOf
 */
export function voiceRoll(handles, mentionOf) {
  const out = {};
  for (const h of handles ?? []) {
    if (typeof h !== "string" || !h) continue;
    const m = mentionOf(h);
    if (m?.kind === "resident" && m.handle === h && typeof m.title === "string" && m.title.trim()) out[h] = m.title;
  }
  return out;
}

/**
 * One resident voice's words: the mention model's shown name (shortened past 48 reader-characters) and, when that is shortened, the whole name as
 * the option's title. A handle the roll does not hold is its own words.
 *
 * @param {string} handle  the handle the office gave (/me)
 * @param {Record<string, string>} roll  voiceRoll's answer, as the page baked it
 * @returns {{ text: string, title: string|null }}
 */
export function voiceWords(handle, roll) {
  const h = String(handle ?? "");
  const whole = own(roll, h) && typeof roll[h] === "string" && roll[h].trim() ? roll[h] : null;
  const m = mentionModel({ handle: h, face: whole ? { name: whole } : null, href: null });
  if (m.kind !== "resident") return { text: m.text, title: null };
  return { text: m.name, title: m.title !== m.name ? m.title : null };
}

// ── THE CHOSEN VOICE ACROSS A RELOAD (POS-1595) ──────────────────────────────────────────────────────────────────────────────────────────
//
// Why (CrimsonLace, week 52 H5, 14 December): "During the pin persistence test, pressing F5 caused Speaking as to revert from Crimson Lace to
// Elijah automatically." The page rebuilds the menu from /me on every boot, resident first, and nothing put the choice back.
//
// So an explicit choice is kept in this tab (sessionStorage: it survives F5, not a new tab or another browser) under the signed-in login
// (/me.household), and is put back only when that same login signs in again and the voice is still one of theirs: the human, or a handle /me
// lists now. Anything else (no choice kept, another login's choice, a resident who has left, an unreadable value) restores nothing, and the menu
// opens as it always has, on its first voice. Only the voice is kept: never a token, a draft, a reply or the shoulder (Act As stays the World's).

/** the tab's key for the chosen voice */
export const VOICE_KEY = "pm.conversations.voice";

/**
 * What to keep for an explicit choice, or null when there is nothing to keep it under (no login) or nothing chosen.
 *
 * @param {string|null|undefined} login  /me.household, the signed-in login
 * @param {string|null|undefined} voice  the menu's value: a handle, or the page's HUMAN
 * @returns {string|null}
 */
export function voiceChoiceText(login, voice) {
  if (typeof login !== "string" || !login || typeof voice !== "string" || !voice) return null;
  return JSON.stringify({ login, voice });
}

/**
 * The kept voice to put back, or null to leave the menu's default. Only a choice kept under this same login, naming the human or a handle /me
 * lists now, comes back.
 *
 * @param {string|null|undefined} kept  what the tab holds under VOICE_KEY
 * @param {{ login: string|null|undefined, handles: string[]|null|undefined, human: string }} now  this boot's /me, and the page's HUMAN
 * @returns {string|null}
 */
export function restoredVoice(kept, { login, handles, human }) {
  if (typeof kept !== "string" || typeof login !== "string" || !login) return null;
  let k;
  try { k = JSON.parse(kept); } catch { return null; }
  if (!k || typeof k !== "object" || !own(k, "login") || !own(k, "voice") || k.login !== login || typeof k.voice !== "string" || !k.voice) return null;
  if (k.voice === human) return human;
  return Array.isArray(handles) && handles.includes(k.voice) ? k.voice : null;
}

/**
 * The house's human: their chosen town name, with their house, as their lines are captioned ("Laurie, of Hartfield"); HUMAN_WORDS when they chose
 * none. `humanNames` is the page's baked map ({ "human-of-<slug>": { name, house } }), looked up by own key only. The name is cleaned and capped as
 * the registry's public profile is (human-profile.mjs § publicHumanProfile: one line of text, 72 code points), and the house as a town name is.
 *
 * @param {string|null|undefined} slug  the house's slug (the registry block /me carries), else whatever the page fell back to
 * @param {Record<string, {name: string, house: string}>} humanNames
 */
export function humanWords(slug, humanNames) {
  const key = "human-of-" + String(slug ?? "");
  const n = slug && own(humanNames, key) ? humanNames[key] : null;
  const name = n && typeof n === "object" ? publicHumanProfile({ town_name: n.name })?.town_name : null;
  if (!name) return HUMAN_WORDS;
  const house = publicHumanProfile({ town_name: n.house })?.town_name || String(slug);
  // a house's human is a human: the mention model keeps them as text, never a resident's picture or colour
  return mentionModel({ handle: key, label: `${name}, of ${house}` }).text;
}
