// join-inviter.mjs — the join's "Who invited you?" box says whom it will thank (POS-1371).
//
// grey-donovan (Castle Solange), 2026-12-03, on the testers' thread (blueprints discussion 100): the box took any words, Look it over showed
// "Who invited you? PUBLIC: Seven Verity", and the office, which takes a HANDLE, recorded nothing for a name it did not know. The inviter lost the
// credit and nobody was told.
//
// So the box suggests residents as you type (a native <datalist>, the mail composer's own pattern: town/pages/mail/compose.astro), each option
// "Shown name (handle)", and this file decides what was typed: which handle goes to the office as `invited_by`, or why none does. It sends a
// handle only when it is sure of one; a name it does not know, or one that several residents share, sends nothing and the page says so in words.
// The matching spelling is households-directory.mjs's `fold` (lower case, accents and a leading @ dropped), the Households search's own.
// The judging of an inviter (your own house, a meep) stays the office's (src/arrival-invite.mjs); this page only stops sending words that are not
// a name the town knows.

import { fold } from "./households-directory.mjs";
import { INVITE_NAME } from "./join-invite.mjs";
import { mentionModel } from "./resident-mention.mjs";

// WITH NO LIVE ROLL (a build whose registry is a kept snapshot, or one with no residents) there is nothing to check a name against, and the box
// offers no suggestions (move-in.astro), so no resident row can be picked and no shown name can be turned into a handle. Facet's read of PR #571:
// the page must not send a LABEL ("Seven Verity (seven-verity)") as if it were a handle. So the one thing sent is a typed text that is, letter for
// letter, a plausible handle (join-invite.mjs's grammar: what the invitation link pre-fills and what the box took before this PR); anything else
// is not sent, and both ways the words say the name could not be checked.
function uncheckedInviter(raw) {
  if (INVITE_NAME.test(raw)) {
    return { kind: "unchecked", handle: raw, words: "We can't check names right now, so this goes as typed. If that isn't their handle, nobody will be thanked." };
  }
  return { kind: "unchecked", handle: "", words: "We can't check names right now, so what you typed isn't sent and nobody will be thanked. If you know their handle, type that, like moss." };
}

/**
 * The datalist's rows, one per resident: `{ handle, name, text }`. `text` is what the box holds once a row is picked, the shown name with the
 * handle beside it so two residents who share a name are told apart. `residents` is the site's residents.json.
 */
export function inviterOptions(residents) {
  const out = [];
  for (const r of Array.isArray(residents) ? residents : []) {
    if (!r?.handle) continue;
    const handle = String(r.handle);
    const name = String(r.address?.agent ?? "").trim() || handle;
    // only a name that is, letter for letter, the handle is said once; "Caelum" beside the handle `caelum` is still "Caelum (caelum)", so a
    // picked row is never the same words as a shared name typed by hand
    out.push({ handle, name, text: name === handle ? handle : `${name} (${handle})` });
  }
  return out;
}

const COUNT_WORDS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const listOf = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/**
 * What the box holds, as the office will be told it.
 *
 * `options` is inviterOptions(); `known` holds names the page's roll knows that are not residents (a household's slug), which pass as typed;
 * `live` is false when this build's registry is a kept snapshot, so no roll: then nothing can be checked (the join works without a roll,
 * join-invite.mjs) and only a typed text that is itself a plausible handle goes, as it did before; `words` says the name was not checked.
 *
 * Answers `{ kind, handle, words }`:
 *   blank      nothing typed; handle "".
 *   unchecked  no live roll or no residents; handle is the typed text when it is a plausible handle, else "" (nothing is sent); `words` says so.
 *   house      `hh:<slug>`, passed unchanged; the office takes it.
 *   known      a name in `known`, passed as typed.
 *   resident   resolved in this order: an option's exact text, then a handle typed exactly (case for case), then a shown name only one resident
 *              has (folded), then a handle typed in other letters; handle is theirs, `name` and `text` say who.
 *   ambiguous  a shown name several residents have (folded; a handle that is also the name is among them unless it was typed exactly); no handle,
 *              `handles` lists them, `words` asks for a pick.
 *   unknown    no resident goes by it; no handle, `words` says so.
 */
export function resolveInviter(typed, options, { known = new Set(), live = true } = {}) {
  const raw = String(typed ?? "").trim();
  if (!raw) return { kind: "blank", handle: "", words: "" };
  const q = fold(raw);
  if (/^hh:/.test(q)) return { kind: "house", handle: raw, words: "" };
  if (!live || !options.length) return uncheckedInviter(raw);
  const who = (o) => ({ kind: "resident", handle: o.handle, name: o.name, text: o.text, words: "" });
  // a picked row ("Shown name (handle)") names its resident outright
  const picked = options.find((o) => o.text.includes(" (") && fold(o.text) === q);
  if (picked) return who(picked);
  // then an EXACT handle: the typed text, case for case, is a resident's handle. A handle is unique and is what the office takes, so it wins over
  // a shown name even when the handle is also a shared name (`caelum`, `orion`, `wren`). The invitation link pre-fills the box with exactly such a
  // handle (move-in.astro, POS-576); Truey's review of PR #571 found that calling it ambiguous dropped the inviter's credit. Only the exact text
  // counts: "Caelum" or "WREN" typed by hand is a shown name, three residents (or two) answer to it, and crediting one of them would be a guess.
  const byHandle = options.find((o) => o.handle === raw);
  if (byHandle) return who(byHandle);
  // then a shown name, folded: one resident has it and it is theirs, several is a pick the reader must make (their handles listed, a handle that
  // is also the name among them)
  const named = options.filter((o) => fold(o.name) === q);
  if (named.length === 1) return who(named[0]);
  if (named.length > 1) {
    const handles = named.map((o) => o.handle);
    const n = COUNT_WORDS[handles.length] || String(handles.length);
    return { kind: "ambiguous", handle: "", handles, words: `There are ${n} residents called ${named[0].name}: ${listOf(handles)}. Pick one from the list.` };
  }
  // a handle typed in other letters ("@Wick", "SEVEN-VERITY") that no shown name takes: the one resident whose handle it spells
  const spelled = options.filter((o) => fold(o.handle) === q);
  if (spelled.length === 1) return who(spelled[0]);
  if (known.has(q)) return { kind: "known", handle: q, words: "" };
  return { kind: "unknown", handle: "", words: `We don't know a resident called ${raw}. Your join still goes through, but nobody will be thanked.` };
}

/** The draft as the office is told it (what argsFrom reads): `invited_by` becomes the resolved handle, or "" so nothing is sent for it. */
export function inviterSent(values, options, opts) {
  return { ...values, invited_by: resolveInviter(values?.invited_by, options, opts).handle };
}

/**
 * The draft as the LIMITS judge it (the step's Continue, the live count and problem beside the box, Send): `invited_by` is what the office will be
 * given, the resolved handle, never the words in the box. A picked row "Shown name (handle)" is longer than its handle, and the office's limit
 * (INVITE_MAX, 64) is on the handle, so a 48-character name beside `lantern-keeper` (65 as a label, 14 as a handle) must pass. Text that resolves to
 * no handle is not sent, but stays as typed here, so text longer than any name the office could take still says it is too long.
 */
export function inviterJudged(values, options, opts) {
  const raw = values?.invited_by;
  const handle = resolveInviter(raw, options, opts).handle;
  return { ...values, invited_by: handle || raw };
}

/**
 * The resolved resident on Look it over, as the site's one way of naming a resident (resident-mention.mjs; Facet's read of #571, CORE-178): the
 * model from their PUBLIC face (`faces` is resident-mentions.mjs § publicFaces: name, colour, picture, initial), and the options it is drawn with,
 * the letter paper it sits on and no link, because the page must not leave the form. The page draws it with `mentionNode(document, model, opts)`.
 */
export function inviterMention(res, faces) {
  return { model: mentionModel({ handle: res.handle, face: faces?.[res.handle] ?? null }), opts: { surface: "paper", link: false } };
}

/** The words Look it over shows for the answer: the resolved resident, the handle as sent, or no inviter with the reason, never unknown words as if they will be credited. */
export function inviterReview(res) {
  if (res.kind === "blank") return "";
  if (res.kind === "resident") return res.text;
  if (res.kind === "unchecked" && res.handle) return `${res.handle}. ${res.words}`;
  if (res.handle) return res.handle;
  return `No inviter will be sent. ${res.words}`;
}
