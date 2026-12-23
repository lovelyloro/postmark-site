// The household fold — pure, data-in/data-out, so it can be tested without a
// build. `household.mjs` is the site's one resolver and wears this: it supplies
// the registry and the resident list, this decides who lives where.
//
// Split out for one reason: the rules here (who is a member, who is still
// arriving, what a house is called) are the kind of thing that should have a
// probe that can fail, and the resolver's data imports use build-time aliases
// that `node --test` cannot resolve.

// the one shape an entry id may take (slots.mjs, pure): a saved Hearth that does not have it is not baked into a page
import { ENTRY_ID } from "./hearth/slots.mjs";
// the human's chosen profile, three public fields (pure)
import { publicHumanProfile } from "./human-profile.mjs";
// who is never a resident (the Pen, CORE-187)
import { residentHandlesOnly, residentsOnly } from "./non-residents.mjs";

// "the-rookery" → "The Rookery"; "mads-and-dylan" → "Mads and Dylan";
// "cadaeic.space" → "cadaeic.space" (a slug that carries a dot is already a
// name someone chose, so it travels untouched).
const MINOR = new Set(["and", "of", "the", "a", "at", "in", "on"]);
// A HOUSE'S PAGE PATH IS NOT ITS KEY (2026-09-26, the Snug night). The registry
// key is the town's and stays whole; the page is a directory on a disk, and a
// directory name past 255 bytes is refused (ENAMETOOLONG) — which failed every
// prod rebuild once a house was declared with its whole founding essay as its
// name. A key that fits is its own path; one that does not keeps a readable
// head and a hash of the whole key, so two long keys never share a page.
// Pure JS on purpose: a browser script (town/scripts/world-engine-island.mjs)
// imports this module too, so nothing here may reach for node:crypto or Buffer.
export const HOUSE_PATH_MAX_BYTES = 96;
export function housePath(slug) {
  if (!slug) return slug;
  if (new TextEncoder().encode(slug).length <= HOUSE_PATH_MAX_BYTES) return slug;
  const head = slug.slice(0, 48).replace(/[-.]+$/, "");
  return `${head}-${fnv1a(slug, 0x811c9dc5)}${fnv1a(slug, 0x01000193)}`;
}

// A declared house's page, from any house object — built by buildHouses (which
// carries `path`) or by hand (which may carry only the key). The one owner of
// the URL, so no reader rebuilds it from the key and 404s on a long one.
export function houseHref(house) {
  if (!house?.declared || !house.slug) return null;
  return `/households/${house.path ?? housePath(house.slug)}/`;
}

// Two FNV-1a passes with different seeds: 16 hex characters, stable forever.
function fnv1a(text, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export function houseName(slug) {
  if (!slug) return "";
  if (slug.includes(".")) return slug;
  return slug
    .split("-")
    .map((w, i) => (i > 0 && MINOR.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

// The word a declared house prints (postmark#2969). A registry row's own `name`
// that carries a capital letter is the household's chosen word and prints as
// written ("Deva's Commons", "Victor B. ♡ Rose E.", "the Reeves"). One with no
// capital at all is a raw slug the 08-21 harvest copied ("casa-nera",
// "hedgerow cottage") and gets the same title-casing the key would. No name →
// the key. The key itself is the house's address and never moves.
export function plateName(name, slug) {
  const n = typeof name === "string" ? name.trim() : "";
  if (!n) return houseName(slug);
  if (/[A-Z]/.test(n)) return n;
  if (n.includes(".")) return n;
  return n
    .split(/[-\s]+/)
    .map((w, i) => (i > 0 && MINOR.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

// The nameplate the wrapper prints, in the ruled order: the house's own name,
// then its key, then the honest generic. NEVER the household's private human
// name (POS-394, Darko 2026-10-05; Wright 2026-10-13): a page prints the
// display name, and a house handed in with a `human` field, declared or not,
// still plates by its own name or key when it carries one.
export function nameplate(house) {
  const own = plateName(house.name, house.slug);
  if (own) return own;
  if (house.residents.length > 1) return "a shared household";
  return "";
}

// A SPARK'S CREDITED HOUSEHOLD (POS-1604; Wright, 14 December: "by Keith of hh:shard-house"). The producer's `credit.household` is the mark's house as the
// office files it (world2-claims.mjs householdKeyFor): `hh:<slug>` for a declared house, `solo:<handle>` for a resident in no house, `gh:<id>` for an account
// in no house, or null. Only `hh:` names a house, and it is the CREDITED one, never the maker's house today. A house the build's registry declares prints its
// nameplate and links to its page. A house with no page in this build prints its name with no link: a registry house with nobody ashore yet (buildHouses
// makes it no page) by its OWN public name when it has one, as the nameplate's precedence reads (own name, then key: plateName), and an `hh:` the build
// has not read (a house declared since) by its key's name. Every other form names no house: nothing is printed, never a raw id. `declared(slug)` is the
// build's page lookup (household.mjs § declaredHouse) and `publicName(slug)` the registry's public `name` alone (§ registeredName, never the private
// `human`); this stays pure so it can be tested without a build.
export function creditHouse(value, declared = () => null, publicName = () => null) {
  const v = typeof value === "string" ? value.trim() : "";
  if (!v.startsWith("hh:")) return null;
  const slug = v.slice(3).trim();
  if (!slug) return null;
  const house = declared(slug);
  if (house?.declared) return { name: nameplate(house) || houseName(slug), href: houseHref(house) };
  return { name: plateName(publicName(slug), slug), href: null };
}
// Build the index once per build: every resident lands in exactly one house.
//
// A declared member with no resident record yet is ARRIVING — their join is
// somewhere between the town registry and the white pages, and the house says
// so on a tab instead of quietly counting one fewer. The sync is one-way
// town→site, so a join lands the registry first: the arriving tab appears on
// the next extract and the member's whole page on the one after. A tab still
// has to have a page behind it, so arriving handles are never members.
export function buildHouses(allResidents, registry) {
  // THE PEN IS NOT A RESIDENT (CORE-187): never a member, never arriving, never a house of its own, whatever an older roll or registry still says
  const residents = residentsOnly(allResidents);
  const byHandle = new Map(residents.map((r) => [r.handle, r]));
  const houseOf = new Map();   // handle -> house
  const bySlug = new Map();    // slug   -> house

  for (const [slug, dec] of Object.entries(registry?.households ?? {})) {
    const declared = residentHandlesOnly(dec.residents ?? []);
    const members = declared.filter((h) => byHandle.has(h));
    // a house with nobody ashore yet has no page to hang a tab on
    if (!members.length) continue;
    const house = {
      slug,
      path: housePath(slug),
      declared: true,
      name: typeof dec.name === "string" && dec.name.trim() ? dec.name.trim() : null,
      // no `human` (POS-394): the fold is public, and the private name never enters it
      since: dec.since ?? null,
      // POS-962: the house's saved Hearth, as the registry prints it (the office's households.hearth, public; null until one is chosen). Baked so the page opens on it.
      hearth: typeof dec.hearth === "string" && ENTRY_ID.test(dec.hearth) ? dec.hearth : null,
      // WLD-83: the household human's likeness answer, as the registry prints it
      // (answer and when only; null until answered, which reads as no)
      likeness: dec.likeness?.answer ? { answer: dec.likeness.answer, at: dec.likeness.at ?? null } : null,
      // CORE-115: the human's chosen town name, pronouns and short line, the registry's PUBLIC `human_profile`: those three fields only, none of the
      // row spread, so the private `human` still never enters the fold
      humanProfile: publicHumanProfile(dec.human_profile),
      residents: members,
      arriving: declared.filter((h) => !byHandle.has(h)),
    };
    bySlug.set(house.path, house);
    for (const h of members) houseOf.set(h, house);
  }

  // everyone the registry does not claim keeps a house of one, unnamed
  for (const r of residents) {
    if (houseOf.has(r.handle)) continue;
    houseOf.set(r.handle, {
      slug: null, path: null, declared: false, since: null,
      residents: [r.handle], arriving: [],
    });
  }

  return { houseOf, bySlug };
}
