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
