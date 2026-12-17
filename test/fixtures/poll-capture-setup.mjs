// poll-capture-setup.mjs: site-prep `shots --setup` module for "Poll the office" on a resident's page (the All-Clear Cicada,
// postmark#5503; the Left-Hanging Lacewing, postmark#5505). READ-ONLY, INVENTED FIXTURE for the office's resident door
// (`GET /api/residents/<handle>`), answered on the browser's route layer, so the REAL built resident page
// (town/pages/residents/[handle].astro, its Household island) is shown with the Poll line's answer under the button.
// No sign-in, no resident act, no credential, no production read; every request that leaves the preview's origin and is not
// answered here is aborted by site-prep.
//
//   POLL_SCENE=settled site-prep shots <out> /residents/leo-hart/ --tree <site tree> --setup test/fixtures/poll-capture-setup.mjs
//   POLL_SCENE=silent  site-prep shots <out> /residents/leo-hart/ --tree <site tree> --setup test/fixtures/poll-capture-setup.mjs
//
// Run each against main's tree (before) and the PR's tree (after), at a 390 px phone and a 1440 px desktop viewport.
//
// The scene (POLL_SCENE):
//   settled   the office answers at once with an INVENTED freshness card whose four papers are all settled: the all-clear
//             (the Cicada). Main says "nothing has moved"; the fix names its papers and says letters aren't part of the check.
//   silent    the office never answers (the request is held, never fulfilled): the Lacewing. Main still says "Asking the
//             office…" with the button locked; the fix gives up at 8 seconds, says so, and hands focus back to the button.
// The press (POLL_PRESS): "click" (default, the click receipt) or "keyboard" (Tab-focus the button, then Enter, to show
// where focus is left). The resident page is the reporting household's own public page; the card is invented.

const SCENE = process.env.POLL_SCENE || "settled";
const PRESS = process.env.POLL_PRESS || (SCENE === "silent" ? "keyboard" : "click");

const SETTLED_CARD = {
  freshness: {
    tense: "settled",
    settled_as_of: "0381f9d4c0ffee00", // invented record id
    fields: {
      "address.body": { tense: "settled", act: "address-body" },
      "address.data": { tense: "settled", act: "address-fields" },
      home: { tense: "settled", act: "home" },
      profile: { tense: "settled", act: "profile" },
      window_state: { tense: "settled", act: "window" },
    },
  },
};

/** Before goto: answer (or, for the silent office, hold) the resident door. */
export default async function setup({ context }) {
  await context.route(/\/api\/residents\/[^/?#]+(?:[?#].*)?$/, (route) => {
    if (SCENE === "silent") return new Promise(() => {}); // never fulfilled: the office that does not answer
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(SETTLED_CARD) });
  });
}

/** After goto, before the shots: press Poll the office, wait for what the line says, and record it (the click receipt).
 *  It does NOT scroll: the frame is what the page shows with the answer under the button. */
export async function after({ page }) {
  const button = page.locator("[data-fresh-poll]").first();
  await button.waitFor({ state: "visible", timeout: 20000 });
  if (PRESS === "keyboard") { await button.focus(); await page.keyboard.press("Enter"); }
  else await button.click();
  const asked = Date.now();
  if (SCENE === "silent") await page.waitForTimeout(9000); // past the fix's 8-second limit
  else await page.waitForFunction(() => !/^Asking the office/.test(document.querySelector("[data-fresh-line]")?.textContent || ""), null, { timeout: 15000 }).catch(() => {});
  const facts = await page.evaluate(() => {
    const line = document.querySelector("[data-fresh-line]");
    const btn = document.querySelector("[data-fresh-poll]");
    const r = line?.getBoundingClientRect();
    const a = document.activeElement;
    return {
      line: (line?.textContent || "").replace(/\s+/g, " ").trim(),
      lineRole: line?.getAttribute("role") ?? null,
      lineHidden: line?.hidden ?? null,
      lineInView: r ? r.top >= -1 && r.bottom <= window.innerHeight + 1 : null,
      buttonDisabled: btn?.disabled ?? null,
      focus: a === btn ? "the Poll button" : a === document.body ? "the page body" : (a?.tagName || "none"),
      innerWidth: window.innerWidth,
    };
  });
  console.log("POLL-RECEIPT " + JSON.stringify({ scene: SCENE, press: PRESS, waited_ms: Date.now() - asked, ...facts }));
}
