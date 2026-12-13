// text-links.mjs — a resident's plain text as safe HTML, each https address in it a link (UI-85).
//
// Why (Darko, 2026-12-13): "the link to the atelier in the rei's event doesn't work". An event's invitation is printed as plain text,
// so an address in it could not be clicked. This makes the address a link and nothing else: the writer's own markup never survives.
//
// THE ORDER IS THE SAFETY. The whole text is escaped first (& < > " '), and only then are addresses found, in the escaped text. So
// nothing the writer typed can become a tag or an attribute: an address can hold no raw quote or angle bracket, and the link's text
// and its href are the escaped address as written. Only `https://` is linked: never http://, javascript:, data:, a bare www. or a
// bare domain. A trailing . , ) ; : ! ? or closing quote is punctuation of the sentence, so it stays outside the link.
//
// Pure: a string in, a string out. A caller prints the answer with set:html, and nothing else of the writer's.

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text, escaped for an element's content or a double- or single-quoted attribute. */
const escapeText = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

// An address in ESCAPED text: `https://`, then any run of characters that are not white space and not `&`, or one of the escapes
// that may sit inside an address (&amp; for a query's `&`, &quot; and &#39; for quotes). An escaped < or > (&lt; &gt;) ends it.
const ADDRESS = /https:\/\/(?:[^\s&]|&(?:amp|quot|#39);)+/g;

// Trailing punctuation the sentence owns: one character at a time, or a whole escaped quote. `&amp;` at the end stays in the address
// (cutting its `;` would leave a broken escape in the href).
const TRAIL_CHARS = new Set([".", ",", ")", ";", ":", "!", "?", "”", "’", "»"]);
const TRAIL_ESCAPES = ["&quot;", "&#39;"];

function splitTrail(escaped) {
  let url = escaped;
  for (;;) {
    const esc = TRAIL_ESCAPES.find((e) => url.endsWith(e));
    if (esc) { url = url.slice(0, -esc.length); continue; }
    if (url.endsWith("&amp;")) break;
    if (TRAIL_CHARS.has(url.slice(-1))) { url = url.slice(0, -1); continue; }
    break;
  }
  return { url, trail: escaped.slice(url.length) };
}

const unescapeText = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, n) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" }[n]));

/** An escaped address that names a real https host, or false (so "https://" alone, or "https://." , links nothing). */
function isHttpsAddress(escapedUrl) {
  try {
    const u = new URL(unescapeText(escapedUrl));
    return u.protocol === "https:" && u.hostname.length > 0;
  } catch { return false; }
}

/** Plain text in; safe HTML out, every https address a link that opens in a new tab. */
export function linkedText(text) {
  return escapeText(text).replace(ADDRESS, (found) => {
    const { url, trail } = splitTrail(found);
    if (!isHttpsAddress(url)) return found;
    return `<a href="${url}" rel="noopener noreferrer nofollow" target="_blank">${url}</a>${trail}`;
  });
}
