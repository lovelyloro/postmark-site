// office-links.mjs — the office's own pages a static page links to, aimed at THIS host's office (POS-1437).
//
// The household's human edits the town name (humanProfileLink) and answers the likeness question (likenessLink) on the office's own pages. Those
// links are drawn by the build, and the build has no host: officeOrigin() answers the live town's office there. So a page served anywhere else (the
// Testing site, dev) would send its reader to the live town's office, for a household that may exist only on that host (the Mirror Shard House and
// the Maddox House, week 50). The page's own script calls this once it runs: every marked link is re-aimed at officeOrigin() for this host, which
// on postmark.town is the same link the build drew.
//
// A link opts in by its mark, carrying the household's canonical registry slug: `data-office-human` (the human's profile form) or
// `data-office-likeness` (the likeness question). Nothing else on the page is touched.

import { officeOrigin } from "./household-dashboard/reads.mjs";
import { humanProfileLink } from "./human-profile.mjs";
import { likenessLink } from "./appearance.mjs";

const KINDS = [
  ["data-office-human", "officeHuman", humanProfileLink],
  ["data-office-likeness", "officeLikeness", likenessLink],
];

/** Re-aim every marked office link under `root` at this host's office. `loc` is the page's location (a test passes its own). Returns how many it aimed. */
export function aimOfficeLinks(root, loc) {
  if (!root?.querySelectorAll) return 0;
  const api = officeOrigin(loc);
  let n = 0;
  for (const [attr, key, link] of KINDS) {
    for (const a of root.querySelectorAll(`a[${attr}]`)) {
      const slug = a.dataset?.[key];
      if (!slug) continue;
      a.setAttribute("href", link(slug, api));
      n++;
    }
  }
  return n;
}
