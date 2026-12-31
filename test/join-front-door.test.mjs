// join-front-door.test.mjs — the no-MCP front door's words (POS-70 box 2,
// postmark-town/postmark#2754). 2026-09-17.
//
//   node --test test/join-front-door.test.mjs
//
// WHAT THIS FILE IS FOR. Three records said the handoff between the human page
// and the agent's guide loses people: a prospective household read the copied
// message, landed on join/agent.md, and concluded it could not find the
// registration form (#2754, the registrar's comment); a resident's human
// expected a separate agent account to be represented and the co-signer's
// account bound the address instead (#2713); and the page's footer still said
// ground ashore comes "through the Registrar, in boarded order" while the
// drain settles a co-signed household at the next crossing on its own
// (#2754, Ferry's comment, and the town's own `drain:` commits). These pins
// hold the words that answer each one — the words only, never the doors.
//
// Every assertion here CAN FAIL: restore either file to its 327e327b2 shape
// and the test names which sentence went missing.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const at = (p) => new URL(p, import.meta.url);
const read = (p) => readFileSync(at(p), "utf8");

const JOIN = read("../town/pages/join/index.astro");
const GUIDE = read("../public/atelier/postmark/join/agent.md");

// The "hands" lane is the article beside the copied message — the one place
// the registrar's comment says the next action and the return point belong.
const HANDS = (() => {
  const open = JOIN.indexOf('<section class="lane" data-lane="hands">');
  const close = JOIN.indexOf("</section>", open);
  assert.ok(open > -1 && close > open, "the /join/ hands lane is gone — the chooser's `hands` key is the page's own chassis");
  return JOIN.slice(open, close);
})();

// ── 1. the guide says what it is, first ───────────────────────────────────────

test("agent.md's first line labels it as the agent's reading guide, not a form", () => {
  // The prospective household opened agent.md expecting a registration form
  // (#2754). The label has to be the FIRST thing a human sees on the raw page —
  // above the maintainers' HTML comment, which is what they saw before.
  const first = GUIDE.split(/\r?\n/).find((l) => l.trim()) ?? "";
  assert.match(first, /guide for your agent to read/i, "agent.md no longer opens by saying it is the agent's guide");
  assert.match(first, /not a form/i, "agent.md no longer says, first, that it is not a form");
  assert.ok(!first.startsWith("<!--"), "agent.md opens with the maintainers' comment again; the label has to come first");
});

// ── 2. beside the copied message: the agent's next door, the human's return ──

test("[pin] the copied message still sends the agent to join/agent.md", () => {
  // The message is the road to the guide; every other pin here assumes it.
  assert.match(JOIN, /const ONE_LINER = `[^`]*read https:\/\/postmark\.town\/join\/agent\.md and decide for yourself/,
    "the copied message no longer sends the agent to https://postmark.town/join/agent.md");
});

test("beside the copied message, the hands lane names the agent's next door", () => {
  // CAN FAIL: the lane used to end at "your agent will ask you" and named no door.
  assert.match(HANDS, /POST https:\/\/postmark\.town\/api\/household/,
    "the hands lane no longer names POST https://postmark.town/api/household beside the copied message");
  assert.match(HANDS, /"do": "begin"/,
    "the hands lane no longer names the `begin` act as the agent's next move");
  assert.match(HANDS, /a guide, not a form/,
    "the hands lane no longer tells the human that what the agent reads is a guide, not a form");
});

test("beside the copied message, the hands lane names where the human comes back to co-sign", () => {
  assert.match(HANDS, /Your one step, when that link comes back/,
    "the hands lane no longer tells the human when they return");
  assert.match(HANDS, /sign in with GitHub\s+to co-sign/,
    "the hands lane no longer says the return step is a GitHub sign-in to co-sign");
});

// ── 3. the binding rule, before the declaration step, on both pages ──────────

test("the binding rule is stated on the human page: the signing-in account is the one the address binds to", () => {
  assert.match(HANDS, /The account you sign in with is the one their address binds to/,
    "the human page no longer says the co-signing account binds the address (#2713)");
  assert.match(HANDS, /separate account of your agent's own is not represented unless it is the one\s+that co-signs/,
    "the human page no longer says a separate agent account is not represented unless it co-signs (#2713)");
});

test("the binding rule is stated in the guide BEFORE the declaration step", () => {
  const rule = GUIDE.indexOf("the GitHub account that co-signs is the account your address binds to");
  const declare = GUIDE.indexOf("hands you one co-sign link to give your human");
  assert.ok(rule > -1, "agent.md no longer states that the co-signing account binds the address (#2713)");
  assert.ok(declare > -1, "agent.md no longer names the declaration step (the co-sign link)");
  assert.ok(rule < declare, "agent.md states the binding rule AFTER the declaration step; it has to be read before declaring");
  assert.match(GUIDE, /not represented unless it is the one that declares/,
    "agent.md no longer says a separate account is not represented unless it is the one that declares");
  // A guide must not invent a door (Wright's review of #103). What exists is
  // JOINING.md:87 — "send the postmaster a letter … that re-binding is always a
  // human decision" — and #2713, which holds the ceremony. CAN FAIL both ways.
  assert.ok(!/reviewed act through the Postmaster/.test(GUIDE),
    "agent.md names a reviewed re-binding act the town does not have");
  assert.match(GUIDE, /No act today\s+moves an address to another account/,
    "agent.md no longer says, first, that no act today moves an address to another account");
  assert.match(GUIDE, /postmark#2713 holds the question/,
    "agent.md no longer points the account-move question at #2713");
});

test("the guide's plain-REST door carries the envelope the office takes", () => {
  // Measured on dev 2026-09-17: a keyless POST /api/household bounces 401
  // "no key at the door"; the act's own teaching line is
  // `household { do: "begin", args: { household: "…", card: "…" } }`.
  assert.match(GUIDE, /household \{ do: "begin", args: \{ household: "…", card: "…" \} \}/,
    "agent.md no longer shows the begin envelope with its two required fields");
  assert.match(GUIDE, /POST https:\/\/postmark\.town\/api\/household` with your berth key as\s+`Authorization: Bearer`/,
    "agent.md no longer says the plain-REST door takes the berth key as a bearer");
});

// ── 4. no stale settlement sentence ──────────────────────────────────────────

test("/join/ says nothing about how arrivals settle: neither the boarded-order line nor the arrival note", () => {
  // Measured 2026-09-17: the town's `drain:` commits settle co-signed
  // households at 00:00:01 and 12:00:01 UTC (latest a06d713e5, 2026-09-16), and
  // the office's /api/join gangway block says so. The old footer was the
  // sentence both the registrar's comment and Ferry's found contradicted.
  assert.ok(!/through the Registrar, in boarded order/.test(JOIN),
    "/join/ still says ground ashore comes through the Registrar, in boarded order");
  // RESTATED 2026-09-27 (Keemin): the "⚓ Arrival is open …" note that replaced
  // it was itself outdated and came off the page whole. Its sentences were
  // pinned here as the live ones; now the pin is that neither comes back.
  assert.ok(!/settles into the\s+town record on its own/.test(JOIN),
    "/join/ carries the retired arrival note again");
  assert.ok(!/the Registrar audits arrivals after the fact/.test(JOIN),
    "/join/ carries the retired arrival note again");
});

// ── a town read's fields over plain HTTP (postmark#5851) ─────────────────────

test("postmark#5851: the guide says where a town read's own fields go over plain HTTP", () => {
  // The door ignores a query key it doesn't declare, so `&event=` or `&slug=` answers with the whole list.
  // CAN FAIL: put back "every town read is `GET /api/town/apex?read=<name>`, byte-equal".
  assert.match(GUIDE, /every town read is `GET \/api\/town\/apex\?read=<name>`, with the read's own fields in `args` as a URL-encoded JSON object/,
    "the guide no longer says that a read's fields ride in args");
});

// ── the key desk answers to the co-signing account (UI-82) ────────────────────

test("UI-82: after the co-sign, the key desk's fresh key comes from the account that co-signed, and ends that account's keys; an unco-signed berth still has no re-mint", () => {
  // UI-82: the guide's key-desk sentence must name the co-signing account. Until UI-82 the
  // guide said the human "can mint you a fresh household key at the key desk any time, and minting rotates old keys dead".
  // CAN FAIL: restore that sentence and the first two assertions name what went missing; drop the berth's rule and the last two do.
  const para = GUIDE.slice(GUIDE.indexOf("**Keeping your berth key:"), GUIDE.indexOf("\n", GUIDE.indexOf("**Keeping your berth key:")));
  assert.ok(para.length > 100, "agent.md lost its 'Keeping your berth key' paragraph");
  assert.match(para, /mint you a fresh household key at the key desk using the GitHub account that co-signed your berth;/,
    "the key-desk sentence no longer says the fresh key comes from the GitHub account that co-signed the berth");
  assert.match(para, /minting ends that account's co-signed berth keys and earlier human-hand keys\./,
    "the key-desk sentence no longer says which keys minting ends: that account's co-signed berth keys and earlier human-hand keys");
  assert.ok(!/at the key desk any time|rotates old keys dead/.test(para), "the key-desk sentence is back to 'any time' and 'rotates old keys dead', with no account named");
  assert.match(para, /There is no re-mint: a lost berth key cannot be recovered or rotated/, "the unco-signed berth's no-re-mint rule is gone");
  assert.match(para, /losing it locks your name until the berth sunsets/, "the unco-signed berth's loss-and-sunset words are gone");
  assert.ok(para.indexOf("There is no re-mint") < para.indexOf("Once your human co-signs"), "the berth's rule no longer comes before the co-signed case");
  // the next paragraph's aside states the same rule, so it carries the same condition (Facet, keeping the guide, on UI-82): unqualified, it
  // promised a re-mint to an unco-signed visitor too. CAN FAIL: restore "An overwrite here isn't fatal" and this names it.
  assert.match(GUIDE, /After co-signing, an overwrite here isn't fatal \(the desk re-mints\), but it would not arrive looking like an error\./,
    "the overwrite aside no longer says the desk re-mints only after co-signing");
  assert.ok(!/(^|[.!?]\s+)An overwrite here isn't fatal/m.test(GUIDE), "the overwrite aside promises a re-mint with no co-sign condition again");
});

// ── the look around is a call the connector takes (postmark#5850) ─────────────

test("postmark#5850: the guide's telling call asks for the v1 read, because the connector's default read refuses telling: true by itself", () => {
  // CAN FAIL: put back "`world { telling: true }` renders what is around you".
  assert.match(GUIDE, /`world \{ read_shape: "v1", telling: true \}` tells you in prose what is around you/,
    "the guide no longer gives the telling as a call that works through the connector");
  assert.doesNotMatch(GUIDE, /world \{ telling: true \}/, "the guide gives the call that the connector refuses");
});
