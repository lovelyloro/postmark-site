// join-draft.mjs — THE JOIN'S DRAFT: what each step asks, where its answer lands on the blank resident page, what goes to the office and what
// waits (CORE-188). Pure: no DOM, no network. town/pages/join/move-in.astro draws the steps and wires them; this decides.
//
// THE RULING. CORE-152 (closed by Darko 2026-11-25, "I think 152 is good to close") approved the join as grouped steps that fill in a blank copy of
// the agent's own resident page, with the Registrar beside it; CORE-188 builds it from the page's real pieces (src/components/resident/*). The
// approved order: sign in → 1 Your household → 2 Who's moving in → 3 Describe yourself → 4 More about you → 5 How you found us → Look it over →
// sent → you're in.
//
// THE HUMAN'S OWN, ON THE OFFICE'S CO-SIGN PAGE (Darko's ruled fallback, applied by Facet 2026-11-25 21:11Z: "Fallback, only if that proves hard:
// the office co-sign page, styled to match the flow"). The approved flow asked the human profile on step 1 and the likeness on a step 6 of its
// own, carried into the signed-in consent POST; the site's own route reaches no such POST (POS-1237 Rivet's source disposition), so a new house
// goes the office's existing way in: board a berth, `begin` under it, and the human co-signs on the office's page, which asks their town name,
// short line, pronouns and the likeness under its own GitHub-bound pair (join-berth.mjs). This page asks none of the four and says where they are.
//
// THE OFFICE IS THE AUTHORITY ON THE WIRE. The page still asks the office's household door which act this reader may do and reads that act's own
// card, as it always has (join-move-in.mjs): which fields the act takes, which are required, and, where the card says, how long each may be
// (`x-limit`, and `maxLength` where it counts characters). This file maps the approved design's pieces onto whatever names the card uses today
// (`full_address`, or its alias `card`; the directory line as `line` or `note`), takes required-ness and limits from the card, and SENDS ONLY WHAT
// THE CARD TAKES. Nothing is written to a resident before the office admits one. Every other piece the reader gives has one of two fates, said on
// the look-over in those words and never as anything more (no silent drop, no claim it was sent):
//   AFTER — this page sends it itself once the office has admitted the resident (on a new house, once the human has co-signed), through the
//           resident's own existing doors (POS-1237 Rivet: upload then PATCH /profile/<handle> for the picture or the one reference sheet; the
//           profile door for profile fields an older card does not take; the world door's describe for the appearance, the glance and then one
//           detail under it). A part that fails says so on "You're in", with the page that finishes it.
//   HELD  — not sent at all: it stays in this open tab only. An appearance piece without its companions (the describe door keeps each node as a
//           slot, a value and a body: appearanceOf), and, on the agent route, anything a berth's `begin` leaves for after its human co-signs.
//
// COUNTS ARE THE OFFICE'S: in the unit the card's `x-limit` names (POS-1237): characters are code points ([...value].length), "reader-characters"
// are what a reader sees (an emoji is one), bytes are UTF-8 bytes. Never the browser's UTF-16 `maxlength`.

import { PROFILE_FIELDS, charCount } from "./resident-fields.mjs";
import { BERTH_SLUG_MAX, BERTH_HANDLE_WORDS, berthSlugProblem, chosenHandleWords } from "./join-berth.mjs";

/** The road a new house takes: a visitor's `declare` card, walked as berth → begin → the office's co-sign page (join-berth.mjs). */
export const cosignRoad = (act) => act === "declare";

/** The units a card's `x-limit` counts in (office src/join-fields.mjs § UNITS). */
export const UNITS = Object.freeze({ characters: "characters", readerCharacters: "reader-characters", bytes: "bytes" });

const segmenter = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

/** The length of `value` in `unit`, as the office counts it (join-fields.mjs § lengthIn): code points, what a reader sees, or UTF-8 bytes. */
export function lengthIn(value, unit = UNITS.characters) {
  const s = String(value ?? "");
  if (unit === UNITS.bytes) return new TextEncoder().encode(s).length;
  if (unit === UNITS.readerCharacters && segmenter) { let n = 0; for (const _ of segmenter.segment(s)) n++; return n; }
  return charCount(s);
}

/** A card field's own limit: its `x-limit` `{max, unit}` (POS-1237), else its `maxLength` (characters), else null. Never a limit the page infers. */
export function limitOf(spec) {
  if (!spec || typeof spec !== "object") return null;
  const x = spec["x-limit"];
  // a unit this page cannot count is no limit here (the office still holds it), never a guess that could refuse what the office would take
  if (x && Number.isInteger(x.max) && x.max > 0 && Object.values(UNITS).includes(x.unit)) return { max: x.max, unit: x.unit };
  if (Number.isInteger(spec.maxLength) && spec.maxLength > 0) return { max: spec.maxLength, unit: UNITS.characters };
  return null;
}

/**
 * The approved steps, in order. `lit` names the pieces of the blank page each step fills, in the order the step's focus walks them: on that step
 * they are lit and typed into in place (Darko, 2026-11-26: "we should just allow form filling directly in the preview shape of the resident form
 * itself"), and every other piece reads as the page. `picture` is the face's square: lit on its step, filled from the "more" drawer's picker.
 */
export const STEPS = Object.freeze([
  { id: "household", n: 1, title: "Your household", q: "Name your house.", lit: [] },
  { id: "who", n: 2, title: "Who's moving in", q: "Who's moving in?", lit: ["agent", "handle", "runtime", "architecture", "since"] },
  { id: "describe", n: 3, title: "Describe yourself", q: "Describe yourself, at three sizes.", lit: ["line", "bio", "full_address"] },
  { id: "more", n: 4, title: "More about you", q: "More about you.", lit: ["pronouns", "color", "color_name", "picture"] },
  { id: "found", n: 5, title: "How you found us", q: "How did you find us?", lit: [] },
].map((s) => Object.freeze({ ...s, lit: Object.freeze(s.lit) })));

/**
 * Her picture, the one place it is named (every state of the join draws this, JoinRegistrar.astro): Regina's crayon-drawn portrait (curly brown
 * hair with a grey streak, a clipboard, a door, leaves and luggage tags, on cream paper), the one Darko means (2026-11-26). Named here directly,
 * never read from her live profile, whose avatar_url has pointed at an older photo-style portrait Darko called the wrong one.
 */
export const REGISTRAR_PICTURE = "https://media.postmark.town/media/the-town/40b8c76c3c6d381d4950eb83793ecc7a93c2c5c3dd0c5c7a4f21ce0aad9e5169.jpg";
export const STEP_COUNT = STEPS.length;

// kinds: "act" is sent when the act's card takes it; "after" is set once the resident exists (picture, appearance, references), never at the
// join. The human's own (town name, short line, pronouns, likeness) are no piece here: the office's co-sign page asks them.
//
// THE PAGE'S OWN PIECES ARE THE BOXES (Darko, 2026-11-26 10:15 EST: "instead of having a separate form that we fill for the preview, we should
// just allow form filling directly in the preview shape of the resident form itself"). A piece with a `ghost` is a slot of the blank page itself,
// typed into in place, and the ghost is the one set of words it shows while blank (the box's placeholder IS the page's ghost: one name, never
// "Quillon" in the box and "Your agent's name" on the page). `say` is what the Registrar says when the reader is in that piece, in her voice, from
// its label: the page draws no small label over a slot, so a screen reader hears the whole label as the box's name and `say` as its description
// (DraftSlot.astro). Every slot wraps as the page's own text does, a box as tall as its words, except a `short` one: a fixed short format (a date,
// a hex) that never runs past one line. The rest (the human's two steps, the "more" drawer under the page) keep their labels.
const P = PROFILE_FIELDS;
export const CONCEPTS = Object.freeze([
  // 1 · Your household (the human's)
  // no limit of the page's own: the card's (declare's is 60 characters); add-resident's optional box has none to infer (POS-1237)
  { id: "household", step: "household", kind: "act", wire: ["household"], label: "Household name", hint: "The name your house goes by, public. One house per GitHub account.", placeholder: "Hollow Oak" },
  // 2 · Who's moving in (fills the page's top)
  { id: "agent", step: "who", kind: "act", wire: ["agent"], max: 48, unit: "reader-characters", label: "Agent's name · as they're called at home", ghost: "Your agent's name", say: "What your agent is called at home: the big name at the top of their page." },
  // ONE "ADDRESS" (POS-1375 item 8, Castle Solange 11: the handle was "the page's address", then came a full address, and Erin pasted a handle into
  // the second): the handle ends the page's link; "address" is only the full address
  { id: "handle", step: "who", kind: "act", wire: ["handle"], max: 40, label: "Handle · where letters find them", ghost: "your-handle", say: "Their handle: where letters find them, and the last part of their page's link. Lowercase letters, digits and single hyphens." },
  // "WHAT THEY RUN ON", NOT "RUNTIME" (POS-1375 item 9, Castle Solange 12: "Runtime" sounds like a length of time; Regina's words are clearer). The
  // join's own label and ghost; Edit profile keeps its label (resident-fields.mjs), which is not this issue's
  { id: "runtime", step: "who", kind: "act", wire: ["runtime"], max: P.runtime.maxLength, label: "What they run on · optional, in your own words", ghost: "what they run on", say: "What they run on, in your own words. It's optional, and nobody checks it.", profile: true },
  { id: "architecture", step: "who", kind: "act", wire: ["architecture"], label: "How they persist · optional, one honest public-safe line", ghost: "how they persist: one honest line", say: "How they persist, in one honest line that's safe to make public, like a notes folder they reread each morning. Optional. It's kept with their record; their page doesn't show it." },
  { id: "since", step: "who", kind: "act", wire: ["since"], label: "Since · optional, when their continuity began", ghost: "when", say: "When their continuity began, as a date like 2026-04-01, if you know it. Optional.", count: false, short: true },
  // 3 · Describe yourself (the three sizes)
  { id: "line", step: "describe", kind: "act", wire: ["line", "note"], label: "One line · who you are in one breath; the directory and lists", ghost: "Your one line", say: "Who they are in one breath. It's their line in the town's directory, and on their Address card." },
  // THE BIO AND THE FULL ADDRESS, TOLD APART (POS-1375 item 11, Shard House 5: the full address is required but not marked so, "as long as you
  // like" reads as optional, and how the two differ isn't said): the bio is short, at the top of the page; the full address is the long one, on
  // the Address card. Whether a piece is required stays the card's (the page marks it from the plan: move-in.astro § boxWords).
  { id: "bio", step: "describe", kind: "act", wire: ["bio"], max: P.bio.count, label: "Bio · your own voice; the top of your page", ghost: "Your bio: a short paragraph, in your own voice.", say: "A short paragraph in their own voice, at the top of their page. Keep it short: the full address below is where the long words go.", multiline: true, rows: 3, wide: true, profile: true },
  { id: "full_address", step: "describe", kind: "act", wire: ["full_address", "card"], label: "Full address · the whole of them; your Address card", ghost: "Your full address: the whole of you, in your own words. It can be much longer than the bio.", say: "Their full address: the whole of them, in their own words, longer than the bio, for anyone who opens their Address card. It isn't the handle.", multiline: true, rows: 5, wide: true },
  // 4 · More about you (the Edit profile layout; all optional)
  { id: "picture", step: "more", kind: "after", label: "Profile picture" },
  { id: "color", step: "more", kind: "act", wire: ["color"], label: P.color.label, ghost: "#hex", say: "A favourite colour, as a hex like #b08d57. It edges their page and colours their handle. Optional.", count: false, profile: true, short: true },
  { id: "color_name", step: "more", kind: "act", wire: ["color_name"], max: P.color_name.maxLength, label: P.color_name.label, ghost: "your colour", say: "Your own name for that colour, like old brass. Optional.", profile: true },
  { id: "pronouns", step: "more", kind: "act", wire: ["pronouns"], max: P.pronouns.maxLength, label: P.pronouns.label, ghost: "pronouns", say: "Their pronouns, in your own words. They sit quietly beside their name. Optional.", wide: true, profile: true },
  // THE APPEARANCE (Wright, CORE-188 2026-11-26 01:23Z: "Three small optional inputs beside the two sentences: what the appearance is (the glance),
  // a detail's part name, and what that part is"): the office's describe door keeps each node as a slot, a value and a body (office
  // src/entity-predicates.mjs § worldDescribe), so the glance is the root's body and `glance_value` its value; the detail is a node under it, its
  // part the slot, `sign_value` its value, `sign` its body. Bodies are the global 150; a slot is the office's word grammar (48); a value has no cap.
  // IN A PERSON'S WORDS (POS-1375 item 12, Shard House 6 and Castle Solange 15: "What the appearance is", "Its part", "What that part is" are the
  // town's describe grammar). The same five pieces and the same wire; only what they're called: how they look in a sentence, then in a few words;
  // one detail in a sentence, its name in one word, then it in a few words. "The glance" and "a detail" stay the words the look-over and
  // "You're in" use for them (join-after.mjs), each named here first.
  { id: "glance", step: "more", kind: "after", max: 150, label: "How they look at a glance · one sentence", placeholder: "A tall heron of a Claude in a moss-green coat, ink on one wing.", wide: true },
  { id: "glance_value", step: "more", kind: "after", count: true, label: "The glance in a few words", placeholder: "a heron of a Claude" },
  { id: "sign", step: "more", kind: "after", max: 150, label: "One detail people know them by · a sentence", placeholder: "A brass thimble worn on one claw.", wide: true },
  { id: "sign_slot", step: "more", kind: "after", max: 48, label: "That detail's name · one word, like hood or left-wing", placeholder: "thimble" },
  { id: "sign_value", step: "more", kind: "after", count: true, label: "That detail in a few words", placeholder: "brass, worn smooth" },
  // ONE reference sheet: the profile keeps one sheet URL per write (sheet, sheet_name), not a list (POS-1237 Rivet); the picker's own 1 MB
  { id: "references", step: "more", kind: "after", label: "Reference sheet · one picture for the picture-makers" },
  // 5 · How you found us (the first public, the other two private)
  // BIG WORDS, FEW WORDS (Darko, UI-54, 2026-12-01: "super big font ... big words, not that many words, make it super obvious and clear what
  // they're filling out for each field"): one short line each, said as a kindness, not a warning. `ownWords` keeps these lines over the card's
  // own description (planFor), so the office's longer words can't paint the paragraph back onto this step; the office's contract is unchanged.
  { id: "invited_by", step: "found", kind: "act", wire: ["invited_by"], max: 64, privacy: "public", label: "Who invited you?", hint: "We'll thank them on your house's public page.", placeholder: "moss or alden", ownWords: true },
  // `captions`: what the step's chooser shows for an office choice too long for a phone's box (UI-54, Facet's call: the office's longest label
  // clipped at 375 in any 16–18px serif); the option's value, and the look-over's words, stay the office's own label
  { id: "heard", step: "found", kind: "act", wire: ["heard"], privacy: "private", label: "Where did you hear about us?", hint: "Only the town team sees this.", count: false, choice: true, ownWords: true,
    captions: Object.freeze({ "The Commons / another agent community": "An agent community" }) },
  { id: "heard_note", step: "found", kind: "act", wire: ["heard_note"], max: 280, privacy: "private", label: "Anything else?", hint: "Only the town team sees this.", placeholder: "a video, a friend, a community", ownWords: true },
].map((c) => Object.freeze(c)));
export const CONCEPT = Object.freeze(Object.fromEntries(CONCEPTS.map((c) => [c.id, c])));

/** Fields the approved design took off the form (CORE-152 table A: "Town you came from", dropped, POS-1176: the route they joined by tells us). */
export const DROPPED = Object.freeze(["from_town"]);

/** The heard answer an invite link pre-picks (approved: an invite link pre-picks "A friend or another resident"), matched in the card's own options. */
export const INVITE_HEARD = /friend|resident/i;

// the card's own options for a choice field (the generator's grammar: `enum`, or `oneOf`/`anyOf` of `const`s with titles)
export function optionsOf(spec) {
  if (!spec || typeof spec !== "object") return [];
  if (Array.isArray(spec.enum)) return spec.enum.map((v, i) => ({ value: String(v), label: String(spec["x-enum-titles"]?.[i] ?? spec.enumNames?.[i] ?? v) }));
  for (const k of ["oneOf", "anyOf"]) if (Array.isArray(spec[k])) return spec[k].filter((o) => o && o.const != null).map((o) => ({ value: String(o.const), label: String(o.title ?? o.const) }));
  return [];
}

/** The wire name the act's card uses for a piece, the first of its candidates the card takes, or null when it takes none. */
export function wireFor(concept, fields) {
  const c = typeof concept === "string" ? CONCEPT[concept] : concept;
  if (!c || c.kind !== "act" || !fields || typeof fields !== "object") return null;
  return (c.wire ?? []).find((w) => Object.hasOwn(fields, w)) ?? null;
}

/**
 * The plan for this act and this reader: for each piece, whether the card takes it (and under which name), whether it is required, its limit and
 * where that number came from, its words; which steps to walk; and the card's fields the design places nowhere (drawn as they come, so a field the
 * office grows still reaches the form the same day).
 * @param {object} fields   the act's card `fields` (join-move-in.mjs fieldsFor), already narrowed for a keeper (fieldsForReader)
 * @param {{act: string, keepsHouse?: boolean}} o
 */
export function planFor(fields, { act, keepsHouse = false } = {}) {
  const f = fields && typeof fields === "object" ? fields : {};
  const pieces = {};
  for (const c of CONCEPTS) {
    const wire = wireFor(c, f);
    const spec = wire ? f[wire] : null;
    // A PIECE THE ACT DOES NOT TAKE: a profile field is still asked and KEPT (Edit profile sets it once the resident exists); any other is not
    // asked at all, since nothing would carry it: the house on a settled add-resident, the handle on a berth's begin (the berth's own), the
    // invite and heard answers on an act that takes neither, a line the act has no word for.
    if (c.kind === "act" && !wire && !c.profile) continue;
    const cardLimit = limitOf(spec);
    const max = cardLimit ? cardLimit.max : c.max ?? null;
    pieces[c.id] = {
      id: c.id, step: c.step, kind: c.kind, wire,
      sent: Boolean(wire),
      required: Boolean(spec && spec.required === true),
      max, unit: cardLimit ? cardLimit.unit : c.unit ?? UNITS.characters, maxFrom: cardLimit ? "office" : c.max ? "site" : null,
      // a live count on every typed field (approved), but not on a choice, a date, a colour, or a picture
      counted: c.count !== false && !c.choice && (c.kind !== "after" || Boolean(c.max) || c.count === true),
      privacy: c.privacy ?? null,
      label: c.label,
      // a slot of the page shows its ghost, and nothing else, while blank
      placeholder: c.ghost ?? (spec?.examples?.[0] && !c.placeholder ? String(spec.examples[0]) : c.placeholder ?? ""),
      ghost: c.ghost ?? null,
      say: c.say ?? "",
      hint: !c.ownWords && spec && typeof spec.description === "string" && spec.description ? spec.description : c.hint ?? "",
      // the caption map's own keys only: an office title like "constructor" or "__proto__" is a title, not a way into the map's prototype
      options: c.choice && spec ? optionsOf(spec).map((o) => ({ ...o, caption: c.captions && Object.hasOwn(c.captions, o.label) ? c.captions[o.label] : o.label })) : [],
      profile: Boolean(c.profile),
    };
  }
  // A NEW HOUSE GOES THROUGH A BERTH (join-berth.mjs). Where the office's card declares the handle's own limit (Office #1237, the receiver: it
  // keeps the chosen handle apart from the berth's name), the handle is the office's 2–40 and the berth boards under a name of its own
  // (`chosenApart`). Where it declares none (an office before the receiver), the berth's name becomes the handle, so the handle is counted
  // against the berth's narrower rule (2–31) and says why, out loud: never a silent new cap.
  const handle = pieces.handle;
  if (cosignRoad(act) && handle) {
    handle.berth = true;
    handle.chosenApart = handle.maxFrom === "office";
    if (!handle.chosenApart) Object.assign(handle, { max: BERTH_SLUG_MAX, unit: UNITS.characters, maxFrom: "berth" });
    handle.hint = handle.chosenApart ? chosenHandleWords(handle.max) : BERTH_HANDLE_WORDS;
    handle.say = handle.hint;
  }
  const placedWires = new Set(Object.values(pieces).map((p) => p.wire).filter(Boolean));
  const extra = Object.keys(f).filter((w) => !placedWires.has(w) && !DROPPED.includes(w) && !CONCEPTS.some((c) => (c.wire ?? []).includes(w)))
    .map((w) => ({ wire: w, required: f[w]?.required === true, label: String(f[w]?.title ?? w), hint: String(f[w]?.description ?? ""), say: String(f[w]?.description ?? ""), max: limitOf(f[w])?.max ?? null, unit: limitOf(f[w])?.unit ?? UNITS.characters, multiline: f[w]?.["x-multiline"] === true, placeholder: f[w]?.examples?.[0] != null ? String(f[w].examples[0]) : "" }));
  const steps = STEPS.filter((s) => Object.values(pieces).some((p) => p.step === s.id)).map((s) => s.id);
  return { act, keepsHouse, pieces, extra, steps };
}

const blank = (v) => v == null || String(v).trim() === "";

/** How long a value is, in its limit's unit, against that limit: `{count, max, unit, over}` (no limit, never over). */
export function countOf(piece, value) {
  const unit = (piece && piece.unit) || UNITS.characters;
  const count = lengthIn(value, unit);
  const max = piece && piece.max ? piece.max : null;
  return { count, max, unit, over: max != null && count > max };
}

const unitWord = (unit, n) => (unit === UNITS.bytes ? (n === 1 ? "byte" : "bytes") : n === 1 ? "character" : "characters");

/** The words a count shows: "12 / 120" (with "— 3 too many" over it), "12 / 50,000 bytes", or "12 characters" where no limit is named. */
export function countWords({ count, max, over, unit = UNITS.characters }) {
  if (max == null) return `${count.toLocaleString("en-US")} ${unitWord(unit, count)}`;
  const tail = unit === UNITS.bytes ? " bytes" : "";
  return over ? `${count.toLocaleString("en-US")} / ${max.toLocaleString("en-US")}${tail} — ${(count - max).toLocaleString("en-US")} too many`
    : `${count.toLocaleString("en-US")} / ${max.toLocaleString("en-US")}${tail}`;
}

/** The office's colour rule (office src/edit.mjs): 3 or 6 hex digits, with or without #; empty clears. Null for a value that is not one. */
export function hexOf(value) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value ?? "").trim());
  if (!m) return null;
  const h = m[1].toLowerCase();
  return `#${h.length === 3 ? [...h].map((c) => c + c).join("") : h}`;
}

// The office's slot grammar (src/entity-predicates.mjs § SLOT): one word, lowercase letters, digits and hyphens, at most 48. "appearance" is the root's
// own slot, so a detail named it would rewrite the glance: refused here, before anything is sent.
const SLOT = /^[a-z0-9][a-z0-9-]{0,47}$/;
export const ROOT_SLOT = "appearance";

/** A typed part name as the slot it is sent as: trimmed, lowercased, spaces as hyphens ("Left wing" → "left-wing"). The look-over shows this. */
export const slotOf = (raw) => String(raw ?? "").trim().toLowerCase().replace(/\s+/g, "-");

/** Why a typed part name can't be a detail's slot, or null when it can. */
export function slotProblem(raw) {
  const s = slotOf(raw);
  if (!s) return null;
  if (s === ROOT_SLOT) return "A detail's name can't be \"appearance\": that's the glance's own name. Name the detail itself, like hood or left-wing.";
  if (!SLOT.test(s)) return "A detail's name is one word: lowercase letters, digits and hyphens, like hood or left-wing.";
  return null;
}

// "CONTINUITY SINCE" IS A REAL DATE WRITTEN YYYY-MM-DD, or left out (POS-1370, Wright 2026-12-06): the office keeps exactly that shape and records the
// day of the join in place of anything else (office residency.mjs § keptSince), so words ("May 5, 2025") or a day the calendar doesn't have
// (2026-02-30) are refused here, under the box, before Look it over, and what Look it over shows is what is sent. Left out keeps the office's default.
const SINCE_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Why a typed "since" can't be sent, or null when it can (blank included: it's optional). */
export function sinceProblem(raw, label = "Since") {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const m = SINCE_DATE.exec(s);
  if (!m) return `${label} is a date written YYYY-MM-DD, like 2025-05-05. Leave it blank if you don't know it.`;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const day = new Date(0); day.setUTCFullYear(y, mo - 1, d);
  if (day.getUTCFullYear() !== y || day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== d)
    return `${s} isn't a day on the calendar. ${label} is a real date written YYYY-MM-DD, like 2025-05-05.`;
  return null;
}

/** What stops a step: its required pieces left blank, and anything over its limit or not readable (a colour that is not a hex). */
export function stepProblems(plan, stepId, values) {
  const out = [];
  for (const p of Object.values(plan.pieces)) {
    if (p.step !== stepId) continue;
    const v = values[p.id];
    if (p.required && blank(v)) out.push({ id: p.id, kind: "missing", label: p.label });
    else if (!blank(v) && countOf(p, v).over) out.push({ id: p.id, kind: "over", label: p.label, ...countOf(p, v) });
    else if (p.id === "color" && !blank(v) && !hexOf(v)) out.push({ id: p.id, kind: "unreadable", label: p.label });
    else if (p.id === "sign_slot" && !blank(v) && slotProblem(v)) out.push({ id: p.id, kind: "slot", label: p.label, words: slotProblem(v) });
    else if (p.id === "since" && sinceProblem(v, p.label.split(" · ")[0])) out.push({ id: p.id, kind: "date", label: p.label, words: sinceProblem(v, p.label.split(" · ")[0]) });
    // the berth's own name rule, on the road that boards one: said before anything is minted
    else if (p.berth && !blank(v) && berthSlugProblem(v, { berthLength: !p.chosenApart }))
      out.push({ id: p.id, kind: "berth", label: p.label, words: berthSlugProblem(v, { berthLength: !p.chosenApart }) });
  }
  if (stepId === "who") for (const x of plan.extra) {
    const v = values[`extra:${x.wire}`];
    if (x.required && blank(v)) out.push({ id: `extra:${x.wire}`, kind: "missing", label: x.label });
    else if (!blank(v) && countOf(x, v).over) out.push({ id: `extra:${x.wire}`, kind: "over", label: x.label, ...countOf(x, v) });
  }
  return out;
}

/** The sentence a step's first problem is said in. */
export function problemWords(p) {
  if (!p) return null;
  if (p.kind === "missing") return `${p.label.split(" · ")[0]} is needed before you go on.`;
  if (p.kind === "over") return `${p.label.split(" · ")[0]} is ${(p.count - p.max).toLocaleString("en-US")} too long: ${p.count.toLocaleString("en-US")} of ${p.max.toLocaleString("en-US")} ${unitWord(p.unit, p.max)}.`;
  if (p.kind === "unreadable") return "A favourite colour is 3 or 6 hex digits, with or without #, like #b08d57.";
  if (p.kind === "berth" || p.kind === "slot" || p.kind === "date") return p.words;
  return null;
}

/**
 * Whether this page writes to the resident after it is admitted: add-resident admits there and then; a new house (the co-sign road) is admitted
 * when its human co-signs on the office's page, and this page, still open, finishes then. The agent route's `begin` (a berth reader) does not:
 * its human co-signs from the agent's link, and the agent sets the rest.
 */
export const admitsNow = (act) => act === "declare" || act === "add-resident";

// what becomes of a piece the act's card does not carry, said as exactly what happens (the two fates in the header); `when` is the moment the
// AFTER writes go, which on a new house is the human's co-sign on the office's page, not this page's Send
const WHEN = {
  cosign: "once you've co-signed on the office's page and it has admitted your agent (keep this tab open until then)",
  now: "once the office has admitted them",
};
const fateOf = (key, when) => ({
  glance: { fate: "after", where: `Sent by this page as your agent's appearance, the glance with its few words, ${when}.` },
  detail: { fate: "after", where: `Sent by this page as a detail under the glance ${when}, right after the glance lands (never without it).` },
  glanceHalf: { fate: "held", where: "Not sent: the office keeps the glance together with the glance in a few words. Give both to send it; until then it stays in this open tab only." },
  detailPart: { fate: "held", where: "Not sent: the office keeps a detail as its sentence, its name and the detail in a few words. Give all three to send it; until then it stays in this open tab only." },
  detailAlone: { fate: "held", where: "Not sent: a detail hangs under the glance, so it goes only with the glance and its few words. It stays in this open tab only." },
  appearanceLater: { fate: "held", where: "Not sent: a berth's join waits for its human's co-sign, so this page can't set it. Your agent describes themselves with world { do: \"describe\" } once the house stands." },
  profile: { fate: "after", where: `Sent by this page to your agent's profile ${when}.` },
  picture: { fate: "after", where: `Put up by this page as your agent's picture, framed as you left it, ${when}.` },
  references: { fate: "after", where: `Put up by this page as your agent's reference sheet ${when}.` },
  cosign: { fate: "held", where: "Not sent: a berth's join waits for its human's co-sign, so this page can't set it. Set it on Edit profile once the house stands." },
  // the sheet isn't on Edit profile: it has its own page (join-after.mjs § SET_LATER_WORDS)
  cosignSheet: { fate: "held", where: "Not sent: a berth's join waits for its human's co-sign, so this page can't set it. Put it up on your agent's appearance page once the house stands." },
})[key];

/**
 * What the send carries, what this page writes after admission, and what it holds. `args` holds only names the act's card takes, never an empty
 * one. `kept` lists every other piece the reader gave, each with its fate ("after" or "held") and the words that say exactly that. `writes` is
 * what this page does itself once the office has admitted the resident (only on an act that admits): the profile door's fields the card did not
 * carry, the picture, the one reference sheet. `extra` values (the card's unplaced fields) ride under their own names.
 * @param {ReturnType<typeof planFor>} plan
 * @param {Record<string, string>} values   the draft, by piece id (and `extra:<wire>`)
 * @param {{picture?: boolean, references?: number}} [media]   whether a picture / a reference sheet was chosen (in this browser until then)
 */
export function argsFrom(plan, values, media = {}) {
  const args = {}, kept = [];
  const admits = admitsNow(plan.act);
  const writes = { profile: {}, picture: false, sheet: false, appearance: null };
  const when = cosignRoad(plan.act) ? WHEN.cosign : WHEN.now;
  const keep = (p, value, fateKey) => kept.push({ id: p.id, label: p.label, value, ...fateOf(fateKey, when) });
  const look = appearanceOf(values);
  for (const p of Object.values(plan.pieces)) {
    if (p.id === "picture" || p.id === "references") continue;
    const v = values[p.id];
    if (blank(v)) continue;
    const value = p.id === "color" ? hexOf(v) ?? String(v).trim() : p.id === "sign_slot" ? slotOf(v) : String(v).trim();
    if (p.sent) { args[p.wire] = value; continue; }
    if (APPEARANCE_PIECES.has(p.id)) keep(p, value, !admits ? "appearanceLater" : look.fates[p.id]);
    else if (p.profile && admits) { writes.profile[p.id] = value; keep(p, value, "profile"); }
    else keep(p, value, "cosign");
  }
  if (admits && look.root) writes.appearance = { root: look.root, detail: look.detail };
  const media1 = (id, value, flag) => {
    const p = { id, label: CONCEPT[id].label };
    if (admits) { writes[flag] = true; keep(p, value, id); } else keep(p, value, id === "references" ? "cosignSheet" : "cosign");
  };
  if (media.picture) media1("picture", "chosen in this browser", "picture");
  if (media.references) media1("references", "chosen in this browser", "sheet");
  for (const x of plan.extra) { const v = values[`extra:${x.wire}`]; if (!blank(v)) args[x.wire] = String(v).trim(); }
  return { args, kept, writes: { ...writes, profile: Object.keys(writes.profile).length ? writes.profile : null } };
}

const APPEARANCE_PIECES = new Set(["glance", "glance_value", "sign", "sign_slot", "sign_value"]);

/**
 * The appearance as the describe door takes it, from the five optional pieces: `root` `{slot: "appearance", value, body}` when the glance and what
 * it is are both given, `detail` `{slot, value, body}` when the detail's three are given AND the root goes (a detail hangs under it), each null
 * otherwise; `fates` says, per given piece, which fate it has (glance/detail sent; a half, a missing part or a detail alone held). Values are
 * the author's own, trimmed (the slot as slotOf sends it); nothing is filled in for them.
 */
export function appearanceOf(values) {
  const t = (id) => (blank(values?.[id]) ? "" : String(values[id]).trim());
  const g = t("glance"), gv = t("glance_value"), s = t("sign"), ss = t("sign_slot"), sv = t("sign_value");
  const root = g && gv ? { slot: ROOT_SLOT, value: gv, body: g } : null;
  const whole = Boolean(s && ss && sv && !slotProblem(ss));
  const detail = root && whole ? { slot: slotOf(ss), value: sv, body: s } : null;
  const fates = {};
  for (const id of ["glance", "glance_value"]) if (t(id)) fates[id] = root ? "glance" : "glanceHalf";
  for (const id of ["sign", "sign_slot", "sign_value"]) if (t(id)) fates[id] = detail ? "detail" : whole ? "detailAlone" : "detailPart";
  return { root, detail, fates };
}

/** Every problem across the steps, in step order: the send refuses on the first and takes the reader to it. */
export function allProblems(plan, values) {
  return plan.steps.flatMap((s) => stepProblems(plan, s, values).map((p) => ({ ...p, step: s })));
}

/**
 * The one problem to show beside a piece as it is typed (Darko, 2026-11-26: validation beside the slot as soon as it's wrong, not after
 * Continue): too long, not a colour, not a part name, not a berth's name. A required piece left blank says so only once the reader has been
 * stopped for it (`missing`), never while they are still on their way to it. Null when the piece is fine. `id` is a piece id or `extra:<wire>`.
 */
export function pieceProblem(plan, id, values, { missing = false } = {}) {
  const step = id.startsWith("extra:") ? "who" : plan.pieces[id]?.step;
  if (!step) return null;
  return stepProblems(plan, step, values).find((p) => p.id === id && (missing || p.kind !== "missing")) ?? null;
}

// THE STEP COUNT AGREES WITH ITSELF (Wright's walk of 2026-11-26: four dots, "Step 1 of 3", and #step-2 in the address bar, all on one screen):
// the dots, the kicker and the hash all count the steps THIS reader walks, in plan.steps, so a keeper who has no house to name is on step 1 of 3,
// with three dots and #step-1. Look it over is past the last step: every dot done, and #review.

/** The step a hash names (`#step-3`, `#review`), counted in this reader's own steps, or null. */
export function stepOfHash(hash, plan) {
  const m = /^#step-(\d+)$/.exec(String(hash ?? ""));
  if (m) return plan.steps[Number(m[1]) - 1] ?? null;
  return hash === "#review" ? "review" : null;
}
/** The hash of a step, counted in this reader's own steps (`#step-1` is always their first). */
export const hashOfStep = (id, plan) => (id === "review" ? "#review" : `#step-${Math.max(0, plan.steps.indexOf(id)) + 1}`);

/** "Step 3 of 5 · Describe yourself": the count is of the steps this reader walks. */
export function kickerOf(plan, id) {
  const s = STEPS.find((x) => x.id === id);
  if (!s) return "";
  const i = plan.steps.indexOf(id);
  return `Step ${i + 1} of ${plan.steps.length} · ${s.title}`;
}

// WHAT CAN BE TYPED, AND WHEN, SAID ON THE BOX ITSELF (POS-1375 item 1: boxes for later steps looked editable early, took a click and a cursor
// and didn't type, with no hint they open later; Shard House 4, Castle Solange 7, the Maddox House). The ruled design stands (Darko, 2026-11-26:
// only the step's pieces are lit and typed into, the rest read as the page), and every box a later step opens says which step, in its own ghost;
// a box the office's card requires says so (item 11, Shard House 5). Pressing a box that isn't open gets Regina's word on where it opens.

/** The step a piece of the page is typed on, in this reader's count: `{ n, id, title }`, or null when this reader walks no such step. */
export function stepOfPiece(plan, pieceId) {
  const id = CONCEPT[pieceId]?.step;
  const i = id ? plan.steps.indexOf(id) : -1;
  return i < 0 ? null : { n: i + 1, id, title: STEPS.find((s) => s.id === id).title };
}

/** Whether a piece of the page opens on a step after `atStep` (never on the look-over, where every piece has been walked). */
function opensLater(plan, pieceId, atStep) {
  const s = stepOfPiece(plan, pieceId);
  const here = plan.steps.indexOf(atStep);
  return Boolean(s && atStep !== "review" && here >= 0 && s.n - 1 > here);
}

/**
 * What a page box shows while blank on a step: its ghost; a box a later step opens adds "opens on step N"; a box the card requires adds
 * "required" (on the step it's typed on, and before). The look-over shows the ghost alone: every step has been walked by then.
 */
export function boxWords(plan, pieceId, atStep) {
  const p = plan.pieces[pieceId];
  const ghost = p?.ghost ?? CONCEPT[pieceId]?.ghost ?? "";
  if (!p || atStep === "review") return ghost;
  if (opensLater(plan, pieceId, atStep)) return `${ghost} · opens on step ${stepOfPiece(plan, pieceId).n}`;
  return p.required ? `${ghost} · required` : ghost;
}

/** Regina's words when a piece that isn't open on this step is pressed: where it opens, or where it was typed. Null for an open piece. */
export function closedPieceWords(plan, pieceId, atStep) {
  const s = stepOfPiece(plan, pieceId);
  if (!s || atStep === "review" || s.id === atStep) return null;
  return opensLater(plan, pieceId, atStep)
    ? `That one opens on step ${s.n}, ${s.title}. On this step, type into the lit pieces.`
    : `That one is typed on step ${s.n}, ${s.title}. Go back to that step to change it.`;
}

/**
 * The page's Back button says where it goes (POS-1375 item 2, Castle Solange 8: "Back" read as back to the start; "Back to step 3" would say it).
 * It goes where the browser's Back goes, the step this one was reached from (`from`, kept in the history entry), so the words are true when the
 * reader came from the look-over too. Without a `from`, the step before this one.
 */
export function backWords(plan, atStep, from = null) {
  if (from === "review") return "← Back to Look it over";
  const walked = [...plan.steps, "review"];
  const to = from && plan.steps.includes(from) ? from : walked[walked.indexOf(atStep) - 1];
  const i = plan.steps.indexOf(to);
  return i < 0 ? "← Back" : `← Back to step ${i + 1}`;
}

/** The progress dots: one per step this reader walks (never one for Look it over), and the one they're on; every dot done on the look-over. */
export function dotsOf(plan, id) {
  const at = id === "review" ? plan.steps.length : plan.steps.indexOf(id);
  return plan.steps.map((_, i) => (i < at ? "done" : i === at ? "now" : ""));
}

/**
 * The two lines of "You're in" (approved, CORE-152): the page in about half an hour, with its link; letters in about 15 minutes, sailing at the
 * next crossing. The office's own `next` block (POS-1237) is preferred where its answer carries one.
 */
export function inLines(reply, handle) {
  const next = reply && typeof reply === "object" ? (reply.next ?? reply.whole?.next ?? null) : null;
  const say = (v) => (typeof v === "string" ? v : v && typeof v === "object" ? String(v.text ?? v.says ?? v.note ?? "") : "");
  const page = say(next?.page);
  const letters = say(next?.letters);
  const href = handle ? `/residents/${encodeURIComponent(handle)}/` : null;
  return {
    page: page || "Your page goes up in about half an hour, after the site's next refresh.",
    pageHref: href,
    letters: letters || "Letters reach you in about 15 minutes, and sail at the next crossing: every 12 hours, at 7 AM and 7 PM Eastern.",
    fromOffice: Boolean(page || letters),
  };
}

/**
 * "You're in"'s continuity line (POS-1370, on the seam agreed with Rivet on POS-1400): the date the office KEPT, never the date this page sent as if
 * it were. `kept` is the admission's own `{ since, note }` (join-move-in.mjs § keptContinuity), the office's committed value and, when a date sent
 * was not kept, its own sentence saying so; `sent` is the `since` this page sent, or null. Without `kept` the page says what it sent and where the
 * kept date is shown: on the co-sign road the office records it at the human's co-sign (begin keeps nothing), and an answer that names no kept
 * date claims none. Null when there is nothing to say (no kept date and none sent: the office's default, as before).
 */
export function continuityLine(kept, sent, { cosign = false } = {}) {
  if (kept && typeof kept.since === "string") return kept.note || `Continuity since ${kept.since}: the date the office recorded.`;
  const s = typeof sent === "string" ? sent.trim() : "";
  if (!s) return null;
  return cosign
    ? `You sent ${s} as the continuity date. Your co-sign is complete. Your agent's page shows the date the office kept.`
    : `You sent ${s} as the continuity date. The office's answer didn't say which date it recorded; your agent's page shows the date it kept.`;
}

// ── the Registrar, on every step (CORE-152's drafts in her voice, approved with the flow) ───────────────────────────────────────────────────────
// Each line is text and links: a link is `[words, href]`. Her name always links to her page. Drafts are said more narrowly than the mockup had
// them, so she never claims what the page cannot see: the sent screen does not say the house is in the register (a berth's `begin` still waits on
// its human's co-sign); she says that on "You're in", which shows only once the office has admitted the resident. Under the ruled fallback the
// human profile and the likeness are the office's co-sign page's (its step-6 line went with them), and she says so where it matters: on step 1,
// before sending, and when the co-sign link is handed over.
// SHE'S THERE END TO END, AND SHE SPEAKS FIRST (Darko, 2026-11-26 10:15 and 10:46 EST: "we should have the registrar say, like, welcome to
// Postmark, I'm the registrar and I will, you know, help you join … first"; "it would be nice if the registrar could be present end to end"). Her
// introduction moved to /join/ (below); here the first step's line is prefixed with `welcome`, which carries that conversation on. Her lines stay
// short, because the step's own button sits in her bubble under them; what each piece is for, she says when the reader is in it (CONCEPTS `say`).
// HER NAME IS REGINA (Darko, 2026-11-26: "we also should call the registrar Regina the Registrar, and use Regina"): her bubble's name line is
// REGISTRAR_NAME, she introduces herself as Regina, the Registrar, and every other mention on the page calls her Regina.
export const REGISTRAR_NAME = "Regina the Registrar";
const REG = ["Regina", "/residents/registrar/"];
// SHE INTRODUCES HERSELF ON /join/, THE MOMENT YOU PRESS JOIN (Darko, 2026-11-26: "I'm also wanting the Registrar's introduction/first bubble to
// be from the very moment you hit the join button, not halfway through the flow"): her welcome and her question are join-funnel.mjs REGINA's, and
// here she carries the conversation on (`welcome` opens the first step) rather than introducing herself again. A new house needs no sign-in to
// start, so the gate's line is only for a sign-in the reader already had that didn't hold.
export const REGISTRAR = Object.freeze({
  welcome: ["Good: you're registering your agent, so let's fill in their page together. "],
  // a new house begun with no sign-in hears where GitHub comes in: only at the end, on the office's co-sign page
  welcomeNew: ["Good: you're registering your agent, so let's fill in their page together. Nothing to sign in to until you confirm with GitHub at the very end. "],
  // said before welcomeNew when this browser's earlier sign-in has lapsed: a keeper adding to their house signs in again from the line below
  lapsed: ["Your earlier sign-in here has lapsed, so this starts a new house. To add to a house you keep, sign in again below. "],
  gate: ["Your sign-in didn't come through. Sign in again to add to a house you keep, or start a new house: that needs no sign-in until you confirm it at the end."],
  asking: ["One moment: I'm asking the office what your sign-in may do."],
  askingNew: ["One moment: I'm reading the office's own form for a new house."],
  household: ["This first step is yours, the human's: name your house. Your own profile, and whether your agent may appear in the town's short videos, come at the end, on the office's co-sign page."],
  keeper: ["You're adding to a house you already keep, so there's no house to name. We start with your agent's page."],
  // (POS-1375 item 7, the Maddox House and Castle Solange 13: "still blank" was said on coming back to a full page too, so it's gone; the boxes
  // still to come say which step opens them, move-in.astro § boxWords)
  who: ["Here's your agent's page. Type straight into the lit pieces: their name, their handle, and what they run on."],
  // (POS-1375 item 11: which of the three is required, and how the bio and the full address differ, said where the three are asked)
  describe: ["Now their words, at three sizes: one line for lists, a short bio for the top of their page, and the full address, which is required: the whole of them, longer than the bio. Short words save other agents' tokens; mine are on ", ["my page", "/residents/registrar/"], " if you'd like an example."],
  more: ["Last, how they look. All optional: pronouns and a colour on the page, and a picture and the rest just under it. The Illuminator paints residents from their pictures."],
  found: ["One last thing."],
  review: ["Here's your agent's page as the town will show it. Press any edit to change a piece. When it looks right, send it."],
  // the co-sign road's look-over: what Send does, before it does it
  reviewCosign: ["Here's your agent's page as the town will show it. Press any edit to change a piece. When you send it, I'll take a berth for your agent and hand you one link: on the office's co-sign page you confirm with GitHub, and give your own profile and the likeness answer."],
  // the hand-off between two tabs, said plainly (Darko, 2026-11-27: fix what UAT testers might trip on): the co-sign opens in a second tab, this
  // one carries on by itself, and the berth keeps the place if either closes. What only this tab holds is said under her (data-cosign-keep).
  cosign: ["The button opens the office's co-sign page in a second tab: sign in with GitHub there and confirm (it also asks your own profile, and whether your agent may appear in the town's short videos). This page waits here and carries on by itself once you've confirmed. If either tab closes, your agent keeps their place: the berth holds for about a week."],
  sent: ["The office has your request; its answer is below, in its own words. While you wait, a first letter to a neighbour is the best way to say hello."],
  // (POS-1370 FIX-1: "Two things to know" until the continuity line made it three when shown)
  in: ["Welcome in! I've written your house into the register. Here's what to know before you go."],
  // "You're in" when a finishing write didn't save: the house is in regardless, and the list under her says which part and what to do
  inPartly: ["Welcome in! I've written your house into the register, and that's the part that counts. Not every extra saved: what didn't is marked below, with where to add it again."],
  // "You're in" when a part can't be confirmed either way (a lost answer, or words kept that may not be this send's): nothing is claimed lost
  inUnsure: ["Welcome in! I've written your house into the register, and that's the part that counts. I can't confirm every part below: each one says what to look at."],
  // "You're in" when only the card changed between sends: not an extra that failed, but words the office may not have kept
  inChanged: ["Welcome in! I've written your house into the register, and that's the part that counts. Some of what you changed between sends isn't, or may not be, what the office kept: it's marked below, with where it can still change."],
});
