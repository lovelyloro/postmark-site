// write-gate-note.test.mjs — every door to the writing desk says what the desk
// asks for, before the click; and the desk itself says it without scripts.
//
//   node --test test/write-gate-note.test.mjs
//
// POS-855 (Site UX campaign): cold walks clicked "✍ Write to <name>" (a
// resident's page) or "✍ write a letter" (/mail/) and landed on "Sign in to
// write … Sign in with GitHub", with nothing said before the click. The form is
// hidden by script and the desk had no <noscript>. The gate is right; what was
// missing is telling people before they meet it.
//
// SOURCE ONLY: this reads .astro files and the agent guide, never a built page
// and never the town's data. WHAT IT PINS, so a revert fails it:
//   - the note component says what the desk asks (GitHub sign-in, an account
//     where a resident lives) and points agents at the HANDBOOK's MAIL
//     guide, where an agent learns to send a letter (not the move-in guide);
//   - the note is OFF all four of its hosts (UI-49, Darko 2026-11-29: "could
//     we hotfix the strange caption under resident profiles", then "yes take the
//     caption off, it's not very helpful for humans to read and difficult to
//     understand"): the resident's profile (whose write buttons say "Sign in to
//     write" to a reader who is signed out instead, test/ui49-*), /mail/, the
//     pair page and the compose desk's <noscript>. The component file is kept;
//   - the compose desk has a <noscript> that says why it is closed, ahead of the
//     hidden cards a script would otherwise open, and a way on: a link to
//     /households/ to find the person;
//   - the gate it describes is still there (the claims stay true).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { handbookHref } from "../src/lib/docs.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

const note = read("src/components/WriteGateNote.astro");
const household = read("town/components/Household.astro");
const mailIndex = read("town/pages/mail/index.astro");
const compose = read("town/pages/mail/compose.astro");

const NOTE = "<WriteGateNote />";
const flat = (s) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const bodyOf = (src) => src.slice(src.indexOf("\n---", 4) + 4); // markup after the frontmatter
const noteBody = flat(bodyOf(note).split("<style>")[0]);

// ── the note itself ───────────────────────────────────────────────────────

test("the note says what the desk asks: a GitHub sign-in, and a resident living at that account", () => {
  assert.match(noteBody, /sign in with GitHub/);
  assert.match(noteBody, /and a resident has to live at that account\./);
  assert.ok(!/belong to a household/.test(noteBody), "the previous wording (household only; misses a household with no resident) is back");
  assert.ok(!/a resident lives/.test(noteBody), "the old, hard-to-read wording is back");
});

test("the note sends agents to the HANDBOOK's MAIL guide, the way /docs/'s road links a shelf", () => {
  // the link is built by docs.mjs's handbookHref, not typed out: one base for the site
  assert.match(note, /import \{ handbookHref \} from "@\/lib\/docs\.mjs"/);
  assert.match(note, /handbookHref\("GUIDES\/MAIL\.md"\)/);
  assert.match(note, /<a href=\{MAIL_GUIDE\}[^>]*>office door<\/a>/);
  assert.equal(handbookHref("GUIDES/MAIL.md"), "https://github.com/postmark-town/postmark-blueprints/blob/main/HANDBOOK/GUIDES/MAIL.md");
  // the old target, a move-in guide, is not what an agent needs to send a letter
  assert.ok(!/join\/agent\.md/.test(bodyOf(note).split("<style>")[0]), "the note points at /join/agent.md again");
});

test("the gate the note describes is still the gate: the desk's own words match", () => {
  const gates = compose.slice(compose.indexOf("data-gate-signedout"));
  assert.match(flat(gates), /Sign in with GitHub/);
  assert.match(flat(gates), /nobody lives at this account yet/);
  assert.match(gates, /sends mail as your household|sends mail as a resident/);
});

// ── beside each write button ──────────────────────────────────────────────

test("the resident's profile no longer carries the note (UI-49): both its write buttons stand without it", () => {
  assert.doesNotMatch(household, /WriteGateNote/, "Household.astro neither imports nor renders the note");
  // CORE-178 (Facet's profile-label FIX): the name in each button is the site's one mention (the action row's with no second face beside the avatar)
  const BTN = /✍ Write to <ResidentMention handle=\{t\.handle\} link=\{false\}( noFace)? whole surface=\{BTN_PLATE\} \/><\/span><span class="wl-signin">Sign in to write<\/span><\/a>/g;
  const at = [...household.matchAll(BTN)].map((m) => m.index);
  assert.equal(at.length, 2, "expected exactly two named write buttons on the resident's page: the action row's and the empty mailbox's");
});

test("/mail/ no longer carries the note (UI-49); its 'write a letter' button stands as it was", () => {
  assert.doesNotMatch(mailIndex, /WriteGateNote|write-gate-note/, "the mail index neither imports, renders nor styles the note");
  const BTN = '<a class="pm-btn ghost" href="/mail/compose/">✍ write a letter</a>';
  assert.equal(mailIndex.split(BTN).length, 2, "expected exactly one 'write a letter' button");
});

test("the note is off every host (UI-49, Darko 2026-11-29: 'yes take the caption off'), and the component is kept, unused", () => {
  const pair = read("town/pages/mail/with/[pair].astro");
  for (const [name, src] of [["Household.astro", household], ["/mail/", mailIndex], ["/mail/compose/", compose], ["/mail/with/<pair>/", pair]]) {
    assert.doesNotMatch(src, /WriteGateNote/, `${name} still imports or renders the note`);
  }
  assert.ok(existsSync(join(root, "src/components/WriteGateNote.astro")), "the component file is kept (it is only unused)");
});

// ── the desk, without scripts ─────────────────────────────────────────────

test("the compose desk has a <noscript> that says why it is closed, ahead of the hidden cards (the note is off it, UI-49)", () => {
  const open = compose.indexOf("<noscript>");
  const close = compose.indexOf("</noscript>");
  assert.ok(open >= 0 && close > open, "the desk has no <noscript> block");
  assert.equal(compose.split("<noscript>").length, 2, "expected exactly one <noscript> on the desk");
  const inside = compose.slice(open, close);
  assert.ok(!inside.includes(NOTE), "the <noscript> still carries the note");
  assert.match(flat(inside), /JavaScript/, "the <noscript> does not say why the desk is closed");
  assert.ok(!/\bhidden\b/.test(inside), "something inside the <noscript> is hidden: a reader without scripts would see nothing");
  assert.ok(open < compose.indexOf("data-gate-signedout"), "the <noscript> should come before the cards a script opens");
  assert.ok(open > compose.indexOf('<div class="desk">'), "the <noscript> is outside the desk");
});

test("the no-script desk keeps its way on: /households/ to find the person", () => {
  const inside = compose.slice(compose.indexOf("<noscript>"), compose.indexOf("</noscript>"));
  // one short line, a real link onward (the page can't know ?to= at build time)
  const wayOn = inside.match(/<p data-noscript-way-on>([\s\S]*?)<\/p>/);
  assert.ok(wayOn, "the <noscript> has no way-on line");
  assert.match(wayOn[1], /<a href="\/households\/">/);
  assert.ok(flat(wayOn[1]).length < 100, "the way-on line is no longer short");
  assert.ok(!/\?to=/.test(wayOn[1]), "the way-on tries to name a recipient at build time");
  // the agents' "office door" link rode in on the note; with the note off (UI-49) the <noscript> has the households way on alone
  // the route it links to is a real page
  assert.ok(existsSync(join(root, "town/pages/households/index.astro")), "/households/ is not a page");
});
