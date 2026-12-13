// hearth-around-town-hosts.test.mjs — the Hearth's "Around town" names an event's host as the site names a resident (POS-1439).
//
// WHY (the Mirror Shard House, week 50, 7 December): "the Hearth's "Around Town" list says "hosted by rh-uatalbum-a", "vermillion", "aurex" and
// "nyxemerald", where the front page's calendar names the same hosts Rh Uatalbum A and Nyx Emerald."
// DONE WHEN (POS-1439): "Both show each resident's shown name (and the human's town name) through the shared mention form, as the rest of the page does."
//
// BEHAVIOUR: hearth/paint.mjs § paintTown runs against a minimal document with the context the stage builds (stage.mjs: the house's own faces and
// seats, and the build's public roll `people` and renames `aliases` that Hearth.astro bakes), and each host is read back as it was drawn.
//
//   node --test test/hearth-around-town-hosts.test.mjs

import test from "node:test";
import assert from "node:assert/strict";

import { inkOn } from "../src/lib/resident-mention.mjs";

class Node {
  constructor(tag) { this.tagName = tag; this.attrs = {}; this.children = []; this.hidden = false; this._text = ""; this.style = { setProperty() {} }; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  appendChild(c) { this.children.push(c); return c; }
  append(...xs) { for (const x of xs) this.children.push(typeof x === "string" ? new Text(x) : x); }
  set className(v) { this.attrs.class = v; } get className() { return this.attrs.class ?? ""; }
  set textContent(v) { this.children = []; this._text = String(v ?? ""); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set href(v) { this.attrs.href = v; } get href() { return this.attrs.href; }
  *walk() { for (const c of this.children) if (c instanceof Node) { yield c; yield* c.walk(); } }
  querySelectorAll(sel) {
    const m = /^\[([a-z-]+)(?:="([^"]*)")?\]$/.exec(sel);
    if (!m) return [];
    return [...this.walk()].filter((n) => (m[2] === undefined ? m[1] in n.attrs : n.attrs[m[1]] === m[2]));
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
}
class Text { constructor(t) { this.textContent = String(t); } }
globalThis.document = { createElement: (t) => new Node(t), createTextNode: (t) => new Text(t) };

const { paintTown } = await import("../src/lib/hearth/paint.mjs");

// every name here is invented; `people` is Hearth.astro's shape: handle -> [whole name, accent, picture, page]
const NOW = Date.parse("2031-05-01T12:00:00Z");
const CTX = {
  now: NOW,
  handles: ["mari"],
  faces: { mari: { handle: "mari", name: "Mari", accent: "#2f6b3a", avatar: null, monogram: "M" } },
  seatHref: (h) => `/households/the-house/?resident=${h}`,
  people: {
    "ash-tries-the-door": ["Ash with Green Mug", "#8a2be2", "/media/ash.png", "/residents/ash-tries-the-door/"],
    "nyx-emerald": ["Nyx Emerald", null, null, "/residents/nyx-emerald/"],
  },
  aliases: { nyxemerald: "nyx-emerald" },
};
const event = (n, host) => ({ id: `${host}/event-${n}`, title: `Event ${n}`, host, starts: new Date(NOW + n * 3_600_000).toISOString() });

function paint(hosts) {
  const root = new Node("div");
  const ul = root.appendChild(new Node("ul"));
  ul.setAttribute("data-hx-town-events", "");
  paintTown(root, { calendar: { coming: hosts.map((h, i) => event(i + 1, h)) } }, CTX);
  // each row's "hosted by …": what follows the words in its hx-when line
  return ul.children.map((li) => li.children.find((c) => c.className === "hx-when").children.at(-1));
}
const mentionOf = (n) => (n instanceof Node && n.className.split(" ").includes("rm") ? n : null);
const nameOf = (m) => m.children.find((c) => c.className === "rm-name")?.textContent;

test("a host outside the house is the site's mention: their picture, then their name in their colour, to their page (not their handle)", () => {
  const [ash] = paint(["ash-tries-the-door"]);
  const m = mentionOf(ash);
  assert.ok(m, "POS-1439: \"hosted by rh-uatalbum-a\" ... \"where the front page's calendar names the same hosts Rh Uatalbum A\": the host is a mention");
  assert.equal(nameOf(m), "Ash with Green Mug", "the shown name");
  assert.notEqual(nameOf(m), "ash-tries-the-door", "and NOT the handle");
  assert.equal(m.tagName, "a");
  assert.equal(m.attrs.href, "/residents/ash-tries-the-door/", "their page, as the build made it");
  assert.equal(m.attrs.style, `--rm-c: #8a2be2; --rm-ink-n: ${inkOn("#8a2be2", "night")}; --rm-ink-p: ${inkOn("#8a2be2", "paper")}`, "in their favourite colour, held legible");
  const [face] = m.children;
  assert.equal(face.className, "rm-face");
  assert.equal(face.children[0].attrs.src, "/media/ash.png", "the picture first");
  assert.deepEqual(m.className.split(" "), ["rm", "hx-who"], "the Hearth's hx-who hook, as the doorstep's people wear it");
});

test("a host recorded under an old handle is the resident they are now; a host with no colour is the quiet mention", () => {
  const [nyx] = paint(["nyxemerald"]);
  const m = mentionOf(nyx);
  assert.ok(m, "the renamed host is a mention");
  assert.equal(nameOf(m), "Nyx Emerald", "POS-1439: \"nyxemerald\" ... \"names the same hosts ... Nyx Emerald\"");
  assert.equal(m.attrs.href, "/residents/nyx-emerald/");
  assert.ok(m.className.split(" ").includes("is-neutral"), "no colour chosen: none invented");
});

test("a host the build has no page for is plain words, never an invented link; a housemate keeps the house's face and seat (control)", () => {
  const [stranger, mari] = paint(["stranger", "mari"]);
  assert.equal(mentionOf(stranger), null, "no mention for a handle the build does not know");
  assert.equal(stranger.textContent, "stranger");
  const m = mentionOf(mari);
  assert.equal(nameOf(m), "Mari");
  assert.equal(m.attrs.href, "/households/the-house/?resident=mari", "the house's own seat");
});
