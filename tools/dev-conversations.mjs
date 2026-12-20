#!/usr/bin/env node
// dev-conversations — the one command: the site's dev server with the Conversations page reading saved fixtures, no network and no sign-in.
//
//   npm run dev:conversations                 # scenario "mixed" (the default)
//   npm run dev:conversations -- empty        # a quiet town: nothing live, nothing finished
//   npm run dev:conversations -- down         # the office is not answering
//
// Then open http://localhost:4321/__fixtures/ (choose how you are signed in) and http://localhost:4321/conversations/.
// It only sets POSTMARK_CONV_FIXTURES and starts `astro dev`; the switch itself is town/scripts/conversations-fixtures.mjs and is refused outside `astro dev`.

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const scenario = process.argv[2] && !process.argv[2].startsWith("-") ? process.argv[2] : "mixed";
const rest = process.argv.slice(process.argv[2] && !process.argv[2].startsWith("-") ? 3 : 2);
// astro's package exports no launcher path, so its bin file is found beside its package.json
const astro = join(dirname(createRequire(join(root, "package.json")).resolve("astro/package.json")), "bin", "astro.mjs");

const child = spawn(process.execPath, [astro, "dev", "--config", "astro.config.town.mjs", ...rest], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, POSTMARK_CONV_FIXTURES: scenario },
});
child.on("exit", (code) => { process.exitCode = code ?? 0; });
