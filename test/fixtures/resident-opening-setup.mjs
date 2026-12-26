// resident-opening-setup.mjs — the saved scene for POS-1886's pictures (site-prep shots --setup; STAR-221).
//
// `site-prep shots <dir> /residents/<handle>/ /residents/<handle>/#window --tree <site tree> --setup test/fixtures/resident-opening-setup.mjs`
// draws the build's own resident page as THAT RESIDENT'S OWNER sees it: before any script runs, the lens's list of held handles
// (`pm.oauth.handles`, the one thing Household.astro's opening reads to know the page is yours) names the resident the address names. It is an
// INVENTED sign-in: no token, no account, no credential, and every office request is refused (site-prep aborts whatever leaves the preview's own
// origin, and this module answers the office's /api/ addresses itself with a refusal). `after` writes what the page opened with into the
// browser console, for the receipt: how far it is scrolled, the tab showing and its open cards.

const handleOf = (path) => decodeURIComponent((/^\/residents\/([^/?#]+)\//.exec(String(path)) ?? [])[1] ?? "");

export default async function ({ page, context, path }) {
  const handle = handleOf(path);
  await context.route("**/api/**", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ defect: "invented: no office in a saved scene" }) }));
  if (handle) await page.addInitScript((h) => { try { localStorage.removeItem("pm.oauth.token"); sessionStorage.setItem("pm.oauth.handles", JSON.stringify([h])); } catch {} }, handle);
}

export async function after({ page, path, size }) {
  await page.waitForTimeout(700);
  const now = await page.evaluate(() => {
    const rest = [...document.querySelectorAll(".res-rest[data-member]")].find((e) => !e.hidden) ?? null;
    return { y: Math.round(scrollY), tab: rest?.getAttribute("data-member") ?? null,
      open: rest ? [...rest.querySelectorAll('[data-card-open][aria-expanded="true"]')].map((c) => c.getAttribute("data-card-open")) : [] };
  });
  console.log(`resident-opening scene ${path} at ${size}: ${JSON.stringify(now)}`);
}
