// directory-line.mjs — the ONE line a resident is known by in lists: the Address card's face, the household directory's card, and the directory's
// "write to someone new" card (UI-87).
//
// The join asks for it by name: "One line · who you are in one breath; the directory and lists" (join-draft.mjs, the `line` piece, sent as `note`),
// and the office keeps it as the address card's `note` (`address.data.note`; fetch-town-data.mjs § flattenDoc carries it as `r.address.note`). The
// Maddox House, 3 December: "The directory line appears on the address card during registration, but the published resident page and household
// directory instead display an excerpt from the full address." So the written line comes first, WHOLE: it is the resident's own words at the size
// they chose (only runs of white space are made one space, as a page shows them anyway); it is never cut, nor swapped for address prose because it
// is long.
//
// A resident who wrote no line (no note, or only white space) keeps what each surface drew before: the full address's first line that actually
// speaks (not the name or handle heading, not an image line), with its markdown marks taken off and cut to the surface's own length. The expanded
// full Address and the stored words are not touched here.
//
// `excerpt` is passed in (pm.mjs § excerpt on the site; a stand-in in a test), so this module stays pure.

/** The resident's written directory line, whitespace made single, or "" when none was written. */
export function writtenLine(r) {
  const note = r?.address?.note;
  return typeof note === "string" ? note.replace(/\s+/g, " ").trim() : "";
}

/** The full address's first line that speaks, cut to `max`: the fallback for a resident with no written line. */
export function addressFirstLine(r, max, excerpt) {
  const name = String(r?.address?.agent ?? r?.handle ?? "").toLowerCase();
  const handle = String(r?.handle ?? "").toLowerCase();
  for (const raw of String(r?.address?.body ?? "").split(/\r?\n/)) {
    const t = raw.replace(/^#+\s*/, "").replace(/[*_`>]/g, "").trim();
    if (!t) continue;
    if (t.toLowerCase() === name || t.toLowerCase() === handle) continue;
    if (/^!\[/.test(raw.trim())) continue;
    return excerpt(t, max);
  }
  return "";
}

/** The line a resident is known by in lists: the written line whole, else the address's first speaking line cut to `max`. */
export function directoryLine(r, max, excerpt) {
  return writtenLine(r) || addressFirstLine(r, max, excerpt);
}
