// letter-send.mjs — a letter from the site, sent once (the Carbon-Copy Cricket, 2026-12-28).
//
// THE BUG. When no readable answer came back, both letter boxes said "Nothing was sent", though the letter could be in the outbox. Sent again as told,
// the office refused it ("a letter with this id already exists today: change the title"), and with the title changed the friend got two. An answer that
// wasn't the office's, with a 202 on it, read as "Accepted".
//
// WHAT AN ANSWER SAYS. Yes is the office's own: a 2xx naming the letter. No is its own readable 4xx, and settles only the press it answers. Everything
// else, any 5xx included, is not sure, and then the page looks before it speaks.
//
// ONCE. Every letter carries a key (`nonce`), and the office answers a key it already holds with the first receipt, writing nothing (postmark-office
// town-mail.mjs § THE IDEMPOTENCY SEAM). It holds the key until a boat takes the letter; after that the letter's id is the guard, and an id is one a
// friend, a title and a TOWN day. So the same letter can't go twice until a boat has sailed AND the town's day has turned (`guarded`). Past that the page
// sends nothing until it has looked, and once more says what it saw and leaves it to the reader.
//
// WHERE IT LOOKS. What hasn't sailed: the sender's own `mail`, view `pending` (it names the friend, title and time, not the words). What has: the
// letter list by id, words and all. Neither opens a letter, so nobody's mail is marked read.
//
// A CHANGED LETTER is another letter, with its own key. If the one before it was never settled the page looks for that one first, because that is
// how one friend came to get two.

import { siteWriteHeaders } from "./office-write.mjs";

export const SEND_LIMIT_MS = 45_000;
export const LOOK_LIMIT_MS = 8_000;
/** How long a letter nobody heard back about can still be landing: as long as the site's own proxy waits. */
export const LANDING_MS = 5 * 60_000;
/** How long an unsettled letter is remembered. */
export const KEEP_MS = 3 * 86_400_000;
/** How long after a boat a letter it took may show in neither place the page looks. The outbox lets go of it at once; the letter list has it at the
 *  office's next index pass (:05, :20, :35, :50), so five minutes when all is well, and this leaves room for a pass that's missed. */
export const SORTING_MS = 30 * 60_000;
const SKEW_MS = 2 * 60_000, EDGE_MS = 5 * 60_000, KEPT = 5;

const obj = (v) => (v && typeof v === "object" ? v : null);
const str = (v) => (typeof v === "string" && v.trim() ? v : null);

// ── the letter ──────────────────────────────────────────────────────────────

const plain = (s) => String(s ?? "").replace(/\r\n?/g, "\n").trim();
/** A short fingerprint, so the browser keeps no copy of the words it is watching for (cyrb53). */
export function sumOf(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const letterSum = (p) => sumOf(JSON.stringify([p.from, p.to, p.title, p.thread, plain(p.body), p.stake_topic ?? null, p.stake_candidate ?? null, p.stake_stamps ?? null]));

/** The office's own slug and town day (postmark-office write.mjs § slugify, letterDate), to ask for a letter by the id it would have. */
export const slugOf = (title) => String(title ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "letter";
export const townDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
const BOAT_MS = 12 * 3_600_000;   // 00:00 and 12:00 UTC
const boatAfter = (ms) => (Math.floor(ms / BOAT_MS) + 1) * BOAT_MS;

/** Whether the office is sure to know this try if it's sent again: no boat since, or still the same town day. */
export const guarded = (t, now) => now + EDGE_MS < boatAfter(t.sent) || (townDay(t.sent) === townDay(now + EDGE_MS));

/** Minutes left while the boat this try would be on is still being sorted, or 0. A try that landed late may be on the boat after. */
export const sortingLeft = (t, now) => Math.max(0, ...[t.sent, t.sent + LANDING_MS].map(boatAfter)
  .filter((boat) => now + EDGE_MS >= boat).map((boat) => Math.ceil((boat + SORTING_MS - now) / 60_000)));

// ── the office's answer ─────────────────────────────────────────────────────

export function answerOf(r) {
  if (!r || r.unreachable) return { say: "unsure" };
  const j = obj(r.body), defect = str(j?.defect) ?? (j?.error !== "bounce" ? str(j?.error) : null);
  if (r.status >= 200 && r.status < 300 && !defect && str(j?.letter_id)) return { say: "yes", id: j.letter_id, crossing: str(j.expected_crossing), again: j.duplicate === true };
  if (r.status >= 400 && r.status < 500 && defect) return { say: "no", status: r.status, defect, hint: str(j.hint) ?? "" };
  return { say: "unsure" };
}

// ── what to say ─────────────────────────────────────────────────────────────

const called = (t) => `“${t.title}”`;
export const LETTER_WORDS = Object.freeze({
  unsure: "not sure your letter was sent",
  notYet: "No clear answer came back, and your outbox doesn't show it yet. It may still be on its way. Your words are safe here. Press Send again in a moment, without changing anything: the office knows it's the same letter and won't take it twice.",
  unread: "No clear answer came back, and your outbox couldn't be read just now either. Your words are safe here. Press Send again in a moment, without changing anything: the office knows it's the same letter and won't take it twice.",
  held: "nothing was sent just now",
  gone: (t) => `Your last try at ${called(t)} got no clear answer. A boat has sailed since, and it isn't in your outbox or in the town's mail, so it most likely never arrived. Press Send again and it will go.`,
  sorting: (t, minutes) => `Your last try at ${called(t)} got no clear answer, and a boat is only just crossing. For up to half an hour a letter it took can be out of your outbox and not yet in the town's mail, so this page can't tell if yours went. Your words are safe here. Press Send again in about ${minutes} ${minutes === 1 ? "minute" : "minutes"} and it will look again.`,
  cantLook: (t) => `Your last try at ${called(t)} got no clear answer. A boat has sailed since, and the town's mail can't be read just now to see if it went. Try again shortly; if you know it didn't arrive, press Send again and it will go.`,
  twin: (t) => `Your last try at ${called(t)} got no clear answer. A letter with that title did go to ${t.to} that day, but not word for word this one. If it isn't yours, press Send again and this one will go.`,
  before: (t) => `Your earlier letter to ${t.to}, ${called(t)}, went through after all. If you want this one to go as well, press Send again.`,
  beforeLanding: (t) => `Your earlier letter to ${t.to}, ${called(t)}, got no clear answer and could still go through. If you want this one to go as well, press Send again.`,
  beforeUnread: (t) => `Your earlier letter to ${t.to}, ${called(t)}, got no clear answer, and your outbox can't be read just now to see if it went. If you want this one to go as well, press Send again.`,
  already: (t) => `The office already has a letter to ${t.to} called ${called(t)} today, and your last try at this one got no clear answer, so it's most likely this letter. Check your outbox before you change the title: a new title makes a second letter.`,
  landed: "No clear answer came back at first, so this page looked:",
});

// ── what the browser remembers ──────────────────────────────────────────────

/** The unsettled letters from one resident to another, newest last: kept across a reload, another tab and a new sign-in. `store()` may throw; then it's this page's memory. */
export function triedKeeper({ store, now = Date.now }) {
  const TRIED = "pm.letter.tried.", mem = new Map(), key = (p) => `${TRIED}${p.from}.${p.to}`;
  const good = (t) => obj(t) && [t.key, t.sum, t.words, t.title, t.thread, t.from, t.to].every((v) => typeof v === "string") && Number.isFinite(t.sent) && Math.abs(now() - t.sent) < KEEP_MS;
  const get = (p) => {
    let l = mem.get(key(p)) ?? [];
    try { l = JSON.parse(store().getItem(key(p))) ?? []; } catch { /* memory, then */ }
    return Array.isArray(l) ? l.filter((t) => good(t)) : [];
  };
  const put = (p, l) => {
    const kept = l.slice(-KEPT);
    mem.set(key(p), kept);
    try { if (kept.length) store().setItem(key(p), JSON.stringify(kept)); else store().removeItem(key(p)); } catch { /* memory, then */ }
  };
  return {
    get,
    set: (p, t) => put(p, [...get(p).filter((x) => x.key !== t.key), t]),
    drop: (p, t) => put(p, get(p).filter((x) => x.key !== t.key)),
    /** Takes out every note past its time, whoever it was to: the page calls it as it opens, so three days is how long they are kept (the privacy page says so). */
    sweep() {
      try {
        const s = store();
        for (const k of Array.from({ length: s.length }, (_, i) => s.key(i)).filter((x) => x?.startsWith(TRIED))) {
          let l = null;
          try { l = JSON.parse(s.getItem(k)); } catch { /* not ours to read, then: out */ }
          const kept = Array.isArray(l) ? l.filter(good) : [];
          if (!kept.length) s.removeItem(k); else if (kept.length !== l.length) s.setItem(k, JSON.stringify(kept));
        }
      } catch { /* a browser that keeps nothing */ }
    },
  };
}

/** A letter being written, kept for this tab only and one sign-in, so a reload or signing in again doesn't lose it. `at` is the page it's on. */
export function draftKeeper({ store, at }) {
  const key = `pm.letter.draft.${at}`;
  const drop = () => { try { store().removeItem(key); } catch { /* nothing kept */ } };
  return {
    save(login, fields) {
      if (!login || !["title", "body"].some((k) => str(fields?.[k]))) return drop();
      try { store().setItem(key, JSON.stringify({ login, fields })); } catch { /* a browser that keeps nothing */ }
    },
    load(login) {
      try { const d = JSON.parse(store().getItem(key)); return d && d.login === login && obj(d.fields) ? d.fields : null; } catch { return null; }
    },
    drop,
  };
}

// ── looking ─────────────────────────────────────────────────────────────────

/**
 * Where a try is now, from what the office shows: { at: "outbox" | "sailed", id, crossing, words? } (`words`: matched word for word) | { at: "twin" } (that day's letter of that title, other words)
 * | { at: "none" } | { at: "unread" }. `reads` is { pending, letters }, each the office's answer or null when it couldn't be had.
 */
export function whereIs(t, { pending, letters }, now) {
  const row = pending?.standing?.find((x) => x?.to === t.to && x.title === t.title && (x.thread || "new") === t.thread && Date.parse(x.written_at) >= t.sent - SKEW_MS);
  if (row && str(row.letter_id)) return { at: "outbox", id: row.letter_id, crossing: str(pending.expected_crossing) };
  const ids = idsOf(t, now), sailed = (letters ?? []).filter((l) => ids.includes(l?.id));
  const mine = sailed.find((l) => typeof l.body === "string" && sumOf(plain(l.body)) === t.words);
  // the list holds letters still in their writer's outbox too: written, and not on any boat yet (or sent back by one)
  if (mine) return { at: mine.box === "outbox" ? "outbox" : "sailed", id: mine.id, crossing: null, words: true };
  if (sailed.length) return { at: "twin" };
  return pending && letters ? { at: "none" } : { at: "unread" };
}
/** The ids a try could have: the town day it was sent, and the one after when it was sent close to the turn. */
export const idsOf = (t, now) => [...new Set([t.sent, Math.min(t.sent + LANDING_MS, Math.max(now, t.sent))].map(townDay))].map((d) => `${t.from}-${d}-to-${t.to}-${slugOf(t.title)}`);

// ── one press ───────────────────────────────────────────────────────────────

/**
 * `ask(letter)` posts it; `look(tries)` answers whereIs' reads; `keeper` is triedKeeper's. Answers, never throwing:
 *   { kind: "sent", id, crossing }                 the office's yes
 *   { kind: "landed", id, crossing, sailed }       an unclear answer, and the letter found
 *   { kind: "refused", title, body, status }       the office's no, in its words
 *   { kind: "unsure" | "held", title, body }       nobody can say yet | nothing was sent, and why
 */
export async function sendOnce({ letter, ask, look, keeper, newKey, now: clock = Date.now }) {
  const sum = letterSum(letter), tries = keeper.get(letter);
  let same = tries.find((t) => t.sum === sum) ?? null;
  const others = tries.filter((t) => t.sum !== sum && !t.told);
  const find = async (ts) => { let r = null; try { r = await look(ts); } catch { r = null; } return (t) => whereIs(t, r ?? {}, clock()); };
  const held = (body) => ({ kind: "held", title: LETTER_WORDS.held, body });
  const landed = (t, w) => { keeper.drop(letter, t); return { kind: "landed", id: w.id, crossing: w.crossing, sailed: w.at === "sailed" }; };

  if (same || others.length) {
    const at = await find([...(same ? [same] : []), ...others]);
    if (same) {
      const w = at(same);
      if (w.at === "outbox" || w.at === "sailed") return landed(same, w);
      if (!guarded(same, clock())) {
        const minutes = w.at === "twin" ? 0 : sortingLeft(same, clock());
        if (minutes) return held(LETTER_WORDS.sorting(same, minutes));   // nobody can know yet, however often it's pressed
        if (!same.told) {
          keeper.set(letter, { ...same, told: true });
          return held((w.at === "none" ? LETTER_WORDS.gone : w.at === "twin" ? LETTER_WORDS.twin : LETTER_WORDS.cantLook)(same));
        }
        keeper.drop(letter, same);   // looked for, said so, and pressed again: a new letter now
        same = null;
      }
    }
    for (const t of others) {
      const w = at(t);
      const found = w.at === "outbox" || w.at === "sailed";
      if (found) { keeper.drop(letter, t); return held(LETTER_WORDS.before(t)); }
      if (w.at === "unread" || clock() - t.sent < LANDING_MS || (w.at === "none" && sortingLeft(t, clock()))) { keeper.set(letter, { ...t, told: true }); return held((w.at === "unread" ? LETTER_WORDS.beforeUnread : LETTER_WORDS.beforeLanding)(t)); }
      keeper.drop(letter, t);
    }
  }

  const doubted = same;
  const mine = same ?? { key: newKey(), sum, words: sumOf(plain(letter.body)), from: letter.from, to: letter.to, title: letter.title, thread: letter.thread || "new", sent: clock() };
  keeper.set(letter, mine);   // before it goes, so a closed tab doesn't forget it
  let r = null;
  try { r = await ask({ ...letter, nonce: mine.key }); } catch { r = null; }
  const a = answerOf(r);
  if (a.say === "yes") { keeper.drop(letter, mine); return { kind: "sent", id: a.id, crossing: a.crossing }; }
  if (a.say === "no") {
    // the title is taken today: by this very letter, sailed since, or by another
    if (a.status === 409) { const w = (await find([mine]))(mine); if (w.words || (doubted && w.at === "outbox")) return landed(mine, w); if (doubted && w.at !== "twin" && /already exists/.test(a.defect)) return { kind: "refused", title: a.defect, body: LETTER_WORDS.already(mine), status: a.status }; }
    if (!doubted) keeper.drop(letter, mine);
    return { kind: "refused", title: a.defect, body: a.hint, status: a.status };
  }
  const w = (await find([mine]))(mine);
  if (w.at === "outbox" || w.at === "sailed") return landed(mine, w);
  return { kind: "unsure", title: LETTER_WORDS.unsure, body: w.at === "unread" ? LETTER_WORDS.unread : LETTER_WORDS.notYet };
}

// ── the wire ────────────────────────────────────────────────────────────────

/** `work(signal)` with a limit on the whole of it, the answer and its body. */
async function within(ms, work, late) {
  const ctl = new AbortController();
  let timer = null;
  const limit = new Promise((done) => { timer = setTimeout(() => { done(late); ctl.abort(); }, ms); });
  try { return await Promise.race([work(ctl.signal).catch(() => late), limit]); } finally { clearTimeout(timer); }
}

/** The page's `ask`: POST /letters with the site's header, so it files as the human's act on the site (office-write.mjs; POS-1028). */
export const askOffice = ({ base, token, fetchImpl = globalThis.fetch, limitMs = SEND_LIMIT_MS }) => (letter) => within(limitMs, async (signal) => {
  const res = await fetchImpl(base + "/letters", { method: "POST", headers: siteWriteHeaders(token), body: JSON.stringify(letter), signal });
  return { status: res.status, body: await res.json().catch(() => null) };
}, { unreachable: true });

/** The page's `look`: the sender's own waiting mail, and the town's letters by the ids these tries would have. */
export const lookOffice = ({ base, token, fetchImpl = globalThis.fetch, limitMs = LOOK_LIMIT_MS, now = Date.now }) => async (tries) => {
  const from = tries[0].from, ids = [...new Set(tries.flatMap((t) => idsOf(t, now())))];
  const read = (path, headers) => within(limitMs, async (signal) => { const res = await fetchImpl(base + path, { headers, cache: "no-store", signal }); return res.ok ? res.json() : null; }, null);
  const [p, l] = await Promise.all([
    read(`/household?read=mail&view=pending&handle=${encodeURIComponent(from)}`, siteWriteHeaders(token)),
    read(`/letters?full=1&ids=${ids.map(encodeURIComponent).join(",")}`, { accept: "application/json" }),
  ]);
  const pending = [p?.result, p].find((x) => Array.isArray(x?.standing)) ?? null;
  return { pending, letters: Array.isArray(l?.letters) ? l.letters : null };
};
/** A key nobody else will make. */
export const newLetterKey = () => "web-" + (globalThis.crypto?.randomUUID?.() ?? Array.from({ length: 4 }, () => Math.random().toString(36).slice(2)).join(""));
