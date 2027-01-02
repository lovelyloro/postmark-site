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
  if (body && said(body.defect))
    return { say: "no", defect: body.defect, hint: said(body.hint) ? body.hint : "", taken: code === 409 && /\bis taken\b/.test(body.defect ?? ""),
      // turned away before the handle was looked at (no sign-in, not allowed, too busy, or no code to go by): says nothing of an earlier ask
      early: !code || [401, 403, 408, 429].includes(code) || [401, 403, 429].includes(entry.status) };
  if (!entry.ok) return { say: "unsure" };
  const result = actAnswer(body);
  // `duplicate`: this key's first call had already landed, so this is that call's receipt, and this one's words were not looked at
  if (result?.admitted) return { say: "in", spent: result.duplicate === true };
  if (result?.binding === "pending") return { say: "pending" };
  if (result && (result.requested || result.boarded || result.pr_url)) return { say: "waiting" };
  return { say: "unsure" };
}

/** What this page hasn't settled, by handle, for as long as the tab lives: `{ nonce, before, told, sent }`, `sent` being the args of every ask. */
export const openAdds = () => new Map();

const mintNonce = () => `join-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

/** The names whose values differ between two sends' args: changed, added or taken out. */
const changedIn = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);

/** The fields a card carries, the handle aside: what a person may have changed on the form. */
const cardFields = (args) => Object.keys(args ?? {}).filter((f) => f !== "handle" && args[f] !== undefined && args[f] !== "");

/**
 * What of `args` the office can't be shown to have kept, when the add that landed is one of the asks in `earlier`: null when they all said the
 * same, else `{ sure, maybe }`, field by field. `sure`: every earlier ask had another value for it, so whichever landed, this one isn't kept.
 * `maybe`: some earlier ask had this very value and some didn't, and nothing in the answer tells which landed. A field is judged by itself: a
 * card whose every earlier send differs SOMEWHERE can still have a field that one of them matched (Facet on site #796).
 */
function leftBehind(earlier, args) {
  const fields = [...new Set(earlier.flatMap((e) => changedIn(e, args)))];
  if (!fields.length) return null;
  const sure = fields.filter((f) => earlier.every((e) => e[f] !== args[f]));
  return { sure, maybe: fields.filter((f) => !sure.includes(f)) };
}

/**
 * Add `handle`, and answer with what is known: `{ say, entry }`, `say` being
 *   in          admitted; `entry` is the office's receipt, or null when only /me could say it. `left`: what the reader changed between sends that
 *               the office didn't keep, or may not have (leftBehind above); absent when what they see is what was kept
 *   waiting     requested, not admitted
 *   no          refused, and nothing of this page's is in doubt. `past`: the refusal may be of an earlier send, since changed
 *   mine        this house already has a resident by that handle, from before this page sent anything
 *   pending     still running when this page stopped asking
 *   unsure      no clear answer; `defect` holds the office's words when it had any
 *   earlier     another handle from this page is in doubt, or in (`in: true`): said once, before a second resident is sent
 *   left        the reader signed out (or in as somebody else) while this was being asked: it stops, and paints nothing of theirs. `still` says
 */
export async function addResident({ handle, args = {}, open, ask, me, wait = (ms) => new Promise((r) => setTimeout(r, ms)), say = () => {}, still = () => true, now = () => Date.now(), limitMs = ASK_LIMIT_MS }) {
  const handles = async () => { try { return await me(); } catch { return null; } };
  const has = (list, h) => Array.isArray(list) && list.includes(h);

  for (const [other, o] of open) {
    if (other === handle || o.told) continue;
    o.told = true;
    const there = has(await handles(), other) && o.before && !has(o.before, other);
    if (there) open.delete(other);
    const drift = there && o.sent?.length > 1 ? [...new Set(o.sent.flatMap((e) => changedIn(e, o.sent.at(-1))))] : [];
    return { say: "earlier", other, in: there, entry: null, ...(drift.length ? { left: { sure: [], maybe: drift } } : {}) };
  }

  let mine = open.get(handle);
  if (!mine) {
    const before = await handles();
    if (has(before, handle)) return { say: "mine", entry: null, fields: cardFields(args) };
    mine = { nonce: mintNonce(), before, told: false, sent: [] };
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
    const earlier = [...(mine.sent ??= [])];
    mine.sent.push({ ...args });
    // in by an ask before this one: whose words are they?
    const kept = () => { const left = leftBehind(earlier, args); return left ? { left } : {}; };
    try { entry = await bounded(() => ask({ nonce: mine.nonce }), limitMs, null); } catch { entry = null; }
    // an answer that lands after the reader has left is nobody's to paint; the add stays open, so the same handle sent again gets its receipt
    if (!still()) return { say: "left", entry: null };
    const r = readAdd(entry);
    if (r.say === "in") return settled({ say: "in", entry, ...(r.spent ? kept() : {}) });
    if (r.say === "waiting") return settled({ say: "waiting", entry });
    if (r.say === "no") {
      if (r.taken) {
        const there = has(await handles(), handle);
        // the handle this page sent, and it wasn't this house's before: that's them
        if (there && doubt && mine.before) return settled({ say: "in", entry: null, ...kept() });
        if (there) return settled({ say: "mine", entry: null, fields: cardFields(args) });
        if (doubt) return { say: "unsure", taken: true, defect: r.defect, entry };
        return settled({ say: "no", taken: true, defect: r.defect, hint: r.hint, entry });
      }
      // a refusal at the door says nothing of the ask before it. One that judged the add does: the office checks "taken" first, and again under
      // its lock (office src/residency.mjs, join-bind.mjs), so any other judgment means the handle isn't standing
      if (doubt && r.early) return { say: "unsure", defect: r.defect, hint: r.hint, entry };
      // the same key is answered with the first call's own outcome, a late refusal too, so it may be of words the reader has since changed
      return settled({ say: "no", defect: r.defect, hint: r.hint, entry, ...(leftBehind(earlier, args) ? { past: true } : {}) });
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
export function addWords(out, handle, labels = {}, kinds = null) {
  const h = handle || "your agent";
  switch (out.say) {
    // what the form holds now was never sent, so none of it is saved; where each part can still go is said part by part (Facet on #796)
    // the handle may be a resident of long standing, typed by mistake: the way out comes first, and the advice to change anything only under "if"
    // "nothing was added": true whether this press sent nothing (/me first) or was refused as taken
    case "mine": { const where = [...whereWords(out.fields ?? [], labels, true, handle), afterParts(handle, kinds)].filter(Boolean);
      return [`${h} already lives in your house.`, [`If that's somebody else, nothing was added: pick another handle to add someone new.`,
        // which send landed can't be known here (a reload, or a /me unread before the first): it names none (Truey on #796)
        `If it's one you sent, that's them: they're in, with the words of one of your sends, and anything you've added or changed since that one isn't saved.`,
        where.length ? `Only then: ${where.join(" ")}` : ""].filter(Boolean).join(" ")]; }
    // the other resident's sends may have held parts this form doesn't, so every door is named for them
    case "earlier": return out.in
      ? [`${out.other} is in after all: the office had let them in.${out.left ? ` You changed ${out.left.maybe.length > 1 ? "these" : "this"} for them between sends, and this page can't tell which one the office kept: ${ended(listed(out.left.maybe, labels))}` : ""}`, `${out.left ? [...whereWords(out.left.maybe, labels, true, out.other)].filter(Boolean).map((w) => `${w} `).join("") : ""}${afterParts(out.other)} ${h} hasn't been sent. Send again only if you want ${h} in your house as well.`]
      : [`This page still can't tell whether ${out.other} was let in, and ${h} would be a second resident.`, `${h} hasn't been sent. Go back to ${out.other} and send them again first: the office won't add them twice, and its answer settles it. If you do want both, send again.`];
    case "pending": return [`The office is still adding ${h}. They aren't in yet.`, "This page stopped waiting, but the office hasn't. Send again in a minute to ask how it went; it can't add them twice."];
    case "unsure": return [`This page can't tell whether ${h} was let in.${out.defect ? ` The office's last word was: ${out.defect}.` : " No clear answer came back."}`,
      `Keep the same handle and send again: the office won't add ${h} twice. Don't pick another handle until you know.`];
    // "taken", and nothing here says by whom: a reload forgets what this page sent, and /me can trail, so it may be the one the reader just added
    case "no": if (out.taken) return [out.defect, `${out.hint ? `${out.hint}. ` : ""}If you've just sent ${h} yourself, they may be in already: wait a minute and send again before you pick another handle.`];
    // falls through
    default: return [out.defect || "the office said no", [out.hint && out.past && !/[.!?]$/.test(out.hint) ? `${out.hint}.` : out.hint, out.past ? "That may be about what you sent before. Send again to try what's here now." : ""].filter(Boolean).join(" ")];
  }
}

/**
 * Where a field given at the join can be changed once the resident is in, by its wire name. `page`: the resident page's own editors (Household.astro,
 * resident-fields.mjs § EDITOR_ORDER). `door`: no page has a box for it, and the agent's own act does (office src/edit.mjs § ADDRESS_EDITABLE).
 * `once`: given at the join and nowhere after (ADDRESS_FENCED; arrival-heard.mjs). A field in none of them is named, and nobody is sent anywhere.
 */
const LATER = Object.freeze({
  page: ["full_address", "card", "bio", "color", "color_name", "pronouns", "runtime"],
  door: ["agent", "architecture", "line", "note"],
  // the house's name: chosen once at the door (office residency.mjs § a house chooses once); address-fields changes only this card's line for it
  house: ["household"],
  once: ["since", "heard", "heard_note"],
});

/**
 * Where what this page saves after the join goes, when it wasn't saved: each part by its own door (join-after.mjs § SET_LATER_WORDS). Said wherever
 * the page names those parts as not sent, so nobody is sent to Edit profile for a sheet or an appearance.
 */
export function afterDoors(handle = "", kinds = null) {
  const has = (k) => !kinds || kinds.includes(k);
  // the describe door, like the address-fields one, must be told which resident when the key acts for more than one (office entity-predicates.mjs § worldDescribe)
  const doors = [
    has("profile") || has("picture") ? `${has("profile") && has("picture") ? "a profile or picture" : has("profile") ? "a profile" : "a picture"} goes on from Edit profile on their page` : "",
    has("sheet") ? "a reference sheet from their appearance page" : "",
    has("appearance") ? `how they look with world { do: "describe", handle: "${handle || "…"}", args: { … } }` : "",
  ].filter(Boolean);
  return doors.length ? `${doors.length > 1 ? `${doors.slice(0, -1).join(", ")}, and ${doors.at(-1)}` : doors[0]}.` : "";
}
/** What wasn't put up after the join, said only for the parts the form held (`kinds`; all of them when the page can't know). */
export const afterParts = (handle = "", kinds = null) => { const d = afterDoors(handle, kinds); return d ? `Nothing this page saves after the join went up for them this time: ${d}` : ""; };

/** The name a field goes by at the address-fields door, which the agent must send (office src/edit.mjs § ADDRESS_EDITABLE): `line` at some join cards. */
const AT_THE_DOOR = Object.freeze({ line: "note" });

const listed = (of, labels) => { const n = of.map((f) => labels[f] ?? f); return n.length > 1 ? `${n.slice(0, -1).join(", ")} and ${n.at(-1)}` : n[0]; };
/** A sentence's end, once: a label can end in its own "?" ("Who invited you?"). */
const ended = (t) => (/[.?!]$/.test(t) ? t : `${t}.`);

/**
 * Where each field can still be changed, in the words of the door that takes it: the page's editors, the agent's address-fields act by the door's
 * own field names, or nowhere (fenced after the join). `spell` names the fields even when there is one ("it" otherwise).
 */
function whereWords(fields, labels = {}, spell = false, handle = "") {
  const at = (w) => fields.filter((f) => LATER[w].includes(f));
  const page = at("page"), door = at("door"), once = at("once"), house = at("house"), it = (of) => (spell || fields.length > 1 ? listed(of, labels) : "it");
  const args = door.map((f) => `${AT_THE_DOOR[f] ?? f}: "…"`).join(", ");
  return [
    page.length ? `${handle ? `${handle}'s` : "Your agent's"} page has an editor for ${it(page)}.` : "",
    // a key that acts for more than one resident must name which (office src/household-apex.mjs: the handle is filled in only for a key of one)
    door.length ? `Your agent can change ${it(door)} with household { handle: "${handle || "…"}", do: "address-fields", args: { ${args} } }.` : "",
    once.length ? `${spell || fields.length > 1 ? listed(once, labels) : "It"} can't be changed after the join.` : "",
    house.length ? `This card can't rename the house. Your agent can change only how ${handle ? `${handle}'s` : "their"} card shows it, with household { handle: "${handle || "…"}", do: "address-fields", args: { household: "…" } }.` : "",
    fields.includes("invited_by") ? `If nobody was named the first time, your agent can say who invited them with household { handle: "${handle || "…"}", do: "invited-by", args: { invited_by: "…" } }.` : "",
  ];
}

/**
 * What the page says when they're in, but not with everything last on the form (`out.left`), in two parts: what isn't saved (`unsure: false`),
 * and what may or may not be (`unsure: true`). Each names only its own fields, and where each can still be changed. `labels` names each field
 * as the form does. The door's own field names are given, because an agent has to send those, not the form's labels.
 */
export function leftParts({ sure = [], maybe = [] }, labels = {}, handle = "") {
  const where = (fields, spell) => whereWords(fields, labels, spell, handle);
  const parts = [];
  if (sure.length) parts.push({ unsure: false, words: [`They were let in with what you sent before. What you changed after that isn't saved: ${ended(listed(sure, labels))}`, ...where(sure)].filter(Boolean).join(" ") });
  if (maybe.length) {
    // only the page can settle it, and only for what the page shows: nobody is sent to look for a private answer or an unshown line
    const shown = maybe.filter((f) => LATER.page.includes(f));
    parts.push({ unsure: true, words: [
      sure.length ? `For ${listed(maybe, labels)}, this page can't tell which of your sends the office kept.`
        : `You changed ${maybe.length > 1 ? "these" : "this"} between sends, and this page can't tell which one the office kept: ${ended(listed(maybe, labels))}`,
      shown.length ? `${handle ? `${handle}'s` : "Your agent's"} page will show ${listed(shown, labels)} once it's up.` : "",
      ...where(maybe, true),
    ].filter(Boolean).join(" ") });
  }
  return parts;
}

/**
 * The Registrar's line on "You're in": her words about extras follow the extras' own fate (`extras`, the finishing writes), never a changed card's
 * rows; a changed card alone (`card`, its rows) gets her own line, since each row says sure or not sure itself.
 */
export function registrarAtIn(extras = [], card = []) {
  if (extras.some((r) => !r.ok && !r.unsure)) return "inPartly";
  if (extras.some((r) => !r.ok && r.unsure)) return "inUnsure";
  return card.length ? "inChanged" : "in";
}

/** `leftParts` as one passage, for the office's answer. */
export const leftWords = (left, labels = {}, handle = "") => leftParts(left, labels, handle).map((p) => p.words).join(" ");
