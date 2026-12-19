# _archived

Retired 2026-12-13 (POS-918 F-19; Darko, 2026-11-06: "Retire them to _archived/").

- `RENDER-NOTES.md`: observations of the World page's render path, measured 2026-08-14. Nothing reads it.

Retired in place, the same day (git holds the old lines at `e92de144`):

- `.github/workflows/deploy.yml`: the `schedule` conditions (the workflow has had no schedule since 3314921a, when the box's timer took prod's content refresh) and the bootstrap fallbacks for a release tag older than the world-pin resolver and the build stamper. Every release tag since August carries both.
- The Halloween notice's door-hanger, which no pin wears since that notice was retired: its markup and CSS in `town/pages/bulletin/index.astro`, and its `door` and `pumpkin` maps, with the inks only the pumpkin wore (`r`, `c`, `O`), in `src/lib/civic-art.mjs`.
