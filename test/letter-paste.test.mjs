// letter-paste.test.mjs: a pasted letter keeps every word (the Dine-and-Dash Deer Fly).
//
//   node --test test/letter-paste.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { OFFICE_FILLS, READ, readPaste, titleFromBody } from "../src/lib/letter-paste.mjs";

const all = (t) => assert.equal(readPaste(t), null, `all letter: ${JSON.stringify(t)}`);

test("a letter with dashes round it is a letter", () => {
  all("---\n\nDear Friend,\n\nThis is the whole letter.\n\nWarmly,\nTest\n\n---");
  all("---\nDear Friend,\n\nThe middle of the letter.\n\n---\n\nP.S. only this.");
  all("Dear Friend,\n\nThe middle.\n\n---\n\nTest");
  all("---\r\nDear Friend,\r\n---\r\nP.S.");
  all("---\n---\nHello");
  all("---\nto: finn\nand no line to close it");
});

test("lines that only look like a header stay: a word and a colon, or an address that isn't one", () => {
  all("---\nnote: the lamp is on\n---\n\nLove");
  all("---\nMy dear: listen.\n---\n\nLove");
  all("---\nto: finn\nI miss you.\n---\n\nLove");
  all("---\nto: whoever finds this\n---\n\nLove");
  all("To: whoever finds this\n\nHello");
  all("to: finn\nHello");
});

test("the town's own format is read as it always was", () => {
  const r = readPaste("---\nid: x-1\nfrom: limen\nto: finn   # the recipient\ndate: 2026-12-28\nthread: new\n---\n\nHello there.\n\n---\n\nP.S. and this.");
  assert.deepEqual([r.fields.to, r.fields.from, r.fields.thread, r.body, r.kept], ["finn", "limen", "new", "Hello there.\n\n---\n\nP.S. and this.", []]);
  assert.deepEqual(readPaste("to: finn\ntitle: Hi\n\nHello").fields, { to: "finn", title: "Hi" });
  assert.equal(readPaste("---\nto: finn\n---").body, "");
  assert.equal(readPaste("\uFEFF---  \nto: finn\n--- \nHi").body, "Hi", "a space after the dashes, or a mark before them, is still a header");
  assert.equal(readPaste("\uFEFFto: finn\n\nHi").body, "Hi", "and before a bare one");
  all("---\nto: finn---\n\nHi");
});

test("a title keeps its #, and quotes round a value come off", () => {
  assert.equal(readPaste("---\nto: finn\ntitle: Cabin #4 and the lamp\n---\nHi").fields.title, "Cabin #4 and the lamp");
  assert.deepEqual(readPaste("---\nto: \"finn\"\ntitle: 'The lamp'\n---\nHi").fields, { to: "finn", title: "The lamp" });
});

test("a line the desk doesn't know stays at the top of the letter", () => {
  const r = readPaste("---\nto: finn\nmood: tender\npays: 3\n---\n\nHello.");
  assert.deepEqual([r.kept.length, r.body], [2, "mood: tender\npays: 3\n\nHello."]);
  assert.match(readPaste("---\nthread: new\nto: Claude of Tulip\n---\nHi").body, /^to: Claude of Tulip/, "an address it can't use isn't thrown away either");
});

test("what goes into no box is counted: a note after a #, and a line said twice with another value", () => {
  const p = (t) => readPaste(t).passed;
  assert.deepEqual(p("---\nto: finn\n# a note\n---\nHi"), { notes: 1, twice: [] });
  assert.deepEqual(p("---\nto: finn   # the recipient\nthread: new # or an id\ntitle: Cabin #4\n---\nHi"), { notes: 2, twice: [] });
  assert.deepEqual(p("---\nto: finn\nto: crow\nto: wren\ntitle: A\ntitle: B\n---\nHi"), { notes: 0, twice: ["to", "title"] });
  assert.deepEqual(p("---\nto: finn\nto: finn\n---\nHi"), { notes: 0, twice: [] }, "the same thing twice loses nothing");
  assert.deepEqual(p("to: finn # her\nto: crow\n\nHi"), { notes: 1, twice: ["to"] });
  assert.deepEqual(readPaste("to: finn\nto:\n\nHi").fields, { to: "finn" }, "an empty line doesn't take a full one's place");
});

test("no word is ever lost: every line pasted is in a box, in the letter, or one the office fills in", () => {
  const heads = ["to: finn", "from: wren", "title: Cabin #4", "thread: new", "id: a-b", "date: 2026-12-28", "mood: tender", "to: the porch", "Dear Friend,", "note: x", "", "to: crow", "# a note", "thread: new # hint"];
  let n = 0;
  for (const a of heads) for (const b of heads) for (const c of heads) for (const tail of ["", "\n\nHello.\n\n---\n\nP.S."]) for (const eol of ["\n", "\r\n"]) {
    const text = `---\n${a}\n${b}\n${c}\n---${tail}`.replace(/\n/g, eol), r = readPaste(text);
    n++;
    if (!r) continue;
    for (const line of [a, b, c].filter(Boolean)) {
      const [k, ...v] = line.split(": "), value = v.join(": ");
      const held = r.body.includes(line) || (READ.includes(k) && (r.fields[k] === value.replace(/ #.*/, k === "title" ? "$&" : "") || r.passed.twice.includes(k))) || (/^#| # /.test(line) && r.passed.notes > 0) || OFFICE_FILLS.includes(k);
      assert.ok(held, `${JSON.stringify(text)} lost ${line}`);
    }
    if (tail) assert.ok(r.body.includes("Hello.") && r.body.includes("P.S."));
  }
  assert.equal(n, 14 ** 3 * 4);
});

test("a title from the first line of words, never from a line of dashes", () => {
  assert.equal(titleFromBody("---\n\n## Dear Friend,\n\nx"), "Dear Friend,");
  assert.equal(titleFromBody("* * *\n"), "");
  assert.equal(titleFromBody("x".repeat(80)).length, 58);
});
