// A word in a spoken line that a household asks us to hide stays hidden on the
// replay too. The replay's frames are public files written at build from the
// World's record, so the build itself has to ask the list (COVERED_WORDS_FILE).
// Every line, name and instant here is invented (test/fixtures/replay-cover).
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { COVERED_LINE, PART_NOTE, WHOLE_NOTE, coverFrom } from "../town/scripts/covered-lines.mjs";
import { buildFrame, replayFiles } from "../town/scripts/replay-record.mjs";
import worldEngineIsland from "../town/scripts/world-engine-island.mjs";
import { spokenRow } from "../src/lib/replay-scrub.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = join(HERE, "fixtures", "replay-cover");
const PKG = join(FIX, "world");
const PAGE = readFileSync(join(HERE, "..", "town", "pages", "replay", "index.astro"), "utf8");
const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
const AT = "2000-01-01T02:00:00.123Z";
const entry = (more = {}) => ({ act: "7", at: AT, by: "birch", start: 17, length: 4, instead: "[covered]", sha256: sha("plum"), ...more });
const frame = (list, n = 1) => buildFrame(PKG, n, coverFrom(JSON.stringify(list)));
const said = (f, handle) => f.voices.find((v) => v.handle === handle);
// every byte the replay would publish, with what the build said while making it
function published(env) {
  const log = [];
  const files = replayFiles(PKG, { env, say: (line) => log.push(line) });
  return { log: log.join("\n"), all: files.map((f) => f.body).join("\n"), frames: files.slice(1).map((f) => JSON.parse(f.body)) };
}
// with the process's own COVERED_WORDS_FILE set to `file`, or taken away
function withFile(file, fn) {
  const was = process.env.COVERED_WORDS_FILE;
  const put = (v) => { if (v === undefined) delete process.env.COVERED_WORDS_FILE; else process.env.COVERED_WORDS_FILE = v; };
  put(file);
  try { fn(); } finally { put(was); }
}
const noWords = (out, why) => {
  for (const f of out.frames) {
    assert.equal(f.words_left_out, true, why);
    assert.ok(f.voices.length, "who spoke, when and where still stands");
    for (const v of f.voices) assert.equal(v.said, null, why);
  }
  assert.doesNotMatch(out.all, /plum|morning|kettle|hide/, why);
};

test("the stretch is covered, counted in characters, on the one line named by instant and speaker", () => {
  const f = frame([entry()]);
  assert.equal(said(f, "birch").said, "🚢🚢 the kettle is [covered] coloured today");
  assert.equal(said(f, "birch").words_note, PART_NOTE);
  // another speaker at the same instant, and the same speaker's human at another, are other lines
  assert.equal(said(f, "cedar").said, "the kettle is plum coloured today");
  assert.equal("words_note" in said(f, "cedar"), false);
  assert.equal(said(f, "human-of-birches").said, "I said plum to human ears too");
  assert.equal("words_left_out" in f, false);
  assert.equal(said(frame([entry()], 2), "birch").said, "nothing here to hide", "the same speaker at another instant");
});

test("a line spoken by a human is found by the human's own label", () => {
  const f = frame([entry({ at: "2000-01-01T03:00:00.000Z", by: "human-of-birches", start: 7 })]);
  assert.equal(said(f, "human-of-birches").said, "I said [covered] to human ears too");
});

test("two parts of one line are both covered, in either order", () => {
  const f = frame([entry(), entry({ start: 7, length: 6, instead: "[a thing]", sha256: sha("kettle") })]);
  assert.equal(said(f, "birch").said, "🚢🚢 the [a thing] is [covered] coloured today");
});

test("where the words there are not the words the list means, the whole line is covered", () => {
  for (const [why, list] of [
    ["another hash", [entry({ sha256: sha("pear") })]],
    ["one place off", [entry({ start: 18 })]],
    ["past the line's end", [entry({ start: 34, length: 9 })]],
    ["longer than the words left, though they hash the same", [entry({ start: 31, length: 9, sha256: sha("today") })]],
    ["two parts that overlap", [entry(), entry({ start: 18, length: 3, sha256: sha("lum") })]],
  ]) {
    const v = said(frame(list), "birch");
    assert.equal(v.said, COVERED_LINE, why);
    assert.equal(v.words_note, WHOLE_NOTE, why);
  }
});

test("an entry whose line is not where it should be leaves out that crossing's words, and only those", () => {
  const list = [entry({ by: "nobody" })];
  const one = frame(list, 1), two = frame(list, 2);
  assert.equal(one.words_left_out, true);
  assert.ok(one.voices.every((v) => v.said === null));
  assert.equal(said(two, "birch").said, "nothing here to hide");
});

test("a crossing's end belongs to the next one, and a line the record does not hold yet hides nothing else", () => {
  const edge = entry({ at: "2000-01-01T12:00:00.000Z", by: "ash", start: 2, length: 6, sha256: sha("second") });
  assert.equal("words_left_out" in frame([edge], 1), false);
  assert.equal(said(frame([edge], 2), "ash").said, "a [covered] morning");
  const later = entry({ at: "2000-01-01T15:00:00.000Z" });
  for (const n of [1, 2]) assert.equal("words_left_out" in frame([later], n), false);
});

test("the build reads the list from COVERED_WORDS_FILE, and no published byte holds the covered word on that line", () => {
  const out = published({ COVERED_WORDS_FILE: join(FIX, "list.json") });
  assert.equal(said(out.frames[0], "birch").said, "🚢🚢 the kettle is [covered] coloured today");
  assert.doesNotMatch(out.all, /🚢🚢 the kettle is plum/);
  assert.equal(said(out.frames[1], "ash").said, "a second morning");
});

test("an empty list covers nothing", () => {
  assert.equal(said(frame([]), "birch").said, "🚢🚢 the kettle is plum coloured today");
});

test("a build that was given no list publishes no spoken word", () => {
  noWords(published({}), "no variable");
  noWords(published({ COVERED_WORDS_FILE: "" }), "an empty variable");
  assert.match(published({}).log, /COVERED_WORDS_FILE/, "the log says why");
});

test("a list that is named and can't be used stops the build: no file, a broken file, a folder", () => {
  for (const [why, file, says] of [["no file", "not-there.json", /ENOENT/], ["a broken file", "broken-list.json", /not JSON/], ["a folder", "", /EISDIR|EACCES|EPERM/]]) {
    assert.throws(() => published({ COVERED_WORDS_FILE: join(FIX, file) }), (e) => {
      assert.match(e.message, says, why);
      assert.match(e.message, /the build stops/, why);
      assert.doesNotMatch(`${e.stack}${e.cause ?? ""}`, /"act"|\[\{/, "the parser's own message quotes the text it read");
      return true;
    }, why);
  }
});

test("the build looks at the list before it draws a page, and only a build does", () => {
  const setup = worldEngineIsland().hooks["astro:config:setup"];
  const run = (command) => setup({ config: { root: new URL("../", import.meta.url), server: { port: 4321 } }, command, updateConfig() {} });
  withFile(join(FIX, "not-there.json"), () => {
    assert.throws(() => run("build"), /the build stops/);
    assert.doesNotThrow(() => run("preview"));
  });
  withFile(join(FIX, "list.json"), () => assert.doesNotThrow(() => run("build")));
  withFile(undefined, () => assert.doesNotThrow(() => run("build")));
});

test("one entry that is not whole, or that names no instant and speaker, makes the whole list bad", () => {
  for (const [why, bad] of [
    ["no act", { act: null }], ["no hash", { sha256: "" }], ["nothing instead", { instead: "" }], ["no length", { length: 0 }],
    ["a start below zero", { start: -1 }], ["an instant that is no instant", { at: "soon" }],
    ["only an instant", { by: undefined }], ["only a speaker", { at: undefined }], ["neither", { at: undefined, by: undefined }],
  ]) {
    assert.throws(() => coverFrom(JSON.stringify([entry(), entry(bad)])), (e) => /entry 2/.test(e.message) && !/birch|2000|plum/.test(e.message), why);
  }
  // JSON.parse's own message quotes the text it read
  assert.throws(() => coverFrom('[{"by": plum}]'), (e) => /not JSON/.test(e.message) && !/plum/.test(`${e.stack}${e.cause ?? ""}`));
  for (const text of ["{}", "null", "\"\""]) assert.throws(() => coverFrom(text), /not a list/, text);
});

test("the log names a crossing whose words are left out, and nothing of the list", () => {
  const log = [];
  buildFrame(PKG, 1, coverFrom(JSON.stringify([entry({ by: "nobody" })])), (line) => log.push(line));
  assert.match(log.join(""), /crossing 1\b/);
  assert.doesNotMatch(log.join(""), /nobody|plum|2000/);
});

test("a caller that forgets to hand the list over still asks for it", () => {
  withFile(undefined, () => {
    assert.ok(buildFrame(PKG, 1).voices.every((v) => v.said === null));
    assert.ok(JSON.parse(replayFiles(PKG)[1].body).voices.every((v) => v.said === null));
  });
});

test("the page says so beside a covered line, and once where the words are left out", () => {
  assert.deepEqual(spokenRow({ said: "hello" }), { words: "hello", note: null });
  assert.deepEqual(spokenRow({ said: "a [covered] day", words_note: "part of this line is covered" }), { words: "a [covered] day", note: "part of this line is covered" });
  assert.deepEqual([PART_NOTE, WHOLE_NOTE], ["part of this line is covered", "the words of this line are covered"], "the office's words");
  assert.deepEqual(spokenRow({ said: null }), { words: null, note: "spoke" });
  assert.match(PAGE, /lib\.spokenRow\(v\)/);
  assert.match(PAGE, /replay\/\$\{n\}\.json`, \{ cache: "no-cache" \}/, "a reader's old copy of a frame is asked about, never trusted");
  assert.match(PAGE, /wordsEl\.hidden = !frame\.words_left_out/);
  assert.match(PAGE, /data-words hidden>This copy of the page leaves out the words people spoke\./);
});
