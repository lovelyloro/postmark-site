# tools/_archived

Retired 2026-12-13 (POS-918 F-19; Darko, 2026-11-06: "Retire them to _archived/").

- `redirect-matrix.sh`: the 3.2 cutover's check that every `/atelier/postmark/*` page 301s to postmark.town. The cutover is done, and nothing runs it.

Retired in place, the same day (the code is gone from its file; git holds it at `e92de144`):

- `../extract-town.mjs --legacy-data`: the break-glass path that wrote the structured `src/data/postmark/*.json` from a town checkout. Nothing passes the flag: the box's `site-refresh.sh` and every workflow run the API-fed build (`tools/fetch-town.mjs`).
