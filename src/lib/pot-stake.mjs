// pot-stake.mjs — staking on a funding pot from its page, once (the Double-Dipping Damselfly, 2026-12-27).
//
// THE BUG. The fund page said "nothing was staked — try again shortly" whenever no readable answer came back. A stake the office had already made
// says the same thing, and a pot stake adds to the one before it, so trying again as told staked twice.
//
// THE SHAPE. Every stake is previewed first (the office's own `preview: true`, which moves nothing and answers what the resident holds, off the live
// ledger). Then the stake is sent, and if its answer isn't clear the page previews again and compares: the resident's stamps moved by exactly
// this stake, or they didn't. Those are the resident's stamps in all, not this pot's, so even an exact match is "it looks like it landed", never a yes:
// the page doesn't count it (Facet's review of site #767). WHICH POT is in the town's books, the resident's own estate read, which run up to a quarter
// of an hour behind; so the next press looks there, and sends nothing until they show it here or have had time to and don't. (The list of who has staked
// on this page is baked when the site is built, so it can be older still, and nobody is sent to it to decide.) The estate read on this page can't do that job: it is the town index's copy, which can lag behind a stake
// (postmark-office household-stamps.mjs § BOOKS_SETTLING).
//
// ONCE. Where the office answers its preview's balance as `if_liquid`, the stake carries it back, and the office makes it only while that is
// still the balance. So a stake a browser sends twice by itself, or one that lands late after the page gave up on it, can't land beside another.
//
// WHERE THE OFFICE DOESN'T OFFER THAT YET, nothing there stops a slow stake from landing after the page has looked: it waits its turn at the town's
// lock with no limit of its own. So a stake sent without the condition and never settled HOLDS the next one for HOLD_MS: a press in that time looks
// again and sends nothing (Truey's review of site #767, F1). When the time is up that press still sends nothing: it says the ledger never showed the
// first one, and only a press after that goes out. It is the lost stake's own condition that counts, not the next one's: an office that
// learned `if_liquid` in between still can't hold back a stake sent without it. The page remembers the press from before it is sent (triedKeeper), so
// a reload, another tab or a new sign-in doesn't forget it.
//
// What an answer says is office-write.mjs § officeSays' rule, read here for an act whose yes is `applied`, not a receipt.

import { sendAct, siteWriteHeaders } from "./office-write.mjs";

/** How long the page waits for a preview, and for the stake itself (it waits its turn at the town's lock). */
export const PREVIEW_LIMIT_MS = 20_000;
export const STAKE_LIMIT_MS = 45_000;
/**
 * How long a stake nobody could settle, sent without the office's condition, keeps the next one from being sent. Longer than the page waits, because
 * the office goes on after the page gives up: up to 30 s for the town's lock, then the act. Five minutes is as long as the site's own proxy waits.
 */
export const HOLD_MS = 5 * 60_000;
/** How long the town's books may take to show a stake: the index folds the ledger every fifteen minutes, and takes a little to do it. */
export const BOOKS_MS = 20 * 60_000;
/** How long the page waits for them. */
export const BOOKS_LIMIT_MS = 8_000;
/** How long the page remembers one at all: by then a stake that landed shows in the town's own books. */
export const KEEP_MS = 60 * 60_000;

const obj = (v) => (v && typeof v === "object" ? v : null);
const str = (v) => (typeof v === "string" && v.trim() ? v : null);
const count = (v) => (Number.isInteger(v) && v >= 0 ? v : null);

/** A no is the office's own readable refusal: a 4xx with its words. */
export function refusalOf(r) {
  const j = obj(r?.body), defect = str(j?.defect) ?? str(j?.error);
  return !r?.unreachable && defect && !(r.status >= 500) ? { defect, hint: str(j.hint) ?? "" } : null;
}

/** The act's own answer, out of the household door's envelope ({ did, result }), or null when this isn't one. */
const resultOf = (r) => (r?.ok && !r.unreachable && str(obj(r.body)?.did) ? obj(r.body.result) : null);

/** What a preview says: what is held now, what would move and why, and the condition the office offers; or null when it isn't one. */
export function previewOf(r) {
  const a = resultOf(r), held = obj(a?.stamps?.you_hold);
  if (a?.preview !== true || !held || held.unread) return null;
  const liquid = count(held.liquid), staked = count(held.staked), moves = count(a.stamps.this_act?.stamps);
  if (liquid === null || staked === null || moves === null) return null;
  return { liquid, staked, moves, reason: str(a.stamps.this_act.reason), ifLiquid: count(a.if_liquid) };
}

/** A stake's yes: `applied`, the stamps that moved (0 is an answer too: nothing did, and why). */
export function stakeOf(r) {
  const a = resultOf(r);
  return a && a.preview !== true && count(a.applied) !== null ? a : null;
}

const stamps = (n) => `${n}✦`;
export const POT_WORDS = Object.freeze({
  staked: "staked — your escrow is on the ledger",
  nothing: "nothing staked",
  unchecked: "nothing was sent: the page couldn't check first",
  found: "it looks like your stake landed",
  uncheckedBody: "Every stake is checked against the live ledger before it's sent, and that check didn't come back. Try again shortly.",
  unsure: "not sure your stake went through",
  landed: (from, n) => `No clear answer came back, so this page asked the ledger: exactly ${stamps(n)} moved from ${from}'s liquid stamps into a stake. ${POT_WORDS.which}`,
  which: "It can't tell yet if that was on this pot: the town's books say which, and they can run about fifteen minutes behind. Press stake again later, and this page looks for it there before it sends anything.",
  placed: (from, n, was, at) => `Nothing was sent just now, because your last try is there: the town's books show ${stamps(at)} from ${from} on this pot, up from ${stamps(was)}. Press stake again if you want to add to it.`,
  since: (from, n, how, h) => how === "match" ? `Since your last try, exactly ${stamps(n)} moved from ${from}'s liquid stamps into a stake`
    : `Your last try got no clear answer, and ${from}'s stamps have moved since by some other amount (${stamps(h.liquid)} liquid and ${stamps(h.staked)} staked now)`,
  settling: (at) => at === null ? "The town's books say which pot, and couldn't be read just now." : `The town's books don't show it on this pot yet, and they can run about fifteen minutes behind.`,
  elsewhere: (from, at) => `The town's books have had time to catch up, and show ${stamps(at)} from ${from} on this pot, no more than before your last try. If you still want to stake here, press again and this page will send it.`,
  shown: (from, at) => `The town's books have had time to catch up, and show ${stamps(at)} from ${from} on this pot. If that includes your last try, you're done. If it doesn't, press again and this page will send it.`,
  gone: (from, h) => `Nothing was sent just now. The live ledger still doesn't show your last try, so it most likely never arrived: ${from} holds ${stamps(h.liquid)} liquid and ${stamps(h.staked)} staked. If you still want to stake, press again and this page will send it.`,
  notYet: (from, h) => `No clear answer came back, and the ledger doesn't show it yet: ${from} still holds ${stamps(h.liquid)} liquid. It may still be on its way.`,
  moved: (from, h) => `No clear answer came back, and ${from}'s stamps have moved some other way since: ${stamps(h.liquid)} liquid and ${stamps(h.staked)} staked now.`,
  refusedUnread: "That's the answer to this press. The ledger couldn't be read just now to check for one sent before it; press stake again and the page checks that first.",
  unread: "No clear answer came back, and the ledger couldn't be read just now either.",
  again: "Press stake again in a moment: the page checks the ledger first, and won't send it if the first one landed.",
  // no condition at the office: nothing but time says the first one isn't still coming
  wait: "The first one could still land, so this page won't send another for five minutes. Press stake again to have it look.",
  for: (left) => `this page won't send another for ${left <= 60_000 ? "about a minute" : `about ${Math.ceil(left / 60_000)} minutes`}.`,
  held: (from, h, left) => `Nothing was sent just now. Your last try got no clear answer and could still land, so ${POT_WORDS.for(left)} ${from} holds ${stamps(h.liquid)} liquid and ${stamps(h.staked)} staked now. Press stake again to look again.`,
  more: (from, was, now) => `${from}'s liquid stamps went down by more than that, from ${stamps(was)} to ${stamps(now)}. Give the town's books about fifteen minutes, then reload this page to see what's on this pot.`,
});

/** What is held now beside what was held before `tried`: "match" (moved by exactly that stake, on some pot) | "no" (nothing moved) | "moved" (some other way). */
export function landedBy(tried, now) {
  if (now.liquid === tried.liquid && now.staked === tried.staked) return "no";
  if (now.liquid === tried.liquid - tried.moves && now.staked === tried.staked + tried.moves) return "match";
  return "moved";
}

/**
 * The presses nobody could settle, one a resident, kept for this pot across a reload, a closed tab and a new sign-in. `store` answers the browser's storage
 * and may throw (a private window); then it's this page's memory only. What comes back is checked, and dropped once it's older than KEEP_MS.
 */
export function triedKeeper({ pot, store, now = Date.now }) {
  const mem = new Map(), key = (from) => `pm.stake.${pot}.${from}`;
  const good = (t, from) => obj(t) && t.from === from && t.pot === pot && [t.liquid, t.staked, t.moves, t.sent].every((n) => count(n) !== null) && Math.abs(now() - t.sent) < KEEP_MS ? t : null;
  return {
    get(from) {
      let t = mem.get(from) ?? null;
      try { t = JSON.parse(store().getItem(key(from))); } catch { /* memory, then */ }
      return good(t, from);
    },
    set(from, t) {
      if (t) mem.set(from, t); else mem.delete(from);
      try { if (t) store().setItem(key(from), JSON.stringify(t)); else store().removeItem(key(from)); } catch { /* memory, then */ }
    },
  };
}

/**
 * One press. `ask(args)` sends the household door's `stake` and answers as sendAct does; `tried` is this resident's last press nobody could settle, or
 * null. `onPot` is what the books this page has show for them here, and `books(from)` reads that again, or null when it can't be had. `onSend(tried)` runs just before a stake goes out, with what to remember if the page never hears of it again.
 * Answers { kind: "verified" | "refused" | "unsure", title, body, coda, applied, tried }: `applied` is what the office said moved, `tried` what to hand
 * the next press, `doubt` what the ledger holds after a match nobody can place on this pot. Never throws.
 */
export async function stakeOnce({ ask, from, pot, title, n, tried = null, onPot = null, books = async () => null, onSend = () => {}, now: clock = Date.now }) {
  const args = { from, pot, stamps: n };
  const look = async (a = args) => ask({ ...a, preview: true });
  const first = await look();
  const before = previewOf(first);
  if (!before) {
    const no = refusalOf(first);
    if (no) return { kind: "refused", title: no.defect, body: no.hint, coda: "", applied: 0, tried };
    return { kind: "refused", title: POT_WORDS.unchecked, body: POT_WORDS.uncheckedBody, coda: "", applied: 0, tried };
  }
  // the press before this one was never settled: the ledger settles it now, and a stake that landed is not sent again
  const same = tried && tried.from === from && tried.pot === pot ? tried : null;
  const settled = same && landedBy(same, before);
  const left = same?.hold ? HOLD_MS - (clock() - same.sent) : 0;
  const nothing = (body, more = {}) => ({ kind: "unsure", title: POT_WORDS.unsure, body, coda: "", applied: 0, tried: null, ...more });
  if (settled === "match" || settled === "moved") {
    let at = null;
    try { at = count(await books(from)); } catch { at = null; }
    const title = settled === "match" ? POT_WORDS.found : POT_WORDS.unsure, since = `Nothing was sent just now. ${POT_WORDS.since(from, same.moves, settled, before)}`;
    if (at !== null && same.onPot !== null && at >= same.onPot + same.moves) return nothing(POT_WORDS.placed(from, same.moves, same.onPot, at), { title: POT_WORDS.found });
    const wait = BOOKS_MS - (clock() - same.sent);
    if (wait > 0 || at === null) return nothing(`${since}. ${POT_WORDS.settling(at)} ${wait > 0 ? `Until they do, ${POT_WORDS.for(wait)}` : "Press stake again to look again."}`, { title, tried: same, doubt: before });
    return nothing(`${since}. ${(same.onPot === null ? POT_WORDS.shown : POT_WORDS.elsewhere)(from, at)}`);
  }
  if (left > 0) return nothing(POT_WORDS.held(from, before, left), { tried: same });
  if (same?.hold) return nothing(POT_WORDS.gone(from, before));
  if (before.moves === 0) return { kind: "refused", title: POT_WORDS.nothing, body: `${stamps(0)} staked from ${from} on ${title}.${before.reason ? ` ${before.reason}.` : ""}`, coda: "", applied: 0, tried: null };

  const mine = { from, pot, liquid: before.liquid, staked: before.staked, moves: before.moves, onPot: count(onPot), sent: clock(), hold: before.ifLiquid === null };
  onSend(mine);
  const r = await ask({ ...args, ...(before.ifLiquid === null ? {} : { if_liquid: before.ifLiquid }) });
  const a = stakeOf(r);
  if (a) {
    let body = `${stamps(a.applied)} staked from ${from} on ${title}.`;
    if (a.applied !== n && str(a.reason)) body += ` ${a.reason}.`;
    if (count(a.balance_after) !== null) body += ` ${stamps(a.balance_after)} liquid left.`;
    // a browser can send a dropped request again by itself, and this can be the second one's yes
    if (count(a.balance_after) !== null && a.balance_after < before.liquid - a.applied) body += ` ${POT_WORDS.more(from, before.liquid, a.balance_after)}`;
    return { kind: a.applied > 0 ? "verified" : "refused", title: a.applied > 0 ? POT_WORDS.staked : POT_WORDS.nothing, body, coda: str(a.mode?.says) ?? "", applied: a.applied, tried: null };
  }
  // a refusal, or nobody's answer: either way the ledger is asked, because a refusal can be the second sending's, of a stake the first one made
  const now = previewOf(await look());
  const how = now && landedBy(mine, now);
  if (how === "match") return { kind: "unsure", title: POT_WORDS.found, body: POT_WORDS.landed(from, before.moves), coda: "", applied: 0, tried: mine, doubt: now };
  const no = refusalOf(r);
  // (a refusal settles only its own sending: a press before it that nobody could settle stays unsettled, and so does this one while the ledger can't be read)
  if (no) return { kind: "refused", title: no.defect, body: now ? no.hint : POT_WORDS.refusedUnread, coda: "", applied: 0, tried: now ? (how === "no" ? same : null) : { ...mine, hold: false } };
  const next = how === "moved" ? POT_WORDS.which : mine.hold ? POT_WORDS.wait : POT_WORDS.again;
  const body = `${how === "no" ? POT_WORDS.notYet(from, now) : how === "moved" ? POT_WORDS.moved(from, now) : POT_WORDS.unread} ${next}`;
  return { kind: "unsure", title: POT_WORDS.unsure, body, coda: "", applied: 0, tried: mine, ...(how === "moved" ? { doubt: now } : {}) };
}

/** The page's `ask`: one act through the site's one write path, bounded. */
export const askOffice = ({ base, token, fetchImpl = globalThis.fetch }) => (args) =>
  sendAct({ base, door: "household", body: { do: "stake", args }, token, fetchImpl, limitMs: args.preview ? PREVIEW_LIMIT_MS : STAKE_LIMIT_MS });

/** What an estate read shows of `from`'s stamps on `pot`, or null when it doesn't say. */
export function onPotOf(estate, from, pot) {
  const row = Array.isArray(estate?.residents) ? estate.residents.find((x) => x?.handle === from) : null;
  return Array.isArray(row?.escrow?.by_pot) ? row.escrow.by_pot.filter((x) => x?.pot === pot).reduce((n, x) => n + (Number(x.staked) || 0), 0) : null;
}

/** The estate, read again: the town's books as they are now, or null when they can't be had in time. */
export async function askBooks({ base, token, fetchImpl = globalThis.fetch, limitMs = BOOKS_LIMIT_MS }) {
  let timer = null;
  const ask = (async () => { const res = await fetchImpl(base + "/household?read=stamps", { headers: siteWriteHeaders(token), cache: "no-store" }); const j = res.ok ? await res.json() : null; return Array.isArray(j?.residents) && !j.error ? j : null; })().catch(() => null);
  const limit = new Promise((done) => { timer = setTimeout(() => done(null), limitMs); });
  try { return await Promise.race([ask, limit]); } finally { clearTimeout(timer); }
}

// ── THE PAYMENT CHECK (the same page's other box) ───────────────────────────
//
// A lost answer said "nothing was recorded". The town records a transaction once and refuses it by name after that (postmark-office fund.mjs), so checking
// again is always safe, and it is how a payer finds out. The box is an inline script and can't import, so it restates these words; the test holds them equal.
export const VERIFY_LIMIT_MS = 60_000;
export const VERIFY_UNSURE = Object.freeze({
  title: "not sure your payment was recorded",
  body: "No clear answer came back from the town. Your payment is on the chain either way. Check it again in a moment: a payment is only ever recorded once, so if the town says it already has it, it's done.",
});
