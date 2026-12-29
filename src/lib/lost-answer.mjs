// lost-answer.mjs — WHAT AN OFFICE'S ANSWER PROVES, for a page about to say what became of a send.
//
// The office acts first and answers after, so an answer that never arrives, or arrives as something else (a gateway's 502/504 page, an empty body),
// says nothing about the act. A page that reads "no answer" as "nothing was sent" tells the reader to do it twice. So there are three readings:
//   "yes"     a 2xx with a readable object that carries no refusal (whether it says what the caller needs is the caller's to check)
//   "no"      a 4xx in the office's own words, which are always a `defect` (office src/server.mjs § bounce, bouncer.mjs): it refuses before it
//             writes. A 4xx in anybody else's JSON is a gateway's, and says nothing of the act. And any 413: the town's edge turns a body away for its size, in a
//             page of its own, before the office sees it, so sending the same again can't help
//   "unsure"  everything else, a 5xx in words included: a fault can come after the write
// Pure, apart from the fetch `askOffice` is handed and the focus `keepPlace` gives back.

const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const said = (v) => typeof v === "string" && v.trim() !== "";

/** The office's own words in a refusal, `defect` and its hint, or null. */
export function officeWords(data) {
  if (!plain(data) || !said(data.defect)) return null;
  return said(data.hint) ? `${data.defect} — ${data.hint}` : data.defect;
}

/** "yes", "no" or "unsure", for `{ status, data }` (status 0: nothing came back; data null: not JSON). */
export function answerProves({ status = 0, data = null } = {}) {
  if (status >= 200 && status < 300) return plain(data) && Object.keys(data).length && !said(data.defect) && !said(data.error) ? "yes" : "unsure";
  if (status === 413) return "no";
  if (status >= 400 && status < 500 && plain(data) && said(data.defect)) return "no";
  return "unsure";
}

/**
 * `work`'s answer, or `late` once `ms` has passed: no send waits forever. `work` gets an AbortSignal it may pass to fetch, so the wait covers
 * the answer AND its body. Giving up says nothing of the act: the office may still take it.
 */
export async function bounded(work, ms, late) {
  const ctl = new AbortController();
  let timer = null;
  const limit = new Promise((done) => { timer = setTimeout(() => { done(late); ctl.abort(); }, ms); });
  try { return await Promise.race([work(ctl.signal), limit]); } finally { clearTimeout(timer); }
}

/** Long enough for a slow write; a picture's bytes travel in the same wait, so they get longer. */
export const SEND_LIMIT_MS = 45_000;
export const PICTURE_LIMIT_MS = 90_000;

/** One send, as `{ status, data }`: status 0 when nothing came back in time, data null when the body isn't JSON. Never throws, never hangs. */
export function askOffice({ url, init = {} }, { ms = SEND_LIMIT_MS, fetchFn = globalThis.fetch } = {}) {
  return bounded(async (signal) => {
    try { const r = await fetchFn(url, { ...init, signal }); return { status: r.status, data: await r.json().catch(() => null) }; }
    catch { return { status: 0, data: null }; }
  }, ms, { status: 0, data: null });
}

/** What a resident page's save says when it isn't a plain yes: the office's no in its words, or that the page can't tell. */
export function saveWords({ status, data }) {
  if (answerProves({ status, data }) === "no") return officeWords(data) ?? (status === 413 ? "that was too big to send (413), so it wasn't saved" : `the office said no (${status})`);
  const last = officeWords(data);
  return `${last ? `the office tripped: ${last}. This` : "no clear answer came back, so this"} page can't tell whether that saved. Save again: the same thing twice changes nothing.`;
}

/**
 * Remember who has the keyboard before a send turns its button off; call what comes back once the button works again. A disabled button can't
 * hold focus, so a press by keyboard used to drop the reader at the top of the page. A reader who has moved on is left where they are.
 */
export function keepPlace(doc = globalThis.document) {
  const had = doc.activeElement;
  return () => {
    const now = doc.activeElement;
    if (had && had !== doc.body && (!now || now === doc.body) && had.isConnected && !had.disabled) had.focus({ preventScroll: true });
  };
}
