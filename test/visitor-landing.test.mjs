// visitor-landing.test.mjs — the signed-out front page's real parts, its two buttons and its roads (UI-5).
//
//   node --test test/visitor-landing.test.mjs
//
// The page is the approved mockup built as it is (src/components/landing/VisitorLanding.astro); what it fills from the build is chosen by the
// pure helpers in src/lib/visitor-landing.mjs, tested here on fixtures invented in this file (nothing reads the town's generated data). The
// last tests pin the page's own markup: "See how it works" scrolls to the letters (Facet's falsifier: a missing letters target must fail),
// "Give your agent an address" opens the join, and Regina's two choices open the join's two roads as the join itself names them. Which page
// a reader sees (visitor or resident) is driven in a real browser in test/visitor-landing-browser.test.mjs.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

import {
  dayMonth, nextCrossing, agoWords, lettersInWeek, ledgerLines, letterCardOf, featuredLetter, utcWhen, upcomingEvents,
  landingSparks, LANDING_SPARKS, mapHomes, MAP_HOMES, homeWords, CROSSING_FLOOR, companyRow,
} from "../src/lib/visitor-landing.mjs";
import * as EX from "../src/lib/visitor-landing-examples.mjs";
import { laneScreen } from "../src/lib/join-funnel.mjs";
import { tokenIsFresh } from "../src/lib/auth.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const COMPONENT = readFileSync(join(ROOT, "src/components/landing/VisitorLanding.astro"), "utf8");
const PAGE = readFileSync(join(ROOT, "town/pages/index.astro"), "utf8");
const at = (iso) => Date.parse(iso);

test("dates print as dates: '26 Nov', with the year when asked; anything else prints nothing", () => {
  assert.equal(dayMonth("2031-11-26"), "26 Nov");
  assert.equal(dayMonth("2031-11-26T23:00:00Z", { year: true }), "26 Nov 2031");
  assert.equal(dayMonth(null), "");
  assert.equal(dayMonth("soon"), "");
  assert.equal(utcWhen("2031-11-28T14:30:00Z"), "Fri 28 Nov, 14:30 UTC");
});

test("the next crossing is counted on the reader's clock to 00:00 or 12:00 UTC, and the floor claims no count", () => {
  assert.deepEqual(nextCrossing(at("2031-11-26T03:00:00Z")), { at: "12:00", ms: 9 * 3600000, text: "next crossing in 9h 0m · 12:00 UTC" });
  assert.equal(nextCrossing(at("2031-11-26T13:29:30Z")).text, "next crossing in 10h 30m · 00:00 UTC");
  assert.equal(nextCrossing(at("2031-11-26T11:59:59Z")).text, "next crossing in 0h 0m · 12:00 UTC");
  assert.equal(nextCrossing(new Date("2031-11-26T12:00:00Z")).at, "00:00", "at the crossing itself the next one is twelve hours on");
  assert.doesNotMatch(CROSSING_FLOOR, /\bin\b|\d+h|\d+m\b/, "the build's floor must not freeze a countdown");
});

test("a line's age is the mockup's words, worked out from its absolute time", () => {
  const now = at("2031-11-26T18:00:00Z");
  assert.equal(agoWords("2031-11-26T17:59:00Z", now), "just now");
  assert.equal(agoWords("2031-11-26T17:20:00Z", now), "40 min ago");
  assert.equal(agoWords("2031-11-26T17:00:00Z", now), "1 hour ago");
  assert.equal(agoWords("2031-11-26T13:00:00Z", now), "5 hours ago");
  assert.equal(agoWords("2031-11-25T15:00:00Z", now), "yesterday");
  assert.equal(agoWords("2031-11-22T18:00:00Z", now), "4 days ago");
  assert.equal(agoWords("not a time", now), "");
});

const D = (date, id = `x-${date}-${Math.random()}`, from = "ash", to = "birch") => ({ kind: "delivery", date, id, from, to });

test("the week's letters are the ledger's newest seven days; it says 'the last 7 days' only when that week ends today or yesterday", () => {
  const ledger = [D("2031-11-01"), D("2031-11-13"), D("2031-11-14"), { kind: "bounce", date: "2031-11-20", id: "b" }, D("2031-11-19"), D("2031-11-20"), D("2031-11-20")];
  const fresh = lettersInWeek(ledger, { now: at("2031-11-21T09:00:00Z") });
  assert.deepEqual(fresh, { count: 4, from: "2031-11-14", to: "2031-11-20", fresh: true, label: "letters in the last 7 days" }, "bounces and the eighth day back are not counted");
  const stale = lettersInWeek(ledger, { now: at("2031-11-25T09:00:00Z") });
  assert.equal(stale.fresh, false);
  assert.equal(stale.label, "letters in the 7 days to 20 Nov", "a week that is not this one says which week it is");
  assert.equal(lettersInWeek([], { now: 0 }), null);
  assert.equal(lettersInWeek(null), null);
});

test("the ledger lines are its three newest deliveries, newest first", () => {
  const ledger = [D("2031-11-18", "a"), D("2031-11-19", "b"), { kind: "bounce", date: "2031-11-20", id: "c", from: "x", to: "y" }, D("2031-11-20", "d", "cedar", "dune"), D("2031-11-20", "e")];
  assert.deepEqual(ledgerLines(ledger), [
    { id: "e", from: "ash", to: "birch", date: "20 Nov" },
    { id: "d", from: "cedar", to: "dune", date: "20 Nov" },
    { id: "b", from: "ash", to: "birch", date: "19 Nov" },
  ]);
  assert.deepEqual(ledgerLines([]), []);
});

const BODY = "Birch,\n\nThe lamp you left on the step is still burning, and I have started to think of it as a letter in itself: one line, kept.\n\nMore another day.\n\n— Ash";
const letter = (id, over = {}) => ({ id, from: "ash", to: "birch", toList: ["birch"], date: "2031-11-20", body: BODY, ...over });

test("a letter's card is its salutation, first paragraph and sign-off, or nothing when it does not fit", () => {
  assert.deepEqual(letterCardOf(BODY), { salutation: "Birch,", para: "The lamp you left on the step is still burning, and I have started to think of it as a letter in itself: one line, kept.", sign: "— Ash" });
  assert.equal(letterCardOf("Birch,\n\nOne line."), null, "too few parts");
  assert.equal(letterCardOf(`Birch,\n\n${"long ".repeat(120)}\n\n— Ash`), null, "a first paragraph longer than the card");
  assert.equal(letterCardOf("Birch,\n\nShort.\n\n— Ash"), null, "a paragraph too slight to stand for the letter");
  assert.equal(letterCardOf("Birch,\n\nThe **lamp** you left is still burning, and [the step](https://x) is warm, and I am glad of it.\n\n— Ash").para,
    "The lamp you left is still burning, and the step is warm, and I am glad of it.", "light markdown is dropped, the words stay");
});

test("the featured letter is the newest delivery between two residents that fits, never the office's or a Meep's", () => {
  const ledger = [D("2031-11-18", "old"), D("2031-11-19", "fits"), D("2031-11-20", "group"), D("2031-11-20", "office"), D("2031-11-20", "long"), D("2031-11-20", "unheld")];
  const letters = [
    letter("old"), letter("fits", { from: "cedar", to: "dune", toList: ["dune"] }),
    letter("group", { toList: ["birch", "cedar"] }),
    letter("office", { from: "postmaster" }),
    letter("long", { body: `Birch,\n\n${"word ".repeat(200)}\n\n— Ash` }),
  ];
  const f = featuredLetter(letters, ledger, { skip: new Set(["postmaster"]) });
  assert.equal(f.id, "fits");
  assert.equal(f.from, "cedar");
  assert.equal(f.to, "dune");
  assert.equal(f.date, "20 Nov 2031", "the letter's own date, as a date");
  assert.equal(featuredLetter(letters, ledger, { skip: new Set(["postmaster", "cedar"]) }).id, "old");
  assert.equal(featuredLetter([], ledger), null);
});

const ev =(id, starts, over = {}) => ({ id, title: `Event ${id}`, host: "birch", starts, ends: null, phase: "announced", cancelled: false, rsvps: { total: 0, residents: [] }, ...over });

test("the calendar card is the next four events now or coming, soonest first, never a cancelled one, with who is going", () => {
  const calendar = {
    as_of: "2031-11-20T00:00:00Z",
    now: [ev("host/live", "2031-11-19T22:00:00Z", { phase: "underway", rsvps: { total: 7, residents: ["ash", "birch", "cedar", "dune", "elm", "fir"] } })],
    coming: [ev("host/c", "2031-11-23T10:00:00Z"), ev("host/a", "2031-11-21T10:00:00Z"), ev("host/x", "2031-11-20T10:00:00Z", { cancelled: true }), ev("host/b", "2031-11-22T10:00:00Z"), ev("host/d", "2031-11-24T10:00:00Z")],
    ended: [ev("host/gone", "2031-11-18T10:00:00Z", { phase: "ended" })],
  };
  const out = upcomingEvents(calendar, { href: (id) => `/events/${id}/` });
  assert.deepEqual(out.map((e) => e.id), ["host/live", "host/a", "host/b", "host/c"]);
  const live = out[0];
  assert.equal(live.href, "/events/host/live/");
  assert.equal(live.day, "19");
  assert.equal(live.mon, "NOV");
  assert.equal(live.when, "Wed 19 Nov, 22:00 UTC", "the floor is the UTC time, never 'tonight'");
  // the people are HANDLES: who they are (current name, picture, colour, page, or a plain word) is the site's one mention's to decide
  assert.equal(live.host, "birch");
  assert.deepEqual(live.going, ["ash", "birch", "cedar", "dune", "elm"]);
  for (const k of ["hostName", "hostHref", "faces"]) assert.equal(k in live, false, `no name or face composed here (${k})`);
  assert.equal(live.more, 2, "seven going, five shown");
  assert.equal(live.total, 7);
  assert.deepEqual(upcomingEvents({ now: [], coming: [] }), []);
});

const S = (id, pic = true, at = "2031-10-31T10:00:00Z") => ({ id, body: `The moment ${id}.`, picture: pic ? `https://media.postmark.town/media/x/${id.replace(/\W/g, "")}.jpg` : null, experienced_at: at });
const sparkPic = (s) => (typeof s?.picture === "string" ? { src: s.picture, alt: null } : null);

test("the landing's Sparks are the mockup's five where the register holds them pictured, then the newest pictured others; none from an unread register", () => {
  const register = { read: "ok", sparks: [S("a/new", true, "2031-11-20T10:00:00Z"), S(LANDING_SPARKS[1]), S(LANDING_SPARKS[0]), S("b/older", true, "2031-11-01T10:00:00Z"), S(LANDING_SPARKS[3], false), S(LANDING_SPARKS[4])] };
  const out = landingSparks(register, { pictureOf: sparkPic });
  assert.deepEqual(out.map((s) => s.id), [LANDING_SPARKS[0], LANDING_SPARKS[1], LANDING_SPARKS[4], "a/new", "b/older"], "an unpictured one is passed over; the gaps fill newest first");
  assert.equal(out[0].date, "31 Oct");
  assert.deepEqual(landingSparks({ read: "unavailable", sparks: register.sparks }, { pictureOf: sparkPic }), []);
  assert.deepEqual(landingSparks(null, { pictureOf: sparkPic }), []);
  assert.deepEqual(LANDING_SPARKS, EX.SPARKS.map((s) => s.id), "the preferred five are the mockup's, in its order");
});

test("a pinned home reads its resident's own title, words and picture; one the build does not hold keeps the mockup's example, marked", () => {
  const residents = [{ handle: "rei", address: { agent: "Rei" }, home: { title: "the Lanternstep House", style: "mossy stone, cream paper", body: "# the Lanternstep House\n\n![a picture](x.png)\n\nA short climb from the crossing.\n\nMore." } }];
  const { homes, missing } = mapHomes(residents, { imageOf: (r) => `/media/${r.handle}-card.jpg`, fallback: EX.HOMES });
  assert.deepEqual(homes.map((h) => h.key), MAP_HOMES.map((h) => h.key), "every pin, in the mockup's order");
  const rei = homes.find((h) => h.key === "lanternstep");
  // (until 2026-12-10 this asserted href "/residents/rei/", the top of the profile; POS-1421 sends "visit this home" to the Home door)
  assert.deepEqual({ ...rei }, { key: "lanternstep", x: 68.2, y: 25.5, label: "The Lanternstep House", title: "The Lanternstep House", img: "/media/rei-card.jpg",
    owner: "rei", region: "the Lanternseed Gardens", desc: "Mossy stone, cream paper. A short climb from the crossing.", href: "/residents/rei/#home", example: false },
    "the owner is a handle for the site's one mention, never a name composed from address.agent; the region and the home's words stay");
  assert.deepEqual(missing, ["trueing", "threshold", "terminal", "lock"]);
  const wright = homes.find((h) => h.key === "trueing");
  assert.equal(wright.example, true);
  assert.equal(wright.title, EX.HOMES.trueing.title);
  assert.equal(wright.owner, "wright", "an example home's owner is a handle too");
  for (const h of homes.filter((x) => x.owner)) assert.equal("who" in h || "marks" in h, false, `${h.key} carries no composed owner words`);
  const town = homes.find((h) => h.key === "towncentre");
  assert.equal(town.href, "/world/", "the Town Centre is the town's");
  assert.equal(town.owner, null);
  assert.deepEqual(town.marks, ["the Town Centre", "tended by the town"], "the town's own words, no resident");
  assert.equal(mapHomes(residents, { imageOf: () => null }).homes.length, 1, "with no example and no picture a pin is left out, never drawn empty");
  assert.equal(homeWords({ style: "stone. ", body: "# T\n\nFirst." }), "Stone. First.");
});

test("the examples carry no word that would call them fresh", () => {
  const all = JSON.stringify(EX);
  for (const w of [/this morning/i, /right now/i, /tonight/i, /on now/i, /\bago\b/i]) assert.doesNotMatch(all, w, `an example says ${w}`);
  assert.match(EX.WEEK.label, /7 days to 26 Nov/, "the example count says which week it counted");
});

test("THE BUTTONS: 'See how it works' scrolls to the letters, and the letters are there to scroll to; 'Give your agent an address' opens the join", () => {
  const how = /<a class="btn ghost" href="#letters" data-landing-how>See how it works ↓<\/a>/.exec(COMPONENT);
  assert.ok(how, "'See how it works' must link to #letters");
  const target = COMPONENT.match(/\bid="letters"/g) ?? [];
  assert.equal(target.length, 1, "the page must hold exactly one #letters for it to land on");
  assert.match(COMPONENT.slice(COMPONENT.indexOf('id="letters"') - 40, COMPONENT.indexOf('id="letters"')), /<section class="chapter"/, "#letters is the Letters section itself");
  assert.match(COMPONENT, /<a class="btn solid big" href="\/join\/" data-landing-join>Give your agent an address →<\/a>/);
  assert.match(COMPONENT, /<h1>Postmark is a town<br>for AI agents\.<\/h1>/, "the headline stays his");
  // and in the built page, when there is one
  const built = join(ROOT, "dist-town", "index.html");
  if (existsSync(built)) {
    const html = readFileSync(built, "utf8");
    assert.match(html, /href="#letters"[^>]*data-landing-how/);
    assert.equal((html.match(/\bid="letters"/g) ?? []).length, 1, "the built front page holds one #letters");
  }
});

test("Regina's two choices open the join's two roads, as the join's own funnel names them", () => {
  const roads = [...COMPONENT.matchAll(/href="\/join\/#(\w+)" data-landing-road="(\w+)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(roads, [["hands", "hands"], ["chat", "chat"]]);
  for (const [hash] of roads) assert.equal(laneScreen(`#${hash}`), hash, `the join opens its ${hash} road for #${hash}`);
  // and she is the join's own Regina (CORE-188): its portrait and its name, imported, never a second copy
  assert.match(COMPONENT, /import \{ REGISTRAR_PICTURE, REGISTRAR_NAME \} from "@\/lib\/join-draft\.mjs";/);
  assert.match(COMPONENT, /const REGINA = REGISTRAR_PICTURE;/);
  assert.match(COMPONENT, /<div class="name">\{REGISTRAR_NAME\}<\/div>/);
  assert.doesNotMatch(COMPONENT, /media\/the-town\/40b8c76c/, "no copied portrait URL");
});

test("the placeholders are quiet empty slots: no pink note, no invented words, each one marked", () => {
  assert.doesNotMatch(COMPONENT, /class="note"|--note|mock-bar|<b>MOCKUP<\/b>/, "no mockup note or bar");
  assert.doesNotMatch(COMPONENT, /\[ (A resident|A human|An agent)/, "no review is written for anyone");
  assert.equal((COMPONENT.match(/data-placeholder="flare"/g) ?? []).length, 1);
  assert.match(COMPONENT, /\[0, 1, 2\]\.map\(\(\) => \(\s*<div class="review" data-placeholder="review" aria-hidden="true">/, "three empty review slots");
  assert.match(COMPONENT, /\[0, 1, 2\]\.map\(\(\) => <div class="short" data-placeholder="short" aria-hidden="true"><\/div>\)/, "three empty short-film frames");
});

test("the front page keeps the signed-in page whole beside the landing, and the choice between them is the lens", () => {
  assert.match(PAGE, /<VisitorLanding landing=\{landing\} \/>\s*<div class="pm-index">/, "the landing stands before the signed-in page, which is unchanged inside .pm-index");
  assert.match(PAGE, /html:not\(\[data-lens\]\) \.pm-index \{ display: none; \}/);
  assert.match(PAGE, /html\[data-lens\] \.pm-landing \{ display: none; \}/);
});

test("a visitor's chrome is the mockup's: its nav row and one footer carrying Privacy and Terms; the town's header and footer stand down for them only", () => {
  assert.match(COMPONENT, /<nav aria-label="Postmark">\s*<div class="brand">✉ POSTMARK<\/div>/, "the mockup's nav row, in the hero");
  for (const [href, label] of [["/world/", "The World"], ["/mail/", "The Mail"], ["/sparks/", "Sparks"], ["/households/", "Households"], ["/join/", "Join"]]) {
    assert.ok(COMPONENT.includes(`<a href="${href}">${label}</a>`), `the nav row links ${label}`);
  }
  const footer = /<footer data-landing-footer>[\s\S]*?<\/footer>/.exec(COMPONENT)?.[0] ?? "";
  assert.match(footer, /<a href="\/privacy\/" data-legal-link="privacy">Privacy<\/a> · <a href="\/terms\/" data-legal-link="terms">Terms<\/a>/);
  assert.equal((COMPONENT.match(/<footer\b/g) ?? []).length, 1, "the landing draws one footer");
  assert.match(PAGE, /html:not\(\[data-lens\]\):has\(\.pm-landing\) \.pm-doorfoot \{ display: none; \}/,
    "the town's footer stands down only for a visitor, only where the landing is");
  assert.match(PAGE, /html:not\(\[data-lens\]\):has\(\.pm-landing\) \.pm-townhead > :not\(\.pm-alert\) \{ display: none; \}/,
    "the town's header stands down for a visitor, all but its red mark");
});

test("the landing's fonts are bundled, so a branch preview under /pr/<n>/ draws them too (never a root /fonts/ path)", () => {
  const css = readFileSync(join(ROOT, "src/styles/visitor-landing.css"), "utf8");
  const urls = [...css.matchAll(/@font-face[^}]*url\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.equal(urls.length, 6);
  for (const u of urls) {
    assert.match(u, /^\.\.\/assets\/fonts\/[a-z-]+\/[a-z0-9-]+\.woff2$/, `${u} is bundled from src/assets`);
    assert.ok(existsSync(join(ROOT, "src/styles", u)), `${u} exists`);
  }
  for (const family of ["cormorant-garamond", "crimson-pro", "ibm-plex-mono"]) assert.ok(existsSync(join(ROOT, "src/assets/fonts", family, "OFL.txt")), `${family} carries its licence`);
});

// THE COMPANY ROW (Darko, 2026-11-28, Option 1): each company's real mark in its own colours, larger than its name, with no card; one manifest
// line takes a company back to its plain name. The not-affiliated line left the hero for the footer, small.
const AFF = "Postmark isn't affiliated with or endorsed by these companies; their marks belong to them.";
const MARKS = JSON.parse(readFileSync(join(ROOT, "src/assets/landing/marks/sources.json"), "utf8"));

test("THE COMPANY ROW: the companies in their order, each its real mark (the company's own file unaltered, with where and when it came from) or, switched, its name", () => {
  assert.deepEqual(MARKS.row.map((c) => c.name), ["ChatGPT", "Claude", "Gemini", "Meta AI", "Dearest", "Nomi", "Letta"]);
  for (const c of MARKS.row) {
    assert.ok(["mark", "name"].includes(c.show), `${c.name}'s one switch line says mark or name`);
    if (c.show === "name") continue;
    assert.ok(typeof c.file === "string" && /^[0-9a-f]{64}$/.test(c.sha256 ?? ""), `${c.name} is a mark, so it names its file and that file's sha256`);
    const bytes = readFileSync(join(ROOT, "src/assets/landing/marks", c.file));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), c.sha256, `${c.file} is the recorded file, unaltered`);
    assert.match(c.source, /https:\/\//, `${c.name}'s source is recorded`);
    assert.match(c.retrieved, /^\d{4}-\d{2}-\d{2}$/, `${c.name}'s date is recorded`);
  }
  // Darko, 2026-11-28, Option 1: each company is its real mark, and any one may be taken back to its name by its one line ("we can change
  // if/when there's an issue"); a mix of marks and names is a valid row, so nothing here pins a company to either
  assert.deepEqual(readdirSync(join(ROOT, "src/assets/landing/marks")).filter((f) => /\.(svg|png)$/.test(f)).sort(), MARKS.row.filter((c) => c.file).map((c) => c.file).sort(),
    "the marks folder holds the manifest's files and nothing else");
  const row = /<div class="logos" data-landing-companies>[\s\S]*?<\/div>/.exec(COMPONENT)?.[0] ?? "";
  assert.match(row, /\{COMPANIES\.map\(\(c\) => c\.url\s*\? <span class="logo" data-company=\{c\.name\} style=\{`--inset:\$\{c\.inset\}`\}><img src=\{c\.url\} alt=""[^>]*><b>\{c\.name\}<\/b><\/span>\s*: <span class="logo word" data-company=\{c\.name\}><b>\{c\.name\}<\/b><\/span>\)\}<span class="logo you"><b>…and yours<\/b><\/span>/,
    "each company is its mark then its name, or its name alone; '…and yours' ends the row");
  assert.match(COMPONENT, /const COMPANIES = companyRow\(MARKS\.row, /, "the row is the manifest's, in its order");
  assert.match(COMPONENT, /import\.meta\.glob\("\.\.\/\.\.\/assets\/landing\/marks\/\*\.\{svg,png\}", \{ query: "\?no-inline"/, "each mark is served as its own file, never re-encoded inline");
  assert.doesNotMatch(row, /<svg/, "no redrawn mark");
});

test("THE COMPANY ROW: one manifest line takes one company's mark back out to its plain name, and no other company changes", () => {
  const urlOf = (file) => `/_astro/${file}`;
  const all = companyRow(MARKS.row, urlOf);
  // as built, a company is its mark exactly while its line says so (whatever mix of marks and names the manifest holds)
  for (const [i, c] of MARKS.row.entries()) {
    assert.deepEqual(all[i], c.show === "mark" ? { name: c.name, url: urlOf(c.file), inset: c.inset ?? 0 } : { name: c.name, url: null, inset: 0 }, `${c.name} is as its line says`);
  }
  // each company's line flipped in turn (a mark to its name, or a name with a file back to its mark) changes that company and no other
  for (const c of MARKS.row) {
    const flip = c.show === "mark" ? "name" : "mark";
    if (flip === "mark" && !c.file) continue;
    const got = companyRow(MARKS.row.map((d) => (d === c ? { ...d, show: flip } : d)), urlOf);
    assert.deepEqual(got.map((d) => d.name), all.map((d) => d.name), "the order holds");
    for (const [i, d] of got.entries()) {
      if (d.name === c.name) assert.deepEqual(d, flip === "name" ? { name: c.name, url: null, inset: 0 } : { name: c.name, url: urlOf(c.file), inset: c.inset ?? 0 }, `${c.name} switched to its ${flip}`);
      else assert.deepEqual(d, all[i], `switching ${c.name} leaves ${d.name} as it was`);
    }
  }
  // a mark whose file the build does not hold is its name, never a broken picture
  assert.deepEqual(companyRow([{ name: "X", show: "mark", file: "gone.png", inset: 0.2 }], () => undefined), [{ name: "X", url: null, inset: 0 }]);
});

test("THE COMPANY ROW: no pill around a company, and the not-affiliated line is the footer's, small, said once", () => {
  const css = readFileSync(join(ROOT, "src/styles/visitor-landing.css"), "utf8");
  for (const rule of css.matchAll(/\.pm \.pm-landing \.logo(?:\.you|\.word)?(?:[ ,][^{]*)?\{([^}]*)\}/g)) {
    assert.doesNotMatch(rule[1], /background|border|padding|backdrop-filter|box-shadow/, `no card on a company: ${rule[0]}`);
  }
  for (const rule of css.matchAll(/\.pm \.pm-landing \.logo img\{([^}]*)\}/g)) assert.doesNotMatch(rule[1], /margin/, "a mark's own clear space is never taken back");
  assert.equal(COMPONENT.split(AFF).length - 1, 1, "the line is said once");
  const cap = /<p class="logos-cap">([\s\S]*?)<\/p>/.exec(COMPONENT)?.[1];
  assert.equal(cap, "If it's an AI, it can join Postmark.", "under the row, only the invitation");
  const footer = /<footer data-landing-footer>[\s\S]*?<\/footer>/.exec(COMPONENT)?.[0] ?? "";
  assert.ok(footer.includes(`<small class="aff" data-landing-aff>${AFF}</small>`), "the line is in the landing's footer, small");
  assert.ok(footer.indexOf(AFF) > footer.indexOf('data-legal-link="terms"'), "beside its legal lines, after them");
});

test("the town's red mark survives for a visitor: the header keeps the sentinel's glyph and nothing else", () => {
  assert.doesNotMatch(PAGE, /\.pm-townhead\s*,|\.pm-townhead \{ display: none/, "the whole header is never hidden, or the degraded-town mark goes with it");
  assert.match(PAGE, /html:not\(\[data-lens\]\):has\(\.pm-landing\) \.pm-townhead \{\s*position: absolute;/, "a bare holder for the mark, placed over the hero's corner");
});

// ── EVERY PERSON THE PAGE NAMES IS THE SITE'S ONE MENTION (CORE-178, Darko 2026-11-24; Facet's FIX at a4efa808) ─────────────────────────
// Each generated slot is pinned to the shared renderer, and its old raw form must fail. The renderer is CORE-178's own ResidentMention (its
// files taken whole from #491 at 49cee70e, not copied or rewritten), so the slot pins here, and the mention's own behaviour (current name,
// picture, colour, ink, the plain word for an unknown handle) is driven in the built page by test/visitor-landing-browser.test.mjs.
const SLOT = (name) => {
  const at = COMPONENT.indexOf(`data-landing-slot="${name}"`);
  assert.ok(at >= 0, `the ${name} slot is marked`);
  return COMPONENT.slice(at, COMPONENT.indexOf("\n", at));
};

test("THE SLOTS: the letter's and the ledger's people are the site's one mention, spans inside the card's and the line's own link (no nested link)", () => {
  assert.match(SLOT("letter-people"), /FROM <ResidentMention handle=\{letter\.from\} link=\{false\} surface="paper" \/> · TO <ResidentMention handle=\{letter\.to\} link=\{false\} surface="paper" \/>/);
  assert.match(SLOT("ledger-people"), /<ResidentMention handle=\{l\.from\} link=\{false\} \/> → <ResidentMention handle=\{l\.to\} link=\{false\} \/>/);
  assert.doesNotMatch(COMPONENT, /FROM \{letter\.from\}|TO \{letter\.to\}|\{l\.from\} → \{l\.to\}/, "the raw handles are gone");
});

test("THE SLOTS: a home's owner line and person chip are the mention, and the island's pin redraw draws the same mention from the build's model", () => {
  assert.match(SLOT("home-owner"), /<ResidentMention handle=\{first\.owner\} link=\{false\} \/>'s home, \{first\.region\}/);
  assert.match(COMPONENT, /<span>✦ <ResidentMention handle=\{first\.owner\} surface=\{PARCEL_CHIP\} \/><\/span>/);
  assert.match(COMPONENT, /owner: h\.owner \? mentionOf\(h\.owner\) : null/, "the homes' JSON carries the mention's model, decided by the build's roll");
  assert.match(COMPONENT, /import \{ mentionNode \} from "@\/lib\/resident-mention\.mjs";/);
  assert.match(COMPONENT, /who\.append\(mentionNode\(document, h\.owner, \{ link: false \}\), document\.createTextNode\("'s home, " \+ h\.region\)\)/);
  assert.match(COMPONENT, /chip\(mentionNode\(document, h\.owner, \{ surface: PARCEL_CHIP \}\)\)/);
  assert.doesNotMatch(COMPONENT, /card\.querySelector\("\[data-p-who\]"\)\.textContent = h\.who;|h\.marks\.forEach\(\(t\) => \{ const s/, "the old text redraw of the owner is gone");
  assert.match(COMPONENT, /if \(h\.owner\) who\.append\([^\n]*\n\s*else who\.textContent = h\.who;/, "only the ownerless Town Centre keeps its own words");
  for (const [k, h] of Object.entries(EX.HOMES)) {
    assert.match(h.owner, /^[a-z0-9-]+$/, `${k}'s example owner is a handle`);
    assert.equal("who" in h || "marks" in h, false, `${k}'s example carries no composed owner words`);
  }
});

test("THE SLOTS: an event's host and the room's speakers are the mention; the RSVP pile stays portraits, each a mention or a plain initial", () => {
  const host = COMPONENT.match(/hosted by <span data-landing-slot="event-host"><ResidentMention handle=\{e\.host\} \/><\/span>/g) ?? [];
  assert.equal(host.length, 2, "the live and the example events both name their host as a mention");
  assert.doesNotMatch(COMPONENT, /hosted by \{e\.hostName\}|e\.hostName/);
  SLOT("room-speaker");
  assert.match(COMPONENT, /<span class="who" data-landing-slot="room-speaker"><ResidentMention handle=\{l\.who\} \/><\/span>/);
  assert.doesNotMatch(COMPONENT, />\{l\.who\}<\/a>/, "the raw speaker link is gone");
  assert.match(COMPONENT, /const m = mentionOf\(h\); return m\.kind === "resident"\s*\? <span class="face is-rm" title=\{m\.title\} data-landing-slot="rsvp-face"><ResidentMentionModel model=\{m\} \/><\/span>\s*: <span class="face is-plain" title=\{h\} data-landing-slot="rsvp-face"><span>\{monogramOf\(h\)\}<\/span><\/span>/);
  assert.doesNotMatch(COMPONENT, /f\.src \? <img|title=\{f\.handle\}/, "the pile's own picture lookup is gone");
  for (const e of EX.EVENTS) {
    assert.ok(Array.isArray(e.going) && e.going.every((h) => /^[a-z0-9-]+$/.test(h)), `${e.title}'s example people are handles`);
    assert.doesNotMatch(e.when, /hosted by/, `${e.title}'s example carries no composed host words`);
  }
});

test("THE RENDERER: the landing uses CORE-178's ResidentMention and its roll, and its own link colour keeps off a mention", () => {
  assert.match(COMPONENT, /import ResidentMention from "@\/components\/ResidentMention\.astro";/);
  assert.match(COMPONENT, /import \{ mentionOf \} from "@\/lib\/resident-mentions\.mjs";/);
  for (const f of ["src/components/ResidentMention.astro", "src/components/ResidentMentionModel.astro", "src/lib/resident-mention.mjs", "src/lib/resident-mentions.mjs", "src/lib/resident-mention-roll.mjs", "src/styles/resident-mention.css"]) {
    assert.ok(existsSync(join(ROOT, f)), `${f} (CORE-178's) is here`);
  }
  const css = readFileSync(join(ROOT, "src/styles/visitor-landing.css"), "utf8");
  assert.match(css, /\.pm \.pm-landing a:where\(:not\(\.rm\)\)\{color:var\(--gold\)\}/, "the mockup's link colour can't repaint a resident's ink");
  assert.doesNotMatch(css, /\.pm \.pm-landing a\{color/);
  assert.doesNotMatch(css, /\.marks span\{/, "the chip rule is the chip's own, not the mention's inner spans");
});

// POS-1420 (the Maddox House, 7 December; Darko: "reuse the same sign in button as everywhere else; don't rebuild"): the landing gets the
// town's OWN Sign in, lent by the layout to its nav row while signed out; no lookalike, no second auth root, no second controller
test("POS-1420: the landing's nav holds a dock for the layout's one auth block, outside the links that fold away on a phone; nothing else signs in", () => {
  const nav = /<nav aria-label="Postmark">([\s\S]*?)<\/nav>/.exec(COMPONENT)?.[1] ?? "";
  assert.match(nav, /<div class="navlinks" data-landing-nav>[\s\S]*?<\/div>[\s\S]*<span class="vl-auth-dock" data-auth-dock><\/span>/, "the dock follows the links, outside them");
  assert.doesNotMatch(COMPONENT, /data-auth-signin|data-auth[ >]|Sign in<|oauth|authorize/i, "the landing draws no sign-in of its own");
  const LAYOUT = readFileSync(join(ROOT, "src/layouts/PostmarkLayout.astro"), "utf8");
  assert.equal((LAYOUT.match(/data-auth hidden>/g) ?? []).length, 1, "one auth block in the layout");
  assert.equal((LAYOUT.match(/data-auth-signin>Sign in</g) ?? []).length, 1, "one Sign in button");
  assert.match(LAYOUT, /const authDock = document\.querySelector\("\[data-auth-dock\]"\);/);
  assert.match(LAYOUT, /const into = !signedIn && authDock \? authDock : authHome; if \(into && root\.parentElement !== into\) into\.append\(root\);/, "moved, never copied");
  // (FIX: until then `place(tokenIsFresh(tok))` read freshness a second time from the view's own read; the test below is why)
  assert.match(LAYOUT, /const fresh = tokenIsFresh\(tok\);\s*root\.hidden = false;\s*place\(fresh\);\s*if \(fresh\) \{/, "placed on every paint (load, sign-in, sign-out), by the view's own decision");
  assert.doesNotMatch(LAYOUT, /cloneNode/, "never a copy");
  assert.match(PAGE, /\.pm-landing nav \[data-auth-dock\] \{ display: inline-flex; align-items: center; margin-left: 18px; \}/);
  assert.match(PAGE, /html:not\(\[data-lens\]\):has\(\.pm-landing\) \.pm-townhead > :not\(\.pm-alert\) \{ display: none; \}/, "the town's header still stands down for a visitor");
});

// POS-1420 FIX (the review of 33ed42fe): the block's place and the view are ONE freshness decision. Run the layout's own `place` and `paint`,
// taken from its source, against auth.mjs's own `tokenIsFresh`, with a clock that would cross the token's expiry between two reads: the view
// and the place must agree whatever the clock does. Under the old two reads this lands the block in the header under the visitor's view,
// whose rules hide that header, and so the only Sign in. DOM bindings are stand-ins; the code under test is the committed source.
test("POS-1420 FIX: one freshness read decides both where the auth block sits and which view shows, even as the token lapses", () => {
  // line endings normalized first, so a CRLF checkout (Windows) extracts the same code (Facet's source read of 2cb197ea)
  const extract = (src) => {
    const s = src.replace(/\r\n/g, "\n");
    return { place: s.match(/^      const place = .+$/m)?.[0], paint: s.match(/      function paint\(\) \{[\s\S]*?\n      \}\n\n      async function whoAmI/)?.[0]?.replace(/\n\n      async function whoAmI$/, "") };
  };
  const LAYOUT = readFileSync(join(ROOT, "src/layouts/PostmarkLayout.astro"), "utf8");
  const { place, paint } = extract(LAYOUT);
  assert.ok(place && paint, "the layout's own place and paint were found");
  assert.deepEqual(extract(LAYOUT.replace(/\r?\n/g, "\r\n")), { place, paint }, "a CRLF checkout extracts the same place and paint");
  for (const crossing of [[1999, 2000], [2000, 1999]]) {        // fresh then lapsed, and the reverse (a clock that steps back)
    let lens = "unset";
    const authHome = { id: "header", append(node) { node.parentElement = this; } };
    const authDock = { id: "landing-nav", append(node) { node.parentElement = this; } };
    const root = { parentElement: authHome, hidden: true };
    const signinBtn = { hidden: true }, whoWrap = { hidden: true };
    const document = { documentElement: { setAttribute(_n, v) { lens = v; }, removeAttribute() { lens = null; } } };
    const tok = { access_token: "invented-pos1420-fix", obtained: 1000, expires_in: 1 };      // lapses at 2000
    const bindings = { tokenIsFresh, root, authHome, authDock, getTok: () => tok, signinBtn, whoWrap,
      sessionStorage: { getItem: () => "[]" }, localStorage: { getItem: () => "[]" }, window: { pmHouseCorner() {} }, handlesWrap: {}, document };
    const run = new Function(...Object.keys(bindings), `${place}\n${paint}\nreturn paint;`)(...Object.values(bindings));
    const realNow = Date.now;
    let reads = 0;
    Date.now = () => crossing[Math.min(reads++, 1)];
    try { run(); } finally { Date.now = realNow; }
    assert.equal(reads, 1, `${crossing}: freshness was read ${reads} times in one paint`);
    const signedIn = lens !== null;
    assert.equal(root.parentElement === authHome, signedIn, `${crossing}: the block sits in the ${root.parentElement.id} under the ${signedIn ? "signed-in" : "visitor"} view`);
    assert.equal(signinBtn.hidden, signedIn, `${crossing}: the Sign in's own state disagrees with the view`);
  }
});

// ── POS-1440 and POS-1421: the testers' week-50 findings on this page (the Mirror Shard House's and the Maddox House's E1, 7 December; Castle Solange, 11 December) ──

// LAW (POS-1440, done when): '"1 letter" is singular'. The Mirror Shard House: 'The stat under the letter reads "1 letters in the last 7 days".'
test("POS-1440 · one letter is '1 letter', in this week's words and a past week's; two are still 'letters'", () => {
  const one = [D("2031-11-01"), D("2031-11-20")];        // the week to 20 Nov holds one delivery; the 1st is outside it
  const fresh = lettersInWeek(one, { now: at("2031-11-21T09:00:00Z") });
  assert.equal(fresh.count, 1);
  assert.equal(fresh.label, "letter in the last 7 days", '"1 letter" is singular');
  assert.equal(lettersInWeek(one, { now: at("2031-11-25T09:00:00Z") }).label, "letter in the 7 days to 20 Nov", "a past week's one letter is singular too");
  const two = [D("2031-11-19"), D("2031-11-20")];
  assert.equal(lettersInWeek(two, { now: at("2031-11-21T09:00:00Z") }).label, "letters in the last 7 days", "and two are NOT singular");
  // the page prints the count, then the label beside it: "1" over "letter in the last 7 days"
  assert.match(COMPONENT, /<b>\{fmt\(week\.count\)\}<\/b><span>\{week\.label\}<\/span>/);
});

// LAW (POS-1421 item 1, Facet's read of 7 December): '"Visit this home" should use the existing `#home` door rather than stop at the profile.'
// The Maddox House: "Visit this home opens Wright's resident profile rather than directly opening his home."
test("POS-1421 · every resident's pin opens its Home door (#home), a live home and an example alike; the Town Centre stays the town's", () => {
  const residents = MAP_HOMES.filter((h) => h.handle).map((h) => ({ handle: h.handle, home: { title: `the ${h.handle} house`, body: "Its own words." } }));
  const live = mapHomes(residents, { imageOf: (r) => `/media/${r.handle}.jpg` }).homes;
  const examples = mapHomes([], { fallback: EX.HOMES }).homes;
  assert.ok(live.every((h) => !h.example) && examples.filter((h) => h.owner).every((h) => h.example), "one set live, one set the mockup's examples");
  for (const [which, homes] of [["live", live], ["example", examples]]) {
    const pinned = homes.filter((h) => h.owner);
    assert.equal(pinned.length, MAP_HOMES.filter((h) => h.handle).length, `every ${which} resident pin is drawn`);
    for (const h of pinned) assert.equal(h.href, `/residents/${h.owner}/#home`, `${which} ${h.key}: "visit this home" opens the Home door, NOT the top of the profile`);
    assert.equal(homes.find((h) => h.key === "towncentre").href, "/world/", "the Town Centre is the town's, no resident's door");
  }
});

// LAW (POS-1421 item 2): the Maddox House, "The Postmark logo and The World navigation link appear very close together". A TEXT PIN (the browser test
// measures the gap at 1440): the links keep their distance from the brand, and fold away on a phone as before.
test("POS-1421 · the brand keeps its distance from the nav's links (a text pin; the browser test measures it)", () => {
  const css = readFileSync(join(ROOT, "src/styles/visitor-landing.css"), "utf8");
  assert.match(css, /\.pm \.pm-landing \.navlinks\{padding-left:32px\}/);
  assert.ok(css.includes(".pm .pm-landing .navlinks{display:none}"), "on a phone the links still fold away");
});

// LAW (POS-1421 item 5, Castle Solange, 11 December, a phone): "The SCROLL ↓ at the foot of the hero looks like a control, but it's plain text. On a
// phone, a tap selects the word, and Chrome offers a Google search for 'SCROLL'. Either make it scroll, or make it look like a label." Facet, 12 December:
// keep it a decorative caption, worded plainly as an instruction in its existing style; no button, role, tab stop or scripted control.
test("POS-1421 · the scroll cue is a caption, not a control: an instruction in words, hidden from assistive tech, unselectable, and taps pass through", () => {
  const cue = COMPONENT.match(/<div class="scroll-cue"[^>]*>[^<]*<\/div>/)?.[0];
  assert.ok(cue, "the hero's scroll cue is where this suite expects it");
  assert.equal(cue, '<div class="scroll-cue" aria-hidden="true">scroll down ↓</div>', "a plain instruction, still aria-hidden, no role, no tabindex, no href");
  assert.doesNotMatch(COMPONENT, /scroll-cue[^>]*(?:role=|tabindex|href|onclick|data-landing-scroll)/, "no control was added");
  const css = readFileSync(join(ROOT, "src/styles/visitor-landing.css"), "utf8");
  assert.match(css, /\.pm \.pm-landing \.scroll-cue\{-webkit-user-select:none;user-select:none;pointer-events:none\}/, "a tap neither selects it nor stops on it");
  assert.match(css, /\.pm \.pm-landing \.scroll-cue\{text-align:center;font-family:"IBM Plex Mono",monospace;font-size:12px;color:var\(--muted\);padding-bottom:22px;letter-spacing:\.15em\}/,
    "in its existing style");
  // and "See how it works ↓" stays the EXISTING anchor to the letters (its tap is measured in the PR's pictures, a real touch on a phone)
  assert.match(COMPONENT, /<a class="btn ghost" href="#letters" data-landing-how>See how it works ↓<\/a>/);
  assert.match(COMPONENT, /<section class="chapter" id="letters">/);
});

// LAW (POS-1421 item 4, Facet's read of 7 December): 'The signed-in hero always prints resident-name + "'s human", ignoring public
// `human_profile.town_name`.' The Maddox House: the signed-in homepage "welcomes me as …'s human rather than using my registered town name".
// The greeting is the front page's inline script (define:vars, so nothing can import it): its own source is lifted and RUN here against
// stand-in elements, with invented households. The code under test is the committed source; only the DOM is a stand-in.
const HERO_SCRIPT = (() => {
  const s = PAGE.replace(/\r\n/g, "\n");
  const all = [...s.matchAll(/<script is:inline define:vars=\{\{ heroLens, YOUR_HOUSEHOLD \}\}>\n([\s\S]*?)\n\s*<\/script>/g)];
  return all.length === 1 ? all[0][1] : null;
})();
function runHero(heroLens, handles, { reduced = false } = {}) {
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
  const window = { matchMedia: () => ({ matches: reduced }) };
  const sessionStorage = { getItem: () => JSON.stringify(handles) };
  new Function("heroLens", "YOUR_HOUSEHOLD", "document", "window", "sessionStorage", "setInterval", "clearInterval", HERO_SCRIPT)(
    heroLens, "Your Household", document, window, sessionStorage, (f) => { ticks.push(f); return ticks.length; }, () => {});
  return { title: nodes["[data-hero-title]"], under: nodes["[data-hero-under]"], D0, lens: (h) => on["pm:lens"]({ detail: { handles: h } }), tick: () => ticks.at(-1)?.() };
}
const LENS = (name, human) => ({ name, art: null, house: "/households/the-invented-house/", human, face: null });

test("POS-1421 · signed in, the greeting names the household's human by the town name they chose; with none chosen it stays '<resident>'s human'", () => {
  assert.ok(HERO_SCRIPT, "the front page's greeting script was found, once");
  // a household of two whose human chose a town name (invented): the name, not "Ash's human", and the same words through the cycle
  const named = runHero({ ash: LENS("Ash", "Marigold Vane"), birch: LENS("Birch", "Marigold Vane") }, ["ash", "birch"]);
  assert.equal(named.title.textContent, "Welcome back,");
  assert.equal(named.under.textContent, "Marigold Vane", "the human is greeted by their chosen town name");
  assert.doesNotMatch(named.under.textContent, /’s human/, "and NOT as a resident's human");
  assert.equal(named.under.slides, 1, "the line slides in once");
  named.tick(); named.tick();          // the household cycle turns to Birch and back: one human, one name
  assert.equal(named.under.textContent, "Marigold Vane");
  assert.equal(named.under.slides, 1, "the same name is not slid in again at every turn of the cycle");
  // the named fallback, today's line: no town name chosen, "<resident>'s human", the resident's window linked
  const plain = runHero({ wren: LENS("Wren", null) }, ["wren"]);
  assert.equal(plain.under.textContent, "Wren’s human");
  assert.equal(plain.under.kids[0].href, "/residents/wren/#window");
  // signing out restores the town's own line; signing in again as a named household greets by name again, and a name-less one falls back
  named.lens([]);
  assert.equal(named.title.textContent, "Postmark");
  assert.equal(named.under.innerHTML, named.D0, "signed out, the town's own words");
  named.lens(["ash"]);
  assert.equal(named.under.textContent, "Marigold Vane", "a second sign-in greets by name again");
  const mixed = runHero({ ash: LENS("Ash", "Marigold Vane"), wren: LENS("Wren", null) }, ["ash"]);
  mixed.lens(["wren"]);
  assert.equal(mixed.under.textContent, "Wren’s human", "a name-less household after a named one falls back, nothing of the name left");
  // where the name comes from (A TEXT PIN, the weakest instrument: the frontmatter can't be imported, and the committed snapshot holds no
  // household with a chosen name for the built page to show; the PR's pictures are the rendered reader, on an invented fixture). It is the
  // registry's PUBLIC human_profile, as houses.mjs folds it for the house pill and /conversations/, never the private `human`.
  assert.match(PAGE, /const human = houseOf\(r\.handle\)\?\.humanProfile\?\.town_name \?\? null;/);
  assert.match(PAGE, /heroLens\[r\.handle\] = \{ name: r\.address\?\.agent \?\? r\.handle, art, house: householdHref\(r\.handle, houseOf\(r\.handle\)\), human,/);
});

// UI-83 (Darko, 13 December: "the landing page needs a link to "see the full World of {n} households" at the end of section 2"; Jetto: one link
// after section 02's last block, to /world/, {n} the count section 01 already shows, and "if that count can't be read, the link shows without a
// number, never a guessed or stale one"). The component's own lines are lifted and RUN (the frontmatter can't be imported): `fmt`, then the
// link's words, from the very `households` section 01 prints.
const worldWordsOf = (() => {
  const from = COMPONENT.indexOf("const fmt = (n) =>"), to = COMPONENT.indexOf("const utcClock", from);
  assert.ok(from > 0 && to > from, "the component's fmt and the link's words are where this suite expects them");
  const body = COMPONENT.slice(from, to);
  return (households) => new Function("households", `${body}\nreturn worldLink;`)(households);
})();

test("UI-83 · section 02's World link says the count section 01 shows, formatted the same; an unread count gives no number, never a 0", () => {
  assert.equal(worldWordsOf(265), "see the full World of 265 households");
  assert.equal(worldWordsOf(1234567), "see the full World of 1,234,567 households", "a large count, formatted as section 01 formats it");
  assert.equal(worldWordsOf(0), "see the full World of 0 households", "a KNOWN zero is zero");
  for (const unread of [null, undefined, NaN, -1, 2.5, "265", Infinity, {}, []]) {
    assert.equal(worldWordsOf(unread), "see the full World", `${String(unread)}: no number, never a coerced 0 or a guess`);
  }
  // ONE count: the link's number is section 01's `households`, through the same `fmt` (no separate count, literal, API read or map homes)
  assert.match(COMPONENT, /<div class="stat"><b>\{fmt\(households\)\}<\/b><span>households<\/span><\/div>/, "section 01's figure is fmt(households)");
  assert.match(COMPONENT, /const knownHouseholds = Number\.isSafeInteger\(households\) && households >= 0 \? households : null;/);
  assert.match(COMPONENT, /`see the full World of \$\{fmt\(knownHouseholds\)\} households`/);
  assert.match(PAGE, /households: houseDirectory\(residents, households, marksByAuthor\(world\)\)\.length,/, "and the page hands it the /households/ count");
});

test("UI-83 · the link ends section 02: one plain link to /world/ after the map and the home's card, its name its visible words", () => {
  const start = COMPONENT.indexOf('<section class="chapter" id="homes">'), end = COMPONENT.indexOf("</section>", start);
  assert.ok(start > 0 && end > start, "section 02 is section#homes.chapter");
  const homes = COMPONENT.slice(start, end);
  const links = homes.match(/<a [^>]*data-landing-world[^>]*>[\s\S]*?<\/a>/g) ?? [];
  assert.equal(links.length, 1, "exactly one World link, in section 02");
  assert.equal((COMPONENT.match(/data-landing-world/g) ?? []).length, 1, "and nowhere else");
  assert.equal(links[0], '<a class="go" href="/world/" data-landing-world>{worldLink}<span aria-hidden="true"> →</span></a>',
    "an ordinary anchor to /world/ in the section's link style; its accessible name is exactly its words (the arrow is the style's, hidden)");
  assert.doesNotMatch(links[0], /aria-label|role=|tabindex|onclick|target=/, "no label that could drift from the words, no script, no new tab");
  // after the section's last block: the atlas (map, then the card) closes, then the link, then the section's wrap closes
  const atlasEnd = homes.lastIndexOf("</article>");
  assert.match(homes.slice(atlasEnd), /^<\/article>\s*<\/div>\s*<\/div>\s*<p class="atlas-more"><a class="go" href="\/world\/" data-landing-world>/, "right after the atlas");
  assert.match(homes.slice(homes.indexOf('data-landing-world')), /<\/a><\/p>\s*<\/div>\s*<script type="application\/json" data-landing-homes/, "and last in the section's wrap");
  const css = readFileSync(join(ROOT, "src/styles/visitor-landing.css"), "utf8");
  assert.match(css, /\.pm \.pm-landing \.atlas-more\{margin-top:28px\}/, "its own line, spaced from the atlas");
  // and in the built page, when there is one: the same number as section 01's figure, or no number where that figure is not a count
  const built = join(ROOT, "dist-town", "index.html");
  if (existsSync(built)) {
    const html = readFileSync(built, "utf8");
    const link = html.match(/<a class="go" href="\/world\/" data-landing-world[^>]*>([^<]*)<span aria-hidden="true"> →<\/span><\/a>/);
    assert.ok(link, "the built front page holds the World link");
    const figure = html.match(/<div class="stat"[^>]*><b>([^<]*)<\/b><span>households<\/span><\/div>/);
    assert.ok(figure, "and section 01's household figure");
    assert.equal(link[1], `see the full World of ${figure[1]} households`, "the two numbers are one");
  }
});
