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

import { COVERED_LINE, PART_NOTE, WHOLE_NOTE, coverFrom, readCover } from "../town/scripts/covered-lines.mjs";
import { buildFrame, replayFiles } from "../town/scripts/replay-record.mjs";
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

test("without the list no spoken word is published: no variable, no file, a broken file, a folder", () => {
  noWords(published({}), "no variable");
  noWords(published({ COVERED_WORDS_FILE: "" }), "an empty variable");
  noWords(published({ COVERED_WORDS_FILE: join(FIX, "not-there.json") }), "no file");
  noWords(published({ COVERED_WORDS_FILE: join(FIX, "broken-list.json") }), "a broken file");
  noWords(published({ COVERED_WORDS_FILE: FIX }), "a folder");
});

test("one entry that is not whole, or that names no instant and speaker, leaves out every word", () => {
  for (const [why, bad] of [
    ["no act", { act: null }], ["no hash", { sha256: "" }], ["nothing instead", { instead: "" }], ["no length", { length: 0 }],
    ["a start below zero", { start: -1 }], ["an instant that is no instant", { at: "soon" }],
    ["only an instant", { by: undefined }], ["only a speaker", { at: undefined }], ["neither", { at: undefined, by: undefined }],
  ]) {
    const cover = coverFrom(JSON.stringify([entry({ at: "2000-01-01T03:00:00.000Z", by: "human-of-birches", start: 7 }), entry(bad)]));
    assert.equal(cover.words, false, why);
    for (const n of [1, 2]) assert.ok(buildFrame(PKG, n, cover).voices.every((v) => v.said === null), why);
  }
  for (const text of ["{}", "null", "\"\""]) assert.equal(coverFrom(text).words, false, text);
});

test("the build says why it left words out, and never quotes the list", () => {
  assert.match(published({}).log, /COVERED_WORDS_FILE/);
  const broken = published({ COVERED_WORDS_FILE: join(FIX, "broken-list.json") }).log;
  assert.match(broken, /left out/);
  assert.doesNotMatch(broken, /"act"|\[\{/, "the parser's own message quotes the text it read");
  const cover = coverFrom(JSON.stringify([entry({ by: "nobody" })]));
  const log = [];
  buildFrame(PKG, 1, cover, (line) => log.push(line));
  assert.match(log.join(""), /crossing 1\b/);
  assert.doesNotMatch(log.join(""), /nobody|plum|2000/);
});

test("a build that forgets to hand the list over still asks for it", () => {
  const was = process.env.COVERED_WORDS_FILE;
  delete process.env.COVERED_WORDS_FILE;
  try {
    assert.equal(readCover().words, false);
    assert.ok(buildFrame(PKG, 1).voices.every((v) => v.said === null));
    assert.ok(JSON.parse(replayFiles(PKG)[1].body).voices.every((v) => v.said === null));
  } finally { if (was !== undefined) process.env.COVERED_WORDS_FILE = was; }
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
