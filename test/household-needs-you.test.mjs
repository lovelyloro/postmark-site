// household-needs-you.test.mjs — "Needs you" holds only what needs the house.
//
// Keemin, 2026-09-29: a human was confused because the household page's Needs
// you box listed things that needed nothing from them. Two of its four kinds
// were not needs: letters written and not yet sailed (they ride the next
// crossing on their own), and the keeper's settlement when nothing is at risk
// (an all-clear). The unsailed letters moved to a status line under the feed;
// the all-clear is not painted; an empty box says one calm line.
//
// This runs paint.mjs's own painters against the smallest document that holds
// what they build (the habit of quest-board-render.test.mjs; the site has no
// DOM library), and asserts on what a reader would see.
//
//   node --test test/household-needs-you.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// ── the smallest document ───────────────────────────────────────────────────

function node(tag, attrs = {}) {
  const el = {
    tag,
    className: "",
    hidden: "hidden" in attrs,
    attrs: { ...attrs },
    children: [],
    dataset: {},
    style: { setProperty() {} },
    classList: { add(c) { el.className = (el.className + " " + c).trim(); }, toggle() {} },
    _text: "",
    appendChild(child) { el.children.push(child); return child; },
    append(...xs) { for (const x of xs) el.children.push(typeof x === "string" ? text(x) : x); },
    // as a DOM does: `class` and `href` are reflected to their properties (the mention, CORE-178, sets them as attributes)
    setAttribute(k, v) { el.attrs[k] = String(v); if (k === "hidden") el.hidden = true; if (k === "class") el.className = String(v); if (k === "href") el.href = String(v); },
    removeAttribute(k) { delete el.attrs[k]; if (k === "hidden") el.hidden = false; },
    remove() {},
    get textContent() { return el._text + el.children.map((c) => c.textContent).join(""); },
    set textContent(v) { el._text = String(v); el.children.length = 0; },
    querySelector(sel) { return find(el, sel); },
    querySelectorAll() { return []; },
  };
  return el;
}
const text = (t) => { const n = node("#text"); n.textContent = t; return n; };

// `[data-x]` or `[data-x="v"]`, the only selectors the painters ask for
function find(root, sel) {
  const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(sel);
  if (!m) return null;
  const walk = (n) => {
    for (const c of n.children) {
      if (m[1] in c.attrs && (m[2] == null || c.attrs[m[1]] === m[2])) return c;
      const hit = walk(c);
      if (hit) return hit;
    }
    return null;
  };
  return walk(root);
}

globalThis.document = { createElement: (t) => node(t), createTextNode: text };
globalThis.CSS = { escape: (s) => s };

const { paintNeeds, paintNextBoat, paintHouse } = await import("../src/lib/household-dashboard/paint.mjs");

/** The two slots as HouseDashboard.astro ships them: hidden, private. */
function page() {
  const root = node("section", { "data-hd": "" });
  const box = root.appendChild(node("aside", { "data-private": "", "data-hd-needs-box": "", hidden: "" }));
  const ul = box.appendChild(node("ul", { "data-hd-needs": "" }));
  const boat = root.appendChild(node("p", { "data-private": "", "data-hd-boat": "", hidden: "" }));
  return { root, box, ul, boat };
}

const faces = { "jumper-kino": { name: "Jumper Kino", accent: "#c0ffee" }, wright: { name: "Wright" } };
const seatHref = (h) => "/households/starforge/?resident=" + h;
const ctx = { faces, seatHref };
// what a reader hears: the face dot beside a name is aria-hidden
const shown = (n) => (n.attrs["aria-hidden"] === "true" ? "" : n._text + n.children.map(shown).join(""));
const links = (n) => {
  const out = [];
  const walk = (x) => { if (String(x.className).split(" ").includes("hd-who")) out.push(x); x.children.forEach(walk); };
  walk(n);
  return out;
};

const PENDING = [
  { handle: "jumper-kino", to: "little-bird", title: "A Small Thank You" },
  { handle: "wright", to: "lupi", title: null },
];
const needs = (over = {}) => ({ stances: { total: 0, by: [] }, bounces: [], pending: [], atRisk: 0, ...over });

// ── Needs you ───────────────────────────────────────────────────────────────

test("pending letters never appear under Needs you", () => {
  const { root, ul } = page();
  paintNeeds(root, needs({ pending: PENDING }), ctx);
  assert.doesNotMatch(ul.textContent, /not yet sailed|A Small Thank You|little-bird|next crossing/,
    "an unsailed letter asks nothing of the house");
});

test("an all-clear settlement is not painted", () => {
  const { root, ul } = page();
  paintNeeds(root, needs({ atRisk: 0 }), ctx);
  assert.doesNotMatch(ul.textContent, /settlement|at risk/i);
});

test("an at-risk count is painted", () => {
  const { root, ul } = page();
  paintNeeds(root, needs({ atRisk: 2 }), ctx);
  assert.match(ul.textContent, /at the keeper’s settlement/);
  assert.match(ul.textContent, /2 marks of the house’s are at risk: published without stamps behind them\./);
  paintNeeds(root, needs({ atRisk: 1 }), ctx);
  assert.match(ul.textContent, /1 mark of the house’s is at risk: published without stamps behind it\./);
});

test("an empty Needs you shows one calm line, and the box stays up", () => {
  const { root, box, ul } = page();
  paintNeeds(root, needs({ pending: PENDING, atRisk: 0 }), ctx);
  assert.equal(ul.children.length, 1, "one line and nothing else");
  assert.equal(ul.textContent, "Nothing needs you right now.");
  assert.equal(box.hidden, false, "the house sees the box was checked");
});

test("a real need replaces the calm line; stances and bounces still paint", () => {
  const { root, ul } = page();
  paintNeeds(root, needs({
    stances: { total: 3, by: [{ handle: "wright", n: 3 }] },
    bounces: [{ handle: "jumper-kino", date: "2026-09-27", path: null, reason: "no such resident", ageDays: 2 }],
  }), ctx);
  assert.equal(ul.children.length, 2);
  assert.match(ul.textContent, /awaiting the house’s word · 3/);
  assert.match(ul.textContent, /a letter that never arrived/);
  assert.doesNotMatch(ul.textContent, /Nothing needs you/);
});

// ── the next boat ───────────────────────────────────────────────────────────

test("pending letters appear in the status line under the feed, with the same links", () => {
  const { root, boat } = page();
  paintNextBoat(root, PENDING, ctx);
  assert.equal(boat.hidden, false);
  assert.equal(shown(boat),
    "On the next boat · 2 letters: Jumper Kino to little-bird — “A Small Thank You”; Wright to lupi.");
  const who = links(boat);
  assert.deepEqual(who.map((a) => a.href), [seatHref("jumper-kino"), seatHref("wright")], "each writer links to their seat");
});

test("one letter says one letter; none hides the line", () => {
  const { root, boat } = page();
  paintNextBoat(root, PENDING.slice(0, 1), ctx);
  assert.match(boat.textContent, /^On the next boat · 1 letter: /);
  paintNextBoat(root, [], ctx);
  assert.equal(boat.hidden, true);
  assert.equal(boat.textContent, "");
});

// ── the public view ─────────────────────────────────────────────────────────

const doorsteps = {
  "jumper-kino": { your_pending_letters: { standing: [{ to: "little-bird", title: "A Small Thank You" }] }, stakes: { at_risk: 1 } },
  wright: {},
};
const pageCtx = (owner) => ({ ...ctx, handles: ["jumper-kino", "wright"], slug: "starforge", owner, now: Date.parse("2026-09-29T12:00:00Z") });

test("the public view paints neither Needs you nor the next boat", () => {
  const { root, box, ul, boat } = page();
  paintHouse(root, { doorsteps }, pageCtx(false));
  assert.equal(root.dataset.hdView, "public");
  assert.equal(box.hidden, true);
  assert.equal(ul.textContent, "");
  assert.equal(boat.hidden, true);
  assert.equal(boat.textContent, "");
});

test("the house's own sign-in gets both, each in its place", () => {
  const { root, box, ul, boat } = page();
  paintHouse(root, { doorsteps }, pageCtx(true));
  assert.equal(box.hidden, false);
  assert.match(ul.textContent, /1 mark of the house’s is at risk/);
  assert.doesNotMatch(ul.textContent, /A Small Thank You/);
  assert.equal(boat.hidden, false);
  assert.match(shown(boat), /Jumper Kino to little-bird — “A Small Thank You”/);
});

test("both slots are private in the component, so the public CSS hides them too", () => {
  const src = readFileSync(new URL("../src/components/household-dashboard/HouseDashboard.astro", import.meta.url), "utf8");
  assert.match(src, /<aside class="hd-needs" data-private data-hd-needs-box hidden/);
  assert.match(src, /<p class="hd-boat" data-private data-hd-boat hidden><\/p>/);
  // the boat sits in the feed's panel, under the feed
  const feed = src.indexOf("data-hd-feed>");
  const boat = src.indexOf("data-hd-boat");
  const needsBox = src.indexOf("data-hd-needs-box");
  assert.ok(feed > 0 && feed < boat && boat < needsBox, "the next boat is under the feed, before Needs you");
});

// UI-40 (postmark#4679, the FIX at 0e0b1983): the stance count's uncertainty note is an `.hd-empty` line INSIDE the paper card. The inherited `.hd-empty`
// inks are built for the dark page, so on the cream they were a ghost (~1.3:1), and in the all-unavailable scene that note is the card's only content.
// Both real consumers give it the card's own ink, as the card's meta line: the default Hearth (hearth-host.css) and the dashboard (HouseDashboard.astro).
test("the notice inside Needs you reads on the card's paper, in both consumers (4.5:1 from the stylesheets' own values; the old inks fail)", () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const hearth = read("../src/components/hearth/hearth-host.css"), dash = read("../src/components/household-dashboard/HouseDashboard.astro"), pm = read("../src/styles/postmark.css");
  const token = (src, name) => new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(src)?.[1];
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const over = (fg, bg, alpha) => fg.map((c, i) => alpha * c + (1 - alpha) * bg[i]);
  // the default Hearth: the note takes the card's ink (inherit = --hx-paper-ink) at the meta line's 0.75, on --hx-paper
  assert.match(hearth, /^\.hearth-stage \.hd-needs \.hd-empty \{ color: inherit; opacity: 0\.75; \}$/m, "the Hearth's paper card gives its note the card's ink");
  const hxPaper = rgb(token(hearth, "--hx-paper")), hxInk = rgb(token(hearth, "--hx-paper-ink"));
  assert.ok(ratio(over(hxInk, hxPaper, 0.75), hxPaper) >= 4.5, `the Hearth note is ${ratio(over(hxInk, hxPaper, 0.75), hxPaper).toFixed(2)}:1`);
  // control: the inherited Hearth note (--hx-ink at 0.8) is what failed on this paper
  assert.ok(ratio(over(rgb(token(hearth, "--hx-ink")), hxPaper, 0.8), hxPaper) < 2, "the old Hearth ink on the paper was a ghost");
  // the dashboard: the card's soft ink, as its .hd-meta, on --pm-paper
  assert.match(dash, /\.hd-needs :global\(\.hd-empty\) \{ color: var\(--pm-ink-soft\); \}/, "the dashboard's paper card gives its note the card's soft ink");
  const paper = rgb(token(pm, "--pm-paper"));
  assert.ok(ratio(rgb(token(pm, "--pm-ink-soft")), paper) >= 4.5, `the dashboard note is ${ratio(rgb(token(pm, "--pm-ink-soft")), paper).toFixed(2)}:1`);
  assert.ok(ratio(over([205, 194, 171], paper, 0.7), paper) < 2, "control: the inherited rgba(205,194,171,.7) on this paper was a ghost");
  // scoped to the card: the page-wide empty lines keep their own inks (the dark page's notes are unchanged)
  assert.match(hearth, /^\.hearth-stage \.hd-empty \{ list-style: none; font-style: italic; color: var\(--hx-ink\); opacity: 0\.8;/m);
  assert.match(dash, /\.hd :global\(\.hd-empty\) \{ list-style: none; font-style: italic; color: rgba\(205, 194, 171, 0\.7\);/);
});


// ── the Hearth's Needs you, under the office's totals (UI-59 FIX 2) ─────────
//
// Facet's ruling: where the doorstep's facts are this scope's, Needs you says the office's ONE total (the same words as the doorstep's You and the
// mail summary) and keeps, beneath it, the detail the house acts on, from the same read's fresh, entitled segments: whose marks wait on a stance,
// each letter that never arrived (its resident, date, reason and its "read it" link) and the marks at risk. No second total of its own.

test("UI-59: the Hearth's Needs you keeps the bounce, stance and risk detail beneath the office's one total, with no second total", async () => {
  const { paintNeedsYou } = await import("../src/lib/hearth/paint.mjs");
  const { root, box, ul } = page();
  const doorsteps = {
    "jumper-kino": { stances: { stances_awaiting: 2 }, awaiting: { unplaced_bounces: [] } },
    wright: { stances: { stances_awaiting: 0 }, awaiting: { unplaced_bounces: [{ date: "2026-11-30", path: "mail/2026-11-30/wright-to-nobody.md", reason: "fixture: no such address", age_days: 1 }] }, stakes: { at_risk: 1 } },
  };
  const you = { needs: { count: 4, lines: [{ what: "2 marks laid on your house's ground wait on your word" }, { what: "1 mark of yours would be swept at the next settlement." }] }, members: ["jumper-kino", "wright"] };
  paintNeedsYou(root, { doorsteps }, { ...ctx, owner: true, handles: ["jumper-kino", "wright"], you });
  const said = shown(ul);
  assert.equal(box.hidden, false);
  assert.match(said, /^4 things wait on a word from the house2 marks laid on your house's ground wait on your word1 mark of yours would be swept/, "the office's total and its lines first, whole");
  assert.match(said, /Wright’s letter of 2026-11-30 is still unplaced, 1 days on. The office’s words: fixture: no such address./, "the bounce's resident, date and reason");
  const walk = (n, out = []) => { if (n.tag === "a") out.push(n); n.children.forEach((c) => walk(c, out)); return out; };
  const readIt = walk(ul).find((a) => a.textContent === "read it →");
  assert.equal(readIt?.href, "https://github.com/postmark-town/postmark/blob/main/mail/2026-11-30/wright-to-nobody.md", "the bounce's own 'read it' link, kept");
  assert.match(said, /Marks set down over ground your house holds, waiting for a stance: Jumper Kino 2./, "whose marks wait on a stance");
  assert.match(said, /1 mark of the house’s is at risk/, "the risk detail");
  assert.doesNotMatch(said, /at least|· 2|stance count|uncertain/, "no second total under the office's");
  // a bounce with no path keeps its words and gets no link (the existing condition)
  doorsteps.wright.awaiting.unplaced_bounces[0].path = "";
  paintNeedsYou(root, { doorsteps }, { ...ctx, owner: true, handles: ["jumper-kino", "wright"], you });
  assert.equal(walk(ul).some((a) => a.textContent === "read it →"), false);
  // anyone else: emptied and hidden
  paintNeedsYou(root, { doorsteps }, { ...ctx, owner: false, handles: ["jumper-kino", "wright"], you: null });
  assert.deepEqual([ul.textContent, box.hidden], ["", true]);
});

// FIX 3: the detail covers the residents the total covers. The house read carries every ASHORE member's public stance count (the office's house bundle),
// while needs-you counts the HELD ashore residents only: a partial sign-in's detail must not attribute an unheld resident's marks, letters or the house-wide
// risk beneath a held-scope total. (Public counts, so not a private-data leak: a wrong total's detail.)
test("UI-59 FIX 3: a partial sign-in's Needs-you detail folds only the held residents its total covers", async () => {
  const { paintNeedsYou } = await import("../src/lib/hearth/paint.mjs");
  const { root, box, ul } = page();
  const doorsteps = {
    "jumper-kino": { stances: { stances_awaiting: 0 }, awaiting: { unplaced_bounces: [] }, stakes: { scope: ["jumper-kino", "wright"], at_risk: 2 } },
    wright: { stances: { stances_awaiting: 6 }, awaiting: { unplaced_bounces: [{ date: "2026-11-29", path: "mail/2026-11-29/wright.md", reason: "invented", age_days: 2 }] } },
  };
  const held = { needs: { count: 0, lines: [] }, members: ["jumper-kino"] };
  paintNeedsYou(root, { doorsteps }, { ...ctx, owner: true, handles: ["jumper-kino", "wright"], you: held });
  const said = shown(ul);
  assert.equal(box.hidden, false);
  assert.match(said, /^Nothing needs you right now./, "the held-scope total");
  assert.doesNotMatch(said, /Wright|6|never arrived|read it|at risk|settlement/, "nothing of the unheld resident's, and no house-wide risk, beneath it");
  // the same segments for a sign-in that holds both: the detail, and the risk whose scope it covers
  paintNeedsYou(root, { doorsteps }, { ...ctx, owner: true, handles: ["jumper-kino", "wright"], you: { needs: { count: 9, lines: [] }, members: ["jumper-kino", "wright"] } });
  const both = shown(ul);
  assert.match(both, /Wright 6./);
  assert.match(both, /Wright’s letter of 2026-11-29 is still unplaced/);
  assert.match(both, /2 marks of the house’s are at risk/);
});
