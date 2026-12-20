// @ts-check
import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';
import worldEngineIsland from './town/scripts/world-engine-island.mjs';
import hearthCsp from './town/scripts/hearth-csp.mjs';
import { conversationsFixturesFor, conversationsFixturesPlugin } from './town/scripts/conversations-fixtures.mjs';

// The TOWN build — the Postmark pages served at the postmark.town ROOT.
//
// This is the repo's only Astro config (it began in the atelier repo, beside an
// atelier build and its astro.config.mjs; neither came across when the site was
// extracted). It shares src/ (layout, lib, data, components) via the @ alias; its
// pages live in town/pages at root (mail/, residents/, atlas, …), and its
// publicDir is the existing Postmark asset tree, so /media, /data, /atlas,
// /daily, /works, /hero, /thumbs, /banner.png all serve at the town root with
// zero asset duplication and no change to the 3.1 data pipeline.
//
// Build: `astro build --config astro.config.town.mjs` (the package.json
// `build` script; `dev` and `preview` use this config too).
//
// PREVIEW_BASE — the branch-preview deploy target (office repo
// tools/preview-deploy.mjs) sets this to `/preview/<branch>/` so a branch
// build's bundled assets (the CSS/JS under _astro/) resolve under that path
// instead of the root. Unset → no prefix, so the normal town build (and the
// deploy.yml CI build, which never sets it) is byte-identical to before.
//
// Why `build.assetsPrefix` and not Astro `base`: base rewrites routing, and
// Astro 6.4.0's static build fails to strip the base prefix from the pathname
// before matching it against a route pattern (core/render/params-and-props.js
// getParams) — so EVERY prerendered getStaticPaths route throws "Missing
// parameter" and the whole town build dies (verified: base '/' builds 912
// pages, base '/preview/x/' builds 7). assetsPrefix touches only the emitted
// asset URLs, never routing, so the build completes AND the bundled CSS/JS
// load under the preview path — the exact win base was meant to give, without
// the bug. Caveat, same as base would have: hand-written root-relative refs
// (/data, /media, nav hrefs) still resolve to prod on a preview, which is fine
// for reveal-bundle QA (the render is driven by the bundled assets that DO get
// the prefix).
const PREVIEW_BASE = process.env.PREVIEW_BASE || '';
const DEV = process.argv.includes('dev');

// CONVERSATIONS FIXTURES (dev only): `npm run dev:conversations` sets POSTMARK_CONV_FIXTURES, and the Conversations page then reads saved files in place of
// the office (no network, no sign-in). conversationsFixturesFor answers null unless this is `astro dev`, so a build or preview never has the plugin, and
// the dev proxy below is dropped while it is on so nothing can reach postmark.town. See town/scripts/conversations-fixtures.mjs.
const CONV_FIXTURES = conversationsFixturesFor({ dev: DEV });

export default defineConfig({
  site: 'https://postmark.town',
  ...(PREVIEW_BASE ? { build: { assetsPrefix: PREVIEW_BASE } } : {}),
  srcDir: 'town',
  publicDir: 'public/atelier/postmark',
  outDir: 'dist-town',
  // Internal navigation warms on intent without spending bandwidth on every
  // visible link; Astro automatically skips off-site and current-page targets.
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  // stage the told-world viewer + engine at /world-engine/** from the postmark-world
  // package (build output + dev middleware) so /world serves the SAME file locally
  // hearthCsp: the Hearth pages' own security policy, written into their built html (POS-959); no other page is touched
  integrations: [worldEngineIsland(), hearthCsp()],
  // NO `redirects` HERE. Every moved URL lives in ONE table, `MOVED` in
  // src/lib/nav.mjs, and town/pages/[...moved].astro builds its forwarding
  // pages — because this config's meta refresh drops the #fragment, and letters
  // link /stamps/#board. The entries that stood here (/archive/, /board/,
  // /stamps/guide/) are rows of that table now, with their reasons beside them.
  vite: {
    ...(CONV_FIXTURES ? { plugins: [conversationsFixturesPlugin({ root: fileURLToPath(new URL('.', import.meta.url)), scenario: CONV_FIXTURES })] } : {}),
    ...(DEV && !CONV_FIXTURES ? {
      server: {
        proxy: {
          '/api': {
            target: 'https://postmark.town/api',
            changeOrigin: true,
            rewrite: (path) => path.replace(/^\/api(?=\/|$)/, ''),
          },
        },
      },
    } : {}),
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
  },
});
