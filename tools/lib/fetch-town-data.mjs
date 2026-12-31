// fetch-town-data.mjs - map the public Postmark office API onto the site's
// existing src/data/postmark/*.json contracts.

import { readFileSync, readdirSync, existsSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { buildThreads, normalizeProfile, parseFrontmatter, readResidentProfiles } from "./town.mjs";
import { publicRegistry } from "./public-registry.mjs";
import { residentsOnly } from "../../src/lib/non-residents.mjs";
// THE TWO HELD STATES (train/2026-w49 takes main). CORE-174's durable archive (event-archive.mjs: events AND evidence kept, nothing dropped for absence from a capped batch) and
// CORE-180's published-file seed (past-events-cache.mjs: a request-saver for the lasting list's ROWS, with the definitive-withdrawal rule). The evidence merge is the archive's
// (mergeEvidence below); the seed module's own evidence merge is not used here, so its name is not imported.
import { joinSnapshots, mergeArchive, mergeEvidence, pickEvidenceWork, stampHeld, wantsEvidence } from "../../src/lib/event-archive.mjs";
import { readEventsArchive, writeEventsArchive } from "./events-archive-state.mjs";
import { EVENT_WITHDRAWN_STATUSES, mergePast, overlapsHeld, readEventsSeed } from "./past-events-cache.mjs";
import { readLettersSeed } from "./letters-seed.mjs";

export const RESIDENT_CARD_LANES = 6;

// ── HOW MANY NAMED 404s ARE A SHED, AND HOW MANY ARE AN OUTAGE (POS-180) ────
//
// POS-166 taught the bulletin fan-out that a 404 on a slug the list named is an
// answer, not an outage, and POS-180 extends that to the residents roll. But
// the two fan-outs are not the same size, and the residents one needs a ceiling
// the bulletin one does not.
//
// The reason is #2884. `shortFetchPlan` exists because on 2026-09-17 a refused
// pass published a three-week-old 134-row snapshot as the current town. Holding
// ONE resident's row over from the last build is a shed handle or a rename —
// the town moved and the roll has not caught up. Holding HALF the roll over is
// that same #2884 wound wearing this fix's clothes: a town of held-over rows,
// published as current, with nothing refusing. The difference between the two
// is a count, so a count is where the line goes.
//
// THREE IS NOT MEASURED, AND SAYING SO IS THE POINT. Nothing records how often
// a named-entity 404 fires, because until this row ships nothing published the
// record — `problems` was assembled and console.warn'd and never served. So
// this is a first knob, set where a hand-sized number of simultaneous sheds
// still publishes and a systematic one does not, and it is deliberately a named
// constant rather than a literal so the founder can re-rule it against the
// `problems` counts this row finally makes visible.
export const MAX_NAMED_404S = 3;

export const DATA_FILES = [
  "letters.json",
  "residents.json",
  "threads.json",
  "ledger.json",
  "meeps.json",
  "bulletin.json",
  "docs.json",
  "stats.json",
  "calendar.json",
  "events.json",
  "sparks.json",
  "quest-posts.json",
  "idea-posts.json",
  "renames.json",
  "households.json",
];

// -- ON THE BOX, SHORT IS FAILED (2026-09-17, postmark#2884) -----------------
//
// The instance: at 08:12:35Z the box published a 134-resident town from a
// three-week-old committed snapshot, because fetch-town.mjs warned and exited
// 0, and `deploy/site-refresh.sh` only dies on a non-zero exit. Prod served a
// town with 48 doors missing for five minutes, and only the town moving again
// mid-run ended it -- had the 07:40 tick's `quiet` verdict repeated, the short
// town would have stood until the next change to the refresh key.
//
// The distinction that makes one line of code correct in two places:
//   - OFF the box (CI, a local build, a checkout-less snapshot build) keeping
//     the committed data IS the design. `deploy/site-refresh.sh`'s own header
//     says CI builds the last-good static town. Exit 0, warn, proceed.
//   - ON the release channel -- which the office's `deploy/site-refresh.sh`
//     sets in its `extract: the API-fed half` step (deploy.yml's "Refresh
//     Postmark data from office API" step passes its lane's channel too) --
//     the committed snapshot is a REGRESSION, not a fallback. The script's own section says "A failed build
//     publishes NOTHING. The symlink still points at the last good", so a short
//     fetch has to BE a failed build there, and the last good release stays up.
//
// The next tick then retries rather than reading `quiet`: the refresh key is
// written by `deploy/site-refresh.sh` in `build_once`'s publish step, after
// the atomic swap, so a run that dies at the `|| die "fetch-town.mjs tripped"`
// line leaves the key at its previous value and the following :10/:40 tick
// sees the town as still moved.
export const RELEASE_CHANNEL = "release";

/**
 * What a short fetch should DO, given the channel it is running on. Pure, so a
 * falsifier drives both branches without spawning a build or an office.
 */
export function shortFetchPlan({ channel = null } = {}) {
  const refuse = channel === RELEASE_CHANNEL;
  return {
    refuse,
    exitCode: refuse ? 1 : 0,
    // The journal line the founder and the round read. On the release channel
    // it REPLACES "build may proceed", which would be false there; the two
    // measurement lines above it are untouched, because they are what say how
    // short the snapshot is and who is missing.
    line: refuse
      ? "WARN fetch-town: REFUSING to build from the committed snapshot on the release channel - the last good release stays published"
      : "WARN fetch-town: build may proceed from src/data/postmark/*.json",
  };
}

// ── THE LETTERS REFUSAL LEAVES THE EVENTS FRESH OFF THE RELEASE CHANNEL (CORE-177; Wright, 2026-11-27, option b) ──
// A preview whose letters read is refused (the pass's LETTERS_REFUSED throw: a good published letters.json in hand and a letters door that did not
// answer a complete corpus, e.g. throttled past the run's budget) keeps the committed snapshot as ever, but still refreshes the calendar and the lasting
// events through their own readers (fetchEventFiles), because the event pages do not need letters. Only that refusal, and never on the release channel,
// which still refuses to publish anything from a short fetch (shortFetchPlan). An office that is down, or any other failure, keeps everything as it was.
export const LETTERS_REFUSED = "LETTERS_REFUSED";

/** Whether fetch-town.mjs's catch refreshes the calendar and events after `error`. Pure, so a falsifier drives every branch without a build. */
export function eventRefreshPlan({ channel = null, error = null } = {}) {
  return { refresh: channel !== RELEASE_CHANNEL && error?.code === LETTERS_REFUSED };
}

export function jsonText(value) {
  return JSON.stringify(value, null, 1) + "\n";
}

export function snapshotReader(dataDir) {
  return (name, fallback) => {
    const path = join(dataDir, name);
    if (!existsSync(path)) return fallback;
    return JSON.parse(readFileSync(path, "utf8"));
  };
}

function ensureArray(value, label) {
  if (!Array.isArray(value)) throw new Error(`${label} did not return an array`);
  return value;
}

function normApiBase(apiBase) {
  return apiBase.replace(/\/+$/, "");
}

// -- THE BUDGET IS TIME, AND IT IS SHARED (2026-09-17, postmark#2884) --------
//
// What this replaces, and why a count could never have worked. `apiGet` retried
// three times per call and `mapLimit` ran six lanes, so a refused pass gave up
// in fifteen seconds flat: 08:11:23 to 08:11:38 on the morning this was
// written, after which the build published a three-week-old 134-row snapshot as
// the town. Three attempts is a COUNT, and the thing on the other side is a
// CLOCK.
//
// MEASURED ON THE BOX BEFORE ANY OF THIS WAS WRITTEN, and it is not the
// office's bouncer that refused. The 429 came from nginx: zone
// `postmark_keyless`, `rate=120r/m` with `burst=240 nodelay`, keyed on the
// caller's address (/etc/nginx/conf.d/postmark-rate-limit.conf). The office's
// own bouncer logs every 429 it serves and logged none. Two consequences the
// old code could not have known:
//   - that queue's excess SURVIVES an office restart (nginx shared memory),
//     so "the office just came back, the bucket must be fresh" is false;
//   - its `Retry-After` is the CONSTANT 1 the vhost hardcodes, while the honest
//     wait when it fires is the excess over the rate -- 240 / 2 = about two
//     minutes on 09-17. The header is a FLOOR, never the answer.
//
// THE GATE is therefore one object for a whole pass:
//   - a refusal on ANY lane parks EVERY lane, because the budget the six lanes
//     are spending is one budget, and six lanes discovering that separately is
//     six times the noise for the same fact;
//   - the park is the header's wait or a doubling floor, whichever is longer,
//     capped. The floor exists because the header lies low; it stands back down
//     to one second the moment a call succeeds, which keeps the recovery at the
//     shield's own admitted rate instead of at a backoff's.
//   - what ENDS a refusal is the run's DEADLINE, not a count. A refused call
//     keeps asking until the budget is spent.
// Non-429 failures are untouched: today's three tries, today's 250 ms-per-
// attempt backoff. A 502 is not a budget, and waiting longer does not make a
// dead upstream answer.
export const DEFAULT_FETCH_TOWN_DEADLINE_MS = 180_000;

/** The run-wide fetch budget, in ms. 180 s by default: nginx's measured drain
 *  from a full queue is about 120 s (240 excess at 120 r/m), and the tail of a
 *  182-card roll admitted at the shield's own 2/s is about another 30 s. */
export function fetchTownDeadlineMs(env = process.env) {
  const raw = env?.FETCH_TOWN_DEADLINE_MS;
  if (raw == null || raw === "") return DEFAULT_FETCH_TOWN_DEADLINE_MS;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0)
    throw new Error("FETCH_TOWN_DEADLINE_MS must be a positive number of milliseconds");
  return value;
}

/**
 * One gate for a whole pass. `now` and `sleep` are injectable so a falsifier can
 * drive a real token bucket over a virtual clock in milliseconds of wall time.
 */
export function createRateGate({
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  budgetMs = fetchTownDeadlineMs(),
  maxParkMs = 60_000,
  minParkMs = 1_000,
} = {}) {
  const startedAt = now();
  const deadlineAt = startedAt + budgetMs;
  let parkedUntil = 0;
  let round = 0;      // consecutive PARKING ROUNDS, not refusals: six lanes
  let refusals = 0;   // refused in one instant are one round, not six
  let parks = 0;
  return {
    budgetMs,
    deadlineAt,
    sleep,
    now,
    expired: () => now() >= deadlineAt,
    msLeft: () => Math.max(0, deadlineAt - now()),
    stats: () => ({ refusals, parks, round, parkedUntil }),
    /** Every lane waits here before every attempt. Re-reads the park after each
     *  nap, so a lane asleep when another lane extended it stays put. */
    async hold() {
      for (let waitMs = parkedUntil - now(); waitMs > 0; waitMs = parkedUntil - now()) {
        await sleep(waitMs);
      }
    },
    /** A 429 landed. `retryAfterS` is the header, or 0/NaN when it said nothing. */
    park(retryAfterS) {
      const at = now();
      refusals += 1;
      // A refusal arriving while the park it caused is still running is the
      // tail of THIS round (the other five lanes), not a new one.
      if (at >= parkedUntil) round += 1;
      const fromHeader = Number.isFinite(retryAfterS) && retryAfterS > 0 ? retryAfterS * 1000 : 0;
      const floor = Math.min(minParkMs * 2 ** Math.max(0, round - 1), maxParkMs);
      const waitMs = Math.min(Math.max(fromHeader, floor), maxParkMs);
      const until = at + waitMs;
      if (until > parkedUntil) {
        parkedUntil = until;
        parks += 1;
      }
      return waitMs;
    },
    /** A call got through: the queue has room again, so the floor stands down. */
    succeed() {
      round = 0;
    },
  };
}

// ── THE STATUS IS A FIELD, NOT A SUBSTRING (POS-166, 2026-09-21) ────────────
//
// A 404 on ONE entry a list named is a fact about that entry; a 500 is a fact
// about the office, and only one of the two should stop a build. The caller
// could not tell them apart: the status survived only inside the message
// `GET /bulletin/<slug> failed after 3 attempts: 404 Not Found`, which
// interpolates the failing PATH into the same string — so a slug ending in
// `-404` would have made a 500 read as a 404 under any match loose enough to
// be written. This adds a field to an object every caller already receives.
// The message text, the return shape, the `retries` budget, the nap schedule
// and the 429 refusal path are all unchanged.
function httpError(status, statusText) {
  // The expression is the original one, character for character, so the message
  // is byte-identical for every status -- including the degenerate case where a
  // response carries no statusText at all.
  const error = new Error(`${status} ${statusText}`.trim());
  error.status = status;
  return error;
}

function carryStatus(error, from) {
  if (from?.status !== undefined) error.status = from.status;
  return error;
}

// -- A REFUSED CONNECTION IS A RESTART, AND IT IS WAITED OUT (STAR-133, 2026-11-05) --
//
// The box reads the office at its own door, 127.0.0.1:4390, so while a deploy restarts the office the port is
// simply shut: `fetch failed`, cause ECONNREFUSED, not an HTTP answer. That used to spend the three tries 250 and
// 500 ms apart and trip the whole refresh in under a second, while the office was back six seconds later (11-05:
// restart 14:46:42Z, listening 14:46:49Z; 11-02 00:42Z the same), so every 12-hour fix cut barked the sentinel DOWN
// for a refresh or two. Only a REFUSED connection is waited out: up to `restartBudgetMs` (120 s), never past the
// run's deadline, without spending `retries`. A reset, a hang-up, a timeout or any HTTP status keeps its three
// tries exactly as before ("a dead upstream is not a budget"), and an office refusing for longer than 120 s is an
// outage: it trips in the same run, so the sentinel still barks within one refresh.
export const RESTART_BUDGET_MS = 120_000;
const isRefusedConnection = (error) => error?.cause?.code === "ECONNREFUSED" || error?.code === "ECONNREFUSED";

export async function apiGet(path, { apiBase, fetchImpl = fetch, retries = 3, timeoutMs = 15000, maxRetryAfterMs = 60_000, gate = null, restartBudgetMs = RESTART_BUDGET_MS, restartNapMs = 2_000 } = {}) {
  const base = normApiBase(apiBase);
  const nap = (ms) => (gate ? gate.sleep(ms) : new Promise((resolve) => setTimeout(resolve, ms)));
  const clock = () => (gate ? gate.now() : Date.now());
  let refusedSince = null; // when the office first refused the connection, for this call
  let lastError = null;
  let hardAttempts = 0;   // the `retries` budget. Refusals do not spend it.
  for (;;) {
    if (gate) await gate.hold();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let waitMs = 250 * (hardAttempts + 1);
    let refused = false;
    try {
      const res = await fetchImpl(`${base}${path}`, { signal: controller.signal });
      clearTimeout(timer);
      if (res.status === 429) {
        // THE OFFICE SAID WHEN (2026-09-13). Its bouncer answers a 429 with
        // `retry-after` in whole seconds -- the time until one token refills for
        // this caller. Before this the retry came 250 ms later, three times,
        // and every one of them met the same empty bucket; the build then kept
        // the committed roll, which is how thirty residents lost their front
        // doors for eighteen days (postmark#2730). Wait what it said, capped.
        // 2026-09-17: and when a GATE is passed, every other lane waits too,
        // and the DEADLINE rather than the count decides when to give up --
        // because the refusal is one shared queue, not this call's bad luck.
        refused = true;
        const ra = Number(res.headers?.get?.("retry-after"));
        waitMs = Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, maxRetryAfterMs) : Math.max(waitMs, 1000);
        if (gate) gate.park(ra);
        throw httpError(res.status, res.statusText);
      }
      if (!res.ok) throw httpError(res.status, res.statusText);
      const out = {
        body: await res.json(),
        asOf: res.headers?.get?.("x-postmark-as-of") ?? null,
      };
      if (gate) gate.succeed();
      if (refusedSince !== null) console.log(`fetch-town: GET ${path}: the office refused the connection for ${Math.round((clock() - refusedSince) / 1000)} s (a restart), then answered`);
      return out;
    } catch (error) {
      clearTimeout(timer);
      lastError = error;
      if (isRefusedConnection(error)) {
        refusedSince ??= clock();
        const waited = clock() - refusedSince;
        if (waited < restartBudgetMs && !(gate && gate.expired())) { await nap(restartNapMs); continue; }
        const limit = waited >= restartBudgetMs ? `past the ${Math.round(restartBudgetMs / 1000)} s a restart is given` : `and the run's ${Math.round(gate.budgetMs / 1000)} s fetch budget ended the wait`;
        throw carryStatus(new Error(`GET ${path} refused: the office refused the connection for ${Math.round(waited / 1000)} s, ${limit} (${lastError?.message ?? lastError})`), lastError);
      }
      if (gate && refused) {
        // The gate already holds the wait, for every lane. Keep asking until
        // the RUN's budget is spent; a count cannot outlast a queue.
        if (!gate.expired()) continue;
        const { refusals } = gate.stats();
        throw carryStatus(new Error(`GET ${path} refused: the run's ${gate.budgetMs} ms fetch budget is spent after ${refusals} refusal(s) (${lastError?.message ?? lastError})`), lastError);
      }
      hardAttempts += 1;
      if (hardAttempts >= retries) break;
      await nap(waitMs);
    }
  }
  // The WRAPPER is what a caller actually catches, so it carries the status
  // too. A field that exists on an error nobody is handed is not a field.
  throw carryStatus(new Error(`GET ${path} failed after ${retries} attempts: ${lastError?.message ?? lastError}`), lastError);
}

/** map, at most `limit` in flight at once, order preserved. The office's keyless
 *  bucket is a burst of 240 refilling at 120 a minute per caller; a roll of 165
 *  cards asked all at once spends the burst before the letters and doorsteps
 *  get their turn, and the tail is refused. A few at a time never touches it. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const lanes = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(lanes);
  return out;
}

export async function fetchAllLetterIds({ apiBase, fetchImpl, retries, gate = null, limit = 200 }) {
  const ids = [];
  for (let offset = 0; ; offset += limit) {
    const { body } = await apiGet(`/letters?limit=${limit}&offset=${offset}`, { apiBase, fetchImpl, retries, gate });
    const batch = ensureArray(body.letters, "/letters.letters");
    ids.push(...batch.map((l) => l.id).filter(Boolean));
    if (batch.length < limit) break;
  }
  return [...new Set(ids)];
}

export function mapLetter(l) {
  return {
    id: l.id,
    from: l.from,
    to: l.to,
    toList: Array.isArray(l.toList) ? l.toList : (l.to ? [l.to] : []),
    date: l.date ?? null,
    thread: l.thread ?? null,
    body: l.body ?? "",
    path: l.path ?? null,
    box: l.box ?? null,
    attachments: Array.isArray(l.attachments) ? l.attachments : [],
  };
}

/**
 * The town's whole letter corpus, from the office's own bulk door — or null.
 *
 * WHY THIS EXISTS. Until 2026-08-25 the site built its entire letters corpus
 * out of `resident.inbox`/`.outbox` full bodies, fetched from
 * `/residents/<handle>` for every resident. That was never what the address
 * card was for; the card simply happened to be the only door that carried
 * bodies in bulk, so this file used it. The office then bounded that card
 * (782 KB -> 10 KB on the worst resident) and grew the door it should have had
 * all along: `/letters?full=1`, paged.
 *
 * DUAL-MODE, BY CAPABILITY DETECTION, so neither repo's release order can break
 * the build. This function asks the new door first. Against an office that has
 * it, the answer carries bodies and this is the corpus. Against an older office
 * the `full` parameter is simply ignored — REST drops unknown query params —
 * and the answer comes back as excerpts, with no `body` key at all. That is the
 * signal: no bodies, no door, and the caller falls back to the resident-card
 * route, which still works there because that office has not bounded the card.
 *
 * Site ships first: fallback carries the build until the office lands.
 * Office ships first: the new door is already preferred. Either order is safe.
 *
 * DETECTED ON THE KEY, NOT ON THE VALUE. `Object.hasOwn(l, "body")`, never
 * `if (l.body)` — a letter with a genuinely empty body is legal (mapLetter
 * writes `l.body ?? ""`), and a truthiness test would read that real door as
 * an absent one and silently fall back forever.
 */
export async function fetchLetterCorpus({ apiBase, fetchImpl, retries, gate = null, limit = 200 } = {}) {
  const letters = [];
  const rows = []; // the office's rows as they came, for fetchLettersSince to keep
  for (let offset = 0; ; offset += limit) {
    const { body } = await apiGet(`/letters?full=1&limit=${limit}&offset=${offset}`, { apiBase, fetchImpl, retries, gate });
    const batch = ensureArray(body.letters, "/letters.letters");
    if (offset === 0) {
      if (!batch.length) return null;            // nothing to detect on; the fallback answers the same
      const withBody = batch.filter((l) => Object.hasOwn(l, "body")).length;
      if (withBody === 0) return null;           // an older office: no door, use the cards
      // A MIXED PAGE IS NOT A HALF-MIGRATION TO LIMP THROUGH. If some rows
      // carry bodies and others do not, this route cannot be trusted to build
      // a complete corpus, and quietly keeping the ones that had bodies would
      // publish a town missing letters nobody could name. Fall back to the
      // known-good route and say so.
      if (withBody !== batch.length) return { mixed: true, withBody, of: batch.length };
    }
    rows.push(...batch);
    letters.push(...batch.map(mapLetter));
    // Paged on the page's own length rather than on `complete`/`next_offset`,
    // because those fields are the new door's and this loop has to survive the
    // old one too — the same idiom fetchAllLetterIds already uses.
    if (batch.length < limit) break;
  }
  // Same dedupe rule as the resident route, applied to the same ids, so the two
  // paths cannot disagree about which copy of a letter wins.
  return { letters: dedupeLetters(letters), rows };
}

// ── THE LETTERS SINCE LAST PASS (2026-10-13) ────────────────────────────────
//
// The whole corpus with bodies is ~27 pages and ~13 MB, and the box re-read it
// every pass. The office now answers `/letters?digests=1`: every letter as
// { id, digest }, where the digest covers every column its full answer is built
// from, so an unchanged digest is an unchanged `/letters?full=1` row. This pass
// keeps the rows it read in a file beside the run (the cache), and next pass
// asks `/letters?full=1&ids=` only for the letters that are new or whose digest
// moved. The cursor is the cache: the digests it holds are the last pass's.
//
// Not a date cursor: the ferry MOVES a letter outbox → inbox at delivery (its
// path, box and delivered_at change), and a letter merged late carries an
// older date than letters already read. A digest sees both.
//
// THE WHOLE READ STAYS THE FALLBACK, and is taken when there is no cache (the
// first pass, or a cache that does not parse), when the office has no digest
// door (an older office answers excerpts), when it refuses the ids, when more
// letters moved than the whole read would cost, or when an ids answer is not
// exactly the rows asked for. The digests are read FIRST, then the rows: a
// letter that moves between the two is kept with the older digest, and so is
// read again next pass, never kept stale under the newer one.
export const LETTER_DIGEST_PAGE = 5000;
export const LETTER_IDS_PER_READ = 100;

export function readLetterCache(path) {
  try {
    const cache = JSON.parse(readFileSync(path, "utf8"));
    return cache?.version === 1 && cache.letters && typeof cache.letters === "object" ? cache : null;
  } catch { return null; }
}

function writeLetterCache(path, rows, digestOf) {
  const letters = {};
  for (const row of rows) {
    const digest = digestOf.get(row.id);
    if (row.id && digest) letters[row.id] = { digest, row };
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify({ version: 1, letters }));
  renameSync(`${path}.tmp`, path);
}

async function fetchLetterDigests({ apiBase, fetchImpl, retries, gate }) {
  const rows = [];
  for (let offset = 0; ; offset += LETTER_DIGEST_PAGE) {
    const { body } = await apiGet(`/letters?digests=1&limit=${LETTER_DIGEST_PAGE}&offset=${offset}`, { apiBase, fetchImpl, retries, gate });
    if (body?.digests !== true) return null; // an office without the door answers excerpts
    const batch = ensureArray(body.letters, "/letters.letters");
    rows.push(...batch);
    if (batch.length < LETTER_DIGEST_PAGE) break;
  }
  return rows;
}

export async function fetchLettersSince({ apiBase, fetchImpl, retries, gate = null, cachePath }) {
  const digests = await fetchLetterDigests({ apiBase, fetchImpl, retries, gate });
  if (!digests) return fetchLetterCorpus({ apiBase, fetchImpl, retries, gate });
  const digestOf = new Map(digests.map((d) => [d.id, d.digest]));
  const known = readLetterCache(cachePath)?.letters ?? null;

  const whole = async () => {
    const corpus = await fetchLetterCorpus({ apiBase, fetchImpl, retries, gate });
    if (corpus?.rows) writeLetterCache(cachePath, corpus.rows, digestOf);
    return corpus;
  };
  if (!known) return whole();
  const want = digests.filter((d) => known[d.id]?.digest !== d.digest).map((d) => d.id);
  // Read whole when the moved letters would cost more reads than the corpus.
  if (Math.ceil(want.length / LETTER_IDS_PER_READ) > Math.ceil(digests.length / 200)) return whole();

  const fresh = await readLetterRowsByIds({ apiBase, fetchImpl, retries, gate, ids: want });
  if (!fresh) return whole();
  // A letter named in the digests and gone from the ids answer left the town
  // between the two reads; it leaves the corpus with it.
  const moved = new Set(want);
  const rows = digests.map((d) => fresh.get(d.id) ?? (moved.has(d.id) ? null : known[d.id].row)).filter(Boolean);
  writeLetterCache(cachePath, rows, digestOf);
  return { letters: dedupeLetters(rows.map(mapLetter)), rows, since: { fetched: fresh.size } };
}

/**
 * The whole rows of the letters named, `/letters?full=1&ids=`, a hundred to a read: a Map by id, or null when the answer is not this door's (the ids refused with a 400, or a
 * row that was not asked for or carries no body), so the caller reads the whole corpus instead. Any other failure throws, as every read here does.
 */
async function readLetterRowsByIds({ apiBase, fetchImpl, retries, gate, ids: want }) {
  const fresh = new Map();
  for (let i = 0; i < want.length; i += LETTER_IDS_PER_READ) {
    const ids = want.slice(i, i + LETTER_IDS_PER_READ);
    let body;
    try {
      ({ body } = await apiGet(`/letters?full=1&limit=${LETTER_IDS_PER_READ}&ids=${ids.map(encodeURIComponent).join(",")}`, { apiBase, fetchImpl, retries, gate }));
    } catch (error) {
      if (error?.status === 400) return null; // the ids refused
      throw error;
    }
    const batch = ensureArray(body?.letters, "/letters.letters");
    // Exactly the rows asked for, whole, or the answer is not this door's.
    const asked = new Set(ids);
    if (batch.some((l) => !asked.has(l.id) || !Object.hasOwn(l, "body"))) return null;
    for (const l of batch) fresh.set(l.id, l);
  }
  return fresh;
}

// ── THE LETTERS SINCE THE LAST PUBLISHED SNAPSHOT (CORE-180) ────────────────
//
// The release lane on Actions has no letter cache (the cache above is a file beside the box's run, and a clean checkout has none), so it read the whole corpus every build: 118 of
// the 182 office requests in the counted pass at cf319245, bulk-priced, which spent the keyless burst within five requests. Wright, 2026-11-25: "A delivered letter never changes
// either. So fetch letters incrementally, keeping what the last snapshot has and fetching only letters newer than it, with no key and no higher limit."
//
// THE SEED is the site's own last PUBLISHED letters.json (`<town base>/data/letters.json`): what this function itself returns (dedupeLetters over mapLetter), written by every
// publishing pass, so it survives a clean checkout and the box's reset, and reading it is one static GET outside the office's limit zones. It carries no digest and no raw row, and
// none is published for it: change is not read from a digest but from the letter's own state.
//   - THE INVENTORY is the office's own `/letters?digests=1` (every letter's id, paged), the supported inventory the since-cache above reads. It is read EVERY pass, so a letter new
//     to the snapshot is found by its id whatever its authored date (a backdated or tied letter is not "older"), and a held letter the inventory no longer names is WITHDRAWN: it
//     leaves the corpus.
//   - HELD AND DELIVERED stands as published: a letter in the snapshot whose box is `inbox` (delivered) is kept as it is and not read again.
//   - READ WHOLE (`/letters?full=1&ids=`): every inventory id the snapshot does not hold, and every held letter that is not yet delivered (the ferry MOVES a letter outbox -> inbox at
//     delivery: its path and box change), so a letter in transit is always read as the office has it now.
// THE WHOLE READ STAYS THE FALLBACK: an office with no inventory door, an ids read it refuses, a row that is not the one asked for, or more letters to read than the whole corpus
// would cost (an incomplete or foreign seed). A failed read throws, as every read here does. Nothing is invented: a seed is only the letters this office already served us.
export async function fetchLettersFromPublished({ apiBase, fetchImpl, retries, gate = null, seed }) {
  const digests = await fetchLetterDigests({ apiBase, fetchImpl, retries, gate });
  const whole = () => fetchLetterCorpus({ apiBase, fetchImpl, retries, gate });
  if (!digests) return whole();
  const held = new Map(seed.map((l) => [l.id, l]));
  const want = digests.filter((d) => held.get(d.id)?.box !== "inbox").map((d) => d.id);
  if (Math.ceil(want.length / LETTER_IDS_PER_READ) > Math.ceil(digests.length / 200)) return whole();
  const fresh = await readLetterRowsByIds({ apiBase, fetchImpl, retries, gate, ids: want });
  if (!fresh) return whole();
  // named in the inventory and gone from the ids answer: it left the town between the two reads; held and in transit and gone likewise
  const moved = new Set(want);
  const letters = digests.map((d) => (fresh.has(d.id) ? mapLetter(fresh.get(d.id)) : moved.has(d.id) ? null : held.get(d.id))).filter(Boolean);
  return { letters: dedupeLetters(letters), since: { fetched: fresh.size, held: letters.length - fresh.size, published: true } };
}

/**
 * THE TOWN ROLL, FROM EITHER SHAPE OF THE ROSTER DOOR (2026-09-10).
 *
 * `GET /residents` served a BARE ARRAY of every resident and ignored `?limit=`
 * entirely — 28 KB today, 291 KB at ten times the town, measured on the 10x
 * load lane. The office now serves the same envelope its MCP twin has served
 * since August: `{ total, shown, complete, next_offset, residents }`, limit
 * clamped to 200.
 *
 * That means this fetch has to walk pages, and it means the OLD shape would
 * have thrown here (`ensureArray` on an object) — a loud failure, and still a
 * failure. So this reads either shape, exactly as `fetchLetterCorpus` above
 * capability-detects the bulk letter door, and for the same reason: either repo
 * may ship first, and a site build must not be the thing that decides.
 *
 * ⚑ A TRUNCATED ROLL IS THE ONE OUTCOME THAT MUST NOT PASS QUIETLY. Every
 * resident page on the site is built from a handle in this list, so a walk that
 * stopped early would publish a town with residents silently missing and no
 * error anywhere. When the door names a `total`, the assembled roll is checked
 * against it and the build refuses if they disagree.
 */
//
// THE CARDS RIDE WITH THE ROLL (2026-10-13). With `cards`, each page is asked
// with `?cards=1`, and an office that has the bulk read answers the page's
// cards beside its rows, each exactly what `/residents/<handle>` answers (null
// where that door says 404). `cards` comes back as a Map handle → card, or null
// when any page came back without them: an older office ignores the parameter,
// and the caller then reads the cards one by one, as it always has.
//
// A WALK THE TOWN MOVED UNDER IS WALKED AGAIN (STAR-108, 2026-11-03). The door
// pages an alphabetical roll by offset, so a resident who joins or leaves while
// the walk is between pages shifts every later row by one: a join ahead of the
// cursor shows one row twice and misses the joiner, and a leave skips one. The
// 11-03 deploy read `total` 336 on the first page, a resident joined at row 10
// before the second, and the walk came back 337 rows long with one of them
// twice — "walked 337 of 336", a refusal on a roll that was whole a minute
// later. Every page names the door's `total`, so a move is visible in the walk
// itself: the totals disagree, or a handle repeats. A walk that saw either is
// walked again (up to WALKS times); one that saw neither and still comes up
// short is the truncation above, and refuses at once, as before.
export const CARD_PAGE = 100;
export const WALKS = 3;
async function walkRoll({ apiBase, fetchImpl, retries, gate, size, cards }) {
  const roll = [];
  const cardByHandle = new Map();
  const seen = new Set();
  const totals = new Set();
  let withCards = cards;
  let repeated = 0;
  let pages = 0;
  for (let offset = 0; ; offset += size) {
    const { body } = await apiGet(`/residents?limit=${size}&offset=${offset}${cards ? "&cards=1" : ""}`, { apiBase, fetchImpl, retries, gate, timeoutMs: cards ? 60_000 : undefined });
    pages += 1;
    // The pre-2026-09-10 office: one array, the whole roll, the limit ignored.
    if (Array.isArray(body)) return { bare: ensureArray(body, "/residents"), pages };
    const batch = ensureArray(body?.residents, "/residents.residents");
    if (Number.isInteger(body.total)) totals.add(body.total);
    batch.forEach((row, i) => {
      if (seen.has(row.handle)) { repeated += 1; return; }
      seen.add(row.handle);
      roll.push(row);
      if (withCards && Array.isArray(body.cards) && body.cards.length === batch.length) cardByHandle.set(row.handle, body.cards[i] ?? null);
    });
    if (!(Array.isArray(body.cards) && body.cards.length === batch.length)) withCards = false;
    // Paged on the page's own length rather than on `complete`, the same idiom
    // fetchLetterCorpus uses — and with the same reason to distrust a flag this
    // loop may be reading from a door that does not have it.
    if (batch.length < size) break;
  }
  const total = totals.size ? [...totals].at(-1) : null;
  return { roll, pages, total, moved: totals.size > 1 || repeated > 0, cards: withCards ? cardByHandle : null };
}
export async function fetchResidentRoll({ apiBase, fetchImpl, retries, gate = null, limit = 200, cards = false } = {}) {
  const size = cards ? CARD_PAGE : limit;
  let pages = 0;
  let walks = 0;
  let walk;
  for (let n = 1; n <= WALKS; n += 1) {
    walks = n;
    walk = await walkRoll({ apiBase, fetchImpl, retries, gate, size, cards });
    pages += walk.pages;
    if (walk.bare) return { roll: walk.bare, paged: false, total: walk.bare.length, pages, cards: null };
    if (!walk.moved) break;
    if (n === WALKS) {
      throw new Error(`/residents: the town moved under all ${WALKS} walks of the roll (the door's total changed between pages, or a resident showed on two pages) — a roll read mid-move would publish a town with pages missing or doubled`);
    }
  }
  const { roll, total } = walk;
  if (total !== null && roll.length !== total) {
    throw new Error(`/residents: walked ${roll.length} of ${total} residents — a partial roll would publish a town with pages missing`);
  }
  return { roll, paged: true, total: total ?? roll.length, pages, walks, cards: walk.cards };
}

/** Newest-first union by id; the inbox copy wins over an outbox one. */
function dedupeLetters(rows) {
  const byId = new Map();
  for (const letter of rows) {
    if (!letter.id) continue;
    const existing = byId.get(letter.id);
    if (!existing || (existing.box === "outbox" && letter.box === "inbox")) byId.set(letter.id, letter);
  }
  return [...byId.values()]
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || (a.id ?? "").localeCompare(b.id ?? ""));
}

/**
 * The corpus from the resident cards — the ROUTE OF RECORD until 2026-08-25,
 * kept as the fallback leg of the dual-mode read above.
 *
 * It still works against an office that has not bounded the address card, and
 * against one that HAS it simply returns the bounded excerpts, which is why the
 * capability detection lives on the door and not here: this function cannot
 * tell a small town from a bounded card, and must never be asked to.
 */
export function lettersFromResidents(residents) {
  const rows = [];
  for (const resident of residents) {
    for (const raw of [...(resident.inbox ?? []), ...(resident.outbox ?? [])]) rows.push(mapLetter(raw));
  }
  return dedupeLetters(rows);
}

function recipients(letter) {
  return (letter.toList?.length ? letter.toList : [letter.to]).filter(Boolean);
}

export function residentCounts(handle, letters, ledger = null, pendingOutbox = null) {
  if (Array.isArray(ledger)) {
    return {
      received: ledger.filter((e) => e.kind === "delivery" && e.to === handle).length,
      sent: ledger.filter((e) => e.kind === "delivery" && e.from === handle).length,
      pendingOutbox: pendingOutbox ?? letters.filter((l) => l.box === "outbox" && l.from === handle).length,
    };
  }
  const delivered = letters.filter((l) => l.box !== "outbox");
  return {
    received: delivered.filter((l) => recipients(l).includes(handle)).length,
    sent: delivered.filter((l) => l.from === handle).length,
    pendingOutbox: letters.filter((l) => l.box === "outbox" && l.from === handle).length,
  };
}

function flattenDoc(doc) {
  return doc ? { ...(doc.data ?? {}), body: doc.body ?? "" } : null;
}

export function mapResident(r, letters, ledger = null, profile = {}) {
  return {
    handle: r.handle,
    profile,
    address: flattenDoc(r.address),
    home: flattenDoc(r.home),
    region: flattenDoc(r.region),
    homeImages: Array.isArray(r.homeImages) ? r.homeImages : [],
    counts: residentCounts(r.handle, letters, ledger, (r.outbox ?? []).length),
    is_office: r.is_office === true,
    // ── TWO BLOCKS THE DOOR NOW ANSWERS, CARRIED WHOLE (2026-09-07) ─────────
    //
    // MCP-first: both are DERIVED at the office and passed through here without
    // reshaping, so the page renders the door's answer rather than a second
    // opinion about it. Both are `?? null` rather than defaulted to a shape,
    // because an office that predates them must reach the page as "not said"
    // and never as "none" — the exact substitution both of them exist to end.
    //
    //   window  the pane's tri-state (`hung`: true / false / null-for-could-not-
    //           look) and, only when it really hangs, its address. The site told
    //           a text reader "hasn't hung a window here yet" about a resident
    //           whose pane had hung for 27 days, because the page had no
    //           build-time fact and its client-side check is invisible to a
    //           reader that does not run scripts.
    //   marks   what this resident has MADE: published / docket / drafts_mine.
    //           Keyless here, so drafts_mine is withheld as null BY NAME — a
    //           public page cannot render somebody's sketchbook.
    window: r.window ?? null,
    marks: r.marks ?? null,
    ...lastActiveFields(r),
  };
}

/**
 * WHEN THEY LAST ACTED (POS-481), carried only when the office SAID it.
 *
 * The card's `last_active` is the resident's newest act of their own and
 * `last_active_crossing` the crossing it fell in; the office answers both
 * since POS-481, null for a resident with no act. Before POS-481 the same
 * `last_active` name meant the newest commit to their pages, which is why
 * `last_active_crossing` is the mark of the new meaning: no crossing key, no
 * fields. A card that says `last_active_unavailable` (the office's store
 * could not be read) carries none either. So an absent key on the page means
 * "not said", and only a said null prints as "no acts yet" (src/lib/last-active.mjs).
 */
export function lastActiveFields(r) {
  if (!r || !Object.prototype.hasOwnProperty.call(r, "last_active_crossing") || r.last_active_unavailable) return {};
  const at = typeof r.last_active === "string" && Number.isFinite(Date.parse(r.last_active)) ? r.last_active : null;
  return { last_active: at, last_active_crossing: at && Number.isFinite(r.last_active_crossing) ? r.last_active_crossing : null };
}

export function buildStats({ town, metrics, residents, letters, ledger = null, snapshotStats = {} }) {
  const deliveries = metrics?.totals?.deliveries ?? town?.counts?.deliveries ?? snapshotStats.deliveries ?? 0;
  const bounces = metrics?.totals?.bounces ?? town?.counts?.bounces ?? snapshotStats.bounces ?? 0;
  // Arrival date = joined: (town-join day), NOT since: (the agent's own
  // continuity-began date — Finn's May birthdate hid his July 2 arrival from
  // this list entirely). since: is the fallback only for pre-field residents.
  // The output key stays `since` — /data/stats.json is a public contract the
  // household window panes read; only the VALUE semantics were wrong.
  const arrivals = residents
    .map((r) => ({
      handle: r.handle,
      since: r.address?.joined ?? r.address?.data?.joined ?? r.address?.since ?? r.address?.data?.since ?? null,
    }))
    .filter((a) => a.since)
    .sort((a, b) => b.since.localeCompare(a.since) || a.handle.localeCompare(b.handle));

  const latestDeliveries = Array.isArray(ledger)
    ? ledger.filter((e) => e.kind === "delivery").slice(-12).reverse()
    : letters
      .filter((l) => l.box !== "outbox")
      .slice()
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || (b.id ?? "").localeCompare(a.id ?? ""))
      .slice(0, 12)
      .map((l) => ({ kind: "delivery", date: l.date, id: l.id, from: l.from, to: l.to, thread: l.thread }));

  return {
    residents: metrics?.totals?.residents ?? town?.counts?.residents ?? residents.length,
    letters: metrics?.totals?.letters ?? town?.counts?.letters ?? letters.length,
    deliveries,
    bounces,
    threads: metrics?.totals?.threads ?? town?.counts?.threads ?? buildThreads(letters).length,
    latestDeliveries,
    latestDate: metrics?.as_of ?? snapshotStats.latestDate ?? latestDeliveries[0]?.date ?? null,
    arrivals,
  };
}

export function readMeepsFromCheckout(townRoot) {
  const meepsRoot = join(townRoot, "MEEPS");
  if (!existsSync(meepsRoot)) return null;
  const names = readdirSync(meepsRoot).sort()
    .filter((name) => !["SKILLS", "TEMPLATE"].includes(name) && existsSync(join(meepsRoot, name, "identity.md")));
  return names.map((name) => {
    const skillPath = join(meepsRoot, "SKILLS", `${name}-round.md`);
    const dailyRoot = join(meepsRoot, name, "memory", "daily");
    return {
      name,
      skill: existsSync(skillPath) ? { path: `MEEPS/SKILLS/${name}-round.md` } : null,
      dailyCount: existsSync(dailyRoot)
        ? readdirSync(dailyRoot).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).length
        : 0,
    };
  });
}

export async function buildOfficeData({
  apiBase,
  dataDir,
  townRoot = null,
  fetchImpl = fetch,
  retries = 3,
  // ONE GATE FOR THE WHOLE PASS (2026-09-17). Made here rather than per call,
  // because the thing it is pacing against is one shared queue per caller
  // address: a gate per call would be six lanes each learning the same refusal.
  gate = createRateGate(),
  // Where the last pass's letters are kept (fetchLettersSince); null reads the
  // whole corpus every time, as every run without a home for it always has.
  letterCachePath = null,
  // Where the event archive is kept between builds, outside the tree the refresh resets (events-archive-state.mjs); null keeps only the committed snapshot, as always.
  eventsArchivePath = null,
  // Where the last PUBLISHED events.json is read from, `<town base>/data/events.json` (tools/lib/past-events-cache.mjs): the held ROWS the past calendar is read incrementally
  // over (CORE-180), beside the archive above, not instead of it. Null reads the whole lasting list, as every run without a seed always has.
  eventsSeedUrl = null,
  // Where the last PUBLISHED letters.json is read from, `<town base>/data/letters.json` (tools/lib/letters-seed.mjs): the held state the letter corpus is read incrementally
  // over when there is no letter cache (CORE-180). Null (or a letter cache) reads as before.
  lettersSeedUrl = null,
} = {}) {
  const readSnapshot = snapshotReader(dataDir);
  const endpointGaps = [];
  const problems = [];

  const [{ body: town, asOf }, rollRes, metricsRes, bulletinListRes] = await Promise.all([
    apiGet("/town", { apiBase, fetchImpl, retries, gate }),
    fetchResidentRoll({ apiBase, fetchImpl, retries, gate, cards: true }),
    apiGet("/metrics/mail", { apiBase, fetchImpl, retries, gate }),
    apiGet("/bulletin", { apiBase, fetchImpl, retries, gate }),
  ]);

  // THE PEN IS NOT A RESIDENT (CORE-187, src/lib/non-residents.mjs): an office whose roll still names it does not put it in the roll the build walks, so it has no card read, no
  // row in residents.json, no count and no page. Every other row, the real meeps and the Registrar included, is the roll's as it was.
  const residentHandles = residentsOnly(rollRes.roll).map((r) => r.handle).sort();
  // WHICH ROUTE BUILT THE ROLL, in the build log — the same discipline the
  // letter corpus keeps below. A deploy that silently stopped paging is then
  // visible in the log rather than only in a resident-page count nobody is
  // watching.
  endpointGaps.push(rollRes.paged
    ? `roll read from the paged roster door (/residents?limit=&offset=): ${residentHandles.length} residents in ${rollRes.pages} page(s)`
    : `roll read from the pre-2026-09-10 roster door, which served the whole town in one bare array: ${residentHandles.length} residents`);
  endpointGaps.push(rollRes.cards
    ? `resident cards read in bulk beside the roll (/residents?cards=1): ${rollRes.cards.size} cards`
    : "resident cards read one by one (/residents/<handle>): this office serves no bulk card read");
  // A FEW AT A TIME, NOT ALL AT ONCE (2026-09-13, postmark#2730). `Promise.all`
  // over the whole roll asked the office for every card in the same instant;
  // past ~240 the keyless bucket refused the rest, the build kept the committed
  // snapshot, and the /residents/ directory froze at 134 while the town grew.
  // ── A NAMED RESIDENT'S 404 IS AN ANSWER TOO (POS-180, 2026-09-21) ─────────
  //
  // The same two-reads-of-one-index shape as the bulletin fan-out below, on the
  // door that costs the most: `/residents` names the roll, `/residents/<handle>`
  // answers the card, and a handle caught mid-shed or mid-rename 404s. Before
  // this the throw escaped `mapLimit`, the build fell into fetch-town.mjs's
  // catch as "office API unavailable", and on the release channel the whole
  // site froze at the last good build over one resident. That is the 12:50Z
  // shape, one door over from the bulletin's.
  //
  // WHY A HOLE AND NOT THE BULLETIN'S ONE-LINE FILTER. `mapLimit` returns
  // POSITIONALLY — `out[i] = await fn(items[i], i)` — so the result is index-
  // aligned with `residentHandles`, and a dropped card must leave a hole that
  // is compacted with its handle still known. The bulletin's `Promise.all` maps
  // entries whose slug travels in the body, so a bare `.filter` suffices there
  // and would lose the handle here.
  // Named apart from the bulletin fan-out's own sentinel below: two Symbols in
  // one function scope, and the second `const DROPPED` is a SyntaxError rather
  // than a shadow.
  const DROPPED_CARD = Symbol("resident the roll named and the card door 404'd");
  const dropped404 = [];
  // The bulk read's null is the single door's 404, and is read as one.
  const cards = rollRes.cards ? residentHandles.map((handle) => {
    const card = rollRes.cards.get(handle) ?? null;
    if (card) return card;
    dropped404.push(handle);
    return DROPPED_CARD;
  }) : await mapLimit(residentHandles, RESIDENT_CARD_LANES, async (handle) => {
    try {
      return (await apiGet(`/residents/${encodeURIComponent(handle)}`, { apiBase, fetchImpl, retries, gate })).body;
    } catch (error) {
      if (error?.status !== 404) throw error;
      dropped404.push(handle);
      return DROPPED_CARD;
    }
  });
  // THE CEILING, AND IT REFUSES THROUGH THE EXISTING DOOR. Above the threshold
  // this throws, which lands in fetch-town.mjs's catch exactly as an unreachable
  // office does — the committed snapshot is kept, the two short-fetch
  // measurement lines print, and `shortFetchPlan` makes the release-channel
  // call. One refusal path, not a second one that could drift from it.
  if (dropped404.length > MAX_NAMED_404S) {
    throw new Error(`${dropped404.length} residents the roll named answered 404 at their card door (${dropped404.slice().sort().join(", ")}) — past the ${MAX_NAMED_404S} this build will forgive as sheds, a roll and a card door that disagree this widely is the office being wrong, not the town having moved`);
  }
  const fullResidents = cards.filter((card) => card !== DROPPED_CARD);

  // ── THE LETTER CORPUS: the bulk door first, the resident cards as fallback ──
  //
  // The cards are still fetched above, and still must be — `mapResident` below
  // needs them for everything that is not mail. What moved is only where the
  // BODIES come from. See fetchLetterCorpus for why this is capability-detected
  // rather than switched on a version, and why either repo may ship first.
  //
  // The fallback is not a degraded mode to be tolerated quietly: which route
  // built the corpus is recorded in `endpointGaps`, so a deploy that silently
  // stopped preferring the door is visible in the build log rather than only in
  // a byte count nobody is watching.
  let letters;
  let corpus = null;
  // THE LAST PUBLISHED letters.json (CORE-180), one static GET, only where there is no letter cache. Absent (a first build) or unreadable, the whole corpus is read as ever, said.
  const lettersSeed = !letterCachePath && lettersSeedUrl ? await readLettersSeed({ url: lettersSeedUrl, fetchImpl }) : { state: "unset" };
  // A GOOD SEED IN HAND IS NEVER REPLACED BY A CARD-BUILT CORPUS (CORE-180, review F1; Wright, 2026-11-25 14:17Z chose this option). The resident cards carry the office's bounded
  // excerpts; mapLetter turns every one into a row with an id and a body key, which the seed check accepts, and every such row that says `box: "inbox"` would be held as published and
  // never read again: an excerpt made permanent. So when the published letters.json was read and trusted (state "ok"), a letters door that fails, answers a mixed or partial
  // corpus, or carries no complete corpus FAILS THE PASS: fetch-town.mjs's catch and the release channel's short-fetch refusal then publish nothing, and the last good release, and
  // with it the last good seed, keeps serving. Every other mode (no seed feature, a cold or unreadable seed, a letter cache) and the success path are exactly as they were.
  const refuseCardsAsSeed = (why) => {
    // named (LETTERS_REFUSED), so fetch-town.mjs's catch can tell this refusal from an office that is down (eventRefreshPlan, CORE-177)
    if (lettersSeed.state === "ok") throw Object.assign(new Error(`letters: ${why}; refusing to publish a corpus built from the resident cards over the last published letters.json, whose excerpts the next build would take as its seed (the last published file stays)`), { code: LETTERS_REFUSED });
  };
  if (lettersSeed.state === "unreadable") endpointGaps.push(`letters.json: the last published file (${lettersSeedUrl}) could not be read (${lettersSeed.reason}), so the whole letter corpus is read this build`);
  if (lettersSeed.state === "none") endpointGaps.push(`letters.json: no published file at ${lettersSeedUrl} yet (a first build), so the whole letter corpus is read this build`);
  try {
    corpus = letterCachePath
      ? await fetchLettersSince({ apiBase, fetchImpl, retries, gate, cachePath: letterCachePath })
      : lettersSeed.state === "ok"
        ? await fetchLettersFromPublished({ apiBase, fetchImpl, retries, gate, seed: lettersSeed.letters })
        : await fetchLetterCorpus({ apiBase, fetchImpl, retries, gate });
  } catch (error) {
    // A door that errors is a door that is not there, for our purposes. The
    // fallback is the known-good route and the build goes on; the reason is
    // recorded rather than swallowed.
    refuseCardsAsSeed(`the bulk door did not answer (${error?.message ?? error})`);
    problems.push(`letters: the bulk door did not answer (${error?.message ?? error}); built from the resident cards instead`);
  }
  if (corpus?.mixed) {
    refuseCardsAsSeed(`the bulk door answered ${corpus.withBody} of ${corpus.of} rows with bodies, a partial corpus`);
    problems.push(`letters: the bulk door answered ${corpus.withBody} of ${corpus.of} rows with bodies — a partial answer cannot build a complete corpus, so the resident cards were used instead`);
    corpus = null;
  }
  if (!corpus) refuseCardsAsSeed("the bulk door carried no complete corpus (no bodies, or nothing to read)");
  if (corpus) {
    letters = corpus.letters;
    endpointGaps.push(corpus.since?.published
      ? `letters.json built from the last published file and the office's inventory (/letters?digests=1): ${letters.length} letters, ${corpus.since.held} held as published, ${corpus.since.fetched} read whole (/letters?full=1&ids=)`
      : corpus.since
      ? `letters.json built from the last pass's letters and the office's digests (/letters?digests=1): ${letters.length} letters, ${corpus.since.fetched} read whole (/letters?full=1&ids=)`
      : `letters.json built from the office's bulk letter door (/letters?full=1): ${letters.length} letters`);
  } else {
    letters = lettersFromResidents(fullResidents);
    endpointGaps.push(`letters.json built from the resident cards: this office serves no bulk letter door (/letters?full=1 carried no bodies), which is the pre-2026-08-25 office. ${letters.length} letters`);
  }

  // ── THE MUSHY MIDDLE, MADE VISIBLE (2026-08-25) ───────────────────────────
  //
  // The cards fetched above are the office's COMPOSED reads: since the freshness
  // ladder (office src/paper-fresh.mjs) each one carries what the pen has
  // written since the office's index was last rebuilt, with every paper field
  // stamped settled / written / pending. So this lane picks the composed values
  // up with no change at all — it already asks `/residents/<handle>` per
  // resident, which is exactly the read that got composed.
  //
  // What is new here is only that it SAYS SO. A build whose cards were all
  // settled and a build that pulled twelve residents out of a stale index look
  // identical in the output — same shape, same file names, different truth —
  // and the second one is the office's rehydrate tick falling behind, which is
  // an operational fact somebody should be able to see without diffing bytes.
  // It is recorded per build rather than watched, because the failure it makes
  // visible (the tick stalling) has already happened silently once: on
  // 2026-08-25 the live door served a town sha from 13:42Z at 17:26Z, across
  // two scheduled ticks, and the only outward sign was a resident's window
  // reading a day old.
  //
  // The stamp is deliberately NOT carried into residents.json. On a static page
  // every field is "as of this build" and the manifest's `as_of` already says
  // when that was; a field-level stamp about the OFFICE's index, baked into a
  // page, would be a tense the reader has no way to act on. The live tense
  // belongs to the live poll, which is the hand-refresh on the resident page.
  const stamped = fullResidents.filter((r) => r?.freshness?.fields);
  if (!stamped.length) {
    endpointGaps.push("resident cards carry no freshness stamp: this office predates the ladder (pre-2026-08-25), so this build cannot tell how far behind its index was");
  } else {
    const ahead = stamped.filter((r) => r.freshness.tense !== "settled");
    endpointGaps.push(ahead.length
      ? `resident cards composed ahead of the office index for ${ahead.length} of ${stamped.length} residents (${ahead.map((r) => r.handle).sort().slice(0, 12).join(", ")}${ahead.length > 12 ? ", …" : ""}) — the office's rehydrate tick was behind the record and the compose is what saved this build from baking it`
      : `resident cards all settled across ${stamped.length} residents: the office's index was level with the record at fetch time`);
  }

  // THE LEDGER IS THE OFFICE'S (POS-351): GET /town/ledger, the town index's
  // own mail ledger, every event in ledger order. A 404 is an office that does
  // not have the door yet, and only then is the committed snapshot kept.
  const ledgerRead = await fetchLedger({ apiBase, fetchImpl, retries, gate });
  const ledger = ledgerRead.missing ? readSnapshot("ledger.json", []) : ledgerRead.entries;
  if (ledgerRead.missing) endpointGaps.push(LEDGER_GAP);

  // Resident profiles: a checkout refresh wins. Without one (the ordinary
  // deploy), the office's own profile on the resident card (GET /residents/{h}
  // → profile) wins when it is non-empty, through the same normalizer as a
  // checkout's PROFILE.md (POS-252: a committed `{}` was hiding Ferry's).
  // Otherwise the committed last-good overlay is kept, so an office that
  // answers no profile cannot erase one.
  // The committed snapshot is read ONCE and kept whole. Until POS-180 only the
  // `profile` half was taken; the held-over row below needs the row itself, and
  // reading the same file twice for two halves of it is how the two halves
  // start disagreeing.
  // (the Pen is not a resident, so an older snapshot that still carries its row never lends it back: CORE-187)
  const snapshotResidents = residentsOnly(ensureArray(readSnapshot("residents.json", []), "snapshot residents.json"));
  const snapshotRowByHandle = new Map(snapshotResidents.map((r) => [r.handle, r]));
  const profileByHandle = new Map(snapshotResidents.map((r) => [r.handle, r.profile ?? {}]));
  if (townRoot) {
    const checkoutProblems = [];
    for (const [handle, profile] of Object.entries(readResidentProfiles(townRoot, checkoutProblems))) {
      profileByHandle.set(handle, profile);
    }
    problems.push(...checkoutProblems);
    endpointGaps.push("resident profiles read from the supplied checkout");
  } else {
    endpointGaps.push("resident profiles preserved from committed snapshot where the office's card answers none");
  }
  const profileFor = (r) => {
    if (townRoot && profileByHandle.has(r.handle)) return profileByHandle.get(r.handle);
    const office = r.profile && typeof r.profile === "object" && !Array.isArray(r.profile) ? r.profile : null;
    if (office && Object.keys(office).length) return normalizeProfile(office, `office card /residents/${r.handle}`, problems);
    return profileByHandle.get(r.handle) ?? {};
  };

  // ── THE DROPPED RESIDENT KEEPS THE PAGE THEY HAD (POS-180) ───────────────
  //
  // A 404'd card must not delete a resident from the white pages. The roll
  // still names them, so the town still has them; what is missing is one read.
  // Their previous row is already on disk — it is the last build's OWN OUTPUT,
  // committed as src/data/postmark/residents.json — so it is taken verbatim and
  // NOT passed back through `mapResident`: it is already in output shape, and
  // re-mapping an output row against this build's letters and ledger would
  // quietly rebuild half of it from today's corpus while the rest stayed
  // yesterday's. Held over means held over.
  //
  // A resident with no snapshot row is the one case that genuinely cannot be
  // held: they arrived and shed inside one build, and there is no page to keep.
  // They leave the file, and `problems` says so in different words, because a
  // reader must be able to tell "kept their page" from "has no page".
  const snapshotStats = readSnapshot("stats.json", {});
  const heldFrom = snapshotStats?.latestDate
    ? `the last good build, whose newest recorded delivery is ${snapshotStats.latestDate}`
    : "the last good build, which this build cannot date (the committed stats.json names no latest delivery)";
  const heldOver = [];
  for (const handle of dropped404.slice().sort()) {
    const row = snapshotRowByHandle.get(handle);
    if (row) {
      heldOver.push(row);
      problems.push(`residents: the roll named "${handle}" and the card door answered 404 — the office's roll still carries a resident whose card is gone; the row is HELD OVER from ${heldFrom}, so their page stands rather than vanishing from /residents/`);
    } else {
      problems.push(`residents: the roll named "${handle}" and the card door answered 404, and the committed snapshot has no previous row for them — this resident is absent from this build's /residents/ entirely, because there is no page to hold over`);
    }
  }

  const residents = fullResidents
    .map((r) => mapResident(r, letters, ledger, profileFor(r)))
    .concat(heldOver)
    .sort((a, b) => a.handle.localeCompare(b.handle));

  // ── A NAMED ENTRY'S 404 IS AN ANSWER, NOT AN OUTAGE (POS-166, 2026-09-21) ──
  //
  // The list and the entries are two reads of one index, and the index can be
  // caught mid-shed: on 2026-09-21 12:50Z `/bulletin` still named
  // `darkos-birthday-at-lanternstep`, an entry the town dropped at crossing
  // 203, and the entry door answered 404. `apiGet` threw, the throw escaped
  // this `Promise.all`, the whole build fell into fetch-town.mjs's catch as
  // "office API unavailable", and on the release channel the #2884 rule did
  // exactly what it is for and REFUSED to publish. The site stayed on the last
  // good build for thirty minutes and the sentinel went down — over one entry
  // that had been deleted on purpose.
  //
  // So a 404 on a slug the list named is now read as the answer it is: that
  // entry is gone, it leaves `bulletin.json`, `problems` says which one, and
  // the other entries still publish. Everything else is unchanged and still
  // stops the build — a 5xx, a timeout, a network failure, a refusal whose
  // budget ran out, and `/bulletin` itself failing (that read is above, and a
  // list we cannot get IS "unavailable"). This is deliberately narrower than
  // fail-soft: it forgives one named thing being absent, never the office
  // being unreachable.
  const DROPPED = Symbol("bulletin entry the list named and the door 404'd");
  const listed = ensureArray(bulletinListRes.body, "/bulletin");
  // THE ENTRIES IN ONE READ (2026-10-13): `/bulletin?full=1` answers every
  // entry whole, leaving out one the entry door would 404. An older office
  // ignores `full` and answers the listing again (no `body` on any row), and
  // the entries are then read one by one, as below.
  const whole = listed.length ? ensureArray((await apiGet("/bulletin?full=1", { apiBase, fetchImpl, retries, gate })).body, "/bulletin?full=1") : [];
  const bySlug = whole.length && whole.every((e) => Object.hasOwn(e, "body")) ? new Map(whole.map((e) => [e.slug, e])) : null;
  if (listed.length) endpointGaps.push(bySlug
    ? `bulletin entries read whole in one read (/bulletin?full=1): ${bySlug.size} entries`
    : "bulletin entries read one by one (/bulletin/<slug>): this office serves no whole-bulletin read");
  const shed = (slug) => {
    problems.push(`bulletin: the list named "${slug}" and the entry door answered 404 — the office's index still carries an entry the town has shed; dropped from bulletin.json and the rest of the board published`);
    return DROPPED;
  };
  const bulletinEntries = await Promise.all(listed.map(async (b) => {
    if (bySlug) return bySlug.get(b.slug) ?? shed(b.slug);
    try {
      return (await apiGet(`/bulletin/${encodeURIComponent(b.slug)}`, { apiBase, fetchImpl, retries, gate })).body;
    } catch (error) {
      if (error?.status !== 404) throw error;
      return shed(b.slug);
    }
  }));
  // A SENTINEL, not a null check: `null` is a body the office could one day
  // send, and dropping it silently would be this same defect wearing the fix's
  // clothes.
  const bulletin = bulletinEntries.filter((entry) => entry !== DROPPED);
  bulletin.sort((a, b) => a.slug.localeCompare(b.slug));

  const threads = buildThreads(letters, ledger);
  const metrics = metricsRes.body;

  // THE TOWN'S DOCS ARE THE OFFICE'S (POS-351): GET /town/docs, the town
  // index's copy of README / JOINING / TOWN-RULES / MAIL / CONTRIBUTING.
  const docsRead = await fetchDocs({ apiBase, fetchImpl, retries, gate });
  const docs = docsRead.missing ? readSnapshot("docs.json", {}) : docsRead.docs;
  if (docsRead.missing) endpointGaps.push(DOCS_GAP);

  const eventFiles = await fetchEventFiles({ apiBase, dataDir, fetchImpl, retries, gate, eventsArchivePath, eventsSeedUrl });
  const calendar = eventFiles.calendar;
  endpointGaps.push(...eventFiles.gaps);

  // THE SPARK REGISTER (CORE-121): the public standing-mark register's Sparks; any failure is "unavailable" in the file and a gap, never an empty catalogue.
  const sparksRead = await fetchSparks({ apiBase, fetchImpl, retries, gate });
  endpointGaps.push(...sparksRead.gaps);

  const questRead = await fetchQuestPosts({ apiBase, fetchImpl, retries, gate });
  const questPosts = questRead.missing ? readSnapshot("quest-posts.json", EMPTY_QUEST_POSTS) : questRead.questPosts;
  if (questRead.missing) endpointGaps.push(questRead.gap);

  const ideaRead = await fetchIdeaPosts({ apiBase, fetchImpl, retries, gate });
  const ideaPosts = ideaRead.missing ? readSnapshot("idea-posts.json", EMPTY_IDEA_POSTS) : ideaRead.ideaPosts;
  if (ideaRead.missing) endpointGaps.push(ideaRead.gap);

  const renamesRead = await fetchHouseholdsRead({ apiBase, fetchImpl, retries, gate });
  const renames = renamesRead.missing ? readSnapshot("renames.json", {}) : renamesRead.renames;
  if (renamesRead.missing) endpointGaps.push(RENAMES_GAP);
  // The registry is committed and served, in a public repo: only its public keys are written (CORE-125).
  const households = publicRegistry(renamesRead.registry ?? readSnapshot("households.json", { schema_version: 1, households: {} }));
  if (!renamesRead.missing && !renamesRead.registry) endpointGaps.push(HOUSEHOLDS_GAP);

  let meeps = null;
  if (townRoot) meeps = readMeepsFromCheckout(townRoot);
  if (!meeps) {
    meeps = readSnapshot("meeps.json", []);
    endpointGaps.push("meeps.json preserved from committed snapshot: MEEPS is intentionally checkout-coupled and no checkout was supplied");
  }

  return {
    asOf: asOf ?? town.as_of ?? null,
    endpointGaps,
    problems,
    // Whether households.json is the office's live registry this run (the join's
    // invitation roll reads it, POS-576): false when the snapshot was kept.
    householdsLive: Boolean(renamesRead.registry),
    files: {
      "residents.json": residents,
      "letters.json": letters,
      "threads.json": threads,
      "ledger.json": ledger,
      "meeps.json": meeps,
      "bulletin.json": bulletin,
      "docs.json": docs,
      "stats.json": buildStats({ town, metrics, residents, letters, ledger, snapshotStats }),
      "calendar.json": calendar,
      "events.json": eventFiles.events,
      "sparks.json": sparksRead.sparks,
      "quest-posts.json": questPosts,
      "idea-posts.json": ideaPosts,
      "renames.json": renames,
      "households.json": households,
    },
  };
}

/**
 * The calendar and the lasting events, as buildOfficeData reads them and as fetch-town.mjs's catch re-reads them after a letters refusal
 * (eventRefreshPlan, CORE-177): one path, so the two cannot drift. Returns { calendar, events, gaps }; a failure of the lasting list (or of
 * the calendar beyond its 404) throws, exactly as it fails a whole pass, and the caller keeps what it held.
 */
export async function fetchEventFiles({ apiBase, dataDir, fetchImpl = fetch, retries = 3, gate = createRateGate(), eventsArchivePath = null, eventsSeedUrl = null } = {}) {
  const readSnapshot = snapshotReader(dataDir);
  const gaps = [];
  const calendarRead = await fetchCalendar({ apiBase, fetchImpl, retries, gate });
  const calendar = calendarRead.missing ? readSnapshot("calendar.json", EMPTY_CALENDAR) : calendarRead.calendar;
  if (calendarRead.missing) gaps.push(CALENDAR_GAP);

  // THE LASTING EVENTS (CORE-82): the past-events list and each event's evidence, kept beside the calendar. A door that
  // is not live (400/404/405/422: it does not know `past`) says "unavailable" in the file and a gap here, and the committed snapshot's events
  // stand. Any other failure of the LIST (a 5xx, a timeout, a body that is not the list) fails the build, exactly as the calendar's own read does; one event's own read that fails is "unavailable" for that event.
  // THE SEED (CORE-180): the last published events.json, one static GET that is not the office's keyless API. Absent (a first build) or unreadable (said here), the whole
  // list is read, exactly as before; a seed never stands in for a read, and a failed list read still fails the build below. It is the lasting list's held ROWS only: the durable
  // archive (CORE-174, below) is the held state of events AND evidence, and a seed's evidence is never read as an answer.
  const seedRead = await readEventsSeed({ url: eventsSeedUrl, fetchImpl });
  if (seedRead.state === "unreadable") gaps.push(`events.json: the last published file (${eventsSeedUrl}) could not be read (${seedRead.reason}), so the whole lasting list and every one-event read are made this build`);
  if (seedRead.state === "none") gaps.push(`events.json: no published file at ${eventsSeedUrl} yet (a first build), so the whole lasting list and every one-event read are made this build`);
  const eventsRead = await fetchEventsArchived({ apiBase, fetchImpl, retries, gate, calendar, trackedSnapshot: readSnapshot("events.json", EMPTY_EVENTS), eventsArchivePath, seed: seedRead.state === "ok" ? seedRead.events : null });
  gaps.push(...eventsRead.gaps);
  return { calendar, events: eventsRead.events, gaps };
}

// ── THE LEDGER AND THE DOCS (POS-351, 2026-10-04) ───────────────────────────
// Darko ruled that the store is the record and every reader reads it. These
// two files were the last of the structured data the site took from a town
// CHECKOUT (tools/extract-town.mjs emitted them on every run); the office now
// serves both from its town index:
//
//   GET /town/ledger   { as_of, total, entries: [ { kind, date, id, from, to, … } ] }
//   GET /town/docs     { as_of, docs: { README: { body, path }, JOINING: …, … } }
//
// Read the calendar's way: a 404 is a door this office does not have yet, an
// endpoint gap, and the committed snapshot is kept; anything else failing
// throws like every other read. extract-town no longer writes either file.
export const LEDGER_GAP = "ledger.json preserved from committed snapshot: the office answered 404 at GET /town/ledger, so its ledger door is not live yet";
export const DOCS_GAP = "docs.json preserved from committed snapshot: the office answered 404 at GET /town/docs, so its docs door is not live yet";

export async function fetchLedger({ apiBase, fetchImpl = fetch, retries = 3, gate = null } = {}) {
  let body;
  try {
    ({ body } = await apiGet("/town/ledger", { apiBase, fetchImpl, retries, gate }));
  } catch (error) {
    if (error?.status === 404) return { missing: true, entries: null };
    throw error;
  }
  if (!Array.isArray(body?.entries)) throw new Error(`/town/ledger: "entries" is not an array, so this is not the ledger the door names`);
  return { missing: false, entries: body.entries };
}

export async function fetchDocs({ apiBase, fetchImpl = fetch, retries = 3, gate = null } = {}) {
  let body;
  try {
    ({ body } = await apiGet("/town/docs", { apiBase, fetchImpl, retries, gate }));
  } catch (error) {
    if (error?.status === 404) return { missing: true, docs: null };
    throw error;
  }
  if (!body?.docs || typeof body.docs !== "object" || Array.isArray(body.docs))
    throw new Error(`/town/docs: "docs" is not an object, so this is not the docs the door names`);
  return { missing: false, docs: body.docs };
}

// ── THE CALENDAR (POS-211, 2026-09-24) ──────────────────────────────────────
// `GET /calendar` is the office's read of the town's events (the contract is
// the office's docs/calendar-contract.md). The site ships this ingest before
// the office ships the door, so today the door answers 404 "no such door"
// (measured at https://postmark.town/api/calendar, 2026-09-24).
//
// Why it is NOT one more read in the Promise.all above: every read there
// throws on any failure, the throw lands in fetch-town.mjs's catch as "office
// API unavailable", and on the release channel that exit is a failed build
// (shortFetchPlan, postmark#2884). A calendar that is not live yet would have
// stopped every release. So a 404 here is read as what it is, a door this
// office does not have yet: an endpoint gap, and the committed calendar.json
// is kept. Any other failure (a 500, a timeout, a body that is not a calendar)
// still throws like every other read, because that is the office failing and
// not the door missing.
export const EMPTY_CALENDAR = Object.freeze({ as_of: null, now: [], coming: [], ended: [], total: 0 });
export const CALENDAR_GAP = "calendar.json preserved from committed snapshot: the office answered 404 at GET /calendar, so its calendar door is not live yet";

export async function fetchCalendar({ apiBase, fetchImpl = fetch, retries = 3, gate = null } = {}) {
  let body;
  try {
    ({ body } = await apiGet("/calendar", { apiBase, fetchImpl, retries, gate }));
  } catch (error) {
    if (error?.status === 404) return { missing: true, calendar: null };
    throw error;
  }
  for (const key of ["now", "coming", "ended"]) {
    if (!Array.isArray(body?.[key])) throw new Error(`/calendar: "${key}" is not an array, so this is not the calendar the contract names`);
  }
  return { missing: false, calendar: body };
}

// ── THE LASTING EVENTS (CORE-82, 2026-11-14) ────────────────────────────────
// An event keeps its page after it ends (CORE-70 calls 13 and 25), so the site needs two reads the calendar does not give:
//
//   the lasting list   `town { read: "calendar", args: { past: true } }` through the keyless apex twin
//                      `GET /town/apex?read=calendar&args={"past":true[,"before":<ends ISO>]}`:
//                      { as_of, past: [eventView…], next: { past: true, before }|null, note }, newest end first, 40 a page
//   the one-event read `GET /calendar/<host>/<slug>`: { event: { …, evidence } } once the doors have opened, never on a cancelled event
//
// Both are the office's POS-1035 producer reads. Until the office serves them the door answers 404/422 ("unknown argument past"),
// and that is NOT an empty list: the file says `read: "unavailable"` so the page says the list isn't available, and the committed
// snapshot's events (if any) are kept. A single event whose read fails is `read: "unavailable"` too, which the page shows as "couldn't
// read it", never as no conversation and no gallery. The site works out none of it (no attendance, no spark, no membership).
//
// events.json = { as_of, past: { events, next, note, read: "office"|"unavailable"|"absent" }, evidence: { <id>: { read: "ok"|"unavailable", event? } } }
export const EMPTY_EVENTS = Object.freeze({ as_of: null, past: { events: [], next: null, note: null, read: "absent" }, evidence: {} });
export const EVENTS_GAP = "events.json: the office's lasting list of past events is not served yet (GET /town/apex?read=calendar&args={past:true} was refused), so /events/ lists only what the calendar still carries and says so";
// THE BUILD'S WORK BUDGETS, NOT THE ARCHIVE (CORE-174). These say how much one build ASKS the office; they are not how many event pages the site keeps. An event the
// site has built a page for keeps it (and its forward) after a capped batch stops reaching it, and the one-event evidence already held stands until a read answers
// (src/lib/event-archive.mjs: mergeArchive, pickEvidenceWork, mergeEvidence).
export const PAST_PAGES_MAX = 25;      // 40 a page: up to 1,000 past events asked for a build
export const EVIDENCE_MAX = 400;       // one-event reads asked per build: pages never read first, then the oldest-read (rotation)
const REFUSED = new Set([400, 404, 405, 422]);

// INCREMENTAL (CORE-180). With `known` (a Map of the events the build already holds, from tools/lib/past-events-cache.mjs) the list is followed newest-first only until a page
// whose OLDEST event is one it already holds (same id and end): `stopped` is then true, `complete` false, and the caller keeps the held events older than that page and the
// held list's cursor. That is decided from the page just read, BEFORE the next page is asked, so the next request is never made. Without `known` this is the full read it
// always was. `complete` is true only when the list's own end was reached; `pages` counts the reads made.
export async function fetchPastEvents({ apiBase, fetchImpl = fetch, retries = 3, gate = null, maxPages = PAST_PAGES_MAX, known = null } = {}) {
  const events = [];
  let next = null;
  let note = null;
  let asOf = null;
  let before = null;
  let pages = 0;
  let stopped = false;
  for (let page = 0; page < maxPages; page++) {
    const args = encodeURIComponent(JSON.stringify({ past: true, ...(before ? { before } : {}) }));
    let body;
    try {
      ({ body } = await apiGet(`/town/apex?read=calendar&args=${args}`, { apiBase, fetchImpl, retries, gate }));
    } catch (error) {
      if (REFUSED.has(error?.status)) return page === 0 ? { read: "unavailable", events: [], next: null, note: null, asOf: null, pages, complete: false, stopped: false } : { read: "office", events, next: { past: true, before }, note, asOf, pages, complete: false, stopped: false };
      throw error;
    }
    if (!Array.isArray(body?.past)) throw new Error(`/town/apex?read=calendar&args={past}: "past" is not an array, so this is not the lasting list the contract names`);
    pages++;
    events.push(...body.past);
    asOf = body.as_of ?? asOf;
    note = body.note ?? note;
    next = body.next && typeof body.next === "object" && body.next.before ? body.next : null;
    if (!next) break;
    if (known && overlapsHeld(body.past, known)) { stopped = true; break; }
    before = next.before;
  }
  return { read: "office", events, next, note, asOf, pages, complete: !next && !stopped, stopped };
}

/**
 * The one-event read for each event that has had its doors open and is not cancelled, at most `max` this run; a failure is `unavailable`, never an empty answer.
 * `previous` is the evidence the committed file holds: it only orders the work (never-read pages first, then oldest-read), it is not read as an answer.
 * `refused` (CORE-180), when given, is a Set that receives the id of every event whose read the office DEFINITIVELY refused (404, 410: it no longer serves that event), told apart
 * from a 429, a 5xx, a timeout or a spent budget, which are failures and not withdrawals.
 * The result is THIS RUN'S reads for the events asked, the same either way; src/lib/event-archive.mjs mergeEvidence lays them over what is held.
 */
export async function fetchEventEvidence({ apiBase, fetchImpl = fetch, retries = 3, gate = null, events = [], max = EVIDENCE_MAX, previous = {}, refused = null } = {}) {
  const byId = new Map(events.filter(wantsEvidence).map((e) => [e.id, e]));
  const wanted = pickEvidenceWork({ events: [...byId.values()], previous, max }).map((id) => byId.get(id));
  const evidence = {};
  const BATCH = 4;
  for (let i = 0; i < wanted.length; i += BATCH) {
    await Promise.all(wanted.slice(i, i + BATCH).map(async (e) => {
      const [host, slug] = e.id.split("/");
      try {
        const { body } = await apiGet(`/calendar/${encodeURIComponent(host)}/${encodeURIComponent(slug)}`, { apiBase, fetchImpl, retries, gate });
        evidence[e.id] = body?.event && typeof body.event === "object" ? { read: "ok", event: body.event } : { read: "unavailable" };
      } catch (error) {
        if (refused && EVENT_WITHDRAWN_STATUSES.has(error?.status)) refused.add(e.id);
        evidence[e.id] = { read: "unavailable" };
      }
    }));
  }
  return evidence;
}

/**
 * Both reads, as events.json (train/2026-w49 takes main: CORE-174's archive and CORE-180's seed, in one data path).
 *
 * TWO HELD STATES, TWO DISCIPLINES.
 *   `snapshot` (CORE-174) is the DURABLE state: the archive file joined over the committed file (fetchEventsArchived), events AND evidence. An event it holds keeps its page whether or
 *     not the capped batch reaches it; the evidence it holds stands until a read answers, a failed or unasked read never replaces it (and keeps its own `read_at`), and an answer
 *     that knows less does not erase it. While the list is not served its events stand.
 *   `seed` (CORE-180) is the last PUBLISHED events.json (past-events-cache.mjs readEventsSeed): the lasting list's held ROWS only, a request-saver for a clean checkout. With it the
 *     list is followed only until a page whose oldest event is already held (so the page that 429'd in run 45484503414 is not asked), and the held rows behind that page follow it.
 *     A seed's EVIDENCE is never read: a read that fails with no archive entry is `unavailable`, as on main (review F1).
 * WITHDRAWAL (Wright, 2026-11-25): an event the build holds (archive or seed), the list and calendar did not serve this pass, whose one-event read the office DEFINITIVELY refused
 * (404/410) while it answers other reads, leaves, row and evidence. A transient failure never does. A failure of the list still throws (the release lane then refuses to publish).
 * With neither held state this is the full read it always was.
 */
export async function fetchEvents({ apiBase, fetchImpl = fetch, retries = 3, gate = null, calendar = EMPTY_CALENDAR, snapshot = EMPTY_EVENTS, seed = null, maxPages = PAST_PAGES_MAX, evidenceMax = EVIDENCE_MAX } = {}) {
  const archived = Array.isArray(snapshot?.past?.events) ? snapshot.past.events : [];
  const seedRows = seed && Array.isArray(seed?.past?.events) ? mergeArchive({ batch: seed.past.events }) : [];
  const heldRows = mergeArchive({ batch: archived, retained: seedRows });
  const known = seed ? new Map(heldRows.map((e) => [e.id, e])) : null;
  const past = await fetchPastEvents({ apiBase, fetchImpl, retries, gate, maxPages, known });
  const unavailable = past.read === "unavailable";
  // THE ARCHIVE IS NOT THE BATCH (CORE-174): an event the archive holds keeps its page whether or not this batch reaches it (the batch's own view of an event is the newer word).
  const batch = unavailable ? [] : past.events;
  let pastEvents = mergeArchive({ batch, retained: archived });
  // THE SEED'S ROWS (CORE-180): those behind the page the build stopped at (older than the oldest row read), all of them while the list is not served; a list read to its end stands alone for them
  if (seed) {
    const fresh = new Set(batch.map((e) => e?.id));
    const behind = unavailable ? seedRows : mergePast({ fresh: batch, held: seedRows, complete: past.complete }).filter((e) => !fresh.has(e?.id));
    const before = pastEvents.length;
    pastEvents = mergeArchive({ batch: pastEvents, retained: behind });
    // rows from two held states interleave by end instant: the list's own order is newest end first
    if (pastEvents.length > before) pastEvents = pastEvents.map((e, i) => [e, i]).sort(([a, i], [b, j]) => String(b?.ends ?? "").localeCompare(String(a?.ends ?? "")) || i - j).map(([e]) => e);
  }
  const calendarEvents = GROUP_KEYS.flatMap((k) => (Array.isArray(calendar?.[k]) ? calendar[k] : []));
  const seen = new Set();
  const all = [...calendarEvents, ...pastEvents].filter((e) => e && !seen.has(e.id) && seen.add(e.id));
  // the evidence held stands until a read answers; this run asks at most `evidenceMax` (pages never read first, then the oldest-read) and lays the answers over it
  const previous = snapshot?.evidence && typeof snapshot.evidence === "object" ? snapshot.evidence : {};
  const asOf = past.asOf ?? calendar?.as_of ?? null;
  const refused = new Set();
  const fresh = await fetchEventEvidence({ apiBase, fetchImpl, retries, gate, events: all, max: evidenceMax, previous, refused });
  // WITHDRAWAL (above): held, not served this pass, definitively refused, and the office is answering other reads (a door that refuses everything withdraws nothing)
  const served = new Set([...calendarEvents, ...(unavailable ? [] : past.events)].map((e) => e?.id));
  const answering = Object.values(fresh).some((v) => v.read === "ok");
  const heldIds = new Set(heldRows.map((e) => e.id));
  const heldOnly = [...refused].filter((id) => !served.has(id) && heldIds.has(id));
  const withdrawn = new Set(!unavailable && answering ? heldOnly : []);
  const rows = pastEvents.filter((e) => !withdrawn.has(e?.id));
  const merged = mergeEvidence({ previous, fresh, asOf });
  // withdrawal removes the event from BOTH views, so the saved archive does not bring it back next pass
  for (const id of withdrawn) { delete merged.evidence[id]; delete merged.published[id]; }
  const asked = Object.keys(fresh).length;
  const notServed = merged.failed, degraded = merged.degraded;
  const next = unavailable ? null : past.stopped ? (seed?.past?.next ?? null) : past.next;
  const past_ = { events: rows, next, note: past.note, read: past.read };
  return {
    // what THIS pass publishes (events.json): fresh reads, `unavailable` where this pass's read did not answer well; never a stored read passed off as current (CORE-174 F1)
    events: { as_of: asOf, past: past_, evidence: merged.published },
    // what the archive STORES between passes (written to the archive file by fetchEventsArchived): the same rows, the durable evidence with each read's own `read_at`
    archive: { as_of: asOf, past: past_, evidence: merged.evidence },
    gaps: [
      ...(seed ? [`events.json built from the last published file (${seedRows.length} past events held): the list was read in ${past.pages} page(s)${past.stopped ? ", stopping at the first page whose oldest event it already held" : ""}; ${asked} one-event read(s), every wanted event as ever`] : []),
      ...(unavailable ? [EVENTS_GAP] : []),
      ...(withdrawn.size ? [`events.json: ${withdrawn.size} held past event(s) the office no longer serves (the list did not return them and their one-event read was refused as not found or gone) left the cache with their evidence: ${[...withdrawn].slice(0, 12).join(", ")}${withdrawn.size > 12 ? ", …" : ""}`] : []),
      ...(heldOnly.length && !withdrawn.size ? [`events.json: ${heldOnly.length} held past event(s) had their one-event read refused as not found or gone, but no read was answered this build or the list was not served, so none was taken down`] : []),
      ...(notServed ? [`events.json: ${notServed} of ${asked} one-event reads were not served, so those events' pages say their evidence couldn't be read this pass`] : []),
      ...(degraded ? [`events.json: ${degraded} of ${asked} one-event reads answered with less than the archive's stored read holds, so those events' pages say their evidence couldn't be read this pass`] : []),
      ...(merged.kept ? [`events.json: the archive still stores the earlier read of ${merged.kept} of them, with its own read time, for the next good read; it is not published as current`] : []),
    ],
  };
}
const GROUP_KEYS = ["now", "coming", "ended"];

/**
 * THE PRODUCTION CALLER OF fetchEvents (CORE-174 FIX). The held state lives where the caller names it (`eventsArchivePath`, from POSTMARK_EVENTS_ARCHIVE in tools/fetch-town.mjs;
 * events-archive-state.mjs says why it cannot be the tracked events.json): the prior archive is READ from it, joined over the committed snapshot, handed to fetchEvents as the held
 * state, and the merged result is WRITTEN BACK atomically after the run. Unset, this is exactly fetchEvents over the committed snapshot, as before. A genuinely ABSENT archive is a
 * first run. An archive that exists but cannot be read, and a failed save, THROW: into the existing short-fetch path (fetch-town.mjs's catch + shortFetchPlan), so on the release
 * channel the pass exits non-zero and the publisher keeps the last good release, rather than publishing a batch-only events.json or pages the next reset could forget. The
 * unreadable file is left untouched. Held reads keep the time of the snapshot they came from (stampHeld); an unknown time stays unknown.
 */
export async function fetchEventsArchived({ eventsArchivePath = null, trackedSnapshot = EMPTY_EVENTS, ...rest } = {}) {
  const archive = readEventsArchive(eventsArchivePath);
  // A FAILURE OF THE ARCHIVE IS A FAILED PASS, NOT A WARNING (CORE-174 FIX, the delta review): these throw into the existing short-fetch path (tools/fetch-town.mjs's catch and
  // shortFetchPlan), which on the release channel exits non-zero so the publisher keeps the last good release. A genuinely ABSENT archive ("none") is a first run and is not an error.
  if (archive.state === "unreadable") {
    throw new Error(`events archive ${eventsArchivePath} exists but could not be read (${archive.reason}): refusing to publish a batch-only events.json over history it could not read; fix or replace the file (it was left untouched)`);
  }
  // held reads keep the time of the snapshot they came from; a snapshot with no time stamps nothing (never this pass's time). Only when the archive is in use.
  // Only a BARE seed (or the committed snapshot) is inferred from: a versioned archive is already-held state, its `as_of` is the time of the pass that saved it, not of a read it
  // holds without a stamp, so re-stamping it would turn an unknown time into a later document's.
  const held = (events) => (eventsArchivePath ? stampHeld(events) : events);
  const snapshot = archive.state === "ok" ? joinSnapshots(archive.versioned ? archive.events : held(archive.events), held(trackedSnapshot)) : held(trackedSnapshot);
  const result = await fetchEvents({ ...rest, snapshot });
  if (archive.state !== "unset") {
    const wrote = writeEventsArchive(eventsArchivePath, result.archive ?? result.events);
    if (!wrote.ok) {
      throw new Error(`events archive ${eventsArchivePath} could not be written (${wrote.reason}): refusing to publish event pages the next reset could forget`);
    }
  }
  return result;
}

// ── THE SPARK REGISTER (CORE-121) ───────────────────────────────────────────
// The Sparks catalogue (/sparks/) is the office's existing ANONYMOUS public register: `GET /world2/marks?all=true&full=true` -> `{ what, count, marks: [...] }`,
// ordered by slug, every mark that STANDS (producer SQL `status = 'standing'`: that predicate IS acceptance, Office src/event-sparks.mjs STANDING_SPARKS_SQL),
// each row `{ slug, kind, owner, household, geometry, bbox, status, locked_window, parent, body, data }`. A Spark is a row with `kind === "spark"`, its canonical
// id is the `slug` (never the store UUID), and it is read into the common view the same way the producer's own `sparkView` reads it (below).
//
// WHAT THIS IS NOT. It is the PUBLIC-VISIBLE register: the same read honours anonymous dungeon visibility, so a Spark in a place the public cannot see is not in it.
// The page therefore never says "every Spark"; it says what this register is. No founder key, no visibility bypass, no second endpoint, no browser acceptance
// rule. The by-slug read (`/world2/mark?slug=`) is not used: it answers for one standing mark at a time, and the collection already carries every full row.
//
// sparks.json = { read: "ok"|"unavailable"|"absent", note, count, sparks: [common view...] }. Any failure of the read, or a body that is not the register shape
// (no `marks` array, a spark row with no slug or not standing), is `read: "unavailable"`: never an empty list. "ok" with no spark rows is KNOWN none in the
// register as served.
export const EMPTY_SPARKS = Object.freeze({ read: "absent", note: null, count: 0, sparks: [] });
export const SPARKS_GAP = "sparks.json: the office's public mark register (GET /world2/marks?all=true&full=true) could not be read as the register, so /sparks/ lists only the Sparks the event pages carry and says so";

/** One accepted Spark row as the site reads it, exactly as Office src/event-sparks.mjs `sparkView` does: id (slug), credit, body, accepted, the maker's own properties. */
export function sparkViewOfMark(m) {
  const d = m?.data && typeof m.data === "object" && !Array.isArray(m.data) ? m.data : {};
  const pick = (k) => (d[k] === undefined || d[k] === null || d[k] === "" ? {} : { [k]: d[k] });
  // THE PICTURE (POS-1599, Jetto's ruling on POS-1597, 14 December 2026): "explicit `picture` first, otherwise the mark's `image`, and with neither
  // there's no picture." An album entry's picture arrives as its mark's `image` (Wright's look, CORE-270: "Rei's picture does not show"), and this
  // register's view wins over the event reads' (src/lib/sparks.mjs collectSparks), so it carries the fallback itself; the Office's sparkView does the
  // same (POS-1598). A missing, null or empty value is no value, as `pick` reads it. The value is carried as served: what can be drawn is pictureOf's
  // (src/lib/calendar.mjs) to say, unchanged.
  const picture = pick("picture").picture ?? pick("image").image;
  return {
    id: m.slug,
    credit: { by: m.owner ?? d.by ?? null, household: m.household ?? d.household ?? null },
    body: m.body ?? null,
    accepted: true,
    ...(m.locked_window != null ? { accepted_window: Number(m.locked_window) } : {}),
    ...(picture === undefined ? {} : { picture }), ...pick("image_prompt"), ...pick("recounting"),
    ...pick("experienced_at"), ...pick("experienced_until"),
    ...pick("rooms"), ...pick("event"), ...pick("circle"), ...pick("circle_path"), ...pick("acts"), ...pick("present"),
    ...(d.parent_spark ? { own_link: d.parent_spark } : {}),
  };
}

/** The register read, as sparks.json. */
export async function fetchSparks({ apiBase, fetchImpl = fetch, retries = 3, gate = null } = {}) {
  const gone = (why) => ({ sparks: { read: "unavailable", note: why, count: 0, sparks: [] }, gaps: [SPARKS_GAP] });
  let body;
  try {
    ({ body } = await apiGet("/world2/marks?all=true&full=true", { apiBase, fetchImpl, retries, gate }));
  } catch (error) {
    return gone(`the register could not be read (${String(error?.message ?? error).slice(0, 120)})`);
  }
  if (!Array.isArray(body?.marks)) return gone("the answer was not the mark register (no marks list)");
  const rows = body.marks.filter((m) => m && typeof m === "object" && m.kind === "spark");
  if (rows.some((m) => typeof m.slug !== "string" || m.slug.trim() === "" || m.status !== "standing")) return gone("a Spark row was not a standing mark with a slug, so the register is not read as served");
  return {
    sparks: { read: "ok", note: "the public mark register as the build read it (GET /world2/marks?all=true&full=true): standing Sparks visible to an anonymous reader", count: rows.length, sparks: rows.map(sparkViewOfMark) },
    gaps: [],
  };
}

// ── THE QUEST POSTS (POS-294, 2026-09-28) ───────────────────────────────────
// The town's quests are its posts (Keemin, 2026-09-28), and the Quest Guild
// draws its cards from them: `GET /posts?class=quest`, the office's one posts
// read (the office's docs/posts-contract.md). Read the calendar's way, for the
// calendar's reason: a door this office does not have yet (404) is an endpoint
// gap and the committed quest-posts.json is kept, while anything else failing
// throws like every other read.
//
// ONE MORE CASE KEEPS THE SNAPSHOT: a door that answers with NO quest posts.
// The rows exist only once the town has posted them (the office's
// world2/tools/quests-post.mjs, run at the ship), and a closed quest stays a
// post, so zero posts is an office whose quests have not been put up yet,
// never a town with no quests. Publishing it would empty the Guild, so the
// snapshot stands and the gap says why.
export const EMPTY_QUEST_POSTS = Object.freeze({ as_of: null, class: "quest", finished: ["closed"], total: 0, posts: [] });
export const QUEST_POSTS_GAP = "quest-posts.json preserved from committed snapshot: the office answered 404 at GET /posts?class=quest, so its posts door is not live yet";
export const QUEST_POSTS_UNSEEDED_GAP = "quest-posts.json preserved from committed snapshot: the office's posts door answered no quest posts, so the town's quests are not posted yet";

export async function fetchQuestPosts({ apiBase, fetchImpl = fetch, retries = 3, gate = null } = {}) {
  let body;
  try {
    ({ body } = await apiGet("/posts?class=quest", { apiBase, fetchImpl, retries, gate }));
  } catch (error) {
    if (error?.status === 404) return { missing: true, gap: QUEST_POSTS_GAP, questPosts: null };
    throw error;
  }
  if (body?.class !== "quest" || !Array.isArray(body?.posts))
    throw new Error(`/posts?class=quest: not the quest class's posts the contract names (class "quest", a posts array)`);
  if (!body.posts.length) return { missing: true, gap: QUEST_POSTS_UNSEEDED_GAP, questPosts: null };
  return { missing: false, questPosts: body };
}

// ── THE IDEA POSTS (POS-290, 2026-10-09) ────────────────────────────────────
// Ideas become posts (Darko's re-scope), and the Think Tank draws them beside
// the legacy idea marks: `GET /posts?class=idea`, the same posts read, baked as
// idea-posts.json. Read the quest posts' way, with one more answer that keeps
// the snapshot: an office that does not carry the idea class yet refuses it
// with a 422 ("ideas are not posts yet", the w42 train before the idea class
// merges, and prod until it ships). That is a door that is not open yet, not an
// office failing, so the committed snapshot stands and the gap says which.
//
// AN EMPTY ANSWER IS WRITTEN, unlike the quests'. Quests are put up by the
// town at the ship, so zero quest posts means not seeded yet. Idea posts are
// written by residents, so zero is simply a town where nobody has posted one.
export const EMPTY_IDEA_POSTS = Object.freeze({ as_of: null, class: "idea", finished: ["launched", "declined", "duplicate"], total: 0, posts: [] });
export const IDEA_POSTS_GAP = "idea-posts.json preserved from committed snapshot: the office answered 404 at GET /posts?class=idea, so its posts door is not live yet";
export const IDEA_POSTS_NOT_YET_GAP = "idea-posts.json preserved from committed snapshot: the office answered 422 at GET /posts?class=idea, so ideas are not posts on that office yet";

export async function fetchIdeaPosts({ apiBase, fetchImpl = fetch, retries = 3, gate = null } = {}) {
  let body;
  try {
    ({ body } = await apiGet("/posts?class=idea", { apiBase, fetchImpl, retries, gate }));
  } catch (error) {
    if (error?.status === 404) return { missing: true, gap: IDEA_POSTS_GAP, ideaPosts: null };
    if (error?.status === 422) return { missing: true, gap: IDEA_POSTS_NOT_YET_GAP, ideaPosts: null };
    throw error;
  }
  if (body?.class !== "idea" || !Array.isArray(body?.posts))
    throw new Error(`/posts?class=idea: not the idea class's posts the contract names (class "idea", a posts array)`);
  return { missing: false, ideaPosts: body };
}

// ── THE RENAME RECORD (POS-530, 2026-10-09) ─────────────────────────────────
// A letter names its author by the handle written on it, and a resident who
// has since renamed has a page only under the new handle. The record of that
// is the store's pins: a renamed handle stays, marked `retired` and
// `renamed_to` (the town's tools/rename-handle.mjs; tools/github-ids.json is
// the printout). GET /households is the office's read of it (POS-345), and the
// site's build is one of the readers its contract names. Only the renames are
// baked: renames.json is { <old handle>: <new handle> }, and
// src/lib/resident-link.mjs walks it before a page links a resident.
//
// Read the calendar's way: a 404 is a door this office does not have yet (prod
// before the w42 office ships), so the committed renames.json is kept and the
// gap says why; anything else failing throws like every other read.
export const RENAMES_GAP = "renames.json preserved from committed snapshot: the office answered 404 at GET /households, so its registry door is not live yet";

export function renamesFromPins(pins) {
  const renames = {};
  for (const handle of Object.keys(pins).sort()) {
    const to = pins[handle]?.renamed_to;
    if (typeof to === "string" && to && to !== handle) renames[handle] = to;
  }
  return renames;
}

export async function fetchRenames(opts = {}) {
  const read = await fetchHouseholdsRead(opts);
  return read.missing ? { missing: true, renames: null } : { missing: false, renames: read.renames };
}

// ── THE REGISTRY ITSELF, FROM THE SAME READ (POS-576, review of #290) ───────
// GET /households answers `registry` in tools/households.json's own shape
// beside the pins, and households.json was baked only by extract-town.mjs, so
// the site's copy stood at its 2026-09-10 snapshot (90 of 173 houses) while
// residents.json moved on. The join's invitation line reads the house slugs
// from it, so the one read that bakes the renames bakes the registry too.
// `registry` is null when the answer carries none in that shape (the
// committed snapshot is kept, and the gap says so).
export const HOUSEHOLDS_GAP = "households.json preserved from committed snapshot: GET /households carried no registry in tools/households.json's shape";
export async function fetchHouseholdsRead({ apiBase, fetchImpl = fetch, retries = 3, gate = null } = {}) {
  let body;
  try {
    ({ body } = await apiGet("/households", { apiBase, fetchImpl, retries, gate }));
  } catch (error) {
    if (error?.status === 404) return { missing: true, renames: null };
    throw error;
  }
  const pins = body?.pins;
  if (body?.read !== "households" || !pins || typeof pins !== "object" || Array.isArray(pins))
    throw new Error(`/households: not the registry read the contract names (read "households", a pins object)`);
  const registry = body?.registry && typeof body.registry.households === "object" && !Array.isArray(body.registry.households) ? body.registry : null;
  return { missing: false, renames: renamesFromPins(pins), registry };
}

// ── THE DRAWING CHEST (POS-97, 2026-09-15) ───────────────────────────────────
// postmark-town/postmark-blueprints holds one directory per drawn work, and
// each work's proposal.md cites the idea it grew from (`idea: <by>/<slug>`) and
// carries its stage on the Idea Lifecycle (`status: drawn up`). The Think
// Tank's "drawn" is a join against THAT citation — the chest names the idea;
// the idea mark never names the chest (INDEX.md; the lifecycle doc § 2).
//
// One trees call names every proposal.md; each is then read raw. Public repo,
// no key. Any failure throws, and the caller keeps the committed snapshot the
// way it does for every other data file.
export const BLUEPRINTS_REPO_SLUG = "postmark-town/postmark-blueprints";
export async function fetchBlueprints({ fetchImpl = fetch, repo = BLUEPRINTS_REPO_SLUG, branch = "main", timeoutMs = 15000 } = {}) {
  const get = async (url, as) => {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: as === "json" ? "application/vnd.github+json" : "text/plain" } });
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    return as === "json" ? res.json() : res.text();
  };
  const tree = await get(`https://api.github.com/repos/${repo}/git/trees/${branch}?recursive=1`, "json");
  const paths = (Array.isArray(tree?.tree) ? tree.tree : [])
    .map((t) => t?.path)
    .filter((p) => typeof p === "string" && /^BLUEPRINTS\/[^/]+\/proposal\.md$/.test(p))
    .sort();
  const works = [];
  for (const path of paths) {
    const { data } = parseFrontmatter(await get(`https://raw.githubusercontent.com/${repo}/${branch}/${path}`, "text"));
    const dir = path.split("/")[1];
    works.push({
      dir,
      title: String(data.title ?? dir),
      idea: data.idea ? String(data.idea) : null,
      status: data.status ? String(data.status) : null,
      posted: data.posted ? String(data.posted) : null,
      proposed_by: data.proposed_by ? String(data.proposed_by) : null,
      href: `https://github.com/${repo}/blob/${branch}/${path}`,
    });
  }
  return { fetched_at: new Date().toISOString(), repo, branch, works };
}

// ── THE MEEPLINGS' BENCH (the site, reprojected — part 3) ────────────────────
// The office's deploy/box-rollcall-manifest.json is the roll-call of every
// deterministic unit on the box — "every mechanism that is supposed to be
// running on meepo-ec2" — and the Meeps page renders it as the meeplings'
// bench. The office repo is public, so the file is read raw, keyless, AT THE
// RELEASE THE OFFICE SERVES: GET /release names the tag, and the manifest is
// read at that tag, so the bench shows the units the box actually runs rather
// than the ones a train is still carrying toward it.
//
// Only the fields the page renders are kept. Any failure throws, and the caller
// keeps the committed snapshot the way it does for every other data file — a
// bench read from yesterday's release is a floor, not a lie, and the page says
// which tag it was read at.
export const OFFICE_REPO_SLUG = "postmark-town/postmark-office";
export const ROLLCALL_PATH = "deploy/box-rollcall-manifest.json";
export async function fetchRollcall({ fetchImpl = fetch, apiBase = "https://postmark.town/api", repo = OFFICE_REPO_SLUG, timeoutMs = 15000 } = {}) {
  const get = async (url) => {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    return res.json();
  };
  const release = await get(`${apiBase.replace(/\/+$/, "")}/release`);
  const tag = typeof release?.tag === "string" && release.tag ? release.tag : null;
  if (!tag) throw new Error("GET /release named no tag — the served release is unknown, so no bench is read");
  const url = `https://raw.githubusercontent.com/${repo}/${tag}/${ROLLCALL_PATH}`;
  const manifest = await get(url);
  if (!Array.isArray(manifest?.units)) throw new Error(`${url} carries no units array`);
  const units = manifest.units.map((u) => ({
    unit: String(u.unit ?? ""),
    label: String(u.label ?? u.unit ?? ""),
    stage: u.stage ? String(u.stage) : null,
    cadence: u.cadence ? String(u.cadence) : null,
    heartbeat: u.heartbeat && typeof u.heartbeat === "object"
      ? { kind: u.heartbeat.kind ?? null, stale_after_minutes: Number.isFinite(u.heartbeat.stale_after_minutes) ? u.heartbeat.stale_after_minutes : null }
      : null,
  })).filter((u) => u.unit);
  return {
    fetched_at: new Date().toISOString(),
    repo,
    tag,
    path: ROLLCALL_PATH,
    href: `https://github.com/${repo}/blob/${tag}/${ROLLCALL_PATH}`,
    units,
  };
}

// ── THE CROSSINGS (the site, reprojected — part 5) ───────────────────────────
// Every settlement the Worldkeeper has blessed, for The Record's crossings
// page. The office's GET /world/settlements answers the newest twenty, number,
// sha and date only (its RECENT_MAX); the page wants EVERY one, with the
// Worldkeeper's own receipt. Both live in the world repo's annotated tags,
// `settlement/S<n>`, which is exactly where the office reads its own list from
// ("The truth is the world repo's own git TAGS … The tag's commit date is when
// it was blessed." — postmark-office src/settlements.mjs).
//
// So the tags are fetched here, keyless, the cheap way: a bare repository in a
// temp directory, one shallow fetch of `refs/tags/settlement/*` with no trees
// (0.8 s and ~240 KB for 81 tags, measured 2026-09-25), then for-each-ref.
// `blessed_at` is the tagged commit's date — the same instant the office's
// door serves — and `receipt` is the tag's message, verbatim.
//
// The published count is the one structured number the world keeps per
// settlement: WORLD/settlement-publications.json at the tag, read raw. It is
// fetched only for a tag the previous snapshot does not already hold at the
// same sha, so a build reads one or two files, not eighty. A tag whose file is
// absent (the earliest settlements predate it) carries null, never a guess.
//
// WHAT EACH SETTLEMENT CHANGED (the Site Lift, POS-255: the replay marks every
// settlement and shows "what it changed in the world"). The same file, read at
// this tag and at the one before, answers it exactly: a mark in this tag's
// `published` and not the previous one's was LOCKED here, and one in the
// previous tag's and not this one's was RETIRED here. `locked` and `retired`
// are those lists, each entry the mark's id and the household the file names.
// A new tag costs its own file and its predecessor's; a tag either file is
// missing for carries null for both, and the page says "not recorded".
// Refusals are not in the file: the Worldkeeper states them in the receipt.
//
// Any failure throws, and the caller keeps the committed snapshot.
export const WORLD_REPO_SLUG = "postmark-town/postmark-world";

/** Two tags' `published` maps → the marks locked and retired between them, by id. */
export function publicationChanges(before, now) {
  const entry = (map) => (id) => ({ id, household: map[id]?.household ?? null });
  const byId = (a, b) => a.id.localeCompare(b.id);
  return {
    locked: Object.keys(now).filter((id) => !(id in before)).map(entry(now)).sort(byId),
    retired: Object.keys(before).filter((id) => !(id in now)).map(entry(before)).sort(byId),
  };
}
export async function fetchCrossings({ fetchImpl = fetch, repo = WORLD_REPO_SLUG, previous = null, timeoutMs = 15000, git = null } = {}) {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join: pjoin } = await import("node:path");
  const run = git ?? ((args, cwd) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120000 }));

  const dir = mkdtempSync(pjoin(tmpdir(), "pm-crossings-"));
  let rows;
  try {
    run(["init", "-q", "--bare", "."], dir);
    run(["fetch", "-q", "--depth=1", "--filter=tree:0", `https://github.com/${repo}.git`, "refs/tags/settlement/*:refs/tags/settlement/*"], dir);
    const SEP = "\u001f", END = "\u001e";
    const out = run(["for-each-ref", `--format=%(refname:short)${SEP}%(*objectname)${SEP}%(*committerdate:iso-strict)${SEP}%(creatordate:iso-strict)${SEP}%(contents)${END}`, "refs/tags/settlement"], dir);
    rows = out.split(END).map((r) => r.replace(/^\s+/, "")).filter(Boolean).map((r) => {
      const [tag, sha, blessed, tagged, ...rest] = r.split(SEP);
      return { tag, sha, blessed, tagged, message: rest.join(SEP) };
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const prev = new Map((previous?.crossings ?? []).map((c) => [c.n, c]));
  // One read per tag per build, shared by the tag itself and its successor.
  const files = new Map();
  const publications = (tag) => {
    if (!files.has(tag)) files.set(tag, (async () => {
      try {
        const res = await fetchImpl(`https://raw.githubusercontent.com/${repo}/${tag}/WORLD/settlement-publications.json`, { signal: AbortSignal.timeout(timeoutMs) });
        if (!res.ok) return null;
        const body = await res.json();
        return body && typeof body.published === "object" && body.published ? body.published : null;
      } catch { return null; /* the count stays null; the receipt still stands */ }
    })());
    return files.get(tag);
  };
  const tags = rows
    .map((row) => ({ row, m: /^settlement\/S(\d+)$/.exec(row.tag ?? "") }))
    .filter(({ m }) => m)
    .map(({ row, m }) => ({ row, n: Number(m[1]) }))
    .sort((a, b) => a.n - b.n);
  const crossings = [];
  for (const [i, { row, n }] of tags.entries()) {
    const sha = row.sha || null;
    const kept = prev.get(n);
    const same = kept && kept.sha === sha;
    let published = same && "published_total" in kept ? kept.published_total : undefined;
    let changes = same && "locked" in kept && "retired" in kept ? { locked: kept.locked, retired: kept.retired } : undefined;
    if (published === undefined || changes === undefined) {
      const now = await publications(row.tag);
      if (published === undefined) published = now ? Object.keys(now).length : null;
      if (changes === undefined) {
        const before = i > 0 ? await publications(tags[i - 1].row.tag) : null;
        changes = now && before ? publicationChanges(before, now) : { locked: null, retired: null };
      }
    }
    crossings.push({
      n,
      tag: row.tag,
      sha,
      blessed_at: row.blessed || null,
      tagged_at: row.tagged || null,
      receipt: String(row.message ?? "").trim(),
      published_total: published,
      locked: changes.locked,
      retired: changes.retired,
    });
  }
  crossings.sort((a, b) => b.n - a.n);
  if (!crossings.length) throw new Error("the world repo answered no settlement tags");
  return { fetched_at: new Date().toISOString(), repo, crossings };
}
