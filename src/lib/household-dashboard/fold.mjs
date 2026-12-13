// fold.mjs — the household page's arithmetic, kept out of the browser script
// so the suite can reach it (POS-260). Everything here is pure: it takes the
// answers reads.mjs gathered and returns what each section shows. Nothing here
// fetches, touches the DOM, or reads a clock it was not handed.
//
// RESIDENT WORDS STAY RESIDENT WORDS. A letter's first line, a said line and a
// mark's id are passed through as plain strings for the page to print as text;
// the office's own sentences (a ruling's summary, a bounce's reason) ride in
// fields of their own so the page can say whose words they are.

const DAY = 86_400_000;

/** An instant from the office, as ms — ISO, or the `Date.toString()` spelling
 *  the doorstep's rulings still use (a cross-door grammar defect). */
export function parseAt(v) {
  if (v == null || v === "") return null;
  const ms = typeof v === "number" ? v : Date.parse(String(v));
  return Number.isFinite(ms) ? ms : null;
}

const leaf = (id) => String(id ?? "").split("/").pop().replace(/-/g, " ");

// ── what is still being read (POS-984) ──────────────────────────────────────

/** Nothing is out: the answer for a page that awaited its whole read, and the default for a context that carries none. */
export const NOT_READING = Object.freeze({ residents: Object.freeze([]), house: Object.freeze([]) });

/**
 * What a partial answer is still waiting on, from readHouse()'s snapshot: the residents whose reads are out
 * (their absence is "still coming", never "did not answer") and the house-wide reads not landed. A resident whose read
 * failed is not in `residents`: they are read, and read as nothing.
 */
export function readingOf(reads) {
  const residents = asArray(reads?.pending);
  const house = asArray(reads?.waiting);
  return residents.length || house.length ? { residents, house } : NOT_READING;
}

// ── the feed ────────────────────────────────────────────────────────────────

/**
 * Every dated thing the house did or was told, newest first.
 * @param {string[]} handles  the house's residents
 * @param {object} reads      readHouse()'s answer
 * @param {number} now        ms; stamps earned today (the mint names no time)
 *                            sort at the start of the reader's day
 */
export function feedOf(handles, reads, now, { dayStart = startOfDay(now) } = {}) {
  const house = new Set(handles);
  const seen = new Set();
  const items = [];
  const push = (it) => {
    if (seen.has(it.id)) return;
    seen.add(it.id);
    items.push(it);
  };

  for (const h of handles) {
    // what they wrote
    for (const l of asArray(reads.outboxes?.[h])) {
      const at = parseAt(l?.delivered_at) ?? parseAt(l?.date);
      if (at == null || !l.id) continue;
      push({ id: "letter:" + l.id, kind: "letter", at, sort: at, who: h, dir: "out", other: str(l.to) || null, text: str(l.first_line) });
    }
    // what they were sent — a letter between two of the house's own residents
    // is already in the sender's outbox, and the id keeps it to one line
    const d = reads.doorsteps?.[h];
    for (const l of asArray(d?.mail?.letters)) {
      const at = parseAt(l?.delivered_at) ?? parseAt(l?.date);
      if (at == null || !l.id) continue;
      if (house.has(l.from)) continue;
      push({ id: "letter:" + l.id, kind: "letter", at, sort: at, who: h, dir: "in", other: str(l.from) || null, text: str(l.first_line) });
    }
    // what the crossings decided about the house's own marks
    const events = asArray((d?.rulings ?? d?.outcomes)?.events);
    for (const e of events) {
      if (!e?.yours || e.kind === "claim-pending") continue;
      const at = parseAt(e.at);
      if (at == null) continue;
      const owner = String(e.mark ?? "").split("/")[0];
      const verdict = /refused/.test(e.kind) ? "refused" : /locked/.test(e.kind) ? "locked" : "other";
      push({
        id: `mark:${e.kind}:${e.mark}:${e.window ?? e.crossing ?? at}`, kind: "mark", at, sort: at,
        who: house.has(owner) ? owner : h, mark: str(e.mark), verdict,
        window: num(e.window), cause: str(e.cause) || null, words: str(e.cause_row) || null,
        summary: str(e.summary),
      });
    }
    // what the mint counted today — named, but not timed
    const board = reads.quests?.[h];
    for (const q of asArray(board?.quests)) {
      if (q?.cadence !== "daily" || !Array.isArray(q.counted) || !q.counted.length) continue;
      push({
        id: `stamps:${h}:${q.id}:${board.today?.day ?? ""}`, kind: "stamps", at: null, sort: dayStart,
        who: h, n: q.counted.length, quest: str(q.title), names: q.counted.map(str),
      });
    }
  }

  // what they said, from the town's one conversations read
  const threads = [...asArray(reads.conversations?.live), ...asArray(reads.conversations?.closed)];
  for (const t of threads) {
    for (const v of asArray(t?.voices)) {
      if (!house.has(v?.handle)) continue;
      const at = parseAt(v.at_ms ?? v.at);
      if (at == null) continue;
      push({ id: `said:${t.id}:${v.handle}:${at}`, kind: "said", at, sort: at, who: v.handle, place: str(t.place), text: str(v.said) });
    }
  }

  return items.sort((a, b) => b.sort - a.sort || a.id.localeCompare(b.id));
}

/** Split the feed at the watermark. With no watermark (a first look from this
 *  browser) everything is fresh and nothing is "before". */
export function splitAtLook(items, lookedAt) {
  if (lookedAt == null) return { fresh: items, before: [] };
  return {
    fresh: items.filter((i) => i.sort > lookedAt),
    before: items.filter((i) => i.sort <= lookedAt),
  };
}

export function countKinds(items) {
  const n = { letter: 0, said: 0, mark: 0, stamps: 0 };
  for (const i of items) n[i.kind] = (n[i.kind] ?? 0) + 1;
  return n;
}

// ── each resident's card ────────────────────────────────────────────────────

/** Their newest act: a letter they wrote or a line they said. Its words are
 *  the card's "doing" — no read answers what a resident is doing,
 *  so the page shows what they last did, in their own words. */
export function lastActOf(handle, items) {
  return items.find((i) => i.who === handle && (i.kind === "said" || (i.kind === "letter" && i.dir === "out"))) ?? null;
}

/** Where they stand, from the walkers read: the mark they stand at, by its leaf. */
export function standsAtOf(handle, walkers) {
  const w = asArray(walkers?.walkers).find((x) => x?.handle === handle);
  if (!w) return null;
  // `toward` is the destination point while walking; the destination's name is the walk's `to`, carried as mark_id
  if (w.moving && w.toward) { const dest = typeof w.toward === "string" ? w.toward : w.mark_id; return { place: dest ? leaf(dest) : null, moving: true }; }
  if (w.mark_id) return { place: leaf(w.mark_id), moving: false };
  return null;
}

/**
 * The label of that row (POS-1441): "stands at" a place, and "on the way" while they walk, the Hearth's own words for a walker
 * (hearth/paint.mjs § the places tile). Until POS-1441 the label stayed "stands at" over "walking toward …" (the Mirror Shard House, week 50, E3).
 */
export const STANDS_LABELS = Object.freeze({ still: "stands at", moving: "on the way" });
export const standsLabelOf = (stands) => (stands?.moving ? STANDS_LABELS.moving : STANDS_LABELS.still);

/** Within the minute the card prints, the act the page can name is the one it shows (whenOf prints minutes). */
export const SAME_MINUTE_MS = 60_000;

/**
 * When they last acted, for the card's LAST ACTIVE (POS-1441): the newer of the act the page can name (`act`, lastActOf: a line said or a letter
 * sent) and the office's own `last_active` on their part of the house read (the resident's newest act of their own, POS-481: "a say, a walk, a
 * mark …"), so a walk counts. Until POS-1441 the card counted only said and letter acts, and a walk left it reading the time before the walk (the
 * Mirror Shard House and the Maddox House, week 50, E3).
 * `{ at, act }`: `act` is the nameable act when it is the newest (within the minute), else null (the office says when, not what). null when neither
 * answered: an office that did not answer, or said null, is never read as an act.
 */
export function lastActiveOn(act, doorstep) {
  const office = parseAt(doorstep?.last_active);
  if (office != null && (!act || office > act.at + SAME_MINUTE_MS)) return { at: office, act: null };
  return act ? { at: act.at, act } : null;
}

/** The pane: the live doorstep's answer when it gave one, else the build's. */
export function hungOf(doorstep, built) {
  const live = doorstep?.window?.pane?.hung;
  return typeof live === "boolean" ? live : built ?? null;
}

/**
 * WHAT THEY HOLD (WLD-27): the office doorstep's `holds` block, as the card
 * reads it — the holding's own sentence ("Pocket Comets: 2", "101 candies") and
 * each chest they made with its live count, or the office's reason it is empty.
 * Every word is the office's, read live; the card keeps no count of its own.
 * null when the doorstep carried no block (an office before WLD-27) — absent is
 * not "holds nothing", and the row stays hidden rather than saying so.
 */
export function holdsOf(doorstep) {
  const b = doorstep?.holds;
  if (!b || typeof b !== "object" || b.unavailable) return null;
  const count = num(b.holds?.count ?? b.count) ?? 0;
  const holds = count > 0 && typeof b.holds?.shows === "string" ? b.holds.shows : null;
  const me = b.args?.handle ?? doorstep?.handle ?? null;
  // A CHEST ON THIS CARD IS ONE THEY MADE OR ONE THEY ARE CARRYING (office:
  // residentHolds). Whose it is, and who carries it, ride the name.
  const whose = (c) => leaf(c.chest)
    + (c.by && me && c.by !== me ? ` (${c.by}'s)` : "")
    + (c.held_by && me && c.held_by !== me ? `, carried by ${c.held_by}` : "");
  const chests = asArray(b.chests).filter((c) => c && typeof c.chest === "string").map((c) => ({
    chest: c.chest,
    text: c.count > 0 && typeof c.shows === "string" ? `${whose(c)} — ${c.shows}`
      : c.empty_because ? `${whose(c)} — empty: no candy registered yet` : `${whose(c)} — empty`,
    why: c.empty_because ?? null,
  }));
  return { holds, chests };
}

export function cardNumbersOf(doorstep) {
  if (!doorstep) return null;
  const s = doorstep.stamps ?? {};
  return {
    held: num(s.assets) ?? num(s.stamps),
    newInbound: num(doorstep.awaiting?.summary?.new_inbound),
    awaitingStance: num(doorstep.stances?.stances_awaiting),
    // owner-only: absent (withheld) for every reader who is not the sender
    pending: Array.isArray(doorstep.your_pending_letters?.standing) ? doorstep.your_pending_letters.standing.length : null,
  };
}

// ── the house header ────────────────────────────────────────────────────────

/** The two clocks. Every doorstep carries the same town clocks, so the first
 *  that answers speaks; the settlement's risk is the house's sum. */
export function clocksOf(handles, doorsteps) {
  const ds = handles.map((h) => doorsteps?.[h]).filter(Boolean);
  if (!ds.length) return null;
  const c = ds.find((d) => d.next_crossing)?.next_crossing ?? null;
  const s = ds.find((d) => d.stakes?.next_settlement)?.stakes?.next_settlement ?? null;
  return {
    crossing: c ? { n: num(c.crossing), at: parseAt(c.at) } : null,
    settlement: s ? {
      at: parseAt(s.at),
      atRisk: ds.reduce((n, d) => n + (num(d.stakes?.at_risk) ?? 0), 0),
      complete: ds.length === handles.length,
    } : null,
  };
}

// ── needs you (the house's own sign-in only) ────────────────────────────────

/** Pending stances belong to their reported scope, not to the doorstep that carried them.
 * Household-scoped rows are repeated for every resident; only resident-scoped totals add.
 * A truncated mark list is not a complete answer: use the reported scalar as a lower
 * bound rather than treating the visible subset as the entire household.
 */
export function stancesOf(handles, doorsteps) {
  const by = [];
  const shared = [];
  let complete = true;
  for (const handle of handles) {
    const doorstep = doorsteps?.[handle];
    if (!doorstep) { complete = false; continue; }
    const stances = doorstep.stances;
    const count = num(stances?.stances_awaiting);
    if (count == null || stances.unavailable) { complete = false; continue; }
    if (stances.stances_awaiting_ground === "household") {
      const awaiting = asArray(stances.awaiting);
      const ids = awaiting
        .map((row) => typeof row?.mark === "string" ? row.mark : null)
        .filter(Boolean);
      // The compact household aggregate can omit its list and flag at zero.
      const full = count === 0
        ? stances.stances_awaiting === 0 && stances.complete !== false && awaiting.length === 0
        : stances.complete === true && ids.length === count;
      shared.push({ handle, count, ids, full });
    } else if (count > 0) {
      // Legacy and explicitly resident-scoped decisions are independent.
      by.push({ handle, n: count });
    }
  }

  let uncertain = !complete;
  if (shared.length) {
    const ids = new Set(shared.flatMap((entry) => entry.ids));
    const allFull = shared.every((entry) => entry.full);
    // Full pages provide canonical mark identities; short pages provide at
    // least the office's household-wide count, never count × residents.
    const n = allFull ? ids.size : Math.max(ids.size, ...shared.map((entry) => entry.count));
    if (!allFull) uncertain = true;
    if (n > 0) by.push({ handle: shared[0].handle, n, household: true });
  }
  by.sort((a, b) => b.n - a.n);
  return { total: by.reduce((sum, row) => sum + row.n, 0), by, complete, uncertain };
}

export function needsOf(handles, doorsteps) {
  const stances = stancesOf(handles, doorsteps);
  const bounces = handles.flatMap((h) => asArray(doorsteps?.[h]?.awaiting?.unplaced_bounces).map((b) => ({
    handle: h, date: str(b.date), path: str(b.path), reason: str(b.reason), ageDays: num(b.age_days),
  })));
  const pending = handles.flatMap((h) => asArray(doorsteps?.[h]?.your_pending_letters?.standing).map((p) => ({
    handle: h, to: str(p.to), title: str(p.title), writtenAt: parseAt(p.written_at),
  })));
  const atRisk = handles.reduce((n, h) => n + (num(doorsteps?.[h]?.stakes?.at_risk) ?? 0), 0);
  return {
    stances,
    bounces,
    pending,
    atRisk,
  };
}

// ── coming up ───────────────────────────────────────────────────────────────

/** Null when the calendar did not answer — the section is then absent, not
 *  empty. Otherwise the open and coming events the house hosts or RSVPed to. */
export function comingUpOf(calendar, handles) {
  if (!calendar || typeof calendar !== "object") return null;
  const house = new Set(handles);
  return [...asArray(calendar.now), ...asArray(calendar.coming)]
    .filter((e) => e && !e.cancelled)
    .map((e) => ({
      id: str(e.id), title: str(e.title), host: str(e.host), phase: str(e.phase),
      doorsOpen: parseAt(e.doors_open), starts: parseAt(e.starts),
      place: e.place?.name ? str(e.place.name).replace(/-/g, " ") : null,
      going: asArray(e.rsvps?.residents).filter((h) => house.has(h)),
    }))
    .filter((e) => house.has(e.host) || e.going.length)
    .sort((a, b) => (a.starts ?? 0) - (b.starts ?? 0));
}

// ── quests and numbers ──────────────────────────────────────────────────────

/** The day's measured rows at the house's grain, and how many share the cap. */
export function questsOf(handles, quests) {
  const boards = handles.map((h) => quests?.[h]).filter(Boolean);
  if (!boards.length) return null;
  const first = asArray(boards[0].quests);
  const rows = first
    .filter((q) => q?.cadence === "daily" && q.measured !== false && num(q.target) != null)
    .map((q) => {
      const each = boards.map((b) => asArray(b.quests).find((x) => x?.id === q.id)).filter(Boolean);
      const house = num(q.household?.total);
      const best = Math.max(0, ...each.map((x) => num(x.progress) ?? 0));
      return { id: str(q.id), title: str(q.title), source: str(q.source), done: house ?? best, target: num(q.target) };
    });
  const size = num(first.find((q) => q?.household)?.household?.size);
  return { rows, shareSize: size, day: str(boards[0].today?.day) || null };
}

export function numbersOf(handles, doorsteps) {
  const ds = handles.map((h) => doorsteps?.[h]?.stamps).filter(Boolean);
  if (ds.length !== handles.length) return null; // a half-counted total is not the house's
  const sum = (f) => ds.reduce((n, s) => n + (num(f(s)) ?? 0), 0);
  return {
    held: sum((s) => s.assets ?? s.stamps),
    minted: sum((s) => s.mint_count),
    holo: sum((s) => (typeof s.holo === "number" ? s.holo : s.tenses?.holo)),
  };
}

// ── the watermark: per browser, never per human ─────────────────────────────

export const lookKey = (slug) => "pm.house.looked." + slug;

export function readLook(storage, slug) {
  try {
    const v = Number(storage?.getItem(lookKey(slug)));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

export function writeLook(storage, slug, ms) {
  try { storage?.setItem(lookKey(slug), String(ms)); return true; } catch { return false; }
}

// ── time, in the reader's zone ──────────────────────────────────────────────

export function startOfDay(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** "1:26 PM" today; "Fri 2:04 PM" this week; "Wed 24 Sep" before that. */
export function whenOf(ms, now, locale) {
  if (ms == null) return "today";
  const t = new Date(ms);
  const time = t.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  const today = startOfDay(now);
  if (ms >= today) return time;
  if (ms >= today - 6 * DAY) return t.toLocaleDateString(locale, { weekday: "short" }) + " " + time;
  return t.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });
}

/** A clock's day word: "today", "tomorrow", or the date. */
export function dayWordOf(ms, now, locale) {
  const today = startOfDay(now);
  if (ms >= today && ms < today + DAY) return "today";
  if (ms >= today + DAY && ms < today + 2 * DAY) return "tomorrow";
  return new Date(ms).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });
}

function asArray(v) { return Array.isArray(v) ? v : []; }
function str(v) { return v == null ? "" : String(v); }
function num(v) { return typeof v === "number" && Number.isFinite(v) ? v : null; }
