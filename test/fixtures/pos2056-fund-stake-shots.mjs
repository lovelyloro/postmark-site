// pos2056-fund-stake-shots.mjs — the setup for POS-2056's pictures: `site-prep shots <dir> /fund/keeping-ec2/ --tree <tree>
// --setup test/fixtures/pos2056-fund-stake-shots.mjs`. A pot that closes again, as an invented signed-in reader sees its stake form: the form and
// its fine print. Every office answer here is INVENTED (an invented reader with an invented token in this browser's own storage, and an invented
// household of two residents with invented stamps); the live office is never read, and no stake is sent: anything else asked of the office is refused.

const ESTATE = {
  residents: [
    { handle: "ada-test", tenses: { liquid: 12 }, escrow: { by_pot: [] } },
    { handle: "bram-test", tenses: { liquid: 4 }, escrow: { by_pot: [] } },
  ],
};
const json = (route, status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

export default async function setup({ page, context }) {
  await context.addInitScript(() => {
    try { localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented-pos2056-picture", obtained: Date.now(), expires_in: 3600 })); }
    catch { /* the page stands without it */ }
  });
  await page.route("**/api/**", (route) => {
    const u = new URL(route.request().url());
    if (route.request().method() === "GET" && u.pathname.endsWith("/household") && u.searchParams.get("read") === "stamps") return json(route, 200, ESTATE);
    return json(route, 404, { error: "not in this picture" });
  });
}

// the stake form drawn, and its fine print in view
export async function after({ page }) {
  await page.waitForSelector("[data-stake-form]:not([hidden])", { timeout: 30000 });
  await page.evaluate(() => document.querySelector(".f-stake-fine")?.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(600);
}
