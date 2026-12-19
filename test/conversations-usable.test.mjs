// conversations-usable.test.mjs — POS-1726, "A Usable Conversations Page": the prototype's switches stay off a build, and the fixtures can show a refusal.
//
//   node --test test/conversations-usable.test.mjs
//
// WHAT THIS HOLDS (the browser halves, the four sign-in states and a refused say keeping its draft, are in conversations-speak-beside.test.mjs):
//   1. THE PROTOTYPE SWITCHES ARE NEVER IN A BUILD. The page draws its "Prototype switches" bar only when `prototypeSwitchesOn({ dev: import.meta.env.DEV })`
//      says so, and `import.meta.env.DEV` is false in every `astro build`. The decision is run here; where the page uses it is a text pin (labelled), with
//      a built-page arm that reads dist-town when a build newer than the page is present (it skips, saying why, when none is).
//   2. FORK B'S OTHER POSITION IS THE ONE NEW ASK, and only behind the dev-only switch: the module asks the apex for a resident voice's place only through
//      `askVoicePlace`, which returns unless ASK_RESIDENT_PLACE, which is false unless `import.meta.env` says DEV (a text pin: the browser run in the
//      lane's report counts the requests).
//   3. THE FIXTURES REFUSE A REPLY OUTSIDE THE VOICE'S ROOM in the office's own words (invented here, an imitation of postmark-office's rule), so the page's
//      refused reply can be seen running; a reply inside the room still lands.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FIXTURES_ENV, createAnswerer, prototypeSwitchesOn } from "../town/scripts/conversations-fixtures.mjs";
import { notInRoom } from "../src/lib/speak-beside.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PAGE_FILE = join(ROOT, "town/pages/conversations/index.astro");
const PAGE = readFileSync(PAGE_FILE, "utf8").replace(/\r\n/g, "\n");

// ── 1. the switches are never in a build ─────────────────────────────────────────────────────────────────────────────────────────────────────────

test("the switches' decision: on only for the dev server with a scenario asked; a build (dev false) is off whatever the environment says", () => {
  const env = { [FIXTURES_ENV]: "mixed" };
  assert.equal(prototypeSwitchesOn({ dev: false, env }), false, "astro build: import.meta.env.DEV is false");
  assert.equal(prototypeSwitchesOn({ dev: undefined, env }), false, "an unknown caller is not the dev server");
  assert.equal(prototypeSwitchesOn({ dev: "true", env }), false, "only the boolean true");
  assert.equal(prototypeSwitchesOn({ dev: true, env: {} }), false, "the dev server without saved conversations: no bar");
  assert.equal(prototypeSwitchesOn({ dev: true, env: { [FIXTURES_ENV]: "../etc" } }), false, "a name that is no scenario: no bar (and no throw)");
  assert.equal(prototypeSwitchesOn({ dev: true, env }), true, "control: the dev server with saved conversations draws it");
});

test("TEXT PIN (the weakest instrument): the page draws the bar only from that decision, and every prototype hook in the page is inside it or behind DEV", () => {
  assert.match(PAGE, /\nconst protoOn = prototypeSwitchesOn\(\{ dev: import\.meta\.env\.DEV \}\);\n---\n/, "the frontmatter's one decision, from the build's own DEV");
  const open = PAGE.indexOf("  {protoOn && (\n");
  const close = PAGE.indexOf("\n  )}\n", open);
  assert.ok(open > -1 && close > open, "the bar is one conditional block");
  const block = PAGE.slice(open, close);
  assert.ok(block.length > 500 && /data-proto-bar/.test(block) && /<script is:inline data-proto>/.test(block), "control: the block holds the bar and its script");
  // every place the page names the bar's markup or its script is inside the block
  for (const hook of ["data-proto-bar", "data-proto-key", "data-proto-attr", "<script is:inline data-proto>", "<style is:inline data-proto>"]) {
    const at = [...PAGE.matchAll(new RegExp(hook.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))].map((m) => m.index);
    assert.ok(at.length >= 1, hook);
    assert.ok(at.every((i) => i > open && i < close), `${hook} appears only inside the {protoOn && (…)} block`);
  }
  // the bar sits outside <main> and after it, before the page's own scripts, so the page's markup (everything before its first script) and the browser
  // harnesses (which serve the page's <main> and its scripts) never carry it; its own script shows it above <main>
  assert.ok(open > PAGE.indexOf("\n  </main>\n"), "the bar is written after </main>");
  assert.ok(close < PAGE.indexOf("<script is:inline define:vars"), "and before the page's first script");
  assert.match(block, /main\.parentNode\.insertBefore\(bar, main\)/, "and is shown above <main> by its own script");
  // the page's scripts read the switches as attributes on <html>, which only the bar's script sets; with none, each fork is at its default
  assert.match(PAGE, /var pinsOpenInFull = document\.documentElement\.getAttribute\("data-proto-pins"\) === "open";/, "Fork A: folded unless the switch says open");
  assert.match(PAGE, /const ASK_RESIDENT_PLACE = !!import\.meta\.env\?\.DEV && document\.documentElement\.getAttribute\("data-proto-place"\) === "ask";/, "Fork B: no ask unless DEV and the switch");
});

test("TEXT PIN: Fork B's ask is made in one place, which returns unless the switch is on; the apex is asked nowhere else but the shoulder's read the box always made", () => {
  const mod = PAGE.slice(PAGE.indexOf("\n  <script>\n"), PAGE.indexOf("\n  </script>\n", PAGE.indexOf("\n  <script>\n")));
  assert.ok(mod.length > 10000, "control: the module script was found");
  const asks = [...mod.matchAll(/fetch\(OFFICE_BASE \+ placeAsk\(asked\)/g)].length;
  assert.equal(asks, 2, "two apex reads in the module: the shoulder's (refreshShoulder, since UI-9) and Fork B's (askVoicePlace)");
  assert.match(mod, /async function askVoicePlace\(\) \{\n\s*if \(!ASK_RESIDENT_PLACE \|\| /, "askVoicePlace returns first unless the switch is on");
});

test("BUILT PAGE: a dist-town build newer than the page carries no prototype switch (skips, saying why, when there is none)", (t) => {
  const built = join(ROOT, "dist-town/conversations/index.html");
  if (!existsSync(built)) { t.skip("no dist-town/conversations/index.html here: build the town (astro build) to run this arm"); return; }
  if (statSync(built).mtimeMs < statSync(PAGE_FILE).mtimeMs) { t.skip("dist-town is older than the page: rebuild to run this arm"); return; }
  const html = readFileSync(built, "utf8");
  assert.ok(/data-say-form/.test(html) && /data-pinned/.test(html) && /How conversations work/.test(html), "control: this is the Conversations page, at this pass");
  assert.doesNotMatch(html, /data-proto-bar|data-proto-key|data-proto-attr|Prototype switches|pm\.proto\./, "nothing of the prototype's bar, its script or its keys");
  // the poller still reads Fork A's attribute (nothing in a build sets it, so notices fold); Fork B's ask is compiled out with import.meta.env.DEV
  const mods = [...html.matchAll(/<script type="module" src="(\/_astro\/[^"]+\.js)"/g)].map((m) => join(ROOT, "dist-town", m[1]));
  const mine = mods.filter((f) => existsSync(f) && /data-say-form|data-say-who/.test(readFileSync(f, "utf8")));
  assert.equal(mine.length, 1, "control: the page's own module script is found in the build");
  assert.doesNotMatch(readFileSync(mine[0], "utf8"), /data-proto-place/, "the built module carries no Fork B switch: its DEV-only branch is gone");
});

// ── 2b. a card's "Open room" (POS-1726, Darko on the prototype: "next to pin, we should have the ability to open a page dedicated to that conversation") ──

test("TEXT PIN: a card with an id carries one 'Open room' link to the page's own ?room= view in its full-page mode, in a new tab; a line's Open goes to its circle's", () => {
  // Darko, 2026-12-19: "both Open Room and Open should A) open in a new tab, and B) that tab should be solely dedicated to showing that conversation"
  assert.match(PAGE, /var ROOM_PAGE_WORDS = "Open room";/, "the label, in one place (it is still being settled)");
  assert.match(PAGE, /function roomPageHref\(t\) \{ return "\/conversations\/\?room=" \+ encodeURIComponent\(String\(t\.id\)\) \+ "&full=1"; \}/, "the existing one-room view, the id encoded, full-page");
  assert.match(PAGE, /function circlePageHref\(id\) \{ return "\/conversations\/\?full=1#circle-" \+ encodeURIComponent\(String\(id\)\); \}/, "a circle's own view, full-page");
  assert.match(PAGE, /function newTab\(a\) \{ a\.target = "_blank"; a\.rel = "noopener"; return a; \}/, "a new tab, with no hold on this one");
  assert.match(PAGE, /if \(t\.id\) head\.appendChild\(roomPageLink\(t\)\);\n\s*head\.appendChild\(pinButton\(card\)\);/, "only where the room has an id, and just before Pin");
  assert.match(PAGE, /var a = el\("a", "c-room-page", ROOM_PAGE_WORDS\);[\s\S]{0,300}return newTab\(a\);/, "an anchor, opening a new tab");
  // and each line's Open, after every drawing (inside a full-page room's tab it opens that circle in the same tab instead: the browser test holds both)
  assert.match(PAGE, /Array\.prototype\.forEach\.call\(list\.querySelectorAll\("a\[data-circle-open\]"\), function \(a\) \{\n\s*if \(!inFull\) \{ if \(typeof newTab === "function"\) newTab\(a\); return; \}/, "and each line's Open, after every drawing");
  assert.match(PAGE, /var page = card\.querySelector\("\[data-room-page\]"\);\n\s*if \(page && t\.id && page\.getAttribute\("href"\) !== roomPageHref\(t\)\) page\.setAttribute\("href", roomPageHref\(t\)\);/, "a kept card's link is set in place");
});

test("TEXT PIN: the full-page mode is set in <head> only for full=1 with a room or a circle, and hides the town's chrome from this page's own styles", () => {
  const head = /<script is:inline slot="head" data-full-mode>([\s\S]*?)<\/script>/.exec(PAGE);
  assert.ok(head, "a script slotted into <head>, so nothing flashes before it runs");
  assert.match(head[1], /if \(q\.get\("full"\) === "1" && \(q\.get\("room"\) \|\| \/\^#circle-\\d\{1,18\}\$\/\.test\(location\.hash\)\)\) document\.documentElement\.classList\.add\("c-full"\);/);
  // run that line against each address: it is the decision
  const decide = (search, hash) => { const cls = new Set(); const location = { search, hash }; const document = { documentElement: { classList: { add: (c) => cls.add(c) } } };
    new Function("location", "document", "URLSearchParams", head[1])(location, document, URLSearchParams); return cls.has("c-full"); };
  assert.equal(decide("?room=t1-x&full=1", ""), true);
  assert.equal(decide("?full=1", "#circle-42"), true);
  assert.equal(decide("?room=t1-x", ""), false, "the ordinary one-room view");
  assert.equal(decide("?full=1", ""), false, "full with nothing to show is the ordinary page");
  assert.equal(decide("", "#circle-42"), false, "the ordinary one-circle view");
  for (const chrome of [".pm-townhead", ".pm-chiprow", ".pm-doorfoot"]) assert.ok(PAGE.includes(`html.c-full ${chrome}`), `the page's own style hides ${chrome}`);
  // FORK C: Reply only where the box is; FORK D: follow only by the switch
  assert.match(PAGE, /const readingOnly = \(\) => document\.documentElement\.classList\.contains\("c-full"\) && document\.documentElement\.getAttribute\("data-proto-box"\) !== "here";/);
  assert.equal((PAGE.match(/tokenIsFresh\(__getTok\(\)\) && !readingOnly\(\)/g) || []).length, 2, "both places Reply is decided");
  assert.match(PAGE, /var FOLLOW = FULL && document\.documentElement\.getAttribute\("data-proto-follow"\) === "follow";/);
});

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
