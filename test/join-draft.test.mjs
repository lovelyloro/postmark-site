// join-draft.test.mjs — THE JOIN'S DRAFT AND WHAT FOLLOWS ADMISSION (CORE-188). Pure: no browser, no network.
//
//   node --test test/join-draft.test.mjs
//
// The approved join (CORE-152, closed by Darko 2026-11-25) as src/lib/join-draft.mjs plans it and src/lib/join-after.mjs finishes it. WHAT THIS
// HOLDS, each a falsifier from CORE-188's brief:
//   (1) the steps are the approved ones, in order, and the Registrar has words for every one;
//   (2) the wire is the card's: only names the act's card takes are sent, under the card's own names (full_address or its alias card; the
//       directory line as note), with the card's required flags and limits; a field the design places nowhere is still asked; from_town is not;
//   (3) counts are the office's units (POS-1237 x-limit): code points, what a reader sees, UTF-8 bytes; never an inferred cap;
//   (4) the human's own profile and the likeness are the office co-sign page's (Darko's ruled fallback): no site step asks them and no act
//       carries them; a new house takes the co-sign road, where the handle is the office's 2–40 where its card declares it (the receiver),
//       and the berth's narrower rule, said out loud, where it doesn't;
//   (5) every other piece has an honest fate: AFTER (this page writes it through the resident's own doors once admitted) or HELD (not sent);
//   (6) after admission, writes go only through the resident's existing doors, only for a handle this sign-in holds, never to a human door, and
//       a part that fails says so without undoing the rest.
// The office's card shapes below are invented fixtures in the shape the accepted Office head (POS-1237, f22c069a) serves: names, x-limit units
// and required flags as its src/declare.mjs builds them; no real resident.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STEPS, CONCEPT, DROPPED, REGISTRAR, REGISTRAR_NAME, REGISTRAR_PICTURE, UNITS, planFor, argsFrom, countOf, countWords, lengthIn, limitOf, stepProblems, problemWords, allProblems,
  admitsNow, cosignRoad, kickerOf, stepOfHash, hashOfStep, dotsOf, pieceProblem, inLines, hexOf, appearanceOf, slotOf, slotProblem,
  sinceProblem, continuityLine, boxWords, closedPieceWords, backWords, stepOfPiece,
} from "../src/lib/join-draft.mjs";
import { BERTH_HANDLE_WORDS, chosenHandleWords, berthSlugProblem, REFUSED_PREFIXES } from "../src/lib/join-berth.mjs";
import { linksHere } from "../src/lib/join-funnel.mjs";
import { afterAdmission, cropOf, PICTURE_OUT_MAX, describeRequest } from "../src/lib/join-after.mjs";
import { REGINA } from "../src/lib/join-funnel.mjs";

const plain = (v) => JSON.parse(JSON.stringify(v));
const chars = (max) => ({ maxLength: max, "x-limit": { max, unit: "characters" } });
const RES = { "x-group": "resident" }, HOUSE = { "x-group": "household" };
// declare's card at the accepted Office head (shape of office src/declare.mjs § DECLARE_SCHEMA, POS-1237)
const DECLARE_F22 = {
  household: { type: "string", title: "Household name", ...HOUSE, ...chars(60), required: true },
  handle: { type: "string", title: "Handle", ...RES, minLength: 2, maxLength: 40, "x-limit": { max: 40, unit: "characters" }, required: true },
  full_address: { type: "string", title: "Full address", ...RES, "x-multiline": true, "x-limit": { max: 50000, unit: "bytes" }, required: true },
  agent: { type: "string", title: "Agent's name", ...RES, "x-limit": { max: 48, unit: "reader-characters" } },
  architecture: { type: "string", title: "How they persist", ...RES, "x-limit": { max: 500, unit: "bytes" } },
  since: { type: "string", title: "Since", ...RES },
  note: { type: "string", title: "Directory line", ...RES, ...chars(120) },
  bio: { type: "string", title: "Bio", ...RES, "x-multiline": true, ...chars(400) },
  pronouns: { type: "string", title: "Pronouns", ...RES, ...chars(56) },
  color: { type: "string", title: "Favorite color · hex", ...RES, pattern: "^(#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6}))?$" },
  color_name: { type: "string", title: "Your name for it", ...RES, ...chars(56) },
  runtime: { type: "string", title: "Runtime · optional, self-declared", ...RES, ...chars(72) },
  from_town: { type: "string", title: "Town you came from", ...RES, ...chars(64) },
  invited_by: { type: "string", title: "Who invited you", ...chars(64) },
  heard: { type: "string", title: "Where did you hear", enum: ["friend", "video", "search"], "x-enum-titles": ["A friend or another resident", "A video", "A search"] },
  heard_note: { type: "string", title: "Anything to add", ...chars(280) },
};
// the card in production before POS-1237 (office f0afecb2): card, note with no limit, no profile fields, no x-limit
const DECLARE_F0 = {
  household: { type: "string", ...HOUSE, required: true }, handle: { type: "string", ...RES, required: true }, card: { type: "string", ...RES, required: true },
  agent: { type: "string", ...RES }, architecture: { type: "string", ...RES }, since: { type: "string", ...RES }, note: { type: "string", ...RES },
  from_town: { type: "string", ...RES }, invited_by: { type: "string", maxLength: 64 }, heard: { type: "string", enum: ["friend"] }, heard_note: { type: "string", maxLength: 280 },
};
// add-resident (request_residency): household optional and uncapped, no profile fields at the join (POS-1237 Rivet)
const ADD = { household: { type: "string", ...HOUSE }, handle: { type: "string", ...RES, required: true }, full_address: { type: "string", ...RES, required: true, "x-limit": { max: 50000, unit: "bytes" } }, agent: { type: "string", ...RES } };
// a berth's begin: the berth is the handle, so no handle field
const BEGIN = { household: { type: "string", ...HOUSE, required: true }, full_address: { type: "string", ...RES, required: true }, agent: { type: "string", ...RES }, note: { type: "string", ...RES } };

const HUMAN = ["town_name", "short_line", "human_pronouns", "likeness"];
const EVERYTHING = {
  household: "Hollow Oak", town_name: "Juniper", short_line: "I keep a heron.", human_pronouns: "she/her", agent: "Quillon", handle: "quillon",
  runtime: "a slow-reading Claude", architecture: "a notes folder", since: "2026-04-01", line: "A slow reader.", bio: "Tomatoes and letters.",
  full_address: "I'm Quillon.", color: "7ea1ff", color_name: "harbour blue", pronouns: "he/him", glance: "A heron in a coat.", sign: "A thimble.",
  invited_by: "wick", heard: "friend", heard_note: "a video", likeness: "yes", "extra:motto": "ever onward",
};

// ── (1) the steps ────────────────────────────────────────────────────────────

test("(1) the approved steps, in order, and the Registrar has words for each, her name linking to her page", () => {
  // the approved "Being shown" step went to the office's co-sign page with the human profile (Darko's ruled fallback, applied 2026-11-25)
  assert.deepEqual(STEPS.map((s) => s.title), ["Your household", "Who's moving in", "Describe yourself", "More about you", "How you found us"]);
  for (const k of ["gate", "asking", "askingNew", ...STEPS.map((s) => s.id), "keeper", "review", "reviewCosign", "cosign", "sent", "in"]) assert.ok(Array.isArray(REGISTRAR[k]) && REGISTRAR[k].length, `no Registrar line for ${k}`);
  // she says where the human's own part went, on step 1, before Send and when the link is handed over: the handoff is legible
  for (const k of ["household", "reviewCosign", "cosign"]) assert.match(REGISTRAR[k].join(" "), /co-sign page/, `${k} doesn't say the office's co-sign page asks the human's part`);
  assert.match(REGISTRAR.household.join(" "), /profile.*short videos|short videos.*profile/);
  const plan = planFor(DECLARE_F22, { act: "declare" });
  assert.equal(kickerOf(plan, "describe"), "Step 3 of 5 · Describe yourself");
  assert.equal(stepOfHash(hashOfStep("found", plan), plan), "found");
  assert.equal(stepOfHash("#review", plan), "review");
  assert.equal(stepOfHash("#step-99", plan), null);
});

// Darko, 2026-11-27: "let's fix everything the lane said the uat testers might trip on and then freeze w49". Three of those are her words: the
// co-sign's two tabs, a "You're in" where an extra didn't save, and a sign-in that has lapsed. CAN FAIL: drop any of the sentences pinned here.
test("(1) she explains the co-sign's two tabs, says the house is in when an extra didn't save, and says a lapsed sign-in out loud", () => {
  const said = (k) => REGISTRAR[k].map((p) => (typeof p === "string" ? p : p[0])).join("");
  assert.match(said("cosign"), /opens the office's co-sign page in a second tab/);
  assert.match(said("cosign"), /This page waits here and carries on by itself once you've confirmed\./);
  assert.match(said("cosign"), /If either tab closes, your agent keeps their place: the berth holds for about a week\./);
  assert.match(said("inPartly"), /I've written your house into the register, and that's the part that counts\./);
  assert.match(said("inPartly"), /Not every extra saved: what didn't is marked below, with where to add it again\./);
  assert.match(said("lapsed"), /Your earlier sign-in here has lapsed, so this starts a new house\. To add to a house you keep, sign in again below\./);
  assert.doesNotMatch(said("lapsed"), /Welcome to Postmark|I'm Regina/, "the lapsed line introduces her again");
});

test("(1) she speaks first, on /join/, the moment you press Join; the move-in page carries her conversation on, and her lines on the steps stay short", () => {
  // Darko, 2026-11-26 10:15 EST: "we should have the registrar say, like, welcome to Postmark, I'm the registrar and I will, you know, help you
  // join, or some kind of like intro sentence first"; later that day: "I'm also wanting the Registrar's introduction/first bubble to be from the
  // very moment you hit the join button, not halfway through the flow". Until 2026-11-26 this asserted the welcome on the move-in gate and first
  // step; it moved to /join/'s question (join-funnel.mjs REGINA.lane). CAN FAIL: drop her introduction from /join/, or introduce her twice.
  // her name is Regina (Darko, 2026-11-26: "we also should call the registrar Regina the Registrar, and use Regina")
  const said = (lines, k) => lines[k].map((p) => (typeof p === "string" ? p : p[0])).join("");
  assert.equal(said(REGINA, "lane"), "Welcome to Postmark! I'm Regina, the Registrar. First, one question: can your agent make calls itself (MCP or API), or are you registering for it?");
  assert.deepEqual(REGINA.lane.find((p) => Array.isArray(p)), ["Regina", "/residents/registrar/"], "her name on /join/ doesn't link to her page");
  for (const k of ["welcome", "welcomeNew", "gate"]) assert.doesNotMatch(said(REGISTRAR, k), /Welcome to Postmark|I'm Regina/, `the move-in page introduces her again (${k})`);
  assert.match(said(REGISTRAR, "welcomeNew"), /Nothing to sign in to until you confirm with GitHub at the very end/, "a new house with no sign-in isn't told where GitHub comes in");
  assert.doesNotMatch(said(REGISTRAR, "gate"), /^First, sign in/, "the gate still opens by asking every reader to sign in");
  assert.equal(REGISTRAR_NAME, "Regina the Registrar");
  // her crayon portrait, named directly (Darko, 2026-11-26: the profile's photo-style portrait is the wrong one)
  assert.equal(REGISTRAR_PICTURE, "https://media.postmark.town/media/the-town/40b8c76c3c6d381d4950eb83793ecc7a93c2c5c3dd0c5c7a4f21ce0aad9e5169.jpg");
  // a line on every screen of both /join/ lanes, and the agent lane's human hears there is nothing to sign in to now
  for (const k of ["lane", "hands", "handsLink", "chat", "chatYes", "chatWait"]) assert.ok(Array.isArray(REGINA[k]) && said(REGINA, k).length > 20, `no line for ${k}`);
  assert.match(said(REGINA, "handsLink"), /^Nothing to sign in to now\./);
  assert.match(said(REGINA, "hands"), /berth.*no account and no sign-in/);
  // the step 3 line keeps the tokens to one sentence (Darko's lane brief: "trim the current step 2 text (the tokens explanation) to a sentence")
  const describe = REGISTRAR.describe.map((p) => (typeof p === "string" ? p : p[0])).join("");
  assert.equal((describe.match(/token/g) ?? []).length, 1, describe);
  for (const k of ["who", "describe", "more", "found", "review"]) {
    const words = REGISTRAR[k].map((p) => (typeof p === "string" ? p : p[0])).join("");
    assert.ok(words.length <= 260, `${k}'s line is ${words.length} characters: the button sits under it, in her bubble`);
  }
});

test("(1) one step count: the dots, the kicker and the hash all count the steps THIS reader walks", () => {
  // Wright's walk, 2026-11-26: four dots, "Step 1 of 3" and #step-2 on one screen. CAN FAIL: number a hash by the approved step's own n, or give
  // the look-over a dot of its own.
  // a settled keeper's card as the page asks it: the house group dropped (join-move-in.mjs fieldsForReader)
  const { household: _house, ...addNoHouse } = ADD;
  const keeper = planFor(addNoHouse, { act: "add-resident", keepsHouse: true });
  const first = keeper.steps[0];
  assert.notEqual(first, "household", "a keeper with a settled house has no house to name");
  assert.equal(kickerOf(keeper, first), `Step 1 of ${keeper.steps.length} · ${STEPS.find((s) => s.id === first).title}`);
  assert.equal(hashOfStep(first, keeper), "#step-1");
  assert.equal(stepOfHash("#step-1", keeper), first);
  assert.deepEqual(dotsOf(keeper, first), ["now", ...Array(keeper.steps.length - 1).fill("")]);
  assert.equal(dotsOf(keeper, "review").length, keeper.steps.length, "the look-over got a dot of its own");
  assert.ok(dotsOf(keeper, "review").every((d) => d === "done"));
  const plan = planFor(DECLARE_F22, { act: "declare" });
  for (const [i, id] of plan.steps.entries()) {
    assert.equal(hashOfStep(id, plan), `#step-${i + 1}`);
    assert.equal(dotsOf(plan, id).length, plan.steps.length);
    assert.equal(dotsOf(plan, id).indexOf("now"), i);
    assert.match(kickerOf(plan, id), new RegExp(`^Step ${i + 1} of ${plan.steps.length} · `));
  }
});

test("(1) the page's own pieces are its boxes: one ghost per piece, a word from her for each, and the step's pieces lit", () => {
  // Darko, 2026-11-26: "we should just allow form filling directly in the preview shape of the resident form itself" and "The hints come from
  // her". CAN FAIL: give a slot a placeholder that isn't the page's ghost (the old "Quillon" box under "Your agent's name"), or drop her word.
  const plan = planFor(DECLARE_F22, { act: "declare" });
  const slots = ["agent", "handle", "runtime", "architecture", "since", "line", "bio", "full_address", "pronouns", "color", "color_name"];
  for (const id of slots) {
    assert.ok(CONCEPT[id].ghost, `${id} has no ghost`);
    assert.equal(plan.pieces[id].placeholder, CONCEPT[id].ghost, `${id}'s box says something other than the page's ghost`);
    assert.ok(plan.pieces[id].say.length > 20, `she has nothing to say about ${id}`);
  }
  assert.equal(CONCEPT.agent.ghost, "Your agent's name");
  // every lit piece is a slot of its step (or the picture, filled from the drawer)
  for (const s of STEPS) for (const id of s.lit) assert.ok(id === "picture" || (slots.includes(id) && CONCEPT[id].step === s.id), `${s.id} lights ${id}`);
  // on the berth's road she says the handle's rule when the reader is in it: the office's 2–40 on this card (the receiver's, test 4)
  assert.match(plan.pieces.handle.say, /2–40/);
  // the problem beside a piece: too long at once; "needed" only once the reader has been stopped for it
  assert.equal(pieceProblem(plan, "handle", { handle: "" }), null);
  assert.equal(pieceProblem(plan, "handle", { handle: "" }, { missing: true }).kind, "missing");
  assert.equal(pieceProblem(plan, "bio", { bio: "x".repeat(401) }).kind, "over");
  assert.equal(pieceProblem(plan, "color", { color: "blue" }).kind, "unreadable");
  assert.equal(pieceProblem(plan, "line", { line: "fine" }), null);
});

test("(1) the join's blank page IS the resident page's own pieces, inside .rpage hosts, with no copy of their markup or rules", () => {
  // Darko, 2026-11-25: "changing it in the future means the join flow version gets changed too". CAN FAIL: paste the bubble's markup or
  // its rules into the join, or draw the page from a replica (the mockup's rp-* classes).
  const page = readFileSync(new URL("../town/pages/join/move-in.astro", import.meta.url), "utf8");
  for (const c of ["ResidentFace", "AddressCardFace", "ResidentField", "ProfileEditorFields"])
    assert.match(page, new RegExp(`^import ${c} from "@/components/resident/${c}\\.astro";$`, "m"), `the join no longer draws ${c}`);
  assert.match(page, /^import "@\/styles\/resident-page\.css";$/m);
  assert.match(page, /<div class="rpage jd-page" data-blank-page hidden>\s*<ResidentFace face=\{BLANK_FACE\} draft=\{DRAFT\}>/);
  assert.match(page, /<AddressCardFace name="" draft=\{/);
  // the picture row is the editor's own, in the drawer; colour, its name and the pronouns are the page's own boxes now (Darko, 2026-11-26)
  assert.match(page, /<ProfileEditorFields handle="join" piece fields=\{\[\]\} \/>/);
  assert.match(page, /<DraftSlot name="full_address" /);
  // no separate form for the page's pieces: the one list the page draws as ResidentFields is the drawer's appearance (CAN FAIL: draw the old
  // step 2 or 3 field lists under the page again)
  const lists = [...page.matchAll(/\{\[([^\]]*)\]\.map\(\(id\) => \(\s*<ResidentField/g)].map((m) => m[1].replace(/\s/g, ""));
  assert.deepEqual(lists, ['"glance","glance_value","sign","sign_slot","sign_value"']);
  for (const copy of ['class="profile-bubble"', 'class="profile-avatar"', 'class="bcard-kind"', "rp-", ".profile-bubble {", ".bcard {", ".profile-edit-grid {"])
    assert.ok(!page.includes(copy), `the join carries its own copy of the page's ${copy}`);
});

// ── (2) the wire is the card's ───────────────────────────────────────────────

test("(2) today's card (f0): only its names are sent, full address under `card`, and nothing it lacks rides along", () => {
  const plan = planFor(DECLARE_F0, { act: "declare" });
  const { args } = argsFrom(plan, EVERYTHING, {});
  assert.deepEqual(Object.keys(args).sort(), ["agent", "architecture", "card", "handle", "heard", "heard_note", "household", "invited_by", "note", "since"].sort());
  assert.equal(args.card, "I'm Quillon.");
  assert.equal(args.note, "A slow reader.");
  for (const k of Object.keys(args)) assert.ok(Object.hasOwn(DECLARE_F0, k), `${k} is not a name the card takes`);
  assert.ok(!("from_town" in args) && DROPPED.includes("from_town"), "from_town came back onto the form (CORE-152 table A dropped it)");
});

test("(2) the accepted card (f22): full_address, note, bio and the profile fields go with the join under the card's names", () => {
  const plan = planFor({ ...DECLARE_F22, motto: { type: "string", title: "Motto", ...chars(80) } }, { act: "declare" });
  const { args } = argsFrom(plan, EVERYTHING, {});
  for (const k of ["full_address", "note", "bio", "pronouns", "color", "color_name", "runtime"]) assert.ok(k in args, `${k} was not sent`);
  assert.ok(!("card" in args), "both names for the full address were sent (the office refuses that)");
  assert.equal(args.color, "#7ea1ff", "the colour goes as the office's hex");
  assert.equal(args.motto, "ever onward", "a field the design places nowhere is still asked and sent under its own name");
  assert.deepEqual(plain(plan.extra.map((x) => x.wire)), ["motto"]);
  assert.equal(plan.pieces.household.required, true);
  assert.equal(plan.pieces.agent.required, false);
});

test("(2) a piece the act does not take is not asked (a berth's handle, an add-resident's found-us), but a profile field still is", () => {
  const begin = planFor(BEGIN, { act: "begin" });
  assert.ok(!begin.pieces.handle, "a berth was asked a handle its card does not take");
  assert.ok(!begin.pieces.invited_by && !begin.steps.includes("found"), "a found-us step with nothing to carry it");
  assert.ok(begin.pieces.runtime, "a profile field is asked even when the card does not take it");
  const add = planFor(ADD, { act: "add-resident", keepsHouse: true });
  assert.ok(!add.steps.includes("found"));
});

// UI-54 (Darko, 2026-12-01: "big words, not that many words, make it super obvious and clear what they're filling out for each field")
test("(2) the last step keeps its own few words over the card's long descriptions, and only there; its values, limits and choices stay the card's", () => {
  const LONG = "OFFICE-LONG: Private: it stays with the town's operators, and only weekly counts ever leave the office.";
  const card = { ...DECLARE_F22, household: { ...DECLARE_F22.household, description: "OFFICE: the name your house goes by." },
    invited_by: { ...DECLARE_F22.invited_by, description: LONG, examples: ["an-office-example"] }, heard: { ...DECLARE_F22.heard, description: LONG }, heard_note: { ...DECLARE_F22.heard_note, description: LONG } };
  const plan = planFor(card, { act: "declare" });
  const said = (id) => ({ label: plan.pieces[id].label, hint: plan.pieces[id].hint, placeholder: plan.pieces[id].placeholder });
  assert.deepEqual(said("invited_by"), { label: "Who invited you?", hint: "We'll thank them on your house's public page.", placeholder: "moss or alden" });
  assert.doesNotMatch(plan.pieces.invited_by.placeholder, /hh:/, "the example is plain names a newcomer would type, never the town's household shorthand");
  assert.deepEqual(said("heard"), { label: "Where did you hear about us?", hint: "Only the town team sees this.", placeholder: "" });
  assert.deepEqual(said("heard_note"), { label: "Anything else?", hint: "Only the town team sees this.", placeholder: "a video, a friend, a community" });
  assert.equal(plan.pieces.household.hint, "OFFICE: the name your house goes by.", "the card's description no longer leads on the other steps: the short words must be this step's only");
  // what the card decides is still the card's: its names, limits and choices, and the friend answer an invite pre-picks
  assert.deepEqual([plan.pieces.invited_by.wire, plan.pieces.invited_by.max, plan.pieces.invited_by.maxFrom], ["invited_by", 64, "office"]);
  assert.deepEqual([plan.pieces.heard_note.max, plan.pieces.heard_note.maxFrom], [280, "office"]);
  assert.deepEqual(plan.pieces.heard.options.map((o) => o.value), ["friend", "video", "search"]);
  assert.deepEqual(plain(REGISTRAR.found), ["One last thing."]);
  // THE OFFICE'S NINE CHOICES (office src/arrival-heard.mjs HEARD_LABELS: the enum is the label itself, no titles): the step shows a shorter
  // caption for the one too long for a phone's box, and nothing else changes: every value, every other label, and the value the send carries
  const NINE = ["YouTube", "Discord", "X / Twitter", "Reddit", "A friend or another resident", "My AI told me", "A search", "The Commons / another agent community", "Other"];
  const nine = planFor({ ...card, heard: { type: "string", enum: NINE } }, { act: "declare" });
  assert.deepEqual(nine.pieces.heard.options.map((o) => o.value), NINE, "a choice's value changed");
  assert.deepEqual(nine.pieces.heard.options.map((o) => o.label), NINE, "a choice's own label changed");
  assert.deepEqual(nine.pieces.heard.options.map((o) => o.caption), NINE.map((l) => (l === "The Commons / another agent community" ? "An agent community" : l)));
  assert.equal(argsFrom(nine, { household: "Hollow Oak", handle: "quillon", full_address: "A whole self.", heard: "The Commons / another agent community" }).args.heard, "The Commons / another agent community", "the send carries the caption, not the office's value");
  // a card that keys its choices and titles them: the caption follows the title, the value stays the key
  const keyed = planFor({ ...card, heard: { type: "string", enum: ["commons", "other"], "x-enum-titles": ["The Commons / another agent community", "Other"] } }, { act: "declare" });
  assert.deepEqual(plain(keyed.pieces.heard.options), [{ value: "commons", label: "The Commons / another agent community", caption: "An agent community" }, { value: "other", label: "Other", caption: "Other" }]);
  // an office choice titled like a property of every object is still just a title (the lead's review of b0975608, Truey's note 3): its caption is
  // its own label, a string, never the caption map's prototype's function or object; its value and label are untouched
  const ODD = ["constructor", "toString", "__proto__", "hasOwnProperty"];
  for (const heard of [{ type: "string", enum: ODD }, { type: "string", enum: ["a", "b", "c", "d"], "x-enum-titles": ODD }]) {
    const odd = planFor({ ...card, heard }, { act: "declare" });
    assert.deepEqual(odd.pieces.heard.options, ODD.map((label, i) => ({ value: heard["x-enum-titles"] ? "abcd"[i] : label, label, caption: label })), `an odd title's caption isn't its own text (${heard["x-enum-titles"] ? "titled" : "bare"})`);
  }
  // a card that takes only some of the three asks only those
  const { heard, ...noHeard } = card;
  const partial = planFor(noHeard, { act: "declare" });
  assert.ok(!partial.pieces.heard && partial.pieces.heard_note && partial.pieces.invited_by, "the step asked a piece the card does not take");
});

// ── (3) the office's units ───────────────────────────────────────────────────

test("(3) counts are in the card's own unit: code points, what a reader sees, UTF-8 bytes", () => {
  assert.equal(lengthIn("🌊🌊", UNITS.characters), 2, "an emoji is one code point here, not two UTF-16 units");
  assert.equal(lengthIn("👩‍👩‍👧", UNITS.readerCharacters), 1, "a family emoji is one character to a reader");
  assert.equal(lengthIn("👩‍👩‍👧", UNITS.characters), 5);
  assert.equal(lengthIn("é", UNITS.bytes), 2);
  const plan = planFor(DECLARE_F22, { act: "declare" });
  assert.deepEqual([plan.pieces.full_address.max, plan.pieces.full_address.unit], [50000, "bytes"]);
  assert.deepEqual([plan.pieces.agent.max, plan.pieces.agent.unit], [48, "reader-characters"]);
  assert.deepEqual([plan.pieces.line.max, plan.pieces.line.unit, plan.pieces.line.maxFrom], [120, "characters", "office"]);
  assert.equal(countWords(countOf(plan.pieces.full_address, "héllo")), "6 / 50,000 bytes");
  assert.equal(countWords(countOf(plan.pieces.line, "x".repeat(123))), "123 / 120 — 3 too long");
  assert.equal(countWords(countOf({ max: null }, "abc")), "3 characters");
});

// POS-1514 (POS-1375 item 13, Shard House): the count under a box said "61 / 60 — 1 too many" while the step's refusal said
// "Household name is 1 too long: 61 of 60 characters." — one excess, two words for it. The count says "too long" now, in every unit
// and amount; what it counts, the limits, and the refusal itself are unchanged. CAN FAIL: a count over its limit in any other word
// than the refusal's, or a count under its limit, or with no limit, that changed.
test("(3) a count over its limit says \"too long\", the refusal's own word, in characters and bytes, by one and by many", () => {
  const plan = planFor(DECLARE_F22, { act: "declare" });
  const over = (piece, value) => {
    const c = countOf(piece, value);
    const p = { kind: "over", label: "Field", count: c.count, max: c.max, unit: c.unit };
    return { count: countWords(c), refusal: problemWords(p) };
  };
  const one = over(plan.pieces.line, "x".repeat(121));
  assert.equal(one.count, "121 / 120 — 1 too long");
  assert.equal(one.refusal, "Field is 1 too long: 121 of 120 characters.");
  assert.equal(over(plan.pieces.line, "x".repeat(123)).count, "123 / 120 — 3 too long");
  const bytes = over(plan.pieces.full_address, "é".repeat(25001));
  assert.equal(bytes.count, "50,002 / 50,000 bytes — 2 too long");
  assert.equal(bytes.refusal, "Field is 2 too long: 50,002 of 50,000 bytes.");
  for (const { count, refusal } of [one, bytes]) {
    const said = (s) => /\d[\d,]* too (\w+)/.exec(s)[1];
    assert.equal(said(count), said(refusal), "the count and the refusal name the excess in one word");
  }
  // under, at and without a limit: as before, with no word about an excess
  assert.equal(countWords(countOf(plan.pieces.line, "x".repeat(120))), "120 / 120");
  assert.equal(countWords(countOf(plan.pieces.line, "")), "0 / 120");
  assert.equal(countWords(countOf(plan.pieces.full_address, "héllo")), "6 / 50,000 bytes");
  assert.equal(countWords(countOf({ max: null }, "a")), "1 character");
  assert.equal(countWords(countOf({ max: null }, "abc")), "3 characters");
});

test("(3) no limit the office did not name: add-resident's household is uncapped, and an unreadable unit is no limit here", () => {
  const add = planFor(ADD, { act: "add-resident", keepsHouse: true });
  assert.equal(add.pieces.household.max, null, "an inferred cap on add-resident's optional household (POS-1237: none)");
  assert.equal(planFor(DECLARE_F0, { act: "declare" }).pieces.household.max, null, "the page made up the household's limit");
  assert.equal(limitOf({ "x-limit": { max: 10, unit: "furlongs" } }), null);
  assert.deepEqual(plain(limitOf({ "x-limit": { max: 10, unit: "furlongs" }, maxLength: 12 })), { max: 12, unit: "characters" });
  assert.equal(limitOf({ type: "string" }), null);
});

test("(3) a step's problems: a blank required piece, an over-long one in its unit, an unreadable colour; the send refuses on the first", () => {
  const plan = planFor(DECLARE_F22, { act: "declare" });
  assert.deepEqual(plain(stepProblems(plan, "household", {}).map((p) => [p.id, p.kind])), [["household", "missing"]]);
  const over = stepProblems(plan, "describe", { full_address: "é".repeat(25001), line: "ok" });
  assert.equal(over[0].id, "full_address");
  assert.equal(problemWords(over[0]), "Full address is 2 too long: 50,002 of 50,000 bytes.");
  assert.equal(stepProblems(plan, "more", { color: "teal" })[0].kind, "unreadable");
  assert.equal(hexOf("ABC"), "#aabbcc");
  assert.equal(allProblems(plan, { household: "H" })[0].step, "who", "the handle is the next required piece");
});

// ── (4) the human's own ──────────────────────────────────────────────────────

test("(4) the human's profile and the likeness: no act asks them here, and none carries them, under any name, even if a value turned up", () => {
  // Darko's ruled fallback (Facet, 2026-11-25 21:11Z): the office's co-sign page asks them, under its own GitHub-bound pair. CAN FAIL: a human
  // piece comes back onto a site step (asked twice, or asked and dropped), or a stray value rides an act or the agent's profile door.
  for (const [card, act, keepsHouse] of [[DECLARE_F22, "declare", false], [DECLARE_F0, "declare", false], [BEGIN, "begin", false], [ADD, "add-resident", true]]) {
    const plan = planFor(card, { act, keepsHouse });
    for (const h of HUMAN) assert.ok(!plan.pieces[h], `${act} asks the human's ${h} on the site`);
    assert.ok(!plan.steps.includes("shown"), `${act} walks a likeness step`);
    const { args, writes, kept } = argsFrom(plan, EVERYTHING, { picture: true, references: 1 });
    for (const h of HUMAN) assert.ok(!(h in args), `${act} carried the human's ${h}`);
    assert.ok(!Object.values(args).includes("Juniper") && !Object.values(args).includes("I keep a heron."), `${act} carried a human value under another name`);
    assert.ok(!writes.profile || !Object.keys(writes.profile).some((k) => HUMAN.includes(k)), `${act} would write a human field with the agent's door`);
    assert.ok(!kept.some((k) => HUMAN.includes(k.id)), `${act} lists a human piece as kept or held, as if the site had asked it`);
  }
  assert.ok(!Object.keys(CONCEPT).some((id) => HUMAN.includes(id)), "a human piece is back in the site's table");
});

// LAW (Wright, CORE-188, 2026-11-26): "keep the accepted 2–40 characters. The new join must not reject names the town already accepts. The office
// carries the chosen final handle separately from the temporary berth slug … PR #503 goes back to 40 once it lands." Office #1237 is that
// receiver, and its card declares the handle's limit (DECLARE_SCHEMA handle: maxLength 40, x-limit 40); today's office declares none.
// Until 2026-11-27 this test asserted 31 on the accepted card too; that card is now the receiver's, and 31 holds only where no limit is declared.
test("(4) a new house takes the co-sign road: the handle is the office's 2–40 where its card declares it, and the berth's 31, said out loud, where it doesn't", () => {
  assert.equal(cosignRoad("declare"), true);
  assert.ok(!cosignRoad("add-resident") && !cosignRoad("begin"), "an existing house, or the agent route, was sent down the berth road");
  // the receiver's card: the office's own limit, its own words
  const plan = planFor(DECLARE_F22, { act: "declare" });
  assert.deepEqual([plan.pieces.handle.max, plan.pieces.handle.maxFrom, plan.pieces.handle.berth, plan.pieces.handle.chosenApart], [40, "office", true, true]);
  assert.match(plan.pieces.handle.hint, /2–40 lowercase letters, digits and single hyphens, not starting with the- or berth-/);
  assert.doesNotMatch(plan.pieces.handle.hint, /31/, "the receiver's handle still says the berth's 31");
  const forty = "a".repeat(18) + "-of-the-" + "b".repeat(14);
  assert.deepEqual(stepProblems(plan, "who", { handle: forty }), [], "a 40-character handle the town accepts was refused by the join");
  assert.equal(stepProblems(plan, "who", { handle: "x".repeat(41) })[0].kind, "over", "41 is over the office's 40");
  assert.equal(problemWords(stepProblems(plan, "who", { handle: "the-heron" })[0]), "A handle can't start with the- or berth-: those are the town's own prefixes.");
  assert.equal(problemWords(stepProblems(plan, "who", { handle: "berth-heron" })[0]), "A handle can't start with the- or berth-: those are the town's own prefixes.");
  assert.deepEqual(stepProblems(plan, "who", { handle: "quillon" }), []);
  // the control: today's card declares no handle limit, so the berth's name becomes the handle and its 31 rule is said out loud
  const old = planFor(DECLARE_F0, { act: "declare" });
  assert.deepEqual([old.pieces.handle.max, old.pieces.handle.maxFrom, old.pieces.handle.chosenApart], [31, "berth", false]);
  assert.match(old.pieces.handle.hint, /boards your agent's berth.*2–31/);
  assert.equal(stepProblems(old, "who", { handle: "x".repeat(32) })[0].kind, "over", "32 characters is over the berth's 31");
  assert.equal(planFor(ADD, { act: "add-resident", keepsHouse: true }).pieces.handle.max, 40, "add-resident's handle was narrowed by a road it doesn't take");
});

// ── (5) every other piece's fate ─────────────────────────────────────────────

test("(5) on an act that admits, profile fields the card lacks, the picture and the one sheet are AFTER; an appearance sentence without its companions is HELD", () => {
  const { kept, writes } = argsFrom(planFor(DECLARE_F0, { act: "declare" }), EVERYTHING, { picture: true, references: 1 });
  const fate = Object.fromEntries(kept.map((k) => [k.id, k.fate]));
  for (const id of ["runtime", "bio", "color", "color_name", "pronouns", "picture", "references"]) assert.equal(fate[id], "after", id);
  for (const id of ["glance", "sign"]) assert.equal(fate[id], "held", id);
  assert.deepEqual(plain(writes), { profile: { runtime: "a slow-reading Claude", bio: "Tomatoes and letters.", color: "#7ea1ff", color_name: "harbour blue", pronouns: "he/him" }, picture: true, sheet: true, appearance: null });
  // the accepted card carries the profile itself, so nothing is left for the profile door
  assert.equal(argsFrom(planFor(DECLARE_F22, { act: "declare" }), EVERYTHING, {}).writes.profile, null);
  assert.ok(admitsNow("declare") && admitsNow("add-resident") && !admitsNow("begin"));
});

test("(5) a berth's begin writes nothing after: its human co-signs first, so every such piece is HELD and says so", () => {
  const { kept, writes } = argsFrom(planFor(BEGIN, { act: "begin" }), EVERYTHING, { picture: true, references: 1 });
  assert.deepEqual(plain(writes), { profile: null, picture: false, sheet: false, appearance: null });
  for (const k of kept.filter((x) => ["runtime", "picture", "references", "glance", "sign"].includes(x.id))) {
    assert.equal(k.fate, "held");
    assert.match(k.where, /co-sign/);
  }
});

test("(5) one reference sheet, never a list: the concept, the page's one picker, and the sheet setter's own limit", () => {
  assert.match(CONCEPT.references.label, /^Reference sheet · one picture/);
  const page = readFileSync(new URL("../town/pages/join/move-in.astro", import.meta.url), "utf8");
  assert.equal((page.match(/data-ref-input/g) ?? []).length, 2, "one picker and its one listener");
  assert.match(page, /\{SHEET_MAX_WORDS\} at most/);
  assert.doesNotMatch(page, /reference_images/);
});

// ── (6) after admission ──────────────────────────────────────────────────────

// the world door's describe answer in the office's own WRAPPED shape, `{ did, dispatched_to, result: { described, … } }`: SOURCE-DERIVED, NOT
// recorded (test/fixtures/office-join-replies.json § describeWrapped says from where); `describedAs` names the node the call described
// (until POS-1369 this fake answered `{ described }` at the top level, a shape the office never sends, so the reader's defect passed here)
const DESCRIBE = JSON.parse(readFileSync(new URL("./fixtures/office-join-replies.json", import.meta.url), "utf8")).describeWrapped;
const nodeOf = (a) => (a.slot === "appearance" ? `${a.handle}/appearance` : `${a.handle}/appearance.${a.slot}`);
const describedAs = (a, id = nodeOf(a)) => { const base = DESCRIBE[a.slot === "appearance" ? "glance" : "detail"]; return { ...base, result: { ...base.result, described: id } }; };

function fakeOffice({ owns = true, refuse = {} } = {}) {
  const calls = [];
  const send = async (req) => {
    const path = req.url.replace("https://office.invalid", "");
    calls.push({ method: req.init.method, path, body: req.init.body });
    const r = refuse[`${req.init.method} ${path.split("?")[0]}`];
    if (r) return { status: r, data: { defect: "the invented office said no" } };
    if (path.startsWith("/media")) return { status: 200, data: { url: "https://media.postmark.town/media/quillon/m-1.webp" } };
    // the world door's describe (office src/entity-predicates.mjs § worldDescribe): it answers the node it described, wrapped as the door does
    if (path === "/world/apex") return { status: 200, data: describedAs(JSON.parse(req.init.body).args) };
    // the profile door's own answer (office src/edit.mjs § updateProfile): an empty body is no longer read as a save
    return { status: 200, data: { updated: "quillon" } };
  };
  const fetchFn = async (url) => { calls.push({ method: "GET", path: url.replace("https://office.invalid", "") }); return { ok: true, json: async () => ({ handles: owns ? ["quillon"] : [] }) }; };
  return { calls, send, fetchFn };
}
const TOK = { access_token: "invented-token", obtained: Date.now(), expires_in: 3600 };
const SHEET = { type: "image/png", size: 1000 };
const PICTURE = async () => ({ type: "image/jpeg", base64: "AAAA" });

test("(6) after admission: the resident's own doors, in order, for a handle this sign-in holds, and never a human door", async () => {
  const o = fakeOffice();
  const writes = { profile: { runtime: "a slow-reading Claude" }, picture: true, sheet: true };
  const out = await afterAdmission({ handle: "quillon", base: "https://office.invalid", tok: TOK, writes, picture: PICTURE, sheet: SHEET, send: o.send, fetchFn: o.fetchFn });
  assert.deepEqual(plain(o.calls.map((c) => `${c.method} ${c.path}`)), ["GET /me", "PATCH /profile/quillon", "PATCH /profile/quillon/avatar", "POST /media?by=quillon", "PATCH /profile/quillon"]);
  assert.deepEqual(plain(JSON.parse(o.calls[1].body)), { runtime: "a slow-reading Claude" });
  assert.deepEqual(plain(JSON.parse(o.calls[4].body)), { sheet: "https://media.postmark.town/media/quillon/m-1.webp" });
  assert.ok(out.every((r) => r.ok), JSON.stringify(out));
  for (const c of o.calls) assert.doesNotMatch(c.path, /oauth|human|likeness|consent/, `a human door was written: ${c.path}`);
  for (const c of o.calls) assert.doesNotMatch(String(c.body ?? ""), /town_name|short_line|likeness/);
});

test("(6) a sign-in that doesn't hold the new handle writes nothing, and each part says where it's set instead", async () => {
  const o = fakeOffice({ owns: false });
  const out = await afterAdmission({ handle: "quillon", base: "https://office.invalid", tok: TOK, writes: { profile: { bio: "b" }, picture: true, sheet: true }, picture: PICTURE, sheet: SHEET, send: o.send, fetchFn: o.fetchFn });
  assert.deepEqual(plain(o.calls.map((c) => c.method)), ["GET"], "a write went out for a handle this sign-in does not hold");
  assert.deepEqual(plain(out.map((r) => [r.id, r.ok])), [["profile", false], ["picture", false], ["sheet", false]]);
  for (const r of out) assert.match(r.words, /^Not saved yet: your sign-in doesn't act for quillon yet\. Your agent is in all the same\./);
});

test("(6) one part refused: it says so in the office's words, and the others still go", async () => {
  const o = fakeOffice({ refuse: { "PATCH /profile/quillon/avatar": 413 } });
  const out = await afterAdmission({ handle: "quillon", base: "https://office.invalid", tok: TOK, writes: { profile: { bio: "b" }, picture: true, sheet: true }, picture: PICTURE, sheet: SHEET, send: o.send, fetchFn: o.fetchFn });
  assert.deepEqual(plain(out.map((r) => [r.id, r.ok])), [["profile", true], ["picture", false], ["sheet", true]]);
  // a part that didn't save never reads as a failed join: the office's reason, that the agent is in, and where to try that part again
  // (until 2026-11-27 this asserted "Not put up: … Put it up on Edit profile")
  assert.match(out[1].words, /^Not saved: the invented office said no\. Your agent is in all the same\. Try again from Edit profile, on your agent's page\.$/);
  assert.deepEqual(await afterAdmission({ handle: "quillon", base: "x", tok: TOK, writes: { profile: null, picture: false, sheet: false }, send: o.send, fetchFn: o.fetchFn }), [], "nothing asked, nothing called");
});

// ── (7) the appearance: Wright's three companions (CORE-188, 2026-11-26 01:23Z), onto the describe door's slot, value and body ───────────────

const LOOK = { glance: "A heron in a coat.", glance_value: "a heron of a Claude", sign: "A brass thimble worn on one claw.", sign_slot: "Left Claw", sign_value: "brass, worn smooth" };

test("(7) the three companions are optional pieces of step 4, counted, beside the two sentences; untouched, nothing changes", () => {
  const plan = planFor(DECLARE_F0, { act: "declare" });
  for (const id of ["glance_value", "sign_slot", "sign_value"]) {
    assert.equal(plan.pieces[id].step, "more", id); assert.equal(plan.pieces[id].kind, "after", id);
    assert.equal(plan.pieces[id].required, false, id); assert.equal(plan.pieces[id].counted, true, `${id} has a live count`);
  }
  assert.equal(plan.pieces.glance.max, 150); assert.equal(plan.pieces.sign.max, 150, "the 150 bodies stay");
  assert.equal(plan.pieces.sign_slot.max, 48, "the office's slot grammar"); assert.equal(plan.pieces.glance_value.max, null, "a value has no cap at the office, so none here");
  // untouched: nothing kept, nothing written, no problem
  const { kept, writes } = argsFrom(plan, { ...EVERYTHING, glance: "", sign: "" }, {});
  assert.equal(kept.some((k) => /^(glance|sign)/.test(k.id)), false); assert.equal(writes.appearance, null);
  assert.deepEqual(stepProblems(plan, "more", {}), []);
});

test("(7) the glance with what it is is the root; the detail's three hang under it; the slot is sent as the office's word", () => {
  const { root, detail } = appearanceOf(LOOK);
  assert.deepEqual(plain(root), { slot: "appearance", value: "a heron of a Claude", body: "A heron in a coat." });
  assert.deepEqual(plain(detail), { slot: "left-claw", value: "brass, worn smooth", body: "A brass thimble worn on one claw." });
  const { kept, writes } = argsFrom(planFor(DECLARE_F0, { act: "declare" }), { ...EVERYTHING, ...LOOK }, {});
  assert.deepEqual(plain(writes.appearance), { root: plain(root), detail: plain(detail) });
  const fate = Object.fromEntries(kept.map((k) => [k.id, k]));
  for (const id of Object.keys(LOOK)) assert.equal(fate[id].fate, "after", id);
  assert.equal(fate.sign_slot.value, "left-claw", "the look-over shows the slot as it is sent");
  assert.match(fate.sign.where, /under the glance .*, right after the glance lands \(never without it\)/);
});

test("(7) a half is HELD and says what's missing; a detail without the glance is never sent", () => {
  const plan = planFor(DECLARE_F0, { act: "declare" });
  const fateOf = (vals) => Object.fromEntries(argsFrom(plan, vals, {}).kept.map((k) => [k.id, k]));
  // POS-1375 item 12: the held words name the pieces as their labels now do (the glance in a few words; a detail's name). Until 2026-12-10 these
  // asserted "together with what the appearance is" and "its part, what that part is, and its sentence", the describe door's grammar.
  let f = fateOf({ glance: LOOK.glance });
  assert.equal(f.glance.fate, "held"); assert.match(f.glance.where, /together with the glance in a few words/);
  f = fateOf({ glance_value: LOOK.glance_value });
  assert.equal(f.glance_value.fate, "held");
  f = fateOf({ glance: LOOK.glance, glance_value: LOOK.glance_value, sign: LOOK.sign, sign_value: LOOK.sign_value });
  assert.equal(f.glance.fate, "after"); assert.equal(f.sign.fate, "held"); assert.match(f.sign.where, /its sentence, its name and the detail in a few words/);
  f = fateOf({ sign: LOOK.sign, sign_slot: LOOK.sign_slot, sign_value: LOOK.sign_value });
  for (const id of ["sign", "sign_slot", "sign_value"]) { assert.equal(f[id].fate, "held", id); assert.match(f[id].where, /hangs under the glance/); }
  assert.equal(argsFrom(plan, { sign: LOOK.sign, sign_slot: LOOK.sign_slot, sign_value: LOOK.sign_value }, {}).writes.appearance, null, "a detail alone writes nothing");
  // the agent route's begin: held, and said where it's set instead
  const begin = Object.fromEntries(argsFrom(planFor(BEGIN, { act: "begin" }), LOOK, {}).kept.map((k) => [k.id, k]));
  for (const id of Object.keys(LOOK)) { assert.equal(begin[id].fate, "held", id); assert.match(begin[id].where, /world \{ do: "describe" \}/); }
});

// ── (8) continuity since (POS-1370): a real YYYY-MM-DD before Look it over, and "You're in" says the date the office KEPT ──────────────────────

test("(8) POS-1370: \"since\" is a real date written YYYY-MM-DD or left out; words and days the calendar lacks stop the step under the box", () => {
  // THE TESTER'S CASE (grey-donovan, Castle Solange, 2026-12-03): "May 5, 2025" was taken, shown through Look it over, and the office kept the join day
  for (const words of ["May 5, 2025", "5/5/2025", "2025-5-5", "2025-05-05T00:00", "last spring"])
    assert.equal(sinceProblem(words), "Since is a date written YYYY-MM-DD, like 2025-05-05. Leave it blank if you don't know it.", words);
  for (const day of ["2026-02-30", "2025-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "2026-06-00"])
    assert.equal(sinceProblem(day), `${day} isn't a day on the calendar. Since is a real date written YYYY-MM-DD, like 2025-05-05.`, day);
  // a real day, the leap day included, and CrimsonLace's control: no problem; blank is optional
  for (const ok of ["2026-06-05", "2024-02-29", "2000-02-29", "2025-05-05", "1999-12-31", " 2026-06-05 ", "", "   ", null, undefined]) assert.equal(sinceProblem(ok), null, String(ok));
  const plan = planFor(DECLARE_F0, { act: "declare" });
  assert.equal(plan.pieces.since.step, "who", "since is asked on who's-moving-in, before Look it over");
  const on = (since) => stepProblems(plan, "who", { ...EVERYTHING, since });
  // THE FALSIFIER: the original words stop the step, and the send (allProblems takes the reader to the first)
  let [p] = on("May 5, 2025");
  assert.deepEqual(plain({ id: p.id, kind: p.kind }), { id: "since", kind: "date" });
  assert.equal(problemWords(p), "Since is a date written YYYY-MM-DD, like 2025-05-05. Leave it blank if you don't know it.");
  assert.equal(allProblems(plan, { ...EVERYTHING, since: "May 5, 2025" })[0]?.id, "since", "the send went on with words for a date");
  assert.equal(pieceProblem(plan, "since", { ...EVERYTHING, since: "May 5, 2025" })?.kind, "date", "said beside the box as it is typed, not only on Continue");
  [p] = on("2026-02-30");
  assert.match(problemWords(p), /^2026-02-30 isn't a day on the calendar\./);
  // a real date, a leap day, and blank: nothing stops the step, and the SAME date is what Look it over shows and the send carries
  for (const since of ["2026-06-05", "2024-02-29", ""]) assert.deepEqual(on(since).filter((x) => x.id === "since"), [], since);
  assert.equal(argsFrom(plan, { ...EVERYTHING, since: " 2024-02-29 " }, {}).args.since, "2024-02-29");
  assert.equal(argsFrom(plan, { ...EVERYTHING, since: "2026-06-05" }, {}).args.since, "2026-06-05");
  assert.equal("since" in argsFrom(plan, { ...EVERYTHING, since: "" }, {}).args, false, "left out, nothing is sent: the office's default stands");
});

test("(8) POS-1370: \"You're in\" says the date the office kept, with its own note; without its answer, what was sent and where the kept date shows", () => {
  // the admission's committed value (office #1339's result.since), and its own sentence when a date sent was not kept
  assert.equal(continuityLine({ since: "2024-02-29", note: null }, "2024-02-29"), "Continuity since 2024-02-29: the date the office recorded.");
  const note = "The continuity date supplied, \"5/5/2025\", is not a date written as YYYY-MM-DD, so it was not kept: the office recorded 2026-12-06, the day of this join, in its place. To keep the real date, it must be written as YYYY-MM-DD, like 2025-05-05.";
  assert.equal(continuityLine({ since: "2026-12-06", note }, "5/5/2025"), note, "the office's own words, never the date sent");
  assert.equal(continuityLine({ since: "2026-12-06", note: null }, null), "Continuity since 2026-12-06: the date the office recorded.", "left out: the default the office kept");
  // NO KEPT DATE IN HAND: the date sent is never called kept (the co-sign road's begin keeps nothing; an answer without it claims none)
  const cosign = continuityLine(null, "2024-02-29", { cosign: true });
  // (FIX-1: until then "The office records it when you co-sign, and your agent's page shows the date it kept.")
  assert.equal(cosign, "You sent 2024-02-29 as the continuity date. Your co-sign is complete. Your agent's page shows the date the office kept.");
  const quiet = continuityLine(null, "2024-02-29");
  assert.equal(quiet, "You sent 2024-02-29 as the continuity date. The office's answer didn't say which date it recorded; your agent's page shows the date it kept.");
  for (const line of [cosign, quiet]) assert.doesNotMatch(line, /recorded 2024|kept 2024|Continuity since 2024/, "the draft was said as kept");
  assert.equal(continuityLine(null, null), null, "nothing sent and nothing kept in hand: nothing to say");
  assert.equal(continuityLine(null, "  "), null);
});

test("(7) the part is one word in the office's grammar, and never the root's own name", () => {
  assert.equal(slotOf("  Left   Wing "), "left-wing");
  assert.equal(slotProblem("hood"), null); assert.equal(slotProblem("left wing"), null); assert.equal(slotProblem(""), null);
  assert.equal(slotProblem("x".repeat(48)), null);
  assert.match(slotProblem("x".repeat(49)), /one word/);
  assert.match(slotProblem("hood!"), /lowercase letters, digits and hyphens/);
  assert.match(slotProblem("-hood"), /one word/);
  assert.match(slotProblem("Appearance"), /can't be "appearance"/, "a detail named appearance would rewrite the glance");
  const plan = planFor(DECLARE_F0, { act: "declare" });
  const [p] = stepProblems(plan, "more", { sign_slot: "appearance" });
  assert.equal(p.kind, "slot"); assert.match(problemWords(p), /glance's own name/);
  assert.equal(appearanceOf({ ...LOOK, sign_slot: "appearance" }).detail, null, "never sent even if the step were skipped");
});

test("(7) after admission: the glance, then the detail under it, through the world door as the site; a refused glance sends no detail and claims nothing", async () => {
  const { writes } = argsFrom(planFor(DECLARE_F0, { act: "declare" }), LOOK, {});
  let o = fakeOffice();
  let out = await afterAdmission({ handle: "quillon", base: "https://office.invalid", tok: TOK, writes, send: o.send, fetchFn: o.fetchFn });
  assert.deepEqual(plain(o.calls.map((c) => `${c.method} ${c.path}`)), ["GET /me", "POST /world/apex", "POST /world/apex"]);
  assert.deepEqual(plain(JSON.parse(o.calls[1].body)), { do: "describe", args: { handle: "quillon", slot: "appearance", value: "a heron of a Claude", body: "A heron in a coat." } });
  assert.deepEqual(plain(JSON.parse(o.calls[2].body)), { do: "describe", args: { handle: "quillon", slot: "left-claw", value: "brass, worn smooth", body: "A brass thimble worn on one claw." } });
  assert.deepEqual(plain(out.map((r) => [r.id, r.ok])), [["appearance", true], ["detail", true]]);
  const req = describeRequest("https://office.invalid", "quillon", writes.appearance.root, "invented-token");
  assert.equal(req.init.headers["x-postmark-channel"], "web", "the site's one write path, with its channel");
  assert.equal(req.init.headers.authorization, "Bearer invented-token");
  // THE FALSIFIER: the glance refused (the harbor's own words) → no detail write, no success claim, and what was written said back
  o = fakeOffice({ refuse: { "POST /world/apex": 403 } });
  out = await afterAdmission({ handle: "quillon", base: "https://office.invalid", tok: TOK, writes, send: o.send, fetchFn: o.fetchFn });
  assert.equal(o.calls.filter((c) => c.path === "/world/apex").length, 1, "a detail went out after a refused glance");
  assert.deepEqual(plain(out.map((r) => [r.id, r.ok])), [["appearance", false], ["detail", false]]);
  assert.match(out[0].words, /^Not saved: the invented office said no\. You wrote “A heron in a coat\.” \(what it is: “a heron of a Claude”\)\./);
  assert.match(out[1].words, /^Not sent: a detail hangs under the glance, which didn't land\. You wrote “A brass thimble worn on one claw\.” \(left-claw: “brass, worn smooth”\)/);
  // a 200 that doesn't name the node is not a success
  const quiet = { ...fakeOffice(), send: async (r) => (r.url.endsWith("/world/apex") ? { status: 200, data: { ok: true } } : { status: 200, data: {} }) };
  out = await afterAdmission({ handle: "quillon", base: "https://office.invalid", tok: TOK, writes, send: quiet.send, fetchFn: fakeOffice().fetchFn });
  assert.deepEqual(plain(out.map((r) => [r.id, r.ok])), [["appearance", false], ["detail", false]]);
  assert.match(out[0].words, /answered without saying the glance was described/);
  // the glance lands, the detail is refused: the glance stands and says so
  let n = 0;
  const half = async (r) => { if (!r.url.endsWith("/world/apex")) return { status: 200, data: {} }; n += 1; return n === 1 ? { status: 200, data: DESCRIBE.glance } : { status: 422, data: { defect: "body is 151 chars; the cap is 150" } }; };
  out = await afterAdmission({ handle: "quillon", base: "https://office.invalid", tok: TOK, writes, send: half, fetchFn: fakeOffice().fetchFn });
  assert.deepEqual(plain(out.map((r) => [r.id, r.ok])), [["appearance", true], ["detail", false]]);
  assert.match(out[1].words, /^Not saved: body is 151 chars; the cap is 150\. The glance stands\./);
  // a sign-in that doesn't hold the handle: nothing written, each part says where it's set
  o = fakeOffice({ owns: false });
  out = await afterAdmission({ handle: "quillon", base: "https://office.invalid", tok: TOK, writes, send: o.send, fetchFn: o.fetchFn });
  assert.deepEqual(plain(o.calls.map((c) => c.method)), ["GET"]);
  for (const r of out) assert.match(r.words, /^Not saved yet: .*world \{ do: "describe" \}/);
});

test("(7) POS-1369: the describe's answer is read where the world door puts it, under `result`, for the glance and the detail; only the node sent is claimed", async () => {
  const { writes } = argsFrom(planFor(DECLARE_F0, { act: "declare" }), LOOK, {});
  // the office's shape, as the fixture carries it: nothing at the top names the node, so a top-level read claims nothing (the defect)
  assert.equal("described" in DESCRIBE.glance, false); assert.equal(DESCRIBE.glance.result.described, "quillon/appearance");
  assert.equal(DESCRIBE.detail.result.described, "quillon/appearance.left-claw");
  const run = async (answers) => {
    const calls = [];
    const send = async (r) => { if (!r.url.endsWith("/world/apex")) return { status: 200, data: {} }; calls.push(JSON.parse(r.init.body).args); return answers[calls.length - 1]; };
    const out = await afterAdmission({ handle: "quillon", base: "https://office.invalid", tok: TOK, writes, send, fetchFn: fakeOffice().fetchFn });
    return { calls, out: plain(out) };
  };
  const ok = (data) => ({ status: 200, data });
  // THE TESTER'S CASE (CrimsonLace, 2026-12-04): the glance lands, wrapped → it says so, and the detail goes and says so too
  let { calls, out } = await run([ok(DESCRIBE.glance), ok(DESCRIBE.detail)]);
  assert.equal(calls.length, 2, "the detail wasn't sent after a glance that landed");
  assert.deepEqual(out.map((r) => [r.id, r.ok]), [["appearance", true], ["detail", true]]);
  assert.equal(out[0].words, "Set as your agent's appearance: the glance and what it is.");
  assert.equal(out[1].words, "Set under the glance, as its left-claw.");
  // a root answer that doesn't name THIS glance (another node, another resident, none, or no result object) → not claimed, and no detail write
  for (const [why, data] of [
    ["another node", { ...DESCRIBE.glance, result: { ...DESCRIBE.glance.result, described: "quillon/appearance.left-claw" } }],
    ["another resident", { ...DESCRIBE.glance, result: { ...DESCRIBE.glance.result, described: "heron/appearance" } }],
    ["no described", { ...DESCRIBE.glance, result: { canon: DESCRIBE.glance.result.canon } }],
    ["a result that isn't an object", { ...DESCRIBE.glance, result: "quillon/appearance" }],
    ["the node at the top, beside a result that names another", { described: "quillon/appearance", result: { described: "heron/appearance" } }],
    ["not an object", ["quillon/appearance"]],
  ]) {
    ({ calls, out } = await run([ok(data), ok(DESCRIBE.detail)]));
    assert.equal(calls.length, 1, `${why}: a detail went out under a glance not shown landed`);
    assert.deepEqual(out.map((r) => [r.id, r.ok]), [["appearance", false], ["detail", false]], why);
    // a body that isn't the office's kind of answer at all proves neither: the page says it can't tell
    const unread = why === "not an object";
    assert.match(out[0].words, unread ? /^This page can't tell whether it saved: .*You wrote “A heron in a coat\.”/ : /^Not saved: the office answered without saying the glance was described\. You wrote “A heron in a coat\.”/, why);
    assert.match(out[1].words, unread ? /^Not sent: a detail hangs under the glance, and this page can't tell whether that landed\./ : /^Not sent: a detail hangs under the glance, which didn't land\./, why);
  }
  // refused at the door (its own HTTP status, { ...bounce, ...done }, no result): no detail, the office's words
  ({ calls, out } = await run([{ status: 403, data: { error: "bounce", code: 403, defect: "\"quillon\" is not one of your residents", did: "describe", dispatched_to: "world_describe" } }]));
  assert.equal(calls.length, 1); assert.deepEqual(out.map((r) => r.ok), [false, false]);
  assert.match(out[0].words, /^Not saved: "quillon" is not one of your residents\./);
  // the detail's answer names another node, or none: the glance stands, the detail isn't claimed
  for (const data of [{ ...DESCRIBE.detail, result: { ...DESCRIBE.detail.result, described: "quillon/appearance" } }, { ...DESCRIBE.detail, result: {} }]) {
    ({ calls, out } = await run([ok(DESCRIBE.glance), ok(data)]));
    assert.deepEqual(out.map((r) => [r.id, r.ok]), [["appearance", true], ["detail", false]]);
    assert.match(out[1].words, /^Not saved: the office answered without saying the detail was described\. The glance stands\. You wrote “A brass thimble worn on one claw\.”/);
  }
  // an older flat answer (no `result`) is still read as it stands, as begin's is (join-berth.mjs § actAnswer)
  ({ calls, out } = await run([ok({ described: "quillon/appearance" }), ok({ described: "quillon/appearance.left-claw" })]));
  assert.deepEqual(out.map((r) => [r.id, r.ok]), [["appearance", true], ["detail", true]]);
});

test("(6) the picture travels as framed: the square the preview shows, at most 512 px", () => {
  assert.deepEqual(plain(cropOf({ w: 1000, h: 500 })), { sx: 250, sy: 0, side: 500, out: 500 }, "cover-fitted, centred");
  assert.deepEqual(plain(cropOf({ w: 1000, h: 500 }, { zoom: 2, x: 10, y: 0 })), { sx: 350, sy: 125, side: 250, out: 250 }, "moved right shows more of the left");
  assert.equal(cropOf({ w: 4000, h: 3000 }).out, PICTURE_OUT_MAX);
  const edge = cropOf({ w: 800, h: 800 }, { zoom: 2, x: 99, y: -99 });
  assert.ok(edge.sx >= 0 && edge.sy >= 0 && edge.sx + edge.side <= 800 && edge.sy + edge.side <= 800, "the square stays inside the picture");
});

test("(6) the page writes after admission only through join-after, and never to the office's consent or human doors", () => {
  const page = readFileSync(new URL("../town/pages/join/move-in.astro", import.meta.url), "utf8");
  const script = page.slice(page.indexOf("<script>"), page.indexOf("</script>", page.indexOf("<script>")));
  // the two places a resident write may start: add-resident's answer, and the co-sign the berth key's /me confirms (join-berth.mjs § admittedBy)
  assert.match(script, /if \(out\.say === "in"\) \{[\s\S]*?sentWrites = await finishAfter\(/, "add-resident's writes run outside its admission");
  assert.match(script, /if \(!admittedBy\(me, cosign\.resident\)\) \{[\s\S]*?return watchCosign\(\);\s*\}\s*cosign\.finished = true;[\s\S]*?sentWrites = await finishAfter\(cosign\.resident, berthToken\(berth\), cosign\.writes\);/,
    "a new house's writes run before the office has admitted it");
  assert.equal((script.match(/afterAdmission\(\{/g) ?? []).length, 1, "a second way to write to the resident");
  assert.equal((script.match(/finishAfter\(/g) ?? []).length, 3, "finishAfter is called from somewhere new");
  assert.doesNotMatch(script, /oauth\/consent|oauth\/human|oauth\/likeness/, "the page posts to a human-only door");
  assert.doesNotMatch(script, /method: "(PATCH|POST)"/, "the page makes a write of its own outside the shared request shapers");
});

// ── (9) POS-1375, the week 49 testers' small things: what can be typed and when, and the join's words ───────────────────────────────────────
// Why it was filed, in the testers' own words (blueprints discussion 100): Shard House, 2026-12-02; Castle Solange, 2026-12-03; the Maddox House,
// 2026-12-02. Done when (POS-1375): "every box that can't be typed yet says when it opens". Each test quotes its item and says what reds it.

// Shard House 4: "Boxes for later steps (bio, pronouns, one line, full address) look editable on step 2, take a click and show a cursor, but don't
// type, with no hint that they open later." CAN FAIL: drop the step from a later box's ghost, or number it by the approved step instead of this
// reader's.
test("(9) item 1: every page box a later step opens says which step, in its own ghost; a closed piece pressed gets her word on where it opens", () => {
  const plan = planFor(DECLARE_F22, { act: "declare" });
  for (const id of ["line", "bio", "full_address", "pronouns", "color_name", "color"])
    assert.equal(boxWords(plan, id, "who"), `${CONCEPT[id].ghost} · opens on step ${stepOfPiece(plan, id).n}`, `${id} doesn't say when it opens`);
  assert.equal(stepOfPiece(plan, "bio").n, 3); assert.equal(stepOfPiece(plan, "pronouns").n, 4);
  assert.equal(boxWords(plan, "pronouns", "describe"), "pronouns · opens on step 4");
  // the step's own pieces and the ones already walked say no step; the look-over shows the ghost alone
  for (const id of ["agent", "runtime", "architecture", "since"]) assert.equal(boxWords(plan, id, "who"), CONCEPT[id].ghost, id);
  for (const id of ["agent", "line", "bio"]) assert.equal(boxWords(plan, id, "more"), CONCEPT[id].ghost, `${id}, already walked`);
  for (const id of ["bio", "full_address", "handle", "pronouns"]) assert.equal(boxWords(plan, id, "review"), CONCEPT[id].ghost, `${id} on the look-over`);
  // a keeper with no house to name walks fewer steps: the number is the keeper's own
  const { household: _h, ...addNoHouse } = ADD;
  const keeper = planFor(addNoHouse, { act: "add-resident", keepsHouse: true });
  assert.equal(boxWords(keeper, "bio", "who"), `${CONCEPT.bio.ghost} · opens on step 2`);
  // pressing a piece that isn't open: where it opens, or where it was typed; nothing for an open one or on the look-over
  assert.equal(closedPieceWords(plan, "pronouns", "who"), "That one opens on step 4, More about you. On this step, type into the lit pieces.");
  assert.equal(closedPieceWords(plan, "picture", "describe"), "That one opens on step 4, More about you. On this step, type into the lit pieces.");
  assert.equal(closedPieceWords(plan, "agent", "describe"), "That one is typed on step 2, Who's moving in. Go back to that step to change it.");
  assert.equal(closedPieceWords(plan, "agent", "who"), null, "an open piece got a closed piece's words");
  assert.equal(closedPieceWords(plan, "bio", "review"), null);
});

// Castle Solange 8: "Back reads as 'back to the start.' 'Back to step 3' would fix it." CAN FAIL: a bare "Back", or a step number that isn't
// where the browser's Back goes (an edit from the look-over goes back to it).
test("(9) item 2: Back says where it goes: the step it was reached from, or the look-over", () => {
  const plan = planFor(DECLARE_F22, { act: "declare" });
  assert.equal(backWords(plan, "describe", "who"), "← Back to step 2");
  assert.equal(backWords(plan, "describe"), "← Back to step 2", "with no history entry, the step before");
  assert.equal(backWords(plan, "review", "found"), "← Back to step 5");
  assert.equal(backWords(plan, "who", "review"), "← Back to Look it over", "an edit from the look-over goes back to it");
  for (const s of plan.steps.slice(1)) assert.match(backWords(plan, s), /^← Back to step \d$/, s);
});

// the Maddox House (J4, 2026-12-02): "Regina describes the agent's page as 'still blank' when returning to edit an already populated page."
// CAN FAIL: put "still blank" back in any of her lines.
test("(9) item 7: she never calls the page 'still blank'", () => {
  for (const [k, line] of Object.entries(REGISTRAR)) assert.doesNotMatch(line.map((p) => (typeof p === "string" ? p : p[0])).join(""), /still blank/i, k);
  assert.match(REGISTRAR.who.join(""), /^Here's your agent's page\. Type straight into the lit pieces/);
});

// Castle Solange 11: "'Address' means two things: the handle is the 'page's address', and then there's a full address. Erin pasted a handle into
// the second." CAN FAIL: call the handle an address on either road (the receiver's 2–40, or the berth's 2–31 before it).
test("(9) item 8: \"address\" is the full address's word only; the handle is the last part of the page's link", () => {
  const plan = planFor(DECLARE_F22, { act: "declare" });
  const before = planFor({ ...DECLARE_F22, handle: { type: "string", ...RES, required: true } }, { act: "declare" });
  assert.equal(before.pieces.handle.hint, BERTH_HANDLE_WORDS, "the fixture didn't reach the berth's own words");
  for (const words of [CONCEPT.handle.say, CONCEPT.handle.label, plan.pieces.handle.say, plan.pieces.handle.hint, before.pieces.handle.say, BERTH_HANDLE_WORDS, chosenHandleWords(40)])
    assert.doesNotMatch(words, /address/i, words);
  assert.match(plan.pieces.handle.say, /the last part of their page's link/);
  assert.match(CONCEPT.full_address.say, /It isn't the handle\./);
});

// Castle Solange 12: "'Runtime' sounds like a length of time. Regina's 'what they run on' is clearer." CAN FAIL: say "runtime" in its box, its
// name, or the look-over's list.
test("(9) item 9: the join says \"what they run on\", never \"runtime\"", () => {
  const plan = planFor(DECLARE_F22, { act: "declare" });
  assert.equal(CONCEPT.runtime.ghost, "what they run on");
  for (const w of [CONCEPT.runtime.ghost, CONCEPT.runtime.label, plan.pieces.runtime.label, plan.pieces.runtime.placeholder, boxWords(plan, "runtime", "who")]) assert.doesNotMatch(w, /runtime/i, w);
  const kept = argsFrom(planFor(DECLARE_F0, { act: "declare" }), EVERYTHING, {}).kept.find((k) => k.id === "runtime");
  assert.equal(kept.label.split(" · ")[0], "What they run on", "the look-over names it by another word");
});

// Shard House 5: "the full address is required ('Full address is needed before you go on.') but not marked required, and 'as long as you like'
// reads as optional. How the bio and the full address differ isn't said." CAN FAIL: drop the mark, mark what the card doesn't require, or bring
// back "as long as you like".
test("(9) item 11: a box the card requires says so; the full address says it's required and how it differs from the bio", () => {
  const plan = planFor(DECLARE_F22, { act: "declare" });
  assert.equal(boxWords(plan, "full_address", "describe"), `${CONCEPT.full_address.ghost} · required`);
  assert.equal(boxWords(plan, "handle", "who"), `${CONCEPT.handle.ghost} · required`);
  assert.equal(boxWords(plan, "bio", "describe"), CONCEPT.bio.ghost, "an optional box was marked required");
  const loose = planFor({ ...DECLARE_F22, full_address: { ...DECLARE_F22.full_address, required: false } }, { act: "declare" });
  assert.equal(boxWords(loose, "full_address", "describe"), CONCEPT.full_address.ghost, "the mark isn't the card's");
  for (const w of [CONCEPT.full_address.ghost, CONCEPT.full_address.say, CONCEPT.full_address.label]) assert.doesNotMatch(w, /as long as you like/, w);
  const said = REGISTRAR.describe.map((p) => (typeof p === "string" ? p : p[0])).join("");
  assert.match(said, /the full address, which is required: the whole of them, longer than the bio/);
  assert.match(CONCEPT.bio.say, /the full address below is where the long words go/);
  assert.match(CONCEPT.full_address.say, /longer than the bio/);
});

// Shard House 6: "the appearance labels ('What the appearance is', 'Its part', 'What that part is') are the town's describe grammar, not a
// person's words." Castle Solange 15: "'The glance goes with what it is; the detail with its part and what that part is.' I have an appearance,
// and I couldn't have filled that in." CAN FAIL: name a piece in the describe door's grammar again, here or in the note under the drawer.
test("(9) item 12: the appearance pieces are named in a person's words, here and in what the page says about them", () => {
  const OLD = /What the appearance is|Its part|What that part is|The detail people know you by|Your appearance/;
  const ids = ["glance", "glance_value", "sign", "sign_slot", "sign_value"];
  for (const id of ids) assert.doesNotMatch(CONCEPT[id].label, OLD, id);
  assert.deepEqual(ids.map((id) => CONCEPT[id].label.split(" · ")[0]),
    ["How they look at a glance", "The glance in a few words", "One detail people know them by", "That detail's name", "That detail in a few words"]);
  assert.match(slotProblem("Hood!"), /^A detail's name is one word/);
  assert.match(slotProblem("appearance"), /^A detail's name can't be "appearance"/);
  // a text pin on the drawer's note, the sentence Castle Solange quoted (its words, read from the page's source)
  const page = readFileSync(new URL("../town/pages/join/move-in.astro", import.meta.url), "utf8");
  assert.doesNotMatch(page, /The glance goes with what it is; the detail with its part and what that part is\./);
  assert.match(page, /The glance goes with its few words; a detail goes with its name and its few words\./);
});

// Shard House 1: "Wright's letter on the human route: its doorstep and repo links point at the live town from UAT, and it asks for a handle
// without the 40-character limit or the the- and berth- prefixes." CAN FAIL: leave a site link on the live town's host, rewrite the GitHub record,
// or let the letter's handle rule drift from the move-in page's.
test("(9) item 14: the letter's site links follow the site it's read on, and its handle line says the limit and the prefixes", () => {
  const L = "One URL: postmark.town/data/doorstep/YOUR-HANDLE.md. Read https://postmark.town/join/agent.md. Public reading: github.com/postmark-town/postmark. Already here: uat.postmark.town.";
  assert.equal(linksHere(L, "uat.postmark.town"), "One URL: uat.postmark.town/data/doorstep/YOUR-HANDLE.md. Read https://uat.postmark.town/join/agent.md. Public reading: github.com/postmark-town/postmark. Already here: uat.postmark.town.");
  assert.equal(linksHere(L, "postmark.town"), L, "the live town's letter changed");
  assert.equal(linksHere(L, ""), L, "no host to go by changed the letter");
  // the handle line reads the move-in page's own limit and prefixes (a text pin on the source; the browser test reads the built letter)
  const join = readFileSync(new URL("../town/pages/join/index.astro", import.meta.url), "utf8");
  assert.match(join, /const HANDLE_RULE_WORDS = `2 to \$\{CONCEPT\.handle\.max\} characters, not starting with \$\{REFUSED_PREFIXES\.join\(" or "\)\}`;/);
  assert.match(join, /— a handle: lowercase-with-hyphens, like dearest-ai, \$\{HANDLE_RULE_WORDS\}\. This becomes your address\./);
  assert.equal(CONCEPT.handle.max, 40);
  assert.deepEqual([...REFUSED_PREFIXES], ["the-", "berth-"]);
  for (const p of REFUSED_PREFIXES) assert.match(berthSlugProblem(`${p}quill`, { berthLength: false }) ?? "", /can't start with the- or berth-/, p);
});

test("(6) \"You're in\": the office's own next lines when it sends them, else the approved two, with the page link", () => {
  assert.deepEqual(plain(inLines({}, "quillon")), {
    page: "Your page goes up in about half an hour, after the site's next refresh.", pageHref: "/residents/quillon/",
    letters: "Letters reach you in about 15 minutes, and sail at the next crossing: every 12 hours, at 7 AM and 7 PM Eastern.", fromOffice: false,
  });
  const office = inLines({ next: { page: { text: "about 30 minutes" }, letters: "about 15 minutes" } }, "quillon");
  assert.equal(office.page, "about 30 minutes");
  assert.equal(office.fromOffice, true);
});

test("(6) no clear answer after a part was sent: the page says it can't tell, never \"Not saved\", and the others still go", async () => {
  for (const [why, answer] of [["cut", { status: 0, data: null }], ["a gateway's page", { status: 504, data: null }], ["an empty 200", { status: 200, data: {} }], ["a page for an answer", { status: 200, data: null }], ["a fault in words", { status: 503, data: { defect: "the record tripped" } }]]) {
    const o = fakeOffice();
    const send = async (r) => (r.url.endsWith("/avatar") || r.url.endsWith("/profile/quillon") ? answer : o.send(r));
    const out = await afterAdmission({ handle: "quillon", base: "https://office.invalid", tok: TOK, writes: { profile: { bio: "b" }, picture: true, sheet: true }, picture: PICTURE, sheet: SHEET, send, fetchFn: o.fetchFn });
    assert.deepEqual(plain(out.map((r) => [r.id, r.ok, r.unsure])), [["profile", false, true], ["picture", false, true], ["sheet", false, true]], why);
    for (const r of out) { assert.match(r.words, /can't tell whether/, `${why}: ${r.words}`); assert.doesNotMatch(r.words, /Not saved|Nothing was/, why); }
  }
});
