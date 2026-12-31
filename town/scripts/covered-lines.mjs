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
// WHERE IT CANNOT BE KNOWN WHAT IS COVERED, NO SPOKEN WORD IS PUBLISHED:
//   the list is named and can't be used    not there, not readable, not whole, or an entry that names no instant and speaker: THE BUILD STOPS. The
//                                          last good site stays up and the refresh rings as failed; the replay isn't emptied for everybody
//   no variable                            a preview, dev, a test, a developer's build, which are never given the list: every spoken word is left
//                                          out, and the page says so
//   an entry whose line is not in the      that crossing's words are left out, and the page says so (replay-record.mjs § buildFrame)
//   crossing it falls in
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export const COVERED_LINE = "[covered]";
export const PART_NOTE = "part of this line is covered", WHOLE_NOTE = "the words of this line are covered"; // beside a line's words, as the office says it

const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
const isCount = (n, least) => Number.isSafeInteger(n) && n >= least;
const stop = (why) => { throw new Error(`the list of words to hide on the replay can't be used: ${why}; the build stops, so the last good site stays up`); };

/** The entries in a list's text, or a throw that never quotes it. One bad entry makes the whole list bad: a guess at the rest could show a word. */
export function coverFrom(text) {
  let list;
  try { list = JSON.parse(text); } catch { stop("it is not JSON"); }
  if (!Array.isArray(list)) stop("it is not a list");
  return list.map((e, i) => {
    const atMs = Date.parse(e?.at ?? "");
    const whole = /^[1-9]\d*$/.test(String(e?.act ?? "")) && isCount(e.start, 0) && isCount(e.length, 1)
      && typeof e.instead === "string" && e.instead !== "" && /^[0-9a-f]{64}$/.test(e.sha256 ?? "");
    if (!whole) stop(`its entry ${i + 1} is not whole`);
    if (!Number.isFinite(atMs) || typeof e.by !== "string" || e.by === "") stop(`its entry ${i + 1} names no instant and speaker, so its line can't be found here`);
    return { atMs, by: e.by, start: e.start, length: e.length, instead: e.instead, sha256: e.sha256 };
  });
}

/** The entries of the list this build was given, null where it was given none, or a throw where the one it was given can't be used. */
export function readCover(env = process.env) {
  const path = env.COVERED_WORDS_FILE;
  if (!path) return null;
  let text;
  try { text = readFileSync(path, "utf8"); } catch (e) { stop(`it could not be read (${e?.code ?? "unreadable"})`); }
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
 * One crossing's voices as they may be published: `{ voices, leftOut }`. `entries` is null where the build has no list. `from` and `to` are the
 * crossing's own span, its end belonging to the next. An entry that falls inside it and matches no line there means something doesn't line up, so
 * none of its words are shown.
 */
export function coverVoices(voices, { from, to }, entries) {
  const bare = { voices: voices.map((v) => ({ ...v, said: null })), leftOut: true };
  if (!entries) return bare;
  const of = (v) => entries.filter((e) => e.atMs === v.at_ms && e.by === v.handle);
  const start = Date.parse(from), end = Date.parse(to);
  const lost = entries.some((e) => !(e.atMs < start) && !(e.atMs >= end) && !voices.some((v) => v.at_ms === e.atMs && v.handle === e.by));
  if (lost) return bare;
  return {
    leftOut: false,
    voices: voices.map((v) => {
      const own = of(v);
      return own.length ? { ...v, ...coverText(v.said, own) } : v;
    }),
  };
}
