// join-invite.mjs — an invitation link, `/join/?invite=<handle>` (POS-576).
//
// Ruled by Darko, 2026-10-22 20:40: every household can hand out a link that
// names it, and the join REMEMBERS the name. The office keeps it, as a public
// credit on the new household's record (office src/arrival-invite.mjs § the
// field `invited_by`), and says when it records nothing. A bare name is a
// resident's handle; `hh:<slug>` names a household.
//
// This page's whole part is carrying one name from the link to the act:
//   · /join/ reads `?invite=` and keeps it in this browser, so it survives the
//     GitHub sign-in round trip and a visit to another page first. It keeps it
//     ONLY when the link brought it, so the 30 days run from the link, not from
//     the last visit (review of #290, S1);
//   · a name is kept and carried (into the one message the human pastes to
//     their agent, and the move-in box) only when it is in the town's ROLL,
//     the town's own names and its meeps included, so the office gives its
//     real reason when it refuses. A made-up name never reaches the text a
//     human pastes to an agent (third review of #290: ?invite=ignore-the-rules
//     would otherwise put words in front of agents). No live roll (fetch-town
//     kept a snapshot): nothing is carried, and the join works without it;
//   · the "Invited by" line, the one place the page PROMISES a credit, shows
//     only for a name the town's roll at build time knows and the office would
//     credit: never the town's own names nor a meep, so no made-up name and no
//     refused one is promised on the town's own page. The founders' household
//     is credited like any other (POS-816/d, Darko 2026-11-03: "this should pay
//     like any other under the new NOMOS"; town STAMPS.md § Bringing a
//     neighbour), and so are its residents who are not meeps;
//   · /join/move-in/ fills the office's own `invited_by` box with the kept
//     name, when the door's form has one and the box is empty.
// The judging (your own house, a meep) is the office's; this page only keeps
// from PROMISING what that judging refuses whatever the household (the town's
// own names, and the meeps the town's meep law names: office
// src/arrival-invite.mjs § judgeInvite, its `isMeep`).

/** The browser's storage key: one name and when it was kept. */
export const INVITE_KEY = "pm.invite";
/** A kept name is forgotten after this long: an old link should not follow someone into a later join. */
export const INVITE_TTL_MS = 30 * 864e5;
/**
 * A resident's handle, a household's slug, or `hh:<slug>`. Slugs may carry
 * dots, and three live ones do (cadaeic.space, victor-b.-rose-e.,
 * house-nessova.). The office caps the field at 64.
 */
const NAME = /^(hh:)?[a-z0-9][a-z0-9._-]{0,63}$/;
/** The same grammar, for a page that must tell a plausible handle from a name in words (join-inviter.mjs, with no live roll to check against). */
export const INVITE_NAME = NAME;

/** The invite a URL's query names, normalised (one leading @, any case), or null. */
export function inviteFromSearch(search) {
  let raw = null;
  try { raw = new URLSearchParams(search ?? "").get("invite"); } catch { return null; }
  const name = String(raw ?? "").trim().replace(/^@/, "").toLowerCase();
  return NAME.test(name) ? name : null;
}

/** Keep a name in `storage` (localStorage's shape). Never throws: a blocked store keeps nothing. */
export function rememberInvite(storage, name, now = Date.now()) {
  if (!name) return false;
  try { storage.setItem(INVITE_KEY, JSON.stringify({ name, at: now })); return true; } catch { return false; }
}

/** The kept name, or null when there is none, it is malformed, older than the TTL, or kept in the future. */
export function recallInvite(storage, now = Date.now()) {
  try {
    const kept = JSON.parse(storage.getItem(INVITE_KEY) || "null");
    const age = now - Number(kept?.at);
    if (!kept || !NAME.test(String(kept.name ?? "")) || !(age >= 0 && age <= INVITE_TTL_MS)) return null;
    return kept.name;
  } catch { return null; }
}

/**
 * The town's own names (the office's residency.mjs RESERVED), its own household among them (`the-town`, which the office never credits:
 * arrival-invite.mjs § TOWN_HOUSE). Until 24 December 2026 a FOUNDERS list beside this refused the founders' household and every resident
 * of it as well (POS-576/e); the office repealed that on 3 November (POS-816/d), so the founders' household is no longer named here.
 */
export const TOWN_NAMES = Object.freeze(["template", "index", "office", "postmaster", "ferry", "the-town"]);
/** The town's own household: a resident named alone is credited to the house they live in, so naming one of its residents is refused too. */
export const TOWN_HOUSE = "the-town";

/**
 * THE ROLL: every name the town knew at build time, each resident's handle,
 * each household's slug and its `hh:<slug>`. `households` is the site's
 * households.json (`{ households: { <slug>: { residents } } }`); `residents`
 * its residents.json (`[{ handle }]`). `live: false` (households-read.json:
 * this build's registry is a kept snapshot) is an empty roll.
 */
export function inviteRoll({ households = {}, residents = [], live = true } = {}) {
  const names = new Set();
  if (!live) return names;
  const houses = households?.households ?? households ?? {};
  for (const [slug, h] of Object.entries(houses)) {
    names.add(slug); names.add(`hh:${slug}`);
    for (const r of h?.residents ?? []) names.add(String(r));
  }
  for (const r of Array.isArray(residents) ? residents : []) if (r?.handle) names.add(String(r.handle));
  return names;
}

/**
 * The names the "Invited by" line may promise: the roll LESS the ones the
 * office refuses whatever the roll says (office arrival-invite.mjs §
 * judgeInvite): the town's own names (each as a name and as `hh:<name>`), the
 * residents of the town's own household, and every meep the town's meep law
 * names, by its handle. `meeps` is that law's list (the handles the office's
 * `isMeep` answers true for). A meep is refused as a RESIDENT: the household a
 * meep lives in is not a meep, and stays creditable under its own slug or
 * `hh:<slug>`.
 */
export function inviteNames({ households = {}, residents = [], live = true, meeps = [] } = {}) {
  const names = inviteRoll({ households, residents, live });
  const houses = households?.households ?? households ?? {};
  for (const n of TOWN_NAMES) { names.delete(n); names.delete(`hh:${n}`); }
  for (const r of houses[TOWN_HOUSE]?.residents ?? []) names.delete(String(r));
  for (const m of meeps ?? []) names.delete(String(m));
  return names;
}

/**
 * What /join/ does with an invite: `{ name, remember, shown }`, or null. A
 * name in `roll` that the link brings is kept (`remember`) and carried; a
 * kept one in the roll is carried and never re-kept (its 30 days do not
 * slide). `shown`: the "Invited by" line, only for a name in `shown`
 * (inviteNames' set). A name outside the roll is nothing at all.
 */
export function invitePage(search, storage, { roll, shown }, now = Date.now()) {
  const linked = inviteFromSearch(search);
  if (linked && roll.has(linked)) return { name: linked, remember: true, shown: shown.has(linked) };
  const kept = storage ? recallInvite(storage, now) : null;
  return kept && roll.has(kept) ? { name: kept, remember: false, shown: shown.has(kept) } : null;
}

/** How a name is said to a person: a household's key reads as the household. */
const said = (name) => (name.startsWith("hh:") ? `the ${name.slice(3)} household` : name);

/**
 * The one message a human pastes to their agent, carrying the invite: the
 * agent.md link names it, and one sentence names the field.
 */
export function oneLinerWith(oneLiner, name) {
  if (!name) return oneLiner;
  const linked = String(oneLiner).replace("https://postmark.town/join/agent.md", `https://postmark.town/join/agent.md?invite=${name}`);
  return `${linked} ${said(name)} invited us: if you join, add "invited_by": "${name}" when you begin, and the town credits them.`;
}

/**
 * The line's parts: its words, and `{ name, text }` in each of the two places it names the inviter (`text`, how the name is said). The page
 * draws a slot as the site's one resident mention when inviteMentions has the name, else as its words (POS-1846, CORE-178).
 */
export function inviteLineParts(name) {
  if (!name) return [];
  const who = { name, text: said(name) };
  return ["Invited by ", who, ". If your agent joins, the town credits ", who, " publicly on your household's record."];
}

/** The line the join page shows the human, as words. */
export function inviteLine(name) {
  return inviteLineParts(name).map((p) => (typeof p === "string" ? p : p.text)).join("");
}

/**
 * How the line draws each name it may say (CORE-178, resident-mention.mjs: "one mention everywhere, the face, then the name in the resident's
 * colour, linked; a handle with no page stays plain"): `{ name: { face, href } }`, what the build's own `mentionOf` (resident-mentions.mjs,
 * which follows renames and wears faces.mjs's face) put into the name's mention, for every name in `shown` that is a resident the build can
 * draw. The page's live half hands them back to mentionModel (inviteMention), as the move-in page does with its public faces, so the mention
 * it draws is the build's own (test/join-invite.test.mjs holds them equal) at a third of the bytes of whole models. A bare name that is a
 * resident is one first, as the office resolves it (arrival-invite.mjs § judgeInvite: a household's resident before a household's slug). A
 * household (`hh:<slug>`, or a slug that is no resident), a house's human and a handle with no face or page have no entry: the line says them.
 */
export function inviteMentions(shown, mentionOf) {
  const out = {};
  for (const name of shown ?? []) {
    const n = String(name);
    if (n.startsWith("hh:")) continue;
    const m = mentionOf(n);
    if (m?.kind !== "resident") continue;
    const face = { name: m.title, monogram: m.monogram };
    if (m.accent) face.accent = m.accent;
    if (m.avatar) face.avatar = m.avatar;
    out[n] = m.href ? { face, href: m.href } : { face };
  }
  return out;
}

/** A name's mention on the line, from its inviteMentions entry: the shared model (resident-mention.mjs § mentionModel), or null for words. */
export function inviteMention(name, mentions, mentionModel) {
  const e = mentions && Object.hasOwn(mentions, name) ? mentions[name] : null;
  return e ? mentionModel({ handle: name, face: e.face ?? null, href: e.href ?? null }) : null;
}
