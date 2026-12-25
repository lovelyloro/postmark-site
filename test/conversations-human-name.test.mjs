// postmark#5058: on /conversations/, a household's human was always said by
// the handle the world mints ("the human of hartfield"), even when they had
// chosen a town name. The page now bakes the registry's public chosen names and
// says the human by theirs, with their house: "Laurie, of Hartfield".
//
// humanOf() lives in the page's inline poller, so this suite reads it out of
// the page, as conversations-face does. Each test carries the sentence it falsifies.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { publicHumanProfile } from "../src/lib/human-profile.mjs";
import { createRoomDrawing } from "../src/lib/room-drawing.mjs";

const page = readFileSync(new URL("../town/pages/conversations/index.astro", import.meta.url), "utf8");
const start = page.indexOf("var HUMAN_NAMES");
const end = page.indexOf("function personLink", start);
assert.ok(start > -1 && end > start, "the naming code is where this suite expects it");
const body = page.slice(start, end);

function load(names) {
  const window = { __pmHumanNames: names };
  return new Function("window", `${body}\nreturn { humanOf, chosenName, noteCaptions, noteCaptionsIn, roomCaption, captionOf };`)(window);
}

// the same map the frontmatter builds, from houses the way houses.mjs folds them
function bake(houses) {
  const out = {};
  for (const h of houses) {
    const town = h.humanProfile?.town_name;
    if (h.slug && town) out["human-of-" + h.slug] = { name: town, house: h.name || h.slug };
  }
  return out;
}
const HOUSES = [
  { slug: "hartfield", name: "Hartfield", humanProfile: publicHumanProfile({ town_name: "Laurie", login: "PRIVATE", human: "PRIVATE" }) },
  { slug: "the-maddox-house", name: "The Maddox House", humanProfile: publicHumanProfile({ town_name: "Crimson Lace Hale-Maddox" }) },
  { slug: "fox-hearth", name: "Fox Hearth", humanProfile: null },
];

test("a human with a chosen town name is said by it, with their house", () => {
  const { humanOf } = load(bake(HOUSES));
  assert.equal(humanOf("human-of-hartfield"), "Laurie, of Hartfield");
  assert.equal(humanOf("human-of-the-maddox-house"), "Crimson Lace Hale-Maddox, of The Maddox House");
});

test("no chosen name keeps today's words, and a resident is not a human", () => {
  const { humanOf } = load(bake(HOUSES));
  assert.equal(humanOf("human-of-fox-hearth"), "the human of fox-hearth");
  assert.equal(humanOf("human-of-nowhere"), "the human of nowhere");
  assert.equal(humanOf("leo-hart"), null);
  assert.equal(load(undefined).humanOf("human-of-hartfield"), "the human of hartfield");
});

test("only the public chosen fields are baked, never the registry row's private ones", () => {
  const baked = bake(HOUSES);
  assert.deepEqual(Object.keys(baked).sort(), ["human-of-hartfield", "human-of-the-maddox-house"]);
  assert.ok(!JSON.stringify(baked).includes("PRIVATE"));
});

test("hostile text is cleaned and capped, and a prototype key is not a name", () => {
  const { humanOf } = load({
    "human-of-evil": { name: "Bad‮name\n" + "x".repeat(200), house: "Evil" },
    "human-of-empty": { name: " \u0007 ", house: "Empty" },
  });
  const evil = humanOf("human-of-evil");
  assert.ok(!/[‮\n]/.test(evil), evil);
  assert.ok([...evil.split(", of ")[0]].length <= 72, evil);
  assert.equal(humanOf("human-of-empty"), "the human of empty");
  assert.equal(humanOf("human-of-__proto__"), "the human of __proto__");
  assert.equal(humanOf("human-of-constructor"), "the human of constructor");
});

test("the human's face takes its letter from the chosen name", () => {
  assert.match(page, /function humanMonogram\(handle, caption\) \{\s*return humanInitialOf\(chosenName\(handle\) \|\| cleanName\(caption, 120\) \|\| \(Object\.prototype\.hasOwnProperty\.call\(CAPTIONS, handle\) \? CAPTIONS\[handle\] : ""\) \|\| handle\.replace\(\/\^human-of-\/, ""\)\);/);
  assert.match(page, /var chip = el\("span", "c-face is-human", humanMonogram\(handle\)\);/);
});

// POS-1562 (Castle Solange, week 50: "[Emily], of Mirror Shard House" takes its letter from the bracket, so her face shows "[" rather than E).
// Jetto, 12 December: "The human initial skips opening punctuation and takes the first letter or number, and the written name stays exactly as
// chosen." The page's own helpers are lifted and RUN: the naming code above, then the face's (monogramOf … humanInitialOf).
const faceStart = page.indexOf("function monogramOf");
const faceEnd = page.indexOf("function faceNode", faceStart);
assert.ok(faceStart > -1 && faceEnd > faceStart, "the face's letter code is where this suite expects it");
const faceBody = page.slice(faceStart, faceEnd);
function loadFaces(names) {
  const window = { __pmHumanNames: names };
  return new Function("window", `${body}\n${faceBody}\nreturn { humanOf, humanMonogram, monogramOf };`)(window);
}
const NAMED = (town) => [{ slug: "mirror-shard-house", name: "Mirror Shard House", humanProfile: publicHumanProfile({ town_name: town }) }];

test("POS-1562 · a chosen name that opens with punctuation gives its first letter to the human's face; the name is said exactly as chosen", () => {
  const f = loadFaces(bake(NAMED("[Ember]")));
  assert.equal(f.humanMonogram("human-of-mirror-shard-house"), "E", "the bracket is skipped");
  assert.equal(f.humanOf("human-of-mirror-shard-house"), "[Ember], of Mirror Shard House", "and the written name keeps its bracket");
  for (const [town, letter] of [["(Ash)", "A"], ["“Quill”", "Q"], ["…wren", "W"], ["— Moth", "M"], ["¿Sol?", "S"]]) {
    assert.equal(loadFaces(bake(NAMED(town))).humanMonogram("human-of-mirror-shard-house"), letter, `${town} → ${letter}`);
  }
});

test("POS-1562 · an ordinary name, a number-led name, a name with no letter, and no name at all keep their faces", () => {
  assert.equal(loadFaces(bake(NAMED("ember"))).humanMonogram("human-of-mirror-shard-house"), "E", "an ordinary name: its first letter, upper-cased");
  assert.equal(loadFaces(bake(NAMED("[7] Lanterns"))).humanMonogram("human-of-mirror-shard-house"), "7", "the first letter OR NUMBER");
  assert.equal(loadFaces(bake(NAMED("Élodie"))).humanMonogram("human-of-mirror-shard-house"), "É", "a letter outside ASCII is a letter");
  assert.equal(loadFaces(bake(NAMED("🌙"))).humanMonogram("human-of-mirror-shard-house"), "🌙", "no letter or number at all: the first grapheme, as before");
  const none = loadFaces(bake([{ slug: "fox-hearth", name: "Fox Hearth", humanProfile: null }]));
  assert.equal(none.humanMonogram("human-of-fox-hearth"), "F", "no chosen name: the slug's letter, as before");
  assert.equal(none.humanMonogram("human-of-"), "?", "the missing-name floor");
});

test("POS-1562 · a RESIDENT's initial is untouched: monogramOf still takes the first grapheme", () => {
  const f = loadFaces({});
  assert.equal(f.monogramOf("[Ember]", "x"), "[", "the resident disc's helper is not the human's");
  assert.equal(f.monogramOf("", ""), "?");
});

// Lyra's brief (postmark#5058): a statement says its own public `speaker` caption; the list and the reader say the newest one read.
test("a human's line says the say record's own caption, ahead of the baked name and the fallback", () => {
  const { humanOf, captionOf } = load(bake(HOUSES));
  assert.equal(humanOf("human-of-hartfield", captionOf({ handle: "human-of-hartfield", speaker: "Laurie, of Hartfield" })), "Laurie, of Hartfield");
  // a name chosen after the build: the record knows it, the bake does not
  assert.equal(humanOf("human-of-fox-hearth", captionOf({ handle: "human-of-fox-hearth", speaker: "Wren, of Fox Hearth" })), "Wren, of Fox Hearth");
  // a legacy line with no caption, or a blank or non-string one, falls back as before
  assert.equal(humanOf("human-of-fox-hearth", captionOf({ handle: "human-of-fox-hearth" })), "the human of fox-hearth");
  assert.equal(humanOf("human-of-fox-hearth", captionOf({ handle: "human-of-fox-hearth", speaker: "   " })), "the human of fox-hearth");
  assert.equal(humanOf("human-of-fox-hearth", captionOf({ handle: "human-of-fox-hearth", speaker: { x: 1 } })), "the human of fox-hearth");
  // a caption never turns a resident into a human
  assert.equal(humanOf("leo-hart", "Leo, of Hartfield"), null);
});

test("the speakers list and the circle reader take the newest caption read for a handle; markup stays text and is capped", () => {
  const { humanOf, noteCaptions, roomCaption } = load(bake(HOUSES));
  const t = { voices: [
    { handle: "human-of-fox-hearth", said: "hi" },
    { handle: "human-of-fox-hearth", said: "again", speaker: "Wren, of Fox Hearth" },
    { handle: "leo-hart", said: "hello", speaker: "Leo" },
  ] };
  assert.equal(roomCaption(t, "human-of-fox-hearth"), "Wren, of Fox Hearth");
  assert.equal(roomCaption(t, "human-of-hartfield"), "");
  assert.equal(humanOf("human-of-fox-hearth"), "the human of fox-hearth", "nothing noted yet");
  noteCaptions(t.voices);
  assert.equal(humanOf("human-of-fox-hearth"), "Wren, of Fox Hearth", "a late caption is picked up once read");
  assert.equal(humanOf("leo-hart"), null, "a resident's speaker field is never noted as a human");
  noteCaptions([{ handle: "human-of-x", speaker: "<b>Bold</b>\u202e" + "y".repeat(300) }]);
  const said = humanOf("human-of-x");
  assert.ok(said.startsWith("<b>Bold</b>"), "markup-like text is kept literally (the page writes it with textContent)");
  assert.ok(!/\u202e/.test(said) && Array.from(said).length <= 120);
  noteCaptions([{ handle: "human-of-__proto__", speaker: "P" }, null, { speaker: "no handle" }]);
  assert.equal(humanOf("human-of-hartfield"), "Laurie, of Hartfield");
});

test("the page hands the circle reader a human-only identity, and the late-caption rename does not rebuild the list", () => {
  // (POS-1596: with the host's dress for each made identity's name, handed beside it)
  // (POS-1726: until 2026-12-19 a long room's card mount, ensureReader, was held here too; it is gone, and the one conversation's mount is the reader's one door)
  assert.match(page, /circle: sel\.cid, faceForSpeaker: faceForSpeaker, identityForSpeaker: identityForSpeaker, dressSpeaker: dressSpeaker, noteCaptions: noteCaptionsIn,/);
  // CORE-178 x week 50: the reader takes ONE hook, so the door composes this human hook (asked first, only when given) with the resident mention
  // (resident-identity.test.mjs runs the composition); the human hook itself is handed in by reference
  assert.match(page, /\(typeof identityForSpeaker === "function" \? identityForSpeaker : null,/);
  assert.match(page, /\{ identityForSpeaker: \(handle, opts\) => \{\s*const made = \(human && human\(handle, opts\)\) \|\| /);
  const fn = page.slice(page.indexOf("function identityForSpeaker"), page.indexOf("function threadNode"));
  assert.match(fn, /\/\^human-of-\.\//, "only a house's human gets the hook");
  assert.doesNotMatch(fn, /el\("a"/, "no link inside the reader's controls");
  const fill = page.slice(page.indexOf("function fillPeople"), page.indexOf("function drawPeople"));
  assert.doesNotMatch(fill, /textContent = ""|replaceWith|appendChild/, "a renamed human is renamed in place");
});

// Facet's review of #526 at 3fa7dad: a re-caption with unchanged counts must still redraw, and the reader's own answers must teach names.
// (CORE-177, carried onto week 52: the room drawing, roomSig with it, is the shared src/lib/room-drawing.mjs, and the page hands it its own `humanOf` and
// `captionOf`; so this runs the shared drawing's real roomSig with the page's own naming code, and pins that the page hands both over)
function loadSig(names) {
  const { humanOf, captionOf } = load(names);
  const drawing = createRoomDrawing({ doc: null, el: null, faceNode: null, personLink: null, dateTimeOf: null, humanOf, captionOf, canReply: () => false, facesKey: () => null });
  return { roomSig: drawing.roomSig };
}
test("the page hands the shared drawing its own naming code (the captions that decide a redraw)", () => {
  assert.match(page, /personLink: personLink, humanOf: humanOf,[^\n]*\n[^\n]*\n[^\n]*\n\s*captionOf: captionOf, agoOf: agoOf,/);
});

test("a room whose lines are re-captioned, with the same ids and counts, is a changed room and redraws", () => {
  const { roomSig } = loadSig(bake(HOUSES));
  const room = (speaker) => ({ voice_count: 2, latest: "2026-11-28T20:00:00Z", voices: [
    { id: 65503, handle: "human-of-fox-hearth", said: "hi", ...(speaker ? { speaker } : {}) },
    { id: 65504, handle: "leo-hart", said: "hello" },
  ] });
  assert.notEqual(roomSig(room(null)), roomSig(room("Wren, of Fox Hearth")), "a newly chosen name redraws the lines and their Reply and Open labels");
  assert.notEqual(roomSig(room("Wren, of Fox Hearth")), roomSig(room("Wren Ash, of Fox Hearth")), "a changed name redraws too");
  assert.equal(roomSig(room("Wren, of Fox Hearth")), roomSig(room("Wren, of Fox Hearth")), "the same captions do not");
  const resident = (speaker) => ({ voice_count: 1, latest: "x", voices: [{ id: 1, handle: "leo-hart", said: "a", ...(speaker ? { speaker } : {}) }] });
  assert.equal(roomSig(resident(null)), roomSig(resident("Leo")), "a resident's speaker field is not a human caption");
});

test("a circle or an earlier page the reader is given teaches the page its captions, however the answer nests them", () => {
  const { humanOf, noteCaptionsIn } = load({});
  assert.equal(humanOf("human-of-fox-hearth"), "the human of fox-hearth");
  noteCaptionsIn({ find: { lines: [{ id: 1, handle: "human-of-fox-hearth", said: "hi", speaker: "Wren, of Fox Hearth" }] }, context: [{ handle: "leo-hart", speaker: "Leo" }] });
  assert.equal(humanOf("human-of-fox-hearth"), "Wren, of Fox Hearth", "a name absent from the bake no longer falls back");
  assert.equal(humanOf("leo-hart"), null);
  noteCaptionsIn(null); noteCaptionsIn("text"); noteCaptionsIn([[[[[[[[{ handle: "human-of-deep", speaker: "Too Deep" }]]]]]]]]);
  assert.equal(humanOf("human-of-deep"), "the human of deep", "the walk is bounded");
  // POS-1429: a room link's one ask is handed to the reader (spent once) and walked on the way; every other room read is the office's, walked as before.
  // Re-pinned for postmark#5395: room() now takes the `after` of a full room's later named page (the primed answer is the first page only); both paths
  // are still walked by `noted`, which is what this pin guards (the window is wider: the link's answer and the room's each have their own first-page line).
  assert.match(page, /room: async \(id, after\) => \{[\s\S]{0,420}return noted\(body\);[\s\S]{0,40}return noted\(await office\.room\(id, first \? undefined : after\)\);/, "room reads are walked, the primed one too");
  assert.match(page, /return noted\(body\);/, "circle reads are walked");
});
