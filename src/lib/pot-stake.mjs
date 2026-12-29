// pot-stake.mjs — staking on a funding pot from its page, once (the Double-Dipping Damselfly, 2026-12-27).
//
// THE BUG. The fund page said "nothing was staked — try again shortly" whenever no readable answer came back. A stake the office had already made
// says the same thing, and a pot stake adds to the one before it, so trying again as told staked twice.
//
// THE SHAPE. Every stake is previewed first (the office's own `preview: true`, which moves nothing and answers what the resident holds, off the live
// ledger). Then the stake is sent. Its yes is the office's own; if the answer isn't clear, the page previews again and says what the ledger shows.
//
// NOTHING ELSE SETTLES IT (Truey's and Facet's reviews of site #767). The preview's numbers are the resident's stamps in all, not this pot's: three staked
// here while three come home from elsewhere changes neither. The town's books name the pot, but run behind the ledger by as long as they run behind.
// A slow stake waits its turn at the town's lock with no limit of its own. So no total, no book and no amount of time tells the page that a stake
// landed, or that it didn't, and it never says either.
//
// ONCE. A stake nobody could settle is remembered from before it is sent (triedKeeper), and from then on a press sends NOTHING: it says what the ledger and
// the books show now, and offers to send another anyway. Only that second, separate press (`again`) sends one, because only the reader can decide it.
//
// Where the office answers its preview's balance as `if_liquid`, the stake carries it back, and the office makes it only while that is still the
// balance. That is for what no page can see: a request the browser sends twice by itself. It is a balance, not a key, so it settles nothing either.
//
// What an answer says is office-write.mjs § officeSays' rule, read here for an act whose yes is `applied`, not a receipt.

import { sendAct, siteWriteHeaders } from "./office-write.mjs";

/** How long the page waits for a preview, and for the stake itself (it waits its turn at the town's lock). */
export const PREVIEW_LIMIT_MS = 20_000;
export const STAKE_LIMIT_MS = 45_000;
/** How long the page waits for the town's books. */
export const BOOKS_LIMIT_MS = 8_000;

const obj = (v) => (v && typeof v === "object" ? v : null);
const str = (v) => (typeof v === "string" && v.trim() ? v : null);
const count = (v) => (Number.isInteger(v) && v >= 0 ? v : null);

/** A no in words: a 4xx that says why. `town` is whether it's the office's own (see below); a gateway can answer 4xx in words too, after the office acted. */
export function refusalOf(r) {
  const j = obj(r?.body), defect = str(j?.defect) ?? str(j?.error);
  return !r?.unreachable && defect && r.status >= 400 && r.status < 500 ? { defect, hint: str(j.hint) ?? "", town: j.error === "bounce" || j.error === "rate" } : null;   // its doors' refusal, or its rate limit's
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
  match: (from, n) => `No clear answer came back. On the live ledger, exactly ${stamps(n)} moved from ${from}'s liquid stamps into a stake since, but it doesn't say which pot.`,
  same: (from, h) => `No clear answer came back, and ${from}'s stamps on the live ledger haven't changed: ${stamps(h.liquid)} liquid. It may still be on its way.`,
  moved: (from, h) => `No clear answer came back, and ${from}'s stamps have moved some other way since: ${stamps(h.liquid)} liquid and ${stamps(h.staked)} staked now.`,
  unread: "No clear answer came back, and the ledger couldn't be read just now either.",
  next: "This page won't send another by itself. Press stake again to see what the town's books show for this pot; they can run about fifteen minutes behind, sometimes longer.",
  forgets: "Your browser won't let this page keep a note of it, so after a reload, or in another tab, the page won't know about this stake.",
  refusedDoubt: "That's the answer to this press. A browser can send a press twice by itself, so the first may have gone through all the same.",
  notTown: "That may not be the town's own answer, so your stake may have gone through all the same.",
  open: "your last stake here never got a clear answer",
  openBody: (from, n, when) => `Nothing was sent just now. ${from}'s stake of ${stamps(n)} on this pot, ${when}, may have gone through, or may still be on its way.`,
  live: (from, h) => `Right now ${from} holds ${stamps(h.liquid)} liquid, with ${stamps(h.staked)} staked on everything.`,
  books: (from, at) => `The town's books show ${stamps(at)} from ${from} on this pot. They can run about fifteen minutes behind, sometimes longer.`,
  noBooks: "The town's books, which say what's on this pot, couldn't be read just now.",
  choose: "If your stake is there, you're done. Sending another could make it two.",
  other: "Another stake from this resident went out from a different tab just now, so nothing was sent from this one.",
  more: (from, was, now) => `${from}'s liquid stamps went down by more than that, from ${stamps(was)} to ${stamps(now)}. Give the town's books about fifteen minutes, then reload this page to see what's on this pot.`,
});

/** What is held now beside what was held before: "match" (moved by exactly that stake, on some pot) | "same" (the totals didn't change) | "moved". Words, never a verdict. */
export function movedBy(tried, now) {
  if (now.liquid === tried.liquid && now.staked === tried.staked) return "same";
  if (now.liquid === tried.liquid - tried.moves && now.staked === tried.staked + tried.moves) return "match";
  return "moved";
}

/**
 * The stakes nobody could settle, one a resident, kept for this pot across a reload, a closed tab and a new sign-in: who, which pot, how many stamps and
 * when, and no balances. `store` answers the browser's storage, and any call to it may throw (a private window, a full store). The page's own memory is
 * asked first, so a store that reads but won't write can't lose what this page knows; whichever of the two still holds one, it is unsettled.
 */
export function triedKeeper({ pot, store }) {
  const mem = new Map(), key = (from) => `pm.stake.${pot}.${from}`;
  const good = (t, from) => (obj(t) && t.from === from && t.pot === pot && count(t.stamps) && count(t.sent) !== null ? { from, pot, stamps: t.stamps, sent: t.sent } : null);
  const stored = (from) => { try { return good(JSON.parse(store().getItem(key(from))), from); } catch { return null; } };
  return {
    get: (from) => mem.get(from) ?? stored(from),
    /** Answers whether the browser kept it too (true when there was nothing to keep). */
    set(from, t) {
      if (t) mem.set(from, t); else mem.delete(from);
      try { if (t) store().setItem(key(from), JSON.stringify(t)); else store().removeItem(key(from)); } catch { /* the page's own memory, then */ }
      return !t || stored(from)?.sent === t.sent;
    },
  };
}

const whenOf = (ms) => new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * One press. `ask(args)` sends the household door's `stake` and answers as sendAct does. `last()` is this resident's stake nobody could settle, or null.
 * `books(from)` reads what the town's books show for them on this pot, or null when they can't be had. `again` is the reader's own word that another may go
 * out beside an unsettled one. `onSend(tried)` runs just before a stake goes out, with what to remember if the page never hears of it again, and answers
 * false when the browser wouldn't keep it.
 * Answers { kind: "verified" | "refused" | "unsure", title, body, coda, applied, tried, ask, doubt }: `applied` is what the office said moved, `tried` what is
 * still unsettled, `ask` that the page should offer `again`, `doubt` what the ledger holds while this pot's part isn't known. Never throws.
 */
async function decide({ ask, from, pot, title, n, again = false, last = () => null, books = async () => null, onSend = () => true, now: clock = Date.now, when = whenOf }, who) {
  const args = { from, pot, stamps: n };
  const look = async () => ask({ ...args, preview: true });
  const open = () => { const t = last(); return t && t.from === from && t.pot === pot ? t : null; };
  const same = open();
  const unsettled = async (t, lead = "") => {
    const [live, at] = await Promise.all([look().then(previewOf, () => null), Promise.resolve().then(() => books(from)).then(count, () => null)]);
    const body = [lead, POT_WORDS.openBody(who, t.stamps, when(t.sent)), live && POT_WORDS.live(who, live), at === null ? POT_WORDS.noBooks : POT_WORDS.books(who, at), POT_WORDS.choose];
    return { kind: "unsure", title: POT_WORDS.open, body: body.filter(Boolean).join(" "), coda: "", applied: 0, tried: t, ask: true, ...(live && !at ? { doubt: live } : {}) };
  };
  if (same && !again) return unsettled(same);

  const first = await look();
  const before = previewOf(first);
  if (!before) {
    const no = refusalOf(first);
    return { kind: "refused", title: no ? no.defect : POT_WORDS.unchecked, body: no ? no.hint : POT_WORDS.uncheckedBody, coda: "", applied: 0, tried: same };
  }
  if (before.moves === 0) return { kind: "refused", title: POT_WORDS.nothing, body: `${stamps(0)} staked from ${who} on ${title}.${before.reason ? ` ${before.reason}.` : ""}`, coda: "", applied: 0, tried: same };
  // another tab's press may have gone out while this one was looking
  const since = open();
  if (since && since.sent !== same?.sent) return unsettled(since, POT_WORDS.other);

  const mine = { from, pot, stamps: before.moves, sent: clock() };
  const coda = onSend(mine) === false ? POT_WORDS.forgets : "";
  const r = await ask({ ...args, ...(before.ifLiquid === null ? {} : { if_liquid: before.ifLiquid }) });
  const a = stakeOf(r);
  if (a) {
    let body = `${stamps(a.applied)} staked from ${who} on ${title}.`;
    if (a.applied !== n && str(a.reason)) body += ` ${a.reason}.`;
    if (count(a.balance_after) !== null) body += ` ${stamps(a.balance_after)} liquid left.`;
    // a browser can send a dropped request again by itself, and this can be the second one's yes
    if (count(a.balance_after) !== null && a.balance_after < before.liquid - a.applied) body += ` ${POT_WORDS.more(who, before.liquid, a.balance_after)}`;
    return { kind: a.applied > 0 ? "verified" : "refused", title: a.applied > 0 ? POT_WORDS.staked : POT_WORDS.nothing, body, coda: str(a.mode?.says) ?? "", applied: a.applied, tried: a.applied > 0 ? null : same };
  }
  const now = previewOf(await look());
  const how = now ? movedBy({ ...before }, now) : null;
  const no = refusalOf(r);
  // The office's refusal settles its own sending. It can also be the second sending's, of a press the first one made: `if_liquid` refuses exactly that (409), and moved or unread totals leave it open. So does a rate limit (429), which the second sending can meet while the first is on its way.
  if (no?.town && how === "same" && r.status !== 429 && !(before.ifLiquid !== null && r.status === 409)) return { kind: "refused", title: no.defect, body: no.hint, coda: "", applied: 0, tried: same };
  const said = how === "match" ? POT_WORDS.match(who, before.moves) : how === "same" ? POT_WORDS.same(who, now) : how === "moved" ? POT_WORDS.moved(who, now) : POT_WORDS.unread;
  if (no) return { kind: "refused", title: no.defect, body: [no.hint, no.town ? POT_WORDS.refusedDoubt : POT_WORDS.notTown, POT_WORDS.next].filter(Boolean).join(" "), coda, applied: 0, tried: mine, doubt: now ?? before };
  return { kind: "unsure", title: how === "match" ? POT_WORDS.found : POT_WORDS.unsure, body: `${said} ${POT_WORDS.next}`, coda, applied: 0, tried: mine, doubt: now ?? before };
}

/**
 * One press, as `decide` above settles it, with the resident's name apart from the words: `body` is the text, and `parts` is the same text cut where the
 * name goes, so the page can draw the site's one resident mention there. Only the page's own sentences are cut: the office's words come as they came.
 */
const WHO = "\u0001";
export async function stakeOnce(o) {
  const r = await decide(o, WHO);
  return { ...r, body: r.body.replaceAll(WHO, o.from), parts: r.body.split(WHO) };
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
