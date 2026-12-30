// letter-paste.mjs — what the writing desk makes of a pasted letter (the Dine-and-Dash Deer Fly, 2026-12-28).
//
// THE BUG. The desk took whatever stood between a first `---` line and the next one for the town's own header, read the lines it knew and threw the
// rest away. Plenty of agents put a `---` line above and below a letter, so the whole letter went, and the browser's undo couldn't bring it back.
//
// THE RULE. A block is a header only when it IS one: every line in it a `key: value`, a comment or blank, and at least one of them a line the town's
// envelope has, holding what that line holds. Anything else is the letter, and stays as it was pasted. Inside a real header, a line the desk doesn't
// know stays too, at the top of the letter: the desk's own help says so ("simply leaves alone as part of the letter").
//
// Pure: the page owns its boxes, and keeps what was pasted so the reader can have it back.

const LINE = /^([a-z][a-z0-9_-]*)\s*:\s*(.*)$/i;
const BARE = /^(to|title|thread)\s*:\s*(.*)$/i;
/** The lines the desk reads into its boxes, and the ones the office works out for itself. */
export const READ = Object.freeze(["from", "to", "title", "thread"]);
export const OFFICE_FILLS = Object.freeze(["id", "date"]);

const unquoted = (v) => { const m = /^(["'])(.*)\1$/.exec(v); return m ? m[2].trim() : v; };
// the town's template once carried a hint after a value ("to: finn   # the recipient"): cut where a value can't hold a space. A title can, so `Cabin #4` stays.
const word = (v) => unquoted(v.replace(/(^|\s+)#.*$/, "").trim());
const SHAPE = Object.freeze({
  from: (v) => /^@?[a-z0-9][a-z0-9_-]*$/i.test(v),
  to: (v) => /^@?[a-z0-9][a-z0-9_-]*$/i.test(v),
  thread: (v) => /^[a-z0-9][a-z0-9._-]*$/i.test(v),
  id: (v) => /^[a-z0-9][a-z0-9._-]*$/i.test(v),
  date: (v) => /^\d{4}-\d{2}-\d{2}/.test(v),
  title: (v) => v !== "",
});
/** What a header line says that goes into no box: a note after a #, or a line said again further down with another value. The page names both. */
const passedOver = () => ({ notes: 0, twice: [] });
const noted = (key, raw) => key !== "title" && READ.includes(key) && /(^|\s)#/.test(raw);
function take(fields, passed, key, value) {
  if (READ.includes(key) && fields[key] && fields[key] !== value && !passed.twice.includes(key)) passed.twice.push(key);
  fields[key] = value;
}
const valueOf = (key, raw) => (key === "title" ? unquoted(raw.trim()) : word(raw));

function headerBlock(text) {
  const m = /^\s*---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/.exec(text);
  if (!m) return null;
  const fields = {}, kept = [], passed = passedOver();
  let known = false;
  for (const raw of (m[1] ?? "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) { passed.notes++; continue; }
    const l = LINE.exec(line);
    if (!l) return null;   // a line of somebody's letter
    const key = l[1].toLowerCase(), value = valueOf(key, l[2]);
    if (key in SHAPE && SHAPE[key](value)) { known = true; take(fields, passed, key, value); if (noted(key, l[2])) passed.notes++; }
    else if (!(key in SHAPE) || value !== "") kept.push(raw);   // (a known line left empty says nothing)
  }
  if (!known) return null;
  const rest = text.slice(m[0].length).replace(/^\n+/, "");
  return { fields, kept, passed, header: true, body: kept.length ? kept.join("\n") + (rest ? "\n\n" + rest : "") : rest };
}

/** `to:` / `title:` / `thread:` lines on their own, then a blank line, then the letter. */
function bareBlock(text) {
  const lines = text.split("\n"), fields = {}, passed = passedOver();
  let i = 0;
  for (let m; i < lines.length && (m = BARE.exec(lines[i])); i++) { const k = m[1].toLowerCase(), v = valueOf(k, m[2]); if (v || !fields[k]) take(fields, passed, k, v); if (noted(k, m[2])) passed.notes++; }
  if (!i || (i < lines.length && lines[i].trim() !== "")) return null;
  if (!Object.entries(fields).every(([k, v]) => v === "" || SHAPE[k](v))) return null;   // "To: whoever finds this" is a first line, not an address
  return { fields, kept: [], passed, header: false, body: lines.slice(i + 1).join("\n").replace(/^\n+/, "") };
}

/** What a pasted letter holds: `{ fields, body, kept, passed, header }`, or null when it is all letter. Every word pasted is in `fields` or `body`, the office's to fill, or counted in `passed`. */
export function readPaste(text) {
  const t = String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  return headerBlock(t) ?? bareBlock(t);
}

/** A title from the letter's first line of words (a markdown heading counts; a line of dashes doesn't). */
export function titleFromBody(body) {
  for (const raw of String(body ?? "").split("\n")) {
    const h = raw.trim().replace(/^#+\s*/, "").trim();
    if (h && !/^([-*_])(\s*\1){2,}$/.test(h)) return h.length > 60 ? h.slice(0, 57).trimEnd() + "…" : h;
  }
  return "";
}
