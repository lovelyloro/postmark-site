// speaking-as.test.mjs — Conversations' "speaking as" menu names each voice as the site names the resident (POS-1439).
//
// WHY (the Mirror Shard House, week 50, 7 December): "the "Speaking as" menu above the box still offers "yourself (the human of the house)" and lists
// the resident by handle, `kogane-tries-the-door`, where the page itself calls him Kogane with Green Mug."
// DONE WHEN (POS-1439): "Both show each resident's shown name (and the human's town name) through the shared mention form, as the rest of the page does."
// BOUNDARY (Wright, 2026-11-24, on CORE-178, as test/resident-mention-callsites.test.mjs quotes it): "native <option> labels stay text-only".
//
// Two instruments, each labelled:
//   (1) BEHAVIOUR. speaking-as.mjs run on an invented mention roll (resident-mention-roll.mjs, the build's one roll), and the page's own
//       seedVoices LIFTED out of town/pages/conversations/index.astro and run against a minimal <select> (WIRING-AND-PINS: a module script that
//       imports can't be imported by a test; its lines are sliced and run, and the slice is asserted found).
//   (2) TEXT PINS (the weakest instrument): the page bakes the roll from the build's mention roll and hands it to the module. They can't see a
//       render; the build and the pictures on the PR are the rendered proof.
//
//   node --test test/speaking-as.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { voiceRoll, voiceWords, humanWords, HUMAN_WORDS, VOICE_KEY, voiceChoiceText, restoredVoice } from "../src/lib/speaking-as.mjs";
import { mentionRoll } from "../src/lib/resident-mention-roll.mjs";
import { publicHumanProfile } from "../src/lib/human-profile.mjs";

// every name here is invented
const ROLL = mentionRoll([
  { handle: "fern-tries-the-door", address: { agent: "Fern with Blue Kettle" }, profile: { color: "#2f6b3a" } },
  { handle: "lupi", address: { agent: "Lupi" }, profile: {} },
  { handle: "longname", address: { agent: "A" + "b".repeat(60) }, profile: {} },
], { "fern-old": "fern-tries-the-door" }, {});
const BAKED = voiceRoll(["fern-tries-the-door", "lupi", "longname", "human-of-hartfield", "", null], ROLL.mentionOf);
const HUMAN_NAMES = { "human-of-hartfield": { name: publicHumanProfile({ town_name: "Laurie" }).town_name, house: "Hartfield" } };

// ── (1) behaviour: the words ──────────────────────────────────────────────────────────────────────────────────────────────────────────

test("the bake holds each resident's whole name from the build's one mention roll, and nothing for a human or an empty handle", () => {
  assert.deepEqual(BAKED, { "fern-tries-the-door": "Fern with Blue Kettle", lupi: "Lupi", longname: "A" + "b".repeat(60) });
});

test("a resident voice is said by their shown name, not their handle (the Mirror Shard House's finding)", () => {
  assert.deepEqual(voiceWords("fern-tries-the-door", BAKED), { text: "Fern with Blue Kettle", title: null },
    "POS-1439: \"lists the resident by handle, `kogane-tries-the-door`, where the page itself calls him Kogane with Green Mug\"");
  assert.notEqual(voiceWords("fern-tries-the-door", BAKED).text, "fern-tries-the-door", "and NOT the handle");
  // a name past 48 reader-characters is shortened as the mention shortens it, with the whole name as the option's title
  const long = voiceWords("longname", BAKED);
  assert.equal(long.text, "A" + "b".repeat(47) + "…");
  assert.equal(long.title, "A" + "b".repeat(60));
});

test("a voice the build holds no resident for keeps its handle (the mention's floor), and a prototype key is not a name", () => {
  assert.deepEqual(voiceWords("newer-than-the-build", BAKED), { text: "newer-than-the-build", title: null });
  assert.deepEqual(voiceWords("toString", BAKED), { text: "toString", title: null });
  assert.deepEqual(voiceWords("lupi", null), { text: "lupi", title: null }, "no bake at all: the handle");
  assert.deepEqual(voiceWords("lupi", { lupi: "   " }), { text: "lupi", title: null }, "a blank name: the handle");
});

test("the human is said by their chosen town name with their house, as their lines are captioned; without one, today's words", () => {
  assert.equal(humanWords("hartfield", HUMAN_NAMES), "Laurie, of Hartfield", "POS-1439 done-when: \"(and the human's town name)\"");
  assert.notEqual(humanWords("hartfield", HUMAN_NAMES), HUMAN_WORDS, "and NOT \"yourself (the human of the house)\"");
  assert.equal(humanWords("fox-hearth", HUMAN_NAMES), HUMAN_WORDS, "no chosen name");
  assert.equal(humanWords(null, HUMAN_NAMES), HUMAN_WORDS, "no slug");
  assert.equal(humanWords("hartfield", undefined), HUMAN_WORDS, "no bake");
  assert.equal(humanWords("__proto__", HUMAN_NAMES), HUMAN_WORDS, "a prototype key is not a name");
  const evil = humanWords("evil", { "human-of-evil": { name: "Bad‮name\n" + "x".repeat(200), house: "Evil" } });
  assert.ok(!/[‮\n]/.test(evil), evil);
  assert.ok([...evil.split(", of ")[0]].length <= 72, evil);
});

// ── (1) behaviour: the page's own seedVoices, lifted and run ──────────────────────────────────────────────────────────────────────────

const PAGE = readFileSync(new URL("../town/pages/conversations/index.astro", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const START = PAGE.indexOf("    const VOICE_NAMES = ");
const END = PAGE.indexOf("\n    async function boot()", START);
const SEED = PAGE.slice(START, END);

function select() {
  const kids = [];
  return {
    kids,
    set textContent(v) { kids.length = 0; this._t = String(v); },
    get textContent() { return this._t ?? ""; },
    appendChild(o) { kids.push(o); return o; },
  };
}

function seed(window, handles, household) {
  const asEl = select(), houseEl = { textContent: "" };
  const document = { createElement: (tag) => ({ tag, value: "", textContent: "", title: "" }) };
  const run = new Function("window", "document", "asEl", "houseEl", "HUMAN", "voiceWords", "humanWords", `${SEED}\nreturn seedVoices;`);
  run(window, document, asEl, houseEl, "__human__", voiceWords, humanWords)(handles, household);
  return { options: asEl.kids, houseEl };
}

test("the page's seedVoices is where this suite expects it", () => {
  assert.ok(START > -1 && END > START, "the slice from VOICE_NAMES to boot() was found");
  assert.match(SEED, /function seedVoices\(handles, household\) \{/);
});

test("THE PAGE: the menu lists each voice by name, its value still the handle, and the human by their town name", () => {
  const { options, houseEl } = seed({ __pmVoiceNames: BAKED, __pmHumanNames: HUMAN_NAMES }, ["fern-tries-the-door", "longname", "newer-than-the-build"], "hartfield");
  assert.deepEqual(options.map((o) => o.value), ["fern-tries-the-door", "longname", "newer-than-the-build", "__human__"], "every value is the handle the office gave, then the human");
  assert.deepEqual(options.map((o) => o.textContent), ["Fern with Blue Kettle", "A" + "b".repeat(47) + "…", "newer-than-the-build", "Laurie, of Hartfield"],
    "POS-1439: each resident's shown name and the human's town name, NOT the handles and NOT \"yourself (the human of the house)\"");
  assert.equal(options[1].title, "A" + "b".repeat(60), "a shortened name keeps its whole as the option's title");
  assert.equal(options[0].title, "", "a whole name sets no title");
  assert.equal(houseEl.textContent, "· hartfield", "the house line beside the menu is unchanged");
});

test("THE PAGE: with nothing baked, each voice keeps its handle and the human today's words (the named fallback)", () => {
  const { options } = seed({}, ["fern-tries-the-door"], "the-login");
  assert.deepEqual(options.map((o) => [o.value, o.textContent]), [["fern-tries-the-door", "fern-tries-the-door"], ["__human__", HUMAN_WORDS]]);
});

// ── (2) text pins: the bake and its hand-off ──────────────────────────────────────────────────────────────────────────────────────────

test("TEXT PIN: the page bakes the roll from the build's one mention roll and hands it to the module, which draws with speaking-as.mjs", () => {
  assert.match(PAGE, /import \{ mentionAliases, mentionOf \} from "@\/lib\/resident-mentions\.mjs";/);
  assert.match(PAGE, /const voiceNames = voiceRoll\(\(residentsAll as any\[\]\)\.map\(\(r\) => r\?\.handle\), mentionOf\);/);
  assert.match(PAGE, /<script is:inline define:vars=\{\{ humanNames, voiceNames \}\}>/);
  assert.match(PAGE, /window\.__pmVoiceNames = voiceNames;/);
  assert.match(PAGE, /import \{ voiceWords, humanWords, VOICE_KEY, voiceChoiceText, restoredVoice \} from "@\/lib\/speaking-as\.mjs";/);
});

// ── POS-1595: the chosen voice across a reload ────────────────────────────────────────────────────────────────────────────────────────
// WHY (CrimsonLace, week 52 H5, 14 December): "During the pin persistence test, pressing F5 caused Speaking as to revert from Crimson Lace to
// Elijah automatically." The real reload is test/conversations-speak-beside.test.mjs's; these are the rule's every arm.

const NOW = { login: "tern-login", handles: ["ink-wren", "moss-tern"], human: "__human__" };

test("POS-1595: a choice kept under this login comes back, the human or a resident /me still lists", () => {
  assert.equal(restoredVoice(voiceChoiceText("tern-login", "__human__"), NOW), "__human__");
  assert.equal(restoredVoice(voiceChoiceText("tern-login", "moss-tern"), NOW), "moss-tern", "a resident who is not first in the menu");
  assert.equal(VOICE_KEY, "pm.conversations.voice");
});

test("POS-1595: nothing kept, another login's choice, a resident who has left, or an unreadable value restores nothing (the menu's first voice stands)", () => {
  assert.equal(restoredVoice(null, NOW), null, "nothing kept");
  assert.equal(restoredVoice(voiceChoiceText("other-login", "__human__"), NOW), null, "another login's choice is not this one's");
  assert.equal(restoredVoice(voiceChoiceText("tern-login", "gone-resident"), NOW), null, "a resident /me no longer lists");
  assert.equal(restoredVoice(voiceChoiceText("other-login", "moss-tern"), { ...NOW, handles: ["moss-tern"] }), null, "another login, even naming one of these handles");
  for (const bad of ["", "not json", "null", "[]", '"moss-tern"', '{"voice":"moss-tern"}', '{"login":"tern-login"}', '{"login":"tern-login","voice":7}',
    '{"login":"tern-login","voice":""}', '{"__proto__":{"login":"tern-login","voice":"moss-tern"}}'])
    assert.equal(restoredVoice(bad, NOW), null, `unreadable: ${bad}`);
  assert.equal(restoredVoice(voiceChoiceText("tern-login", "moss-tern"), { ...NOW, login: null }), null, "no login now");
  assert.equal(restoredVoice(voiceChoiceText("tern-login", "moss-tern"), { ...NOW, handles: null }), null, "no handles now");
});

test("POS-1595: only a login and a voice are kept, and nothing without a login", () => {
  assert.deepEqual(JSON.parse(voiceChoiceText("tern-login", "moss-tern")), { login: "tern-login", voice: "moss-tern" });
  assert.equal(voiceChoiceText(null, "moss-tern"), null);
  assert.equal(voiceChoiceText("", "moss-tern"), null);
  assert.equal(voiceChoiceText("tern-login", ""), null);
});
