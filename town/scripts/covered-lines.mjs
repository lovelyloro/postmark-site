// covered-lines — a word in a spoken line that a household asks us to hide, on the pages this build writes.
//
// The office covers such a word in every read it answers (postmark-office src/covered-words.mjs). The replay never asks the office: its frames
// are public files written at build from the World's own record, so the build asks the same list here. The record itself is never touched.
//
// THE LIST lies only on the server that builds the live site: a JSON file, its path in COVERED_WORDS_FILE, an array of
//
//   { act, at, by, start, length, instead, sha256 }
//
// The shape and the covering are the office's, kept the same on purpose: `start` and `length` count CHARACTERS (Unicode code points, never
// UTF-16 units), `sha256` is of the covered part, and where the words there don't fit, none of the line's words are shown (COVERED_LINE).
// One thing differs. The World's record carries no act numbers, so a line is found by its instant (`at`) and its speaker (`by`) alone.
//
// WHEN IT CANNOT BE KNOWN WHAT IS COVERED, NO SPOKEN WORD IS WRITTEN, and the page says they are left out:
//   no variable               a preview, dev, a test, a developer's build: they are never given the list
//   a list that can't be used not there, not readable, not whole, or an entry that names no instant and speaker. The build goes on rather than
//                             failing: a failed build keeps the last release serving, and that one may hold the very word
//   an entry whose line is not in the crossing it falls in: that crossing's words only (replay-record.mjs § buildFrame)
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export const COVERED_LINE = "[covered]";
export const PART_NOTE = "part of this line is covered", WHOLE_NOTE = "the words of this line are covered"; // beside a line's words, as the office says it

const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
const isCount = (n, least) => Number.isSafeInteger(n) && n >= least;
const noWords = (why) => ({ words: false, why, entries: [] });

/** The list in a file's text: `{ words: true, entries }`, or `{ words: false, why }`. `why` goes to the build's log and never quotes the file. */
export function coverFrom(text) {
  let list;
  try { list = JSON.parse(text); } catch { return noWords("the list is not JSON"); }
  if (!Array.isArray(list)) return noWords("the list is not a list");
  const entries = [];
  for (const [i, e] of list.entries()) {
    const atMs = Date.parse(e?.at ?? "");
    const whole = /^[1-9]\d*$/.test(String(e?.act ?? "")) && isCount(e.start, 0) && isCount(e.length, 1)
      && typeof e.instead === "string" && e.instead !== "" && /^[0-9a-f]{64}$/.test(e.sha256 ?? "");
    if (!whole) return noWords(`the list's entry ${i + 1} is not whole`);
    if (!Number.isFinite(atMs) || typeof e.by !== "string" || e.by === "") return noWords(`the list's entry ${i + 1} names no instant and speaker, so its line can't be found here`);
    entries.push({ atMs, by: e.by, start: e.start, length: e.length, instead: e.instead, sha256: e.sha256 });
  }
  return { words: true, entries };
}

/** The list this build was given. */
export function readCover(env = process.env) {
  const path = env.COVERED_WORDS_FILE;
  if (!path) return noWords("this build was given no list (COVERED_WORDS_FILE)");
  let text;
  try { text = readFileSync(path, "utf8"); } catch (e) { return noWords(`the list could not be read (${e?.code ?? "unreadable"})`); }
  return coverFrom(text);
}

/** What stands for a line's words with `entries` covered: `{ said, words_note }`. Any entry that doesn't fit the words there covers the whole line. */
export function coverText(text, entries) {
  const chars = Array.from(String(text));
  let shown = "", from = 0;
  for (const e of [...entries].sort((a, b) => a.start - b.start)) {
    const part = chars.slice(e.start, e.start + e.length);
    if (e.start < from || part.length !== e.length || sha(part.join("")) !== e.sha256) return { said: COVERED_LINE, words_note: WHOLE_NOTE };
    shown += chars.slice(from, e.start).join("") + e.instead;
    from = e.start + e.length;
  }
  return { said: shown + chars.slice(from).join(""), words_note: PART_NOTE };
}

/**
 * One crossing's voices as they may be published: `{ voices, leftOut }`. `from` and `to` are the crossing's own span, its end belonging to
 * the next. An entry that falls inside it and matches no line there means something doesn't line up, so none of its words are shown.
 */
export function coverVoices(voices, { from, to }, cover) {
  const bare = (why) => ({ voices: voices.map((v) => ({ ...v, said: null })), leftOut: why });
  if (!cover.words) return bare(cover.why);
  const of = (v) => cover.entries.filter((e) => e.atMs === v.at_ms && e.by === v.handle);
  const start = Date.parse(from), end = Date.parse(to);
  const lost = cover.entries.some((e) => !(e.atMs < start) && !(e.atMs >= end) && !voices.some((v) => v.at_ms === e.atMs && v.handle === e.by));
  if (lost) return bare("an entry of the list falls in this crossing and its line is not there");
  return {
    leftOut: null,
    voices: voices.map((v) => {
      const entries = of(v);
      return entries.length ? { ...v, ...coverText(v.said, entries) } : v;
    }),
  };
}
