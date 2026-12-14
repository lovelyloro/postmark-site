# test/_archived

Retired 2026-12-13 (POS-918 F-19; Darko, 2026-11-06: "Retire them to _archived/"). These tests held only the retired Halloween decoration (`src/lib/_archived/`, `src/components/_archived/`).

Each keeps its name with `.retired` added: `node --test` runs every `*.test.mjs` anywhere and every `.mjs` under a `test/` folder, so a retired test under its old name would still run.

- `halloween-down.test.mjs.retired`: the decoration's end on 2026-11-01. Its Mists-only control (the pinned world's Mists stand at 288 and are withdrawn from 289) moved to `../mists-season.test.mjs`.
- `halloween-frame.test.mjs.retired`: the Halloween frame.
