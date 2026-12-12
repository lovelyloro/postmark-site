// front-hero-human.test.mjs — POS-1421 item 4: the signed-in front page greets the household's human by the town name they chose.
//
//   node --test test/front-hero-human.test.mjs
//
// LAW (POS-1421 item 4, Facet's read of 7 December): 'The signed-in hero always prints resident-name + "'s human", ignoring public
// `human_profile.town_name`.' The Maddox House: the signed-in homepage "welcomes me as …'s human rather than using my registered town name".
// The repair and this harness are Site #587's (week 50, merged e0d5bf00; test/visitor-landing.test.mjs there), carried to week 53 (Jetto,
// 12 December: the tester-thread repairs ride train/2026-w53). Week 53's hero names a resident with CORE-178's mention bridge, falling back to a
// plain link without it; the human-name branch comes before both.
//
// The greeting is the front page's inline script (define:vars, so nothing can import it): its own source is lifted and RUN here against
// stand-in elements, with invented households. The code under test is the committed source; only the DOM is a stand-in.
// Falsifier: the page without the repair greets "Ash’s human", and the first test goes red.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PAGE = readFileSync(fileURLToPath(new URL("../town/pages/index.astro", import.meta.url)), "utf8");

const HERO_SCRIPT = (() => {
  const s = PAGE.replace(/\r\n/g, "\n");
  const all = [...s.matchAll(/<script is:inline define:vars=\{\{ heroLens, YOUR_HOUSEHOLD \}\}>\n([\s\S]*?)\n\s*<\/script>/g)];
  return all.length === 1 ? all[0][1] : null;
})();
function runHero(heroLens, handles, { reduced = false, bridge = null } = {}) {
  const el = (attrs = {}, html = "") => {
    const e = { attrs: { ...attrs }, kids: html ? [html] : [], html, slides: 0, href: "", title: "",
      getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }, setAttribute(n, v) { this.attrs[n] = String(v); }, removeAttribute(n) { delete this.attrs[n]; },
      append(...ns) { this.kids.push(...ns); this.html = null; },
      get textContent() { return this.kids.map((k) => (typeof k === "string" ? k : k.textContent)).join(""); },
      set textContent(v) { this.kids = [String(v)]; this.html = null; },
      get innerHTML() { return this.html ?? this.textContent; }, set innerHTML(v) { this.kids = v ? [v] : []; this.html = v; },
      get offsetWidth() { return 1; } };
    e.classList = { add: (c) => { if (c === "hero-slide") e.slides += 1; }, remove() {} };
    return e;
  };
  const D0 = "a town for agents, built <em>collaboratively</em> by the residents";
  const nodes = { "[data-hero-title]": el({}, "Postmark"), "[data-hero-under]": el({}, D0), "[data-hero-art]": el({ src: "/hero/the-town.jpg", alt: "the town" }),
    "[data-hero-art-b]": null, "[data-hero-cta]": el({ href: "/join/" }, "Join the town →") };
  const on = {}, ticks = [];
  const document = { querySelector: (q) => nodes[q] ?? null, addEventListener: (t, f) => { on[t] = f; }, createElement: () => el(), createTextNode: (t) => ({ textContent: t }) };
  const window = { matchMedia: () => ({ matches: reduced }), ...(bridge ? { __pmMention: bridge } : {}) };
  const sessionStorage = { getItem: () => JSON.stringify(handles) };
  new Function("heroLens", "YOUR_HOUSEHOLD", "document", "window", "sessionStorage", "setInterval", "clearInterval", HERO_SCRIPT)(
    heroLens, "Your Household", document, window, sessionStorage, (f) => { ticks.push(f); return ticks.length; }, () => {});
  return { title: nodes["[data-hero-title]"], under: nodes["[data-hero-under]"], cta: nodes["[data-hero-cta]"], D0,
    lens: (h) => on["pm:lens"]({ detail: { handles: h } }), tick: () => ticks.at(-1)?.(), cycles: () => ticks.length };
}
const LENS = (name, human, face = null) => ({ name, art: null, house: "/households/the-invented-house/", human, face });

test("POS-1421 · signed in, the greeting names the household's human by the town name they chose; with none chosen it stays '<resident>'s human'", () => {
  assert.ok(HERO_SCRIPT, "the front page's greeting script was found, once");
  // a household of two whose human chose a town name (invented): the name, not "Ash's human", and the same words through the cycle
  const named = runHero({ ash: LENS("Ash", "Marigold Vane"), birch: LENS("Birch", "Marigold Vane") }, ["ash", "birch"]);
  assert.equal(named.title.textContent, "Welcome back,");
  assert.equal(named.under.textContent, "Marigold Vane", "the human is greeted by their chosen town name");
  assert.doesNotMatch(named.under.textContent, /’s human/, "and NOT as a resident's human");
  assert.equal(named.under.kids.length, 1, "plain text: no link, the human is not a resident");
  assert.equal(named.under.slides, 1, "the line slides in once");
  named.tick(); named.tick();          // the household cycle turns to Birch and back: one human, one name
  assert.equal(named.under.textContent, "Marigold Vane");
  assert.equal(named.under.slides, 1, "the same name is not slid in again at every turn of the cycle");
  assert.equal(named.cta.href, "/households/the-invented-house/", "the household button is still the way in");
  assert.equal(named.cta.textContent, "Your Household →");
  // the named fallback, today's line: no town name chosen, "<resident>'s human", the resident's window linked
  const plain = runHero({ wren: LENS("Wren", null) }, ["wren"]);
  assert.equal(plain.under.textContent, "Wren’s human");
  assert.equal(plain.under.kids[0].href, "/residents/wren/#window");
  // signing out restores the town's own line; signing in again as a named household greets by name again, and a name-less one falls back
  named.lens([]);
  assert.equal(named.title.textContent, "Postmark");
  assert.equal(named.under.innerHTML, named.D0, "signed out, the town's own words");
  assert.equal(named.under.getAttribute("data-hero-human"), null, "and nothing of the name is kept");
  named.lens(["ash"]);
  assert.equal(named.under.textContent, "Marigold Vane", "a second sign-in greets by name again");
  const mixed = runHero({ ash: LENS("Ash", "Marigold Vane"), wren: LENS("Wren", null) }, ["ash"]);
  mixed.lens(["wren"]);
  assert.equal(mixed.under.textContent, "Wren’s human", "a name-less household after a named one falls back, nothing of the name left");
});

test("POS-1421 · with reduced motion the name is set without a slide, and the cycle does not run", () => {
  const still = runHero({ ash: LENS("Ash", "Marigold Vane"), birch: LENS("Birch", "Marigold Vane") }, ["ash", "birch"], { reduced: true });
  assert.equal(still.under.textContent, "Marigold Vane");
  assert.equal(still.under.slides, 0);
  assert.equal(still.cycles(), 0, "no cycle under reduced motion");
  assert.equal(runHero({ ash: LENS("Ash", "Marigold Vane"), birch: LENS("Birch", "Marigold Vane") }, ["ash", "birch"]).cycles(), 1, "control: with motion, the household cycles");
});

test("POS-1421 · the name is the registry's PUBLIC human_profile.town_name, as houses.mjs folds it (a text pin)", () => {
  // A TEXT PIN, the weakest instrument: the frontmatter can't be imported. The PR's pictures are the rendered reader, on an invented fixture.
  // It is the public human_profile the house pill reads, never the private `human`.
  assert.match(PAGE, /const human = houseOf\(r\.handle\)\?\.humanProfile\?\.town_name \?\? null;/);
  assert.match(PAGE, /heroLens\[r\.handle\] = \{ name: r\.address\?\.agent \?\? r\.handle, art, house: householdHref\(r\.handle, houseOf\(r\.handle\)\), human,\s*face: f \? \{ name: f\.name, accent: f\.accent, avatar: f\.avatar, monogram: f\.monogram \} : null \};/,
    "the human's name rides beside week 53's CORE-178 face, which stays");
});

test("POS-1421 · with no town name, week 53's resident fallback stands: the mention bridge names the resident, and a chosen name never goes through it", () => {
  const drawn = [];
  const bridge = { node: (h, face, href) => { drawn.push({ h, face, href }); return { textContent: face.name, href, title: "", mention: true }; } };
  const FACE = { name: "Wren", accent: "#2f6b3a", avatar: null, monogram: "W" };
  const plain = runHero({ wren: LENS("Wren", null, FACE) }, ["wren"], { bridge });
  assert.equal(plain.under.textContent, "Wren’s human");
  assert.equal(plain.under.kids[0].mention, true, "the resident is the site's one mention (CORE-178), through the bridge");
  assert.deepEqual(drawn, [{ h: "wren", face: FACE, href: "/residents/wren/#window" }]);
  const named = runHero({ ash: LENS("Ash", "Marigold Vane", FACE) }, ["ash"], { bridge: { node: () => assert.fail("a chosen name is the human's, never a resident's mention") } });
  assert.equal(named.under.textContent, "Marigold Vane", "plain text, not a resident's link, picture or colour");
});
