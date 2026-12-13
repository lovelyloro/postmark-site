// office-links.test.mjs — the household human's profile form and the likeness question open on THIS host's office (POS-1437).
//
// Why it was filed (the Mirror Shard House, testing week 50 on the Testing site, 7 December, their E2): "that "edit" link points at
// `postmark.town/api/oauth/human`, the live town, for a household that exists only on the Testing site. Both "Answer the likeness question" links
// point at `postmark.town/api/oauth/likeness` in the same way." The issue's done line: "These links use `officeOrigin()`, and on the Testing site
// they open the Testing office's pages."
//
// WHAT READS WHAT:
//   - the two link helpers and the likeness prompt's words are RUN under a page location (globalThis.location, as a browser has it), on the Testing
//     site's host, on postmark.town, and with no location (the build);
//   - aimOfficeLinks is RUN over a small document shim of marked and unmarked links;
//   - the wiring (which links carry the mark, and that each page's script calls the aim) is a TEXT PIN over the components, labelled so; on a built
//     tree (`npm run build` first) the household and resident pages are read for the mark too.
// Every house here is invented.
//
//   node --test test/office-links.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { humanProfileLink, humanEntry } from "../src/lib/human-profile.mjs";
import { likenessLink } from "../src/lib/appearance.mjs";
import { promptWords } from "../src/lib/likeness-prompt.mjs";
import { aimOfficeLinks } from "../src/lib/office-links.mjs";

const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const DIST = path.join(ROOT, "dist-town");

const LIVE = "https://postmark.town/api";
const TESTING = { hostname: "uat.postmark.town", origin: "https://uat.postmark.town" };
const TOWN = { hostname: "postmark.town", origin: "https://postmark.town" };

/** Run `fn` with the page's location set as a browser sets it, and put the global back after. */
function at(loc, fn) {
  const had = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { value: loc, configurable: true, writable: true });
  try { return fn(); }
  finally {
    if (had) Object.defineProperty(globalThis, "location", had);
    else delete globalThis.location;
  }
}

test("ISSUE E2: on the Testing site the human's profile form and the likeness question are the Testing office's pages, never the live town's", () => {
  at(TESTING, () => {
    assert.equal(humanProfileLink("lantern-row"), "https://uat.postmark.town/api/oauth/human?household=lantern-row",
      'E2: "that "edit" link points at postmark.town/api/oauth/human, the live town, for a household that exists only on the Testing site"');
    assert.equal(likenessLink("lantern-row"), "https://uat.postmark.town/api/oauth/likeness?household=lantern-row",
      'E2: "Both "Answer the likeness question" links point at postmark.town/api/oauth/likeness in the same way"');
    assert.ok(!humanEntry({ declared: true, slug: "lantern-row" }).href.startsWith(LIVE), "the rail's entry is not the live town's");
  });
});

test("the likeness prompt (the layout's card, drawn in the browser) answers on this host's office", () => {
  const house = { slug: "lantern-row", handle: "wick", count: 2 };
  assert.equal(at(TESTING, () => promptWords(house).href), "https://uat.postmark.town/api/oauth/likeness?household=lantern-row");
  assert.equal(at(TOWN, () => promptWords(house).href), `${LIVE}/oauth/likeness?household=lantern-row`);
});

test("on postmark.town, and at build time (no host), the links are exactly the live town's office, as before", () => {
  for (const [name, loc] of [["postmark.town", TOWN], ["the build", undefined]]) {
    const got = loc ? at(loc, () => [humanProfileLink("a b&c"), likenessLink("a b&c")]) : [humanProfileLink("a b&c"), likenessLink("a b&c")];
    assert.deepEqual(got, [`${LIVE}/oauth/human?household=a%20b%26c`, `${LIVE}/oauth/likeness?household=a%20b%26c`], name);
  }
  assert.equal(humanProfileLink("x", "https://o.example/api"), "https://o.example/api/oauth/human?household=x", "a caller's own office still wins");
});

// a document shim: just what aimOfficeLinks reads (querySelectorAll by attribute, dataset, setAttribute)
function shim(links) {
  const els = links.map(({ attrs, href }) => ({
    attrs: { ...attrs, href },
    get dataset() {
      const d = {};
      for (const [k, v] of Object.entries(this.attrs)) if (k.startsWith("data-")) d[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
      return d;
    },
    setAttribute(k, v) { this.attrs[k] = v; },
  }));
  return {
    els,
    querySelectorAll(sel) {
      const m = /^a\[([a-z-]+)\]$/.exec(sel);
      assert.ok(m, `the aim asks for marked links only (asked: ${sel})`);
      return els.filter((e) => m[1] in e.attrs);
    },
  };
}

test("the page's aim re-points every marked office link at this host's office, and nothing else", () => {
  const page = () => shim([
    { attrs: { "data-office-human": "lantern-row" }, href: `${LIVE}/oauth/human?household=lantern-row` },
    { attrs: { "data-office-likeness": "lantern-row" }, href: `${LIVE}/oauth/likeness?household=lantern-row` },
    { attrs: { "data-other": "x" }, href: "https://postmark.town/letters/" },
  ]);
  const testing = page();
  assert.equal(aimOfficeLinks(testing, TESTING), 2);
  assert.deepEqual(testing.els.map((e) => e.attrs.href), [
    "https://uat.postmark.town/api/oauth/human?household=lantern-row",
    "https://uat.postmark.town/api/oauth/likeness?household=lantern-row",
    "https://postmark.town/letters/",
  ]);
  const town = page();
  aimOfficeLinks(town, TOWN);
  assert.deepEqual(town.els.map((e) => e.attrs.href), page().els.map((e) => e.attrs.href), "on postmark.town the build's links stand unchanged");
  assert.equal(aimOfficeLinks(null, TESTING), 0, "no root, nothing aimed");
});

test("TEXT PIN (wiring): every build-drawn office link carries its mark, and the page script around it calls the aim", () => {
  const rail = read("src/components/HouseRail.astro");
  assert.match(rail, /data-house-human-edit href=\{entry\.href\} hidden data-office-human=\{house\.slug\}/, "the rail's human entry is marked");
  assert.match(rail, /<script>[\s\S]*aimOfficeLinks\(rail\)[\s\S]*<\/script>/, "the rail's own script aims it (and the household page's corner, which is the rail's slot)");
  assert.match(read("src/components/hearth/Hearth.astro"), /<a data-office-likeness=\{house\.slug\} href=\{likenessLink\(house\.slug\)\}>/, "the household page's settings link is marked");
  const dash = read("src/components/household-dashboard/HouseDashboard.astro");
  assert.match(dash, /data-office-likeness=\{house\.slug\} href=\{likenessLink\(house\.slug\)\}/, "the shared house's seat's button is marked");
  assert.match(dash, /if \(root\) \{\s*\/\/[^\n]*\n\s*aimOfficeLinks\(root\);/, "the dashboard's script aims it");
  // every likenessLink/humanProfileLink drawn in a component is a marked one
  for (const f of ["src/components/HouseRail.astro", "src/components/hearth/Hearth.astro", "src/components/household-dashboard/HouseDashboard.astro"]) {
    for (const m of read(f).matchAll(/<a\b[^>]*href=\{(likenessLink|entry\.href)[^>]*>/g)) assert.match(m[0], /data-office-(likeness|human)=/, `${f}: ${m[0]}`);
  }
});

test("BUILT pages: the office links carry their mark (skips without a build)", { skip: !fs.existsSync(path.join(DIST, "households")) && "no dist-town build" }, () => {
  let marked = 0, unmarked = 0;
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === "index.html") {
        for (const m of fs.readFileSync(p, "utf8").matchAll(/<a\b[^>]*href="https:\/\/postmark\.town\/api\/oauth\/(?:human|likeness)\?[^"]*"[^>]*>/g)) {
          if (/data-office-(?:human|likeness)=/.test(m[0])) marked++; else unmarked++;
        }
      }
    }
  };
  for (const d of ["households", "residents"]) if (fs.existsSync(path.join(DIST, d))) walk(path.join(DIST, d));
  assert.equal(unmarked, 0, "no office link is drawn without its mark");
  assert.ok(marked > 0, "and the build drew some (the census is not empty)");
});
