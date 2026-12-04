// pos1338-idea-stages.mjs — camera-only setup for `site-prep shots` (POS-1338).
//
//   site-prep shots <out> '/town/#ideas' --tree <site tree> --setup tools/qa/pos1338-idea-stages.mjs
//
// The Think Tank draws every idea MARK the chest holds, and those (a hundred
// and more) bury the idea POST groups this issue is about. After the page has
// loaded, this folds away the legacy mark groups (the chest's road) so the post
// stages stand in one frame. It changes nothing but what the camera sees: no
// data, no request, no source. The pictures built with it are FIXTURE PICTURES
// of the Think Tank's post headings, not live UAT and not a conversion receipt.

const POST_WORDS = ["posted", "shaping", "implementing", "testing", "integrating", "preparing launch", "launched", "declined", "duplicate",
  // the superseded words, so a BEFORE picture folds the same way
  "shaped", "built", "tested", "integrated", "in conversation", "ruled in", "building", "shipped"];

export async function after({ page }) {
  const folded = await page.evaluate((words) => {
    let n = 0;
    for (const lab of document.querySelectorAll("#ideas p.m-lab")) {
      const grid = lab.nextElementSibling;
      if (words.includes(lab.textContent.trim()) || !grid?.classList.contains("m-grid")) continue;
      lab.style.display = "none"; grid.style.display = "none"; n += 1;
    }
    return n;
  }, POST_WORDS);
  console.log(`pos1338-idea-stages: folded ${folded} legacy mark group(s) from the camera`);
  await page.evaluate(() => document.getElementById("ideas")?.scrollIntoView());
}
