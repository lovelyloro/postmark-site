// conversations-usable.test.mjs — POS-1726, "A Usable Conversations Page", in its ship shape: a room's full-page tab is this page scoped to one room, nothing of
// the prototype is left in the page or a build, and the dev fixtures can show a refusal and a room the capture did not keep.
//
//   node --test test/conversations-usable.test.mjs
//
// WHAT THIS HOLDS (the browser halves are in conversations-speak-beside.test.mjs and conversations-circles.test.mjs):
//   1. THE FULL-PAGE MODE is set in <head>, before anything is drawn, only for `full=1` with a room or a circle (the decision is run here).
//   2. NOTHING OF THE PROTOTYPE IS LEFT: no switches bar, no switch, no hand-over between tabs, no feed, no tab that stops polling (text pins, labelled),
//      and a built-page arm that reads dist-town when a build newer than the page is present (it skips, saying why, when none is).
//   3. THE ROOM'S TAB IS THE PAGE ITSELF, scoped: one filter at the lists' painting door, one check after each answered poll (text pins).
//   4. THE DEV FIXTURES refuse a reply outside the voice's room in the office's own words, and answer a live room the capture did not keep (invented, marked).

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as FX from "../town/scripts/conversations-fixtures.mjs";
import { notInRoom } from "../src/lib/speak-beside.mjs";

const { createAnswerer } = FX;
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PAGE_FILE = join(ROOT, "town/pages/conversations/index.astro");
const PAGE = readFileSync(PAGE_FILE, "utf8").replace(/\r\n/g, "\n");

// ── 1. the full-page mode ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

test("the full-page mode is set in <head> only for full=1 with a room or a circle (the head script's own line, run against each address)", () => {
  const head = /<script is:inline slot="head" data-full-mode>([\s\S]*?)<\/script>/.exec(PAGE);
  assert.ok(head, "a script slotted into <head>, so nothing flashes before it runs");
  const decide = (search, hash) => { const cls = new Set(); const location = { search, hash }; const document = { documentElement: { classList: { add: (c) => cls.add(c) } } };
    new Function("location", "document", "URLSearchParams", head[1])(location, document, URLSearchParams); return cls.has("c-full"); };
  assert.equal(decide("?room=t1-x&full=1", ""), true);
  assert.equal(decide("?room=t1-x&full=1", "#circle-42"), true);
  assert.equal(decide("?full=1", "#circle-42"), true);
  assert.equal(decide("?room=t1-x", ""), false, "the ordinary one-room view");
  assert.equal(decide("?full=1", ""), false, "full with nothing to show is the ordinary page");
  assert.equal(decide("", "#circle-42"), false, "the ordinary one-circle view");
  for (const chrome of [".pm-townhead", ".pm-chiprow", ".pm-doorfoot"]) assert.ok(PAGE.includes(`html.c-full ${chrome}`), `the page's own style hides ${chrome}`);
});

// ── 2. nothing of the prototype is left ──────────────────────────────────────────────────────────────────────────────────────────────────────────

test("TEXT PIN: no switches bar, no switch, no hand-over, no feed, no tab that stops polling (Darko: the tab is the main page \"just scoped to the room\")", () => {
  const code = PAGE.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");             // comments stripped: what runs
  assert.ok(code.length > 100000 && code.length < PAGE.length, "control: the strip took comments and left code");
  for (const gone of ["data-proto", "pm.proto.", "prototypeSwitchesOn", "protoOn", "pm.conv.handoff", "HANDED", "BroadcastChannel", "QUIET", "readingOnly", "ASK_RESIDENT_PLACE", "askVoicePlace", "pinsOpenInFull", "data-full-room", "data-view-full", "FOLLOW"]) {
    assert.equal(code.includes(gone), false, `${gone} is gone from the page's code`);
  }
  assert.equal("prototypeSwitchesOn" in FX, false, "and the dev fixtures export no switch");
  assert.match(code, /function tick\(\) \{ return poller\.tick\(\); \}/, "the tab polls as the page does");
});

test("BUILT PAGE: a dist-town build newer than the page carries none of the prototype (skips, saying why, when there is none)", (t) => {
  const built = join(ROOT, "dist-town/conversations/index.html");
  if (!existsSync(built)) { t.skip("no dist-town/conversations/index.html here: build the town (astro build) to run this arm"); return; }
  if (statSync(built).mtimeMs < statSync(PAGE_FILE).mtimeMs) { t.skip("dist-town is older than the page: rebuild to run this arm"); return; }
  const html = readFileSync(built, "utf8");
  assert.ok(/data-say-form/.test(html) && /data-pinned/.test(html) && /How conversations work/.test(html), "control: this is the Conversations page, at this pass");
  assert.doesNotMatch(html, /data-proto|Prototype switches|pm\.proto\.|pm\.conv\.handoff/, "nothing of the prototype's bar, its switches or the old hand-over");
  const mods = [...html.matchAll(/<script type="module" src="(\/_astro\/[^"]+\.js)"/g)].map((m) => join(ROOT, "dist-town", m[1]));
  const mine = mods.filter((f) => existsSync(f) && /data-say-form|data-say-who/.test(readFileSync(f, "utf8")));
  assert.equal(mine.length, 1, "control: the page's own module script is found in the build");
  assert.doesNotMatch(readFileSync(mine[0], "utf8"), /data-proto|readingOnly/, "the built module carries no switch");
});

// ── 3. the room's tab is the page itself, scoped ─────────────────────────────────────────────────────────────────────────────────────────────────

test("TEXT PIN: 'Open room' and a line's 'Open' open the room's tab (the circle's on that room); the tab filters at the lists' one painting door and checks each answer", () => {
  assert.match(PAGE, /var ROOM_PAGE_WORDS = "Open room";/, "the label, in one place");
  assert.match(PAGE, /function roomPageHref\(t\) \{ return "\/conversations\/\?room=" \+ encodeURIComponent\(String\(t\.id\)\) \+ "&full=1"; \}/);
  assert.match(PAGE, /function newTab\(a\) \{ a\.target = "_blank"; a\.rel = "noopener"; return a; \}/);
  assert.match(PAGE, /if \(rid\) a\.setAttribute\("href", "\/conversations\/\?room=" \+ encodeURIComponent\(rid\) \+ "&full=1#circle-" \+ cid\);/, "a line's Open names its room");
  // (review F5 on site 677, b030baf9e: a link that opens a new tab says so in its name; inside the tab a line's Open opens in place and its name does not)
  assert.match(PAGE, /if \(inFull\) \{ a\.removeAttribute\("target"\); a\.removeAttribute\("rel"\); a\.setAttribute\("href", location\.pathname \+ location\.search \+ "#circle-" \+ cid\); if \(typeof sayNewTab === "function"\) sayNewTab\(a, false\); return; \}/, "inside the tab, the same tab");
  assert.match(PAGE, /if \(typeof newTab === "function"\) newTab\(a\);\s*if \(typeof sayNewTab === "function"\) sayNewTab\(a, true\);/, "on the main page, a new tab, and its name says so");
  assert.match(PAGE, /a\.setAttribute\("aria-label", ROOM_PAGE_WORDS \+ NEW_TAB_WORDS\);/, "Open room's name says it opens a new tab");
  assert.match(PAGE, /function paintBox\(box, threads, emptyWords, followsNew\) \{\n(\s*\/\/[^\n]*\n)*\s*if \(typeof FULL !== "undefined" && FULL && threads !== null && \(box === liveBox \|\| box === closedBox\)\) threads = fullFilter\(threads\);/, "one filter, at the door every list paint comes through");
  assert.match(PAGE, /if \(typeof fullCheck === "function"\) fullCheck\(\);/, "and the check after each answered poll");
  assert.match(PAGE, /var heldId = document\.documentElement\.classList\.contains\("c-full"\) \? null :/, "a room's tab holds no pin");
  assert.match(PAGE, /html\.c-full \.convo \.c-thread \.c-hold, html\.c-full \.convo \.c-thread \.c-room-page, html\.c-full \.convo \.c-thread \.c-perma \{ display: none; \}/, "Pin, Open room and the card's own link stand aside in the tab");
});

// ── 4. the dev fixtures ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

test("INVENTED FIXTURE ANSWERS: a live room the capture did not keep is answered on ?room= from the list's own lines, its circles on ?circle=; anything else is still refused", () => {
  const a = createAnswerer({ root: ROOT, scenario: "mixed" });
  const manifest = JSON.parse(readFileSync(join(ROOT, "dev-fixtures/conversations/manifest.json"), "utf8"));
  const live = a.answer("GET", "/api/world/conversations?closed=40").json.live;
  const made = live.find((t) => !manifest.rooms.includes(t.id) && (t.voices || []).length > 1);
  assert.ok(made, "control: the list holds a live room the capture did not keep");
  const r = a.answer("GET", `/api/world/conversations?room=${encodeURIComponent(made.id)}`);
  assert.equal(r.status, 200);
  assert.equal(r.json.find.room.id, made.id, "answered under the room's own header");
  assert.match(r.json.fixture_note, /not captured from the office/, "and says it was made here");
  const circles = new Set(made.voices.map((v) => v.circle));
  assert.deepEqual(r.json.find.circles.elsewhere.map((s) => s.circle).sort(), [...circles].sort(), "one stub per circle the room's lines hold");
  const one = r.json.find.circles.elsewhere[0];
  const c = a.answer("GET", `/api/world/conversations?circle=${one.circle}`);
  assert.equal(c.status, 200);
  assert.equal(c.json.find.circle_read.lines.length, one.says, "the circle's own lines, as many as its stub said");
  assert.ok(c.json.find.circle_read.lines.every((l) => typeof l.depth === "number"), "each with its depth");
  assert.equal(a.answer("GET", "/api/world/conversations?room=t1-not-captured").status, 404, "a room the list does not hold is still refused");
  assert.equal(a.answer("GET", "/api/world/conversations?circle=1").status, 404, "and so is a circle it does not hold");
});

// ── 3. the fixtures can show a refused reply ─────────────────────────────────────────────────────────────────────────────────────────────────────

test("INVENTED FIXTURE RULE: a reply to a line outside the voice's room is refused in the office's words and nothing lands; a reply inside the room lands", () => {
  const a = createAnswerer({ root: ROOT, scenario: "mixed" });
  const list = () => a.answer("GET", "/api/world/conversations?closed=40").json.live;
  const live = list();
  // kai speaks in no captured room, so the answerer stands kai in the first live room (its stated fallback)
  const home = live.find((t) => (t.participants || []).includes("kai")) || live[0];
  const away = live.find((t) => t.id !== home.id && (t.voices || []).some((v) => v.id != null));
  const inside = home.voices.find((v) => v.id != null).id;
  const outside = away.voices.find((v) => v.id != null).id;
  const auth = { authorization: "Bearer fixture-one" };
  const before = { home: home.voice_count, away: away.voice_count };

  const no = a.answer("POST", "/api/world/say", auth, JSON.stringify({ handle: "kai", text: "a reply from the wrong room", reply_to: outside }));
  assert.equal(no.status, 422);
  assert.equal(no.json.spoke === true, false);
  assert.equal(no.json.defect, `say ${outside} is not in the room you are speaking into`, "the office's own words (postmark-office src/circles.mjs § resolveReplyTo)");
  assert.equal(notInRoom(no.json), true, "the page reads it as the not-in-room refusal (speak-beside.mjs § notInRoom)");
  const after = list();
  assert.equal(after.find((t) => t.id === home.id).voice_count, before.home, "nothing landed in the voice's room");
  assert.equal(after.find((t) => t.id === away.id).voice_count, before.away, "nor in the room it answered");

  const yes = a.answer("POST", "/api/world/say", auth, JSON.stringify({ handle: "kai", text: "a reply in the room", reply_to: inside }));
  assert.equal(yes.status, 200, "control: a reply inside the room lands");
  assert.equal(yes.json.spoke, true);
  const landed = list().find((t) => t.id === home.id);
  assert.equal(landed.voice_count, before.home + 1);
  assert.equal(landed.voices.at(-1).reply_to, inside);
});
