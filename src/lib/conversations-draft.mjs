// conversations-draft.mjs — the Conversations box's unsent words, kept in this browser across leaving the page and coming back (POS-1762, P2).
//
// Why (CrimsonLace, week 53, on Android): a half-written reply was gone after leaving Conversations and coming back. THE RULING (Darko, 23 December,
// POS-1762/keep-the-draft-and-the-place, "yes to both"; Jetto's word): "the half-written reply is still there when you come back … Drafts are kept
// apart between households, as you proposed, and gone once sent."
//
// So the words are kept under the signed-in login the box's boot read from /me (`me.household`, the same login speaking-as.mjs keeps the chosen voice
// under), one entry per login, and only an entry kept under this same login comes back: another household's words are never put in this box. With the
// words goes the line they answer, as the office served it ({ id, handle, said }), and the view it was chosen in (the page's selected conversation, or
// the lists): a reply belongs to the conversation it was chosen in (CORE-117), so it comes back only to that view, and elsewhere the words come back
// alone, with the reply they were named (`lost`) for the page to say so. Nothing is retargeted.
//
// What is kept: the box's words, the reply and the view. Never a token, the /me answer, a name or anything the office did not serve on the line.
// Nothing here is sent anywhere. Pure: the page reads and writes the browser's storage, and treats a storage that keeps nothing as one that keeps
// nothing (the words then last this visit).

/** The storage prefix; an entry's key is this, ":", and the login. */
export const DRAFT_KEY = "pm.conversations.draft";
/** The most of the box's words kept: the box's own limit (its textarea's maxlength). */
export const DRAFT_MAX = 500;

const own = (o, k) => o != null && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k);
const loginOk = (login) => typeof login === "string" && login.length > 0 && login.length <= 200;
// an id as the office serves one on a line (room-drawing.mjs § sayKey's shape): a whole number, as a number or as its digits
const idOk = (id) => (typeof id === "number" && Number.isSafeInteger(id) && id >= 0) || (typeof id === "string" && /^\d{1,18}$/.test(id));
const viewOk = (v) => typeof v === "string" && v.length <= 300;

/** The storage key for this login's words, or null with no login to keep them under. */
export function draftKey(login) {
  return loginOk(login) ? DRAFT_KEY + ":" + login : null;
}

function replyOf(r) {
  if (!r || typeof r !== "object" || !own(r, "id") || !idOk(r.id)) return null;
  return { id: r.id, handle: String(r.handle ?? ""), said: String(r.said ?? "") };
}

/**
 * What to keep for this login, or null when there is nothing to keep (no login, or no words): the page then removes the entry.
 *
 * @param {{ login: string|null|undefined, text: string|null|undefined, reply?: {id: any, handle?: any, said?: any}|null, view?: string|null }} draft
 *   `text` is the box's words as they stand (kept as typed; only words that are all space count as none), `reply` the line they answer, `view` where it
 *   was chosen ("" for the lists)
 * @returns {string|null}
 */
export function draftText({ login, text, reply = null, view = null } = {}) {
  if (!loginOk(login) || typeof text !== "string" || !text.trim()) return null;
  const r = replyOf(reply);
  return JSON.stringify({ login, text: [...text].slice(0, DRAFT_MAX).join(""), ...(r ? { reply: r, view: viewOk(view) ? view : "" } : {}) });
}

/**
 * The kept words to put back for this login, or null. Only an entry kept under this same login, with words, comes back. Its reply comes back only to
 * the view it was chosen in; anywhere else `reply` is null and `lost` names the reply the words were for ({ handle, said }), so nothing is sent to
 * another line than the one the words answer.
 *
 * @param {string|null|undefined} kept  what the browser holds under draftKey(login)
 * @param {{ login: string|null|undefined, view: string|null|undefined }} now  this boot's login and the view on screen ("" for the lists)
 * @returns {{ text: string, reply: {id: any, handle: string, said: string}|null, lost: {handle: string, said: string}|null }|null}
 */
export function restoredDraft(kept, { login, view } = {}) {
  if (typeof kept !== "string" || !loginOk(login)) return null;
  let k;
  try { k = JSON.parse(kept); } catch { return null; }
  if (!k || typeof k !== "object" || !own(k, "login") || k.login !== login || typeof k.text !== "string" || !k.text.trim()) return null;
  const text = [...k.text].slice(0, DRAFT_MAX).join("");
  const r = own(k, "reply") ? replyOf(k.reply) : null;
  if (!r) return { text, reply: null, lost: null };
  const here = viewOk(view) ? view : "";
  if (viewOk(k.view) && k.view === here) return { text, reply: r, lost: null };
  return { text, reply: null, lost: { handle: r.handle, said: r.said } };
}

/**
 * Whether the entry kept for a login is still exactly the draft that was just said, its words AND the reply they answered, so that a say's success
 * removes only what it said: words typed since, another reply chosen since (even with the same words), or another household's entry are kept.
 *
 * @param {string|null|undefined} kept  what the browser holds under draftKey(login)
 * @param {string|null|undefined} login  the login the say was made under
 * @param {string} said  the box's words as they stood when the say was sent
 * @param {any} [replyId]  the id of the line the say answered, or null for a say that answered none
 */
export function keptIsSaid(kept, login, said, replyId = null) {
  if (typeof kept !== "string" || !loginOk(login) || typeof said !== "string") return false;
  let k;
  try { k = JSON.parse(kept); } catch { return false; }
  if (!k || typeof k !== "object" || k.login !== login || k.text !== [...said].slice(0, DRAFT_MAX).join("")) return false;
  const keptReply = own(k, "reply") && k.reply && typeof k.reply === "object" && idOk(k.reply.id) ? String(k.reply.id) : null;
  return keptReply === (replyId === null || replyId === undefined ? null : String(replyId));
}
