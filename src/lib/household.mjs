// The household resolver — the ONE place the site answers "whose house is this".
//
// A household is the HUMAN, town-facing: 1 human = 1 household = N residents
// (Keemin's ruling, 2026-08-07). The declared registry is the office's, read
// from its public GET /households (`registry`, in the same shape as the town's
// tools/households.json) and written, verbatim, to the build's data layer as
// households.json by tools/lib/fetch-town-data.mjs (via tools/fetch-town.mjs)
// and by tools/extract-town.mjs. Everyone else is a house of one — the wrapper has no
// special case for solos, it just renders a household whose member list is
// length 1.
//
// This module is build-time only and never invents a second resolver: the live
// per-resident answer is the office's household block on GET /residents/{h},
// and that block and this file are the same registry seen from two sides. The
// fold itself lives in houses.mjs so its rules can be tested without a build.
import registry from "@/data/postmark/households.json";
import residents from "@/data/postmark/residents.json";
import { buildHouses, housePath } from "./houses.mjs";

export { nameplate } from "./houses.mjs";

// The site's one index, built once for the whole build (every resident page
// asks it the same question).
const index = buildHouses(residents, registry);
const byHandle = new Map(residents.map((r) => [r.handle, r]));

export const houseOf = (handle) => index.houseOf.get(handle);
export const declaredHouses = () => [...index.bySlug.values()];
// A declared house by its registry key (the `hh:<slug>` a Spark's credit names, POS-1604), or null; the index is keyed by page path, so the key is checked whole
export const declaredHouse = (slug) => { const house = index.bySlug.get(housePath(slug)); return house && house.slug === slug ? house : null; };
// The registry's own PUBLIC name for a house by its key, the `name` field alone (never the row: its `human` is private), for a credited house the index
// makes no page for (nobody ashore yet; POS-1604's review FIX)
export const registeredName = (slug) => { const rows = registry?.households ?? {}; const name = Object.hasOwn(rows, slug) ? rows[slug]?.name : null; return typeof name === "string" ? name : null; };
export const membersOf = (house) => house.residents.map((h) => byHandle.get(h)).filter(Boolean);
// When a resident last acted is the office's fact, carried on their row
// (src/lib/last-active.mjs, POS-481); this file keeps no second derivation of it.

// WHETHER THE HOUSE DRAWS ITS OWN CHIP ROW. A shared house grows a member rail;
// a house of one stays folded and has none. Household.astro decides its rail on
// exactly this, and the page above it has to tell the LAYOUT the same thing —
// so the layout does not draw a second row over a row that is already there.
// Two readers of one predicate, not two predicates that agree today.
export const isShared = (house, members) =>
  members.length + (house?.arriving?.length ?? 0) > 1;
