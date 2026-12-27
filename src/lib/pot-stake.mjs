// pot-stake.mjs — staking on a funding pot from its page, once (the Double-Dipping Damselfly, 2026-12-27).
//
// THE BUG. The fund page said "nothing was staked — try again shortly" whenever no readable answer came back. A stake the office had already made
// says the same thing, and a pot stake adds to the one before it, so trying again as told staked twice.
//
// THE SHAPE. Every stake is previewed first (the office's own `preview: true`, which moves nothing and answers what the resident holds, off the live
// ledger). Then the stake is sent, and if its answer isn't clear the page previews again and compares: the resident's stamps moved by exactly
// this stake, or they didn't. The estate read on this page can't do that job: it is the town index's copy, which can lag behind a stake
// (postmark-office household-stamps.mjs § BOOKS_SETTLING).
//
// ONCE. Where the office answers its preview's balance as `if_liquid`, the stake carries it back, and the office makes it only while that is
// still the balance. So a stake a browser sends twice by itself, or one that lands late after the page gave up on it, can't land beside another.
//
// What an answer says is office-write.mjs § officeSays' rule, read here for an act whose yes is `applied`, not a receipt.

import { sendAct } from "./office-write.mjs";

/** How long the page waits for a preview, and for the stake itself (it waits its turn at the town's lock). */
export const PREVIEW_LIMIT_MS = 20_000;
export const STAKE_LIMIT_MS = 45_000;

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
  unchecked: "nothing was staked: the page couldn't check first",
  uncheckedBody: "Every stake is checked against the live ledger before it's sent, and that check didn't come back. Try again shortly.",
  unsure: "not sure your stake went through",
  landed: (from, n, title) => `No clear answer came back, so this page asked the ledger: ${stamps(n)} moved from ${from}'s liquid stamps into a stake. That's your stake on ${title}.`,
  earlier: (from, n, title) => `Your last try did go through: ${stamps(n)} from ${from} on ${title}. Nothing more was staked just now. Press stake again if you want to add to it.`,
  notYet: (from, h) => `No clear answer came back, and the ledger doesn't show it yet: ${from} still holds ${stamps(h.liquid)} liquid. It may still be on its way.`,
  moved: (from, h) => `No clear answer came back, and ${from}'s stamps have moved some other way since: ${stamps(h.liquid)} liquid and ${stamps(h.staked)} staked now.`,
  movedSince: (from, h) => `Your last try got no clear answer, and ${from}'s stamps have moved since by some other amount: ${stamps(h.liquid)} liquid and ${stamps(h.staked)} staked now. Nothing more was sent just now.`,
  refusedUnread: "That's the answer to this press. The ledger couldn't be read just now to check for one sent before it; press stake again and the page checks that first.",
  unread: "No clear answer came back, and the ledger couldn't be read just now either.",
  again: "Press stake again in a moment: the page checks the ledger first, and won't send it if the first one landed.",
  look: "Check who has staked on this pot before you press again.",
});

/** Did the stake `tried` ({ from, liquid, staked, moves }) land, by what is held now? "yes" | "no" | "moved". */
export function landedBy(tried, now) {
  if (now.liquid === tried.liquid && now.staked === tried.staked) return "no";
  if (now.liquid === tried.liquid - tried.moves && now.staked === tried.staked + tried.moves) return "yes";
  return "moved";
}

/**
 * One press. `ask(args)` sends the household door's `stake` and answers as sendAct does; `tried` is the last press nobody could settle, or null.
 * Answers { kind: "verified" | "refused" | "unsure", title, body, coda, applied, tried }: `applied` is what is known to have moved, `tried` what to hand
 * the next press. Never throws.
 */
export async function stakeOnce({ ask, from, pot, title, n, tried = null }) {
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
  if (settled === "yes") return { kind: "verified", title: POT_WORDS.staked, body: POT_WORDS.earlier(from, same.moves, title), coda: "", applied: same.moves, tried: null };
  if (settled === "moved") return { kind: "unsure", title: POT_WORDS.unsure, body: `${POT_WORDS.movedSince(from, before)} ${POT_WORDS.look}`, coda: "", applied: 0, tried: null };
  if (before.moves === 0) return { kind: "refused", title: POT_WORDS.nothing, body: `${stamps(0)} staked from ${from} on ${title}.${before.reason ? ` ${before.reason}.` : ""}`, coda: "", applied: 0, tried: null };

  const r = await ask({ ...args, ...(before.ifLiquid === null ? {} : { if_liquid: before.ifLiquid }) });
  const a = stakeOf(r);
  if (a) {
    let body = `${stamps(a.applied)} staked from ${from} on ${title}.`;
    if (a.applied !== n && str(a.reason)) body += ` ${a.reason}.`;
    if (count(a.balance_after) !== null) body += ` ${stamps(a.balance_after)} liquid left.`;
    return { kind: a.applied > 0 ? "verified" : "refused", title: a.applied > 0 ? POT_WORDS.staked : POT_WORDS.nothing, body, coda: str(a.mode?.says) ?? "", applied: a.applied, tried: null };
  }
  // a refusal, or nobody's answer: either way the ledger is asked, because a refusal can be the second sending's, of a stake the first one made
  const now = previewOf(await look());
  const mine = { from, pot, liquid: before.liquid, staked: before.staked, moves: before.moves };
  const how = now && landedBy(mine, now);
  if (how === "yes") return { kind: "verified", title: POT_WORDS.staked, body: POT_WORDS.landed(from, before.moves, title), coda: "", applied: before.moves, tried: null };
  const no = refusalOf(r);
  // (a refusal settles only its own sending: a press before it that nobody could settle stays unsettled, and so does this one while the ledger can't be read)
  if (no) return { kind: "refused", title: no.defect, body: now ? no.hint : POT_WORDS.refusedUnread, coda: "", applied: 0, tried: now ? (how === "no" ? same : null) : mine };
  const body = how === "no" ? `${POT_WORDS.notYet(from, now)} ${POT_WORDS.again}` : how === "moved" ? `${POT_WORDS.moved(from, now)} ${POT_WORDS.look}` : `${POT_WORDS.unread} ${POT_WORDS.again}`;
  return { kind: "unsure", title: POT_WORDS.unsure, body, coda: "", applied: 0, tried: how === "moved" ? null : mine };
}

/** The page's `ask`: one act through the site's one write path, bounded. */
export const askOffice = ({ base, token, fetchImpl = globalThis.fetch }) => (args) =>
  sendAct({ base, door: "household", body: { do: "stake", args }, token, fetchImpl, limitMs: args.preview ? PREVIEW_LIMIT_MS : STAKE_LIMIT_MS });

// ── THE PAYMENT CHECK (the same page's other box) ───────────────────────────
//
// A lost answer said "nothing was recorded". The town records a transaction once and refuses it by name after that (postmark-office fund.mjs), so checking
// again is always safe, and it is how a payer finds out. The box is an inline script and can't import, so it restates these words; the test holds them equal.
export const VERIFY_LIMIT_MS = 60_000;
export const VERIFY_UNSURE = Object.freeze({
  title: "not sure your payment was recorded",
  body: "No clear answer came back from the town. Your payment is on the chain either way. Check it again in a moment: a payment is only ever recorded once, so if the town says it already has it, it's done.",
});
