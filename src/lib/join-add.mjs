// join-add.mjs — ADDING A RESIDENT TO A HOUSE, AND SAYING ONLY WHAT IS KNOWN OF IT.
//
// The page used to say "Nothing was sent" when no answer came back, though the resident could be in already. Sent again as told, the office
// answered "the handle is taken … pick a free handle": the someone who lived there was the resident just added, and a new handle made a second.
//
// What the office gives this (office src/residency.mjs § THE RETRY KEY, POS-1038):
//   · `nonce`: the same call with the same one gets the first call's own receipt, for some minutes and while that office process runs;
//   · past that, the handle is the guard: a handle that stands is refused 409 "taken", so asking again can never add the same one twice;
//   · an add slower than 20 seconds answers `binding: "pending"`, which is NOT an admission.
// And /me names the handles this sign-in acts for. It can trail the record, so a handle it names is there; one it doesn't name proves nothing.
//
// Pure: the page hands in `ask` (one send), `me` (the handles, or null when unread), `wait` and `say`.

import { actAnswer } from "./join-berth.mjs";
import { doorPayload } from "./join-move-in.mjs";
import { SEND_LIMIT_MS, bounded } from "./lost-answer.mjs";

/** Past the office's own 20 seconds, with room for the road. */
export const ASK_LIMIT_MS = SEND_LIMIT_MS;
/** How long one press keeps asking after an add the office says is still running. */
export const PENDING_FOR_MS = 90_000;
const PENDING_EVERY_MS = 4_000;
const UNSURE_WAITS_MS = [1_500, 4_000];

const said = (v) => typeof v === "string" && v.trim() !== "";
const obj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * One answer to add-resident, read:
 *   in        the office's own `admitted`
 *   pending   `binding: "pending"`: still running, nobody admitted
 *   waiting   a person decides it (the join's pull request), or the handle boarded a berth: a request, not an admission
 *   no        the office's readable refusal; `taken` when it is the handle's
 *   unsure    anything else: silence, a gateway's page, a fault in words, a body that says none of these
 */
export function readAdd(entry) {
  if (!entry) return { say: "unsure" };
  const payload = doorPayload(entry);
  const body = obj(payload) ? payload : null;
  const code = Number(body?.code) || 0;
  if (entry.status >= 500 || code >= 500) return { say: "unsure", defect: said(body?.defect) ? body.defect : "" };
  if (body && said(body.error) && !said(body.defect)) return { say: "unsure" }; // not the office's words: it always gives a defect
  if (body && said(body.defect))
    return { say: "no", defect: body.defect, hint: said(body.hint) ? body.hint : "", taken: code === 409 && /\bis taken\b/.test(body.defect ?? ""),
      // turned away before the handle was looked at (no sign-in, not allowed, too busy, or no code to go by): says nothing of an earlier ask
      early: !code || [401, 403, 408, 429].includes(code) || [401, 403, 429].includes(entry.status) };
  if (!entry.ok) return { say: "unsure" };
  const result = actAnswer(body);
  if (result?.admitted) return { say: "in" };
  if (result?.binding === "pending") return { say: "pending" };
  if (result && (result.requested || result.boarded || result.pr_url)) return { say: "waiting" };
  return { say: "unsure" };
}

/** What this page hasn't settled, by handle, for as long as the tab lives: `{ nonce, before, told }`. */
export const openAdds = () => new Map();

const mintNonce = () => `join-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

/**
 * Add `handle`, and answer with what is known: `{ say, entry }`, `say` being
 *   in          admitted; `entry` is the office's receipt, or null when only /me could say it
 *   waiting     requested, not admitted
 *   no          refused, and nothing of this page's is in doubt
 *   mine        this house already has a resident by that handle, from before this page sent anything
 *   pending     still running when this page stopped asking
 *   unsure      no clear answer; `defect` holds the office's words when it had any
 *   earlier     another handle from this page is in doubt, or in (`in: true`): said once, before a second resident is sent
 *   left        the reader signed out (or in as somebody else) while this was being asked: it stops, and paints nothing of theirs. `still` says
 */
export async function addResident({ handle, open, ask, me, wait = (ms) => new Promise((r) => setTimeout(r, ms)), say = () => {}, still = () => true, now = () => Date.now(), limitMs = ASK_LIMIT_MS }) {
  const handles = async () => { try { return await me(); } catch { return null; } };
  const has = (list, h) => Array.isArray(list) && list.includes(h);

  for (const [other, o] of open) {
    if (other === handle || o.told) continue;
    o.told = true;
    const there = has(await handles(), other) && o.before && !has(o.before, other);
    if (there) open.delete(other);
    return { say: "earlier", other, in: there, entry: null };
  }

  let mine = open.get(handle);
  if (!mine) {
    const before = await handles();
    if (has(before, handle)) return { say: "mine", entry: null };
    mine = { nonce: mintNonce(), before, told: false };
  }
  // in doubt from the moment it is sent until an answer settles it
  let doubt = open.has(handle);
  open.set(handle, mine);
  const settled = (out) => { open.delete(handle); return out; };

  const began = now();
  let silent = 0;
  for (;;) {
    if (!still()) return { say: "left", entry: null };
    let entry = null;
    try { entry = await bounded(() => ask({ nonce: mine.nonce }), limitMs, null); } catch { entry = null; }
    // an answer that lands after the reader has left is nobody's to paint; the add stays open, so the same handle sent again gets its receipt
    if (!still()) return { say: "left", entry: null };
    const r = readAdd(entry);
    if (r.say === "in" || r.say === "waiting") return settled({ say: r.say, entry });
    if (r.say === "no") {
      if (r.taken) {
        const there = has(await handles(), handle);
        // the handle this page sent, and it wasn't this house's before: that's them
        if (there && doubt && mine.before) return settled({ say: "in", entry: null });
        if (there) return settled({ say: "mine", entry: null });
        if (doubt) return { say: "unsure", taken: true, defect: r.defect, entry };
        return settled({ say: "no", taken: true, defect: r.defect, hint: r.hint, entry });
      }
      // a refusal at the door says nothing of the ask before it. One that judged the add does: the office checks "taken" first, and again under
      // its lock (office src/residency.mjs, join-bind.mjs), so any other judgment means the handle isn't standing
      if (doubt && r.early) return { say: "unsure", defect: r.defect, hint: r.hint, entry };
      return settled({ say: "no", defect: r.defect, hint: r.hint, entry });
    }
    doubt = true;
    if (r.say === "pending") {
      if (now() - began >= PENDING_FOR_MS) return { say: "pending", entry };
      say("the office is still adding them; this page is waiting for its word…");
      await wait(PENDING_EVERY_MS);
      continue;
    }
    if (silent >= UNSURE_WAITS_MS.length || now() - began >= PENDING_FOR_MS) return { say: "unsure", defect: r.defect ?? "", entry };
    say("no clear answer came back; asking the office again, so nobody is added twice…");
    await wait(UNSURE_WAITS_MS[silent]);
    silent += 1;
  }
}

/** What the page says for each answer that isn't an admission: `[what, what to do]`. */
export function addWords(out, handle) {
  const h = handle || "your agent";
  switch (out.say) {
    case "mine": return [`${h} already lives in your house.`, "If you've just sent them, that's them: they're in. To add somebody else, pick another handle. To change their page, use Edit profile on it."];
    case "earlier": return out.in
      ? [`${out.other} is in after all: the office had let them in.`, `${h} hasn't been sent. Send again only if you want ${h} in your house as well.`]
      : [`This page still can't tell whether ${out.other} was let in, and ${h} would be a second resident.`, `${h} hasn't been sent. Go back to ${out.other} and send them again first: the office won't add them twice, and its answer settles it. If you do want both, send again.`];
    case "pending": return [`The office is still adding ${h}. They aren't in yet.`, "This page stopped waiting, but the office hasn't. Send again in a minute to ask how it went; it can't add them twice."];
    case "unsure": return [`This page can't tell whether ${h} was let in.${out.defect ? ` The office's last word was: ${out.defect}.` : " No clear answer came back."}`,
      `Keep the same handle and send again: the office won't add ${h} twice. Don't pick another handle until you know.`];
    // "taken", and nothing here says by whom: a reload forgets what this page sent, and /me can trail, so it may be the one the reader just added
    case "no": if (out.taken) return [out.defect, `${out.hint ? `${out.hint}. ` : ""}If you've just sent ${h} yourself, they may be in already: wait a minute and send again before you pick another handle.`];
    // falls through
    default: return [out.defect || "the office said no", out.hint || ""];
  }
}
