// conversations-fixtures.test.mjs — the Conversations page's dev fixtures: they answer what the page asks, and they cannot be on in a build.
//
//   node --test test/conversations-fixtures.test.mjs
//
// WHAT THIS IS. `npm run dev:conversations` runs the dev server with the Conversations page reading dev-fixtures/conversations/ in place of the office
// (town/scripts/conversations-fixtures.mjs). This suite holds the two promises that matter:
//   1. DEV ONLY. The switch answers null unless the caller says it is `astro dev`; the plugin is a serve-only Vite plugin; and the files sit in neither
//      the srcDir nor the publicDir, so nothing a build copies can carry them. (A text pin on the config and a behavioural reader sit side by side.)
//   2. THE FILES ANSWER THE PAGE'S OWN ASKS: the same URLs the page's script builds (version, list, ?room=, ?circle=, ?closed=&before=, /me, apex, say),
//      with each case the fixtures claim to cover actually present in the data the page reads. Nothing here runs a browser; the pictures in the PR do.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FIXTURES_DIR, FIXTURES_ENV, SIGN_INS, conversationsFixturesFor, conversationsFixturesPlugin, createAnswerer, scenariosIn } from "../town/scripts/conversations-fixtures.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BASE = join(ROOT, ...FIXTURES_DIR);
const EVER = encodeURIComponent("9999-12-31T23:59:59.999Z");
const ask = (a, method, url, headers, body) => a.answer(method, url, headers, body);

// ── 1. dev only ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

test("the switch is off unless the caller is `astro dev`, whatever the environment says", () => {
  const warned = [];
  const env = { [FIXTURES_ENV]: "mixed" };
  assert.equal(conversationsFixturesFor({ dev: false, env, warn: (m) => warned.push(m) }), null, "a build with the variable set serves no fixtures");
  assert.equal(conversationsFixturesFor({ dev: undefined, env, warn: () => {} }), null, "an unknown caller is not dev");
  assert.equal(conversationsFixturesFor({ dev: "dev", env, warn: () => {} }), null, "only the boolean true counts as dev");
  assert.match(warned[0], /ignored/, "and it says it ignored the variable");
  assert.equal(conversationsFixturesFor({ dev: true, env, warn: () => {} }), "mixed", "control: the same environment under `astro dev` turns it on");
  assert.equal(conversationsFixturesFor({ dev: true, env: {}, warn: () => {} }), null, "dev with nothing asked keeps the normal proxy");
  assert.throws(() => conversationsFixturesFor({ dev: true, env: { [FIXTURES_ENV]: "../etc" }, warn: () => {} }), /not a scenario name/);
});

test("under this test run the config's own dev test is false, so the real call answers null", () => {
  // the same expression the config uses for DEV
  assert.equal(process.argv.includes("dev"), false);
  assert.equal(conversationsFixturesFor({ dev: process.argv.includes("dev"), env: { [FIXTURES_ENV]: "mixed" }, warn: () => {} }), null);
});

test("the plugin is serve-only and its one hook is configureServer (a build never calls it)", () => {
  const p = conversationsFixturesPlugin({ root: ROOT, scenario: "mixed" });
  assert.equal(p.apply, "serve");
  assert.deepEqual(Object.keys(p).filter((k) => typeof p[k] === "function"), ["configureServer"]);
});

test("TEXT PIN (the weakest instrument): the config builds the plugin only from conversationsFixturesFor({ dev: DEV }), and drops its proxy while it is on", () => {
  const cfg = readFileSync(join(ROOT, "astro.config.town.mjs"), "utf8");
  assert.match(cfg, /const DEV = process\.argv\.includes\('dev'\);/);
  assert.match(cfg, /const CONV_FIXTURES = conversationsFixturesFor\(\{ dev: DEV \}\);/);
  assert.match(cfg, /\.\.\.\(CONV_FIXTURES \? \{ plugins: \[conversationsFixturesPlugin\(/);
  assert.match(cfg, /\.\.\.\(DEV && !CONV_FIXTURES \? \{\s*server:/, "the proxy to postmark.town is dropped while fixtures are on");
  assert.equal((cfg.match(/conversationsFixturesPlugin\(/g) || []).length, 1, "one construction site");
  // and the files are in neither folder a build copies from
  const src = /srcDir: '([^']+)'/.exec(cfg)[1];
  const pub = /publicDir: '([^']+)'/.exec(cfg)[1];
  const dir = FIXTURES_DIR.join("/");
  assert.ok(!dir.startsWith(src + "/") && dir !== src, `${dir} is not under srcDir ${src}`);
  assert.ok(!dir.startsWith(pub + "/") && dir !== pub, `${dir} is not under publicDir ${pub}`);
});

test("the config itself builds no fixture plugin when imported as a build (skips where astro is not installed)", async (t) => {
  let config;
  try { config = (await import(new URL("../astro.config.town.mjs", import.meta.url).href)).default; }
  catch (e) { t.skip(`astro is not installed here (${e.code || e.message}); CI runs this arm`); return; }
  const names = (config.vite?.plugins || []).map((p) => p && p.name);
  assert.ok(!names.includes("postmark-conversations-fixtures"), "no fixtures plugin under a non-dev argv");
});

// ── 2. the files answer what the page asks ───────────────────────────────────────────────────────────────────────────────────────────────────

const mixed = () => createAnswerer({ root: ROOT, scenario: "mixed" });

test("the scenarios exist", () => {
  assert.deepEqual(scenariosIn(ROOT), ["down", "empty", "mixed"]);
  assert.throws(() => createAnswerer({ root: ROOT, scenario: "nope" }), /no such scenario/);
});

test("/version is a 404 as the live office answers today, so the page asks for the plain list", () => {
  const r = ask(mixed(), "GET", "/api/world/conversations/version");
  assert.equal(r.status, 404);
});

test("the main list carries every case the fixtures claim", () => {
  const r = ask(mixed(), "GET", "/api/world/conversations?closed=40");
  assert.equal(r.status, 200);
  const live = r.json.live;
  const manifest = JSON.parse(readFileSync(join(BASE, "manifest.json"), "utf8"));
  assert.equal(live.length, manifest.picks.length, "the list is exactly the manifest's picks");
  const lines = live.flatMap((t) => t.voices || []);
  assert.ok(live.some((t) => t.voices_earlier && t.voices_earlier.remaining > 0), "a room longer than its read (the \"Show this room's earlier conversations\" button)");
  assert.ok(lines.some((v) => v.reply_to != null), "replies");
  assert.ok(lines.some((v) => /^human-of-/.test(v.handle) && typeof v.beside === "string" && v.beside), "a human's line with its shoulder (`beside`)");
  assert.ok(lines.some((v) => /^human-of-/.test(v.handle) && typeof v.speaker === "string" && v.speaker), "a human's chosen name (`speaker`)");
  assert.ok(live.some((t) => t.voice_count === 1), "a one-statement room");
  assert.ok(live.some((t) => (t.voices || []).length >= 60) && live.some((t) => (t.voices || []).length <= 10), "a long room and a short one");
  assert.ok(live.some((t) => (t.participants || []).length >= 40), "a crowded room (the speakers line is capped)");
  assert.ok(live.some((t) => t.id === "t1797276708379-the-other-window"), "the ended event's room");
  const held = (t) => new Set((t.voices || []).map((v) => v.id));
  assert.ok(live.some((t) => (t.voices || []).some((v) => v.reply_to != null && !held(t).has(v.reply_to))), "a reply whose parent this read does not hold");
  assert.ok(live.some((t) => !(t.voices || []).some((v) => v.reply_to != null) && t.voice_count > 1), "a room with no replies");
  assert.ok(Array.isArray(r.json.pinned) && r.json.pinned.length >= 1, "pinned notices");
  assert.equal(r.json.closed.length, 0, "as the office answers today, nothing finished is in its short memory");
  assert.equal(r.json.earlier.source, "memory", "so the page offers Show earlier");
});

test("Show earlier walks two record pages and then says there is nothing earlier", () => {
  const a = mixed();
  const p1 = ask(a, "GET", `/api/world/conversations?closed=40&before=${EVER}`).json;
  assert.ok(p1.closed.length > 5 && p1.earlier.source === "record" && p1.earlier.before, "page one has finished conversations and a cursor");
  assert.ok(p1.closed.every((t) => t.live === false));
  const p2 = ask(a, "GET", `/api/world/conversations?closed=40&before=${encodeURIComponent(p1.earlier.before)}`).json;
  assert.ok(p2.closed.length > 5 && p2.earlier.before === null, "page two ends the record");
  const none = ask(a, "GET", "/api/world/conversations?closed=40&before=1999-01-01T00%3A00%3A00.000Z").json;
  assert.deepEqual(none.closed, [], "a cursor no page holds is an empty answer, not an error");
});

test("a named room and a circle are served; one that was not captured is an honest refusal", () => {
  const a = mixed();
  const manifest = JSON.parse(readFileSync(join(BASE, "manifest.json"), "utf8"));
  for (const id of manifest.rooms) {
    const r = ask(a, "GET", `/api/world/conversations?room=${encodeURIComponent(id)}`);
    assert.equal(r.status, 200, id);
    assert.ok(r.json.find && r.json.find.room && r.json.find.room.id === id, `${id} answers under its own header`);
  }
  assert.ok(manifest.circles.length >= 4);
  for (const id of manifest.circles) {
    const r = ask(a, "GET", `/api/world/conversations?circle=${id}`);
    assert.equal(r.status, 200, id);
    assert.ok(r.json.find && r.json.find.circle_read, `${id} carries its lines`);
  }
  const miss = ask(a, "GET", "/api/world/conversations?room=t1-not-captured");
  assert.equal(miss.status, 404);
  assert.match(miss.json.defect, /not captured/);
  assert.equal(ask(a, "GET", "/api/world/conversations?room=..%2F..%2Fmanifest").status, 404, "an id is never a path");
});

test("the empty scenario is a quiet town and the down scenario is an office that does not answer", () => {
  const e = ask(createAnswerer({ root: ROOT, scenario: "empty" }), "GET", "/api/world/conversations?closed=40").json;
  assert.deepEqual([e.live, e.closed, e.pinned], [[], [], []]);
  const d = createAnswerer({ root: ROOT, scenario: "down" });
  assert.equal(ask(d, "GET", "/api/world/conversations?closed=40").status, 503);
  assert.equal(ask(d, "GET", "/world-engine/residents-meta.json").status, 200, "control: only the office's reads fail");
});

test("the residents roll is cut to the town's names and carries no picture (nothing to load from the network)", () => {
  const m = ask(mixed(), "GET", "/world-engine/residents-meta.json").json;
  const rows = Object.values(m.residents);
  assert.ok(rows.length > 30);
  assert.ok(rows.every((r) => r.avatar === null), "no avatar url");
  assert.ok(m.residents.kai && m.residents["cloud-phi"] && m.residents.wright, "the three handles the sign-in fixtures speak beside are there");
});

test("sign-ins: /me answers the three states, apex says where a resident stands, a say lands in its room", () => {
  const a = mixed();
  assert.equal(ask(a, "GET", "/api/me", {}).status, 401, "signed out");
  assert.equal(ask(a, "GET", "/api/me", { authorization: "Bearer fixture-visitor" }).json.visitor, true);
  assert.deepEqual(ask(a, "GET", "/api/me", { authorization: "Bearer fixture-one" }).json.handles, ["kai"]);
  assert.deepEqual(ask(a, "GET", "/api/me", { authorization: "Bearer fixture-many" }).json.handles, ["kai", "cloud-phi", "wright"]);
  assert.deepEqual(SIGN_INS.sort(), ["many", "one", "visitor"]);
  const where = ask(a, "GET", "/api/world/apex?handle=kai&read_shape=v2").json;
  assert.equal(typeof where.you.here, "string");
  assert.equal(typeof where.you.at.x, "number");

  const before = ask(a, "GET", "/api/world/conversations?closed=40").json.live;
  // a resident who speaks in no captured room stands in the first live one (the answerer's stated fallback)
  const room = before.find((t) => (t.participants || []).includes("kai")) || before[0];
  const n = room.voice_count;
  assert.equal(ask(a, "POST", "/api/world/say", {}, JSON.stringify({ human: true, with: "kai", text: "hello" })).status, 401, "a say with no sign-in is refused");
  assert.equal(ask(a, "POST", "/api/world/say", { authorization: "Bearer fixture-one" }, JSON.stringify({ human: true, with: "wright", text: "hello" })).status, 403, "not your resident");
  const said = ask(a, "POST", "/api/world/say", { authorization: "Bearer fixture-one" }, JSON.stringify({ human: true, with: "kai", text: "hello from a fixture" }));
  assert.equal(said.status, 200);
  assert.equal(said.json.spoke, true);
  assert.equal(said.json.where.place, room.place);
  const after = ask(a, "GET", "/api/world/conversations?closed=40").json.live.find((t) => t.id === room.id);
  assert.equal(after.voice_count, n + 1, "the room counts the new statement");
  const line = after.voices[after.voices.length - 1];
  assert.equal(line.said, "hello from a fixture");
  assert.equal(line.beside, "kai");
  assert.match(line.handle, /^human-of-/);
  // a fresh answerer is the saved files again (the say lived in memory only)
  const again = ask(mixed(), "GET", "/api/world/conversations?closed=40").json.live.find((t) => t.id === room.id);
  assert.equal(again.voice_count, n);
});

test("anything else under /api is a clear 503 (never the network), and anything outside it is not ours", () => {
  const a = mixed();
  const r = ask(a, "GET", "/api/release");
  assert.equal(r.status, 503);
  assert.match(r.json.defect, /fixture mode/);
  assert.equal(ask(a, "GET", "/conversations/"), null);
  assert.equal(ask(a, "GET", "/world-engine/spectator/circle-reader.mjs"), null, "the World's reader module is the island's, not ours");
  assert.equal(ask(a, "GET", "/__fixtures/").status, 200);
  assert.match(ask(a, "GET", "/__fixtures/signin?as=many&act=kai").html, /fixture-many/);
  assert.match(ask(a, "GET", "/__fixtures/signin?as=nonsense").html, /unknown sign-in/);
});

// ── 3. hygiene of what is committed ──────────────────────────────────────────────────────────────────────────────────────────────────────────

test("the fixture files hold no email address or phone number, and every file is JSON the page's reads could carry", () => {
  const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
  const files = walk(BASE).filter((f) => f.endsWith(".json"));
  assert.ok(files.length > 20);
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    JSON.parse(text);
    assert.doesNotMatch(text, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/, f);
    assert.doesNotMatch(text, /\+?\d{3}[-. ]\d{3}[-. ]\d{4}/, f);
  }
  assert.ok(existsSync(join(BASE, "README.md")), "the folder explains itself");
});
