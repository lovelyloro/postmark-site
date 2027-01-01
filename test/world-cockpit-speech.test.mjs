// world-cockpit-speech.test.mjs — POS-1517: the World page's two remaining speech surfaces, the cockpit's human chat line (UI-9's speak-beside
// box) and its recent-speech feed (a household's human named, with pronouns and the recorded shoulder, as the World's shared reader names one).
//
// THE RULING (CORE-122, Darko: "Yeah, this one was pretty simple. I agree with all of the calls."): the box says "Speaking beside Kogane, in the
// Swallets"; a human's line says "DARKO, of Starforge · beside Kogane". UI-9 (speak-beside.mjs's head) carries Jetto's calls within it: opening
// the box writes no presence (the place is the apex's bare read, never a listen), and with no Act As choice the box says "choose a resident".
//
// The RULES run here for real: the presentation a line carries (and the pinned World reader's own presentationOf over the same lines), the
// feed's entries, the envelope. The WIRING lives in the mountCockpit closure, so it is pinned as source here (the repo's standing discipline for
// closure code; world-cockpit-reply.test.mjs says why) and run whole in a browser by test/world-cockpit-speech-browser.test.mjs. Every
// household, resident and word is invented.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HUMAN_ACTOR, dispatchEnvelope, recentVoices } from "../src/lib/world-cockpit.mjs";
import { PRESENTATION_KEYS, humanPresentation, mergeFeed, voiceEntries } from "../src/lib/world-feed.mjs";
import { notHereWords, notInRoom, placeAsk } from "../src/lib/speak-beside.mjs";
// the World's shared reader, as the site pins it (package.json: postmark-world#951392de), read for its one presentation rule
import { presentationOf } from "../node_modules/postmark-world/spectator/circle-reader.mjs";

const mount = readFileSync(new URL("../src/lib/world-cockpit-mount.mjs", import.meta.url), "utf8");
const island = readFileSync(new URL("../src/components/WorldCockpit.astro", import.meta.url), "utf8");
const between = (s, a, b) => { const i = s.indexOf(a); const j = s.indexOf(b, i + a.length); assert.ok(i > -1 && j > i, `the source still carries ${a}`); return s.slice(i, j); };

// ── an invented town: Tern Hollow's human (Rowan, they/them) and its residents moss-tern and ink-wren; pica is of another house ──
const NOW = 2_000_000;
const v = (handle, said, k, over = {}) => ({ handle, standing: "resident", said, at_ms: NOW - k * 1000, x: 10 + k, y: 20, ...over });
const ROWAN = { speaker: "Rowan, of Tern Hollow", town_name: "Rowan", pronouns: "they/them", house: "Tern Hollow", house_slug: "tern-hollow" };

test("a household's human: the same presentation the World's shared reader reads, key for key, for every shape a line can carry", () => {
  assert.deepEqual(PRESENTATION_KEYS, ["speaker", "pronouns", "beside"]);
  const lines = [
    v("human-of-tern-hollow", "whole", 1, { ...ROWAN, beside: "moss-tern" }),
    v("human-of-tern-hollow", "no town name set", 2, { speaker: "the human of Tern Hollow", house: "Tern Hollow", house_slug: "tern-hollow" }),
    v("human-of-tern-hollow", "no shoulder recorded", 3, { ...ROWAN }),
    v("human-of-tern-hollow", "no pronouns", 4, { speaker: "Rowan, of Tern Hollow", beside: "ink-wren" }),
    v("human-of-tern-hollow", "nothing served (no registry book, and no recorded shoulder)", 5),
    v("human-of-tern-hollow", "empty and blank strings", 6, { speaker: "", pronouns: "   ", beside: "" }),
    v("human-of-tern-hollow", "not strings", 7, { speaker: 7, pronouns: ["they"], beside: { handle: "moss-tern" } }),
    v("human-of-tern-hollow", "padded", 8, { speaker: "  Rowan, of Tern Hollow ", beside: " moss-tern " }),
    // the registry unread but the say's shoulder recorded: lineSpeaker spreads besideOf whatever the book, so `beside` alone is served
    v("human-of-tern-hollow", "a recorded shoulder, the registry unread", 9, { beside: "moss-tern" }),
  ];
  for (const l of lines) assert.deepEqual(humanPresentation(l), presentationOf(l), `"${l.said}": the reader's rule exactly`);
  assert.deepEqual(humanPresentation(lines[0]), { speaker: "Rowan, of Tern Hollow", pronouns: "they/them", beside: "moss-tern" });
  assert.deepEqual(humanPresentation(lines[4]), {}, "with nothing served the line keeps its canonical handle (the producer says so)");
  assert.deepEqual(humanPresentation(lines[8]), { beside: "moss-tern" }, "the shoulder alone is kept: no name is made up, and the recorded shoulder is not dropped");
});

test("a resident's line gains nothing, even one carrying stray fields: no name, no pronouns, no shoulder", () => {
  const stray = v("pica", "a resident's line", 1, { speaker: "Pica, of Elsewhere", pronouns: "she/her", beside: "moss-tern" });
  assert.deepEqual(humanPresentation(stray), {});
  // the reader trusts the producer (which serves these on a human's line only); the site's control is the stricter one, never the looser
  assert.deepEqual(presentationOf(stray), { speaker: "Pica, of Elsewhere", pronouns: "she/her", beside: "moss-tern" });
  assert.deepEqual(humanPresentation(null), {});
  assert.deepEqual(humanPresentation({ handle: "human-of-" , speaker: "x" }), {}, "a bare prefix is no household");
});

test("the feed's entries: a human's line keeps its served name, pronouns and RECORDED shoulder; nothing is derived; a resident's row is as it was", () => {
  const body = { fade_minutes: 5, live: [
    // a top-level `standing_with` is a listener's (the reader borrows its feet): it is never a line's shoulder
    { id: "t1-the-swallets", standing_with: "ink-wren", voices: [
      v("pica", "Has anyone seen the ferry?", 4, { id: 71001 }),
      v("human-of-tern-hollow", "It came in an hour ago.", 3, { id: 71002, ...ROWAN, beside: "moss-tern" }),
      v("human-of-tern-hollow", "Before the shoulder was kept.", 2, { id: 71003, ...ROWAN }),
      v("human-of-tern-hollow", "Said while the registry was unread.", 1, { id: 71004, stood_with: "moss-tern" }),
      v("human-of-tern-hollow", "Registry unread, shoulder recorded.", 0.5, { id: 71005, beside: "moss-tern" }),
    ] },
  ] };
  const voices = recentVoices(body, { now: NOW });
  const entries = mergeFeed([], voiceEntries(voices, { now: NOW }));
  const by = (said) => entries.find((e) => e.text === said);
  const resident = by("Has anyone seen the ferry?");
  assert.deepEqual(Object.keys(resident).sort(), ["at", "id", "kind", "room", "say", "seq", "text", "tone", "who"], "a resident's entry has exactly the keys it always had");
  assert.equal(resident.who, "pica");
  const whole = by("It came in an hour ago.");
  assert.equal(whole.who, "human-of-tern-hollow", "the canonical handle is untouched: presentation rides beside it");
  assert.equal(whole.speaker, "Rowan, of Tern Hollow");
  assert.equal(whole.pronouns, "they/them");
  assert.equal(whole.beside, "moss-tern");
  const older = by("Before the shoulder was kept.");
  assert.equal(older.speaker, "Rowan, of Tern Hollow");
  assert.equal("beside" in older, false, "no recorded shoulder: none, and not the room's listener either");
  const unread = by("Said while the registry was unread.");
  assert.equal("speaker" in unread, false, "nothing served: no name is made up");
  assert.equal("beside" in unread, false, "a raw `stood_with` is the producer's to turn into `beside`; the site never reads it");
  const besideOnly = by("Registry unread, shoulder recorded.");
  assert.equal(besideOnly.who, "human-of-tern-hollow");
  assert.equal("speaker" in besideOnly, false, "no name served, none made up");
  assert.equal("pronouns" in besideOnly, false);
  assert.equal(besideOnly.beside, "moss-tern", "the recorded shoulder the office served is kept on its own");
  for (const e of entries) assert.notEqual(e.beside, "ink-wren", "the listener's standing_with is never anyone's shoulder");
});

test("the selected resident reaches the human's envelope as `beside`, beside the seat; a resident's act never carries one", () => {
  assert.deepEqual(dispatchEnvelope({ action: "say", args: { text: "hello" }, acting: HUMAN_ACTOR, handle: "moss-tern", beside: "ink-wren" }),
    { do: "say", args: { text: "hello" }, as: "human", handle: "moss-tern", beside: "ink-wren" }, "the seat stays the seat; the shoulder is the chosen one");
  assert.equal("beside" in dispatchEnvelope({ action: "say", args: { text: "hi" }, acting: "moss-tern", handle: "moss-tern", beside: "ink-wren" }), false);
  // the mount: the shoulder rides only the human's chat-shaped act, the one place the box shows it, and it is the box's own choice
  const send = between(mount, "async function sendAct(action, args, form = null) {", "// THE THROW IS SHOWN WHETHER THE ACT LANDED OR NOT.");
  assert.match(send, /const beside = state\.acting === HUMAN_ACTOR && opensAsChat\(action\) \? besideNow\(\) : null;/);
  assert.match(send, /dispatchEnvelope\(\{ action, args, acting: state\.acting, handle: seat\(\), beside \}\)/);
});

test("the box's choice: the box's own pick, else the World page's Act As choice when it is one of this key's residents, else nobody", () => {
  const box = between(mount, "// ── WHOSE SHOULDER (POS-1517", "function ensurePlace(b) {");
  assert.match(box, /if \(state\.besidePick && mine\.includes\(state\.besidePick\)\) return state\.besidePick;\s*\n\s*return actAsOf\(storedActAs\(\), mine\);/);
  assert.match(box, /getItem\(ACT_AS_KEY\)/, "the Act As choice is READ, under the World page's own key");
  // choosing a shoulder moves nothing else: not the actor, not the seat, not the viewer's Act As, and writes nothing
  const change = between(mount, "// THE SHOULDER IS SWITCHED IN THE BOX (POS-1517).", "// The camera moves without anything of ours firing");
  for (const [src, name] of [[box, "the box"], [change, "the switch"]]) {
    assert.doesNotMatch(src, /setItem|speakActAs|state\.acting =|state\.seat =|o\.dispatch|dispatchEvent/, `${name} writes nothing and acts as nobody`);
  }
  assert.match(box, /<option value="" selected data-pending>choose a resident<\/option>/, "no choice: the named fallback, never a pre-pick");
});

test("opening the box writes no presence: its one ask is the apex's bare read, a GET, through the island's readPlace", () => {
  assert.equal(placeAsk("moss-tern"), "/world/apex?handle=moss-tern&read_shape=v2");
  const read = between(island, "async function readPlace(handle) {", "async function readGrid() {");
  assert.match(read, /fetch\(OFFICE \+ placeAsk\(handle\), \{ headers: authed\(\) \}\)/, "a GET: no method, no body");
  assert.equal((read.match(/fetch\(/g) ?? []).length, 1, "one request, the bare read above");
  assert.doesNotMatch(read, /method|\/world\/say|\/world\/hear|"\/hear/, "no POST, no say, no listen door");
  assert.match(island, /readResident, readPlace, \.\.\.\(ear \?/, "the mount is handed it");
  const ask = between(mount, "function ensurePlace(b) {", "Who the bar is serving when nobody has chosen yet.");
  assert.match(ask, /o\.readPlace\(b\)/);
  assert.doesNotMatch(ask, /o\.dispatch|fetch\(/, "the box asks nothing else");
  assert.match(ask, /if \(!b \|\| !o\.readPlace \|\| state\.besideWhere\[b\] !== undefined\) return;/, "once per resident");
});

test("no resident chosen: the line waits, keeps its words, and says why; the office's 'isn't in this room' is reworded only from its own refusal", () => {
  const submit = between(mount, "async function onSubmit(ev) {", "const said = whole[form.getAttribute(\"data-chat\")] ?? \"\";");
  assert.match(submit, /if \(state\.acting === HUMAN_ACTOR && !besideNow\(\)\) \{\s*\n\s*state\.said = \{ ok: false, text: "choose a resident to speak beside — nothing was said\." \};\s*\n\s*paint\(\);/);
  assert.doesNotMatch(between(submit, "if (state.acting === HUMAN_ACTOR && !besideNow()) {", "return;"), /state\.open = null|formValues = null/, "the line stays open with its draft");
  // the refusal: the office's own words (speak-beside.mjs § notInRoom), and only on a human say that carried a shoulder
  assert.equal(notInRoom({ defect: "say 71001 is not in a conversation you can hear from where you stand" }), true);
  assert.equal(notInRoom({ defect: "say 71001 is in a conversation that has closed" }), false, "a closed room is another refusal (say-refusals.mjs)");
  assert.equal(notInRoom({ defect: "\"ink-wren\" is not a resident of your household" }), false);
  assert.equal(notHereWords("moss-tern"), "moss-tern isn't in this room.");
  assert.match(mount, /if \(beside && notInRoom\(res\.body\)\) state\.said = \{ ok: false, text: `\$\{notHereWords\(residentLabel\(beside\)\)\} Nothing was said\.`, hint: b\.defect, terms: b\.terms \};/);
});

test("the feed draws who said a line as the reader does: the served name, pronouns only on the name's hover and tap, the shoulder only when recorded", () => {
  const who = between(mount, "function feedWhoHtml(e) {", "function feedLineHtml(e) {");
  assert.match(who, /const name = e\.speaker \?\? e\.who;/, "the served name, else the canonical handle as before");
  assert.match(who, /if \(e\.pronouns\) \{/);
  assert.match(who, /title="\$\{esc\(e\.pronouns\)\}" aria-expanded=/, "the hover");
  assert.match(who, /\(open \? `<span class="pmc-pronouns">\(\$\{esc\(e\.pronouns\)\}\)<\/span>` : ""\)/, "the tap, said beside the name, not in it");
  assert.match(who, /if \(e\.beside\) \{\s*\n\s*html \+= `<span class="pmc-beside" data-beside="\$\{esc\(e\.beside\)\}">· beside \$\{smallFace\(e\.beside\)\}/);
  assert.match(who, /html = `<span class="who">\$\{esc\(name\)\}<\/span>`;/, "no pronouns: the plain name span the feed always drew");
  assert.match(mount, /\+ \(e\.who \? feedWhoHtml\(e\) : ""\)/);
  // the ordinary redraw keeps a focused name's focus on the same entry's new button (run whole in the browser file)
  const draw = between(mount, "function drawFeed() {", "/** New entries in, feed redrawn.");
  assert.match(draw, /const kept = list\.contains\(doc\.activeElement\) \? doc\.activeElement\?\.getAttribute\?\.\("data-feed-pronouns"\) \?\? null : null;\s*\n\s*list\.innerHTML = html;\s*\n\s*if \(kept !== null\) feedPronouns\(list, kept\)\?\.focus\(\{ preventScroll: true \}\);/);
});
