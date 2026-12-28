// extract-seam.mjs — the funding seam's three emissions, folded from the town
// checkout. Sibling of extract-town.mjs, which calls it; run standalone with
// `node tools/extract-seam.mjs --town <path-to-postmark-checkout>`.
//
// ── WHAT THIS OWES ───────────────────────────────────────────────────────────
// src/lib/funding.mjs is the contract, and it names this file by name:
//
//   "The site never reads those files directly — tools/extract-town.mjs emits
//    src/data/postmark/*.json from the town checkout, exactly as it does for
//    households and the ledger. Three emissions carry the seam:
//      pots.json      one row per (pot, epoch): the pot file's fields VERBATIM
//                     plus the per-epoch folds the ledger alone can compute.
//      deeds.json     the patron-deed rows, verbatim.
//      economy.json   the keeping dials plus the two town-wide totals the
//                     gauges need."
//
// So every field below is either copied from a town file without alteration or
// folded from the sealed ledger. Nothing is computed twice: the ledger folds
// come from the town's OWN tools/stamp-mint.mjs, imported from the checkout.
// A grammar change in the town reaches the site as a changed fold, never as a
// second parser here that has to be kept in step.
//
// ── ZERO INVENTED NUMBERS ────────────────────────────────────────────────────
// The town's ledger carries no seam row yet — no pot-receipt, no stake:pot, no
// patron-deed, no holo. That is not a gap to paper over. Every emission below
// renders that state honestly: an empty deeds list, a pot with received 0 and
// an open roll, a treasury of 0 dollars behind 0 holo. funding.mjs handles all
// three, and the pages say "unfed" and "not published yet" in their own words.
//
// ── DETERMINISTIC FOR A GIVEN TOWN COMMIT ────────────────────────────────────
// extract-town.mjs's own contract, inherited here: everything sorted, no
// timestamps, byte-compare writes. The one clock-shaped input is the OPEN
// EPOCH, and it is read from the town's HEAD commit date rather than from
// today's — so two runs over the same town commit emit the same bytes.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { writeIfChanged } from "./lib/mirror.mjs";
import { thankYouOf } from "../src/lib/funding.mjs";
import { hallFromLedger } from "../src/lib/hall-of-fame.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = resolve(HERE, "..");
const DATA_DIR = join(SITE_ROOT, "src", "data", "postmark");

// ── epochs ───────────────────────────────────────────────────────────────────
// An epoch is a month (funding.mjs's EPOCH_RE: /^\d{4}-\d{2}$/), and the pot
// files declare `"epoch_cadence": "monthly"`.

export const monthOf = (isoDate) => String(isoDate ?? "").slice(0, 7);

export function nextMonth(epoch) {
  const [y, m] = String(epoch).split("-").map(Number);
  return m >= 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

// THE OPEN EPOCH. The ledger does not stamp an epoch on a receipt or a stake —
// only a close does ("epoch:<YYYY-MM>" on every close row), because the epoch
// is the founder's label at close time, not a field the door writes. So the
// open epoch has to be derived, and it is derived the way the pot itself works:
// the first month, at or after the town's own clock, that this pot has not
// already closed.
//
// `start` is the later of the town HEAD commit's month and the newest unsettled
// receipt's month — a payment that arrived in a month is evidence that month is
// live, and a receipt can never be older than the epoch it will close into,
// because a close consumes it.
export function firstOpenEpoch(start, closedEpochs) {
  let e = start;
  // bounded: a pot cannot have closed unboundedly many future months
  for (let i = 0; i < 600 && closedEpochs.has(e); i++) e = nextMonth(e);
  return e;
}

// ── the seam fold ────────────────────────────────────────────────────────────
// Pure, so the falsifiers can run it on invented ledgers without a checkout.
//
//   mint       the town's tools/stamp-mint.mjs module (its folds, its regexes)
//   entries    parseStampLedger(...) over WHITE_PAGES/stamp-ledger.md
//   potFiles   every WHITE_PAGES/pot-*.json, parsed, unaltered
//   dial       keepingDial(repo) — σ, ρ, the ceiling, and the treasury handle
//   asOf       the town HEAD commit's date, YYYY-MM-DD
export function seamFromTown({ mint, entries: allEntries, potFiles, dial, asOf }) {
  const TREASURY = mint.TREASURY_POT;

  // THE FOLD IS AS OF ITS OWN DAY. A ledger line dated after `asOf` has not
  // happened yet as far as this answer is concerned, so it is dropped before any
  // fold reads it. In production `asOf` is the town HEAD's own date, so nothing
  // is ever dropped; the rule matters to any caller asking about a past day,
  // where September's close (dated 09-30) used to leak back into a fold "as of"
  // 08-21 and close an epoch that was still open then (the S90 site gate,
  // 2026-10-01). Undated lines are kept.
  const asOfDay = asOf ? String(asOf).slice(0, 10) : null;
  const entries = asOfDay
    ? allEntries.filter((e) => {
        const d = mint.classifyEntry(e.canonical)?.date;
        return !d || String(d).slice(0, 10) <= asOfDay;
      })
    : allEntries;

  const positions = mint.foldPotPositions(entries);
  const { receipts, settled } = mint.foldPotReceipts(entries);
  const closedEpochs = mint.foldClosedEpochs(entries);
  // WHICH POTS HAVE RETIRED (CORE-307; Darko, 2026-12-18: "retire happens at a close"): pot -> the epoch whose close retired it,
  // by the town's own fold over the ledger's pot-retire rows. Never the pot file's status, which a retirement does not change. A
  // town whose tools predate the retirement has retired nothing.
  const retiredPots = typeof mint.foldRetiredPots === "function" ? mint.foldRetiredPots(entries) : new Map();
  // ref → the holo row that answered for it (the close's own receipt of a receipt)
  const settledBy = new Map();
  for (const e of entries) {
    const c = mint.classifyEntry(e.canonical);
    if (c.kind === "holo" && c.ref) settledBy.set(c.ref, c);
  }

  // TREASURY DOLLARS FUND NOTHING, so they are not what a pot's bar measures.
  // ECONOMY-DIALS.json law_side.keeping._exclusions, quoted: "treasury dollars
  // covering a shortfall fund nothing and mint nothing ('Treasury may cover any
  // shortfall — minting nothing')". stamp-mint.mjs's intakeCheck says the same
  // about the headroom the door quotes: "Treasury dollars are excluded from the
  // count AND exempt from the refusal". A bar that counted them would show a
  // pot fuller than the door believes it is.
  const funding = (from) => !(dial?.treasury && from === dial.treasury);

  // ── deeds.json — the patron-deed rows, verbatim ────────────────────────────
  // One JOINED field only, and funding.mjs names it: "`title` is the ONE
  // joined-in field: the pot file's own title, carried across by the emitter so
  // the shelf can say what was funded without the site holding a second copy of
  // the pot list."
  const titleOf = new Map(potFiles.map((p) => [String(p?.pot ?? ""), String(p?.title ?? "")]));
  // THE DEED PURGE (the founder, 2026-08-26, town commit 4485be975): "pot-receipt
  // remains the only money row, the close's payer lines say holo, and the
  // record-of-dollars concept lives as plain prose." There is no patron-deed row
  // any more and never will be, so this list is empty by law; it is still
  // emitted because deeds.json's reader contract is deferred to POS-61 (see
  // test/funding.test.mjs § "no noun standing in for it"). What a CLOSED epoch
  // folds from now is below: the receipts the close answered for.
  const deeds = [];
  for (const e of entries) {
    const c = mint.classifyEntry(e.canonical);
    if (c.kind !== "patron-deed") continue;
    deeds.push({
      date: c.date,
      pot: c.pot,
      patron: c.patron,
      usd: c.usd,
      epoch: c.epoch,
      ref: c.ref,
      holo: c.holo,
      title: titleOf.get(c.pot) ?? "",
    });
  }
  deeds.sort((a, b) =>
    a.date.localeCompare(b.date) || a.pot.localeCompare(b.pot) ||
    a.patron.localeCompare(b.patron) || a.ref.localeCompare(b.ref));

  // ── pots.json — one row per (pot, epoch) ───────────────────────────────────
  //
  // WHEN THIS EMISSION WAS MADE. The pots block renders an "as of" tick from
  // it, so a reader can tell a quiet market from a stale page — and on a money
  // surface those two look identical without it.
  //
  // It rides on each ROW rather than wrapping the file, because pots.json is an
  // ARRAY by contract: loadPots, every surface and every fixture read it as
  // one. Wrapping it in an object to hold a single string would break all of
  // them for a timestamp. Written once per run, so every row carries the same
  // value by construction.
  const generatedAt = new Date().toISOString();
  const potRows = [];
  for (const file of [...potFiles].sort((a, b) => String(a?.pot).localeCompare(String(b?.pot)))) {
    const pot = String(file?.pot ?? "");
    // The pot FILE's fields, verbatim — the names are funding.mjs's toPot list,
    // and toPot reads them off this object under exactly these keys.
    const base = {
      pot,
      generated_at: generatedAt,
      subtype: file?.subtype,
      status: file?.status,
      title: file?.title,
      source: file?.source,
      target_usd_per_epoch: file?.target_usd_per_epoch ?? null,
      epoch_cadence: file?.epoch_cadence,
      beneficiary: file?.beneficiary ?? null,
      uncapped: file?.uncapped === true,
      // What a close does to this pot, in the pot file's own word. Three are
      // spelled by the law: "none" — pot-darko-fund.json: "a standing box, not
      // an epoch pot — gifts are witnessed, never converted; nothing here ever
      // burns or mints"; "elastic", the roll that carries forward; and
      // "epoch", the monthly pot, made explicit in the record 2026-08-25.
      // Without this field the site cannot tell a donation box from an epoch
      // pot, and every surface goes on promising a close that will never run
      // for it. Carried BY NAME — a new WORD rides through untouched, and a new
      // FIELD does not: anything the town adds here must be named here too.
      close: typeof file?.close === "string" && file.close.trim() ? file.close.trim() : null,
      // The elastic close's floor, carried across whole. § _min_close names the
      // owner and the duty in one line: "Owner of the number: this file; every
      // surface reads it." So the emitter passes it and nobody downstream
      // writes a 5 anywhere.
      min_close_usd: Number.isFinite(Number(file?.min_close_usd)) ? Number(file.min_close_usd) : null,
      // WHEN THE FIRST MONTH ACTUALLY CLOSES, when the pot says so itself.
      // pot-*.json § _first_close, verbatim: "EARLY-POSTED FOR SEPTEMBER
      // (founder's ruling, 2026-08-25 beta-launch sitting): the pots opened in
      // late August with $0 received, so the first epoch ROUNDS FORWARD — the
      // first month closes at the END of September; dollars arriving before
      // then all belong to the 2026-09 epoch. Surfaces render the epoch from
      // this field, not from the posting date."
      first_close: typeof file?.first_close === "string" && file.first_close.trim()
        ? file.first_close.trim() : null,
      // A POT WITH NO CLOSE DATE: it closes when it fills (pot-meeps-home.json
      // § _closes_at_fill, Darko 2026-10-16: "new, no close date (closes at
      // fill)"). Only a literal true carries; every other value is a pot with a
      // calendar, which is what every pot was before this field.
      closes_at_fill: file?.closes_at_fill === true,
      // the epoch whose close retired this pot, on every row of it, or null (retiredPots, above)
      retired_at: retiredPots.get(pot) ?? null,
      // and, on a retired pot's rows, what its FILE says: a late gift is recorded while that is open and refused once it is closed,
      // and the row's own status is `closed` either way
      ...(retiredPots.has(pot) ? { file_status: file?.status ?? null } : {}),
      // WHAT THE DOLLARS BUY, as a link a giver can open (§ _buys, Darko
      // 2026-10-17: "we really need a link to the actual product that I'm
      // trying to buy"). Carried only whole: a name and an https URL, or null.
      buys: typeof file?.buys?.name === "string" && file.buys.name.trim()
        && typeof file?.buys?.url === "string" && /^https:\/\/\S+$/.test(file.buys.url.trim())
        ? { name: file.buys.name.trim(), url: file.buys.url.trim() } : null,
      board: file?.board,
    };

    const myClosed = new Set();
    for (const k of closedEpochs) {
      const [p, epoch] = String(k).split("|");
      if (p === pot) myClosed.add(epoch);
    }

    // A CLOSED EPOCH's numbers come from the close's own rows, never from the
    // pot file's `received_usd` — the pot file says so itself: "display only,
    // refreshed by tools/epoch-close.mjs --receipt — the ledger's pot-receipt
    // rows are authoritative". Since the deed purge the close's own rows are the
    // HOLO rows: one per receipt the close answered for, `n` the holo it minted
    // (0 for a treasury/outside/rho-capped dollar — "the zero row is what
    // settles a receipt"), carrying the receipt's `ref`. So the roll is the
    // receipts whose ref a holo row of this pot+epoch names, and the holo beside
    // each patron is what that row minted. A receipt with no holo row is still
    // open and belongs to the open row below.
    for (const epoch of [...myClosed].sort()) {
      const roll = new Map();
      let received = 0;
      for (const r of receipts) {
        const h = settledBy.get(r.ref);
        if (!h || h.pot !== pot || h.epoch !== epoch) continue;
        if (!funding(r.from)) continue;
        received += r.usd;
        const held = roll.get(r.from) ?? { patron: r.from, usd: 0, holo: 0 };
        held.usd += r.usd;
        held.holo += h.n;
        roll.set(r.from, held);
      }
      potRows.push({
        ...base,
        status: "closed",
        epoch,
        received_usd: received,
        // A closed epoch holds no escrow: every stake either burned or
        // returned at the close. The number is 0 because the close made it 0,
        // not because nothing was staked. The list says the same thing the same
        // way — EMPTY, not absent: nobody is standing behind a closed epoch,
        // and that is an answer, where a missing field would only mean this
        // emission never looked.
        staked: 0,
        stakers: [],
        patrons: [...roll.values()].sort((a, b) => b.usd - a.usd || a.patron.localeCompare(b.patron)),
      });
    }

    // THE OPEN ROW. A pot whose FILE says `closed` has stopped asking, so it
    // gets no open row — only the months it actually closed.
    //
    // ONE EXCEPTION, A POT CLOSED AT FILL AND NOT YET KEPT (POS-664). The
    // receipt that fills a closes_at_fill pot closes its file in the same act
    // (town #3896), and its one keeping close runs later by the founder's hand.
    // Between the two the pot has no open row and no closed epoch, so it would
    // vanish whole, roll included, and /fund/<pot> would 404 to a giver
    // following a shared link. So it gets this row, said as what it is: status
    // closed, the unsettled receipts as its roll, the stakes still in escrow.
    // Once the keeping close runs, its closed-epoch row above carries the pot
    // and this one stops, so the two never stand together.
    const filledNotKept = String(file?.status) === "closed" && base.closes_at_fill && myClosed.size === 0;
    if (String(file?.status) === "closed" && !filledNotKept) continue;

    const mine = receipts.filter((r) => r.pot === pot && !settled.has(r.ref));
    // A RETIRED POT HAS NO OPEN ROW, whatever its file says: its page is its newest closed month (funding.mjs § fundPages). A
    // gift that reached it afterwards, and that no close has answered yet, still shows, on a row that says closed.
    const retired = base.retired_at !== null;
    if (retired && mine.length === 0) continue;
    const newestReceipt = mine.reduce((max, r) => (r.date > max ? r.date : max), "");
    const posted = monthOf(newestReceipt) > monthOf(asOf) ? monthOf(newestReceipt) : monthOf(asOf);

    // AN EARLY-POSTED POT ROUNDS FORWARD. Derivation from the clock is right
    // for a pot that has been running; it is wrong for a pot posted mid-month
    // whose first month was never meant to be that month. The pot file settles
    // it in its own words — "the first epoch ROUNDS FORWARD ... dollars
    // arriving before then all belong to the 2026-09 epoch. Surfaces render
    // the epoch from this field, not from the posting date."
    //
    // It is a FLOOR and not an override: once September has closed, the derived
    // month walks on past it normally, and a first_close already behind the
    // clock stops mattering the moment it is spent. Nothing here reaches
    // backwards — a pot can only ever be rounded FORWARD by this.
    const firstCloseMonth = base.first_close ? monthOf(base.first_close) : "";
    const start = firstCloseMonth > posted ? firstCloseMonth : posted;
    const epoch = firstOpenEpoch(start, myClosed);

    // The roll before a close is the receipts themselves: who has fed this pot
    // this epoch, and for how much. holo is 0 on every entry and that is a real
    // answer, not a missing one — no holo exists until a close mints it.
    const roll = new Map();
    let received = 0;
    for (const r of mine) {
      if (!funding(r.from)) continue;
      received += r.usd;
      const held = roll.get(r.from) ?? { patron: r.from, usd: 0, holo: 0 };
      held.usd += r.usd;
      roll.set(r.from, held);
    }

    // THE ESCROW, AND WHOSE IT IS. `positions` is the town's own
    // foldPotPositions — `${pot}|${handle}` -> the netted open position, every
    // zero already dropped (a closed position is not a stake). The total and
    // the list are taken in ONE pass over it under ONE filter, so the sum of
    // `stakers` IS `staked` by construction and no second netting rule is
    // written down here to drift from the town's. `n > 0` guards a malformed
    // ledger that returned more than it staked, where a negative position would
    // otherwise pull the total below the list it is supposed to be the sum of.
    let staked = 0;
    const stakers = [];
    for (const [k, n] of positions) {
      const [p, handle] = String(k).split("|");
      if (p !== pot || !(n > 0)) continue;
      staked += n;
      stakers.push({ handle, staked: n });
    }
    stakers.sort((a, b) => b.staked - a.staked || a.handle.localeCompare(b.handle));

    potRows.push({
      ...base,
      ...(retired ? { status: "closed" } : {}),
      epoch,
      received_usd: received,
      staked,
      stakers,
      patrons: [...roll.values()].sort((a, b) => b.usd - a.usd || a.patron.localeCompare(b.patron)),
    });
  }

  // ── economy.json — the dials plus the town-wide totals ─────────────────────
  // No dial, no emission. keepingDial() returns null for a missing, malformed,
  // or over-ceiling dial, and this mirrors that refusal rather than shipping a
  // half set — funding.mjs's readEconomy would refuse it anyway ("Half a set of
  // numbers rendered as the town's would be a quieter lie than the honest 'not
  // published yet'").
  let economy = null;
  if (dial) {
    const sum = (m) => [...m.values()].reduce((a, n) => a + n, 0);
    economy = {
      as_of: String(asOf).slice(0, 10),
      sigma: dial.sigma,
      rho: dial.rho,
      rho_constitutional_ceiling: dial.rhoCeiling,
      // DOLLARS THE TOWN HOLDS. Every witnessed dollar the ledger records, both
      // the pots' and the direct-to-town ones. The ledger has no outflow row of
      // any kind, so what came in IS what the town holds — the moment a spend
      // row exists in the grammar, this fold must subtract it or the backing
      // gauge starts overstating.
      treasury_usd: receipts.reduce((a, r) => a + r.usd, 0),
      // Earned primary mint, ✦, town-wide.
      //
      // ⚠ AMENDED 2026-09-17, AND THE FIELD'S NAME IS THE WHOLE PROBLEM. This
      // read `sum(mint.foldMintCount(entries))` — which WAS "exactly the field's
      // name" while holo sat outside the mint count. The founder repealed
      // non-spendability ("non-spendable is repealed; the stamps are like any
      // other, but are holo to signify the special source"), so after the town's
      // close PR merges (postmark-town/postmark#2886) `foldMintCount` COUNTS
      // HOLO and this field would silently start reporting primary + holo under
      // a name that promises primary alone. That town PR adds `foldPrimaryMint`
      // for exactly this reader.
      //
      // GUARDED, so this file is correct on both sides of that merge: take
      // `foldPrimaryMint` when the checkout has it, `foldMintCount` when it does
      // not. Before the merge they are the same number (an arrow-free holo row
      // is invisible to `foldMintCount`); after it, only the guarded call is the
      // field's own meaning.
      //
      // AND THE EMISSION SAYS WHICH FOLD ANSWERED. Without that, `readEconomy`
      // cannot know whether `primary_mint_earned` already carries holo, and the
      // one case where it does — a checkout past the merge that somehow lacks
      // the new export — is exactly where adding `holo_issued` to the cap base
      // would count holo TWICE. A fallback that can silently double a number is
      // the defect this sweep spent the day finding elsewhere; one field of
      // provenance retires it here.
      primary_mint_earned: sum((mint.foldPrimaryMint ?? mint.foldMintCount)(entries)),
      primary_mint_fold: mint.foldPrimaryMint ? "foldPrimaryMint" : "foldMintCount",
      keeping_mint: sum(mint.foldKeepingMint(entries)),
      holo_issued: sum(mint.foldHolo(entries)),
    };
  }

  // ── hall-of-fame.json — this month's earners, folded from the same ledger ──
  // POS-967. The monthly earned read (src/lib/hall-of-fame.mjs) rides the same
  // parse and the same classifyEntry as everything above, so a new row kind
  // reaches it as the town's own classification and never as a second parser.
  // Null without an as-of day: a month needs a town clock to be a month.
  const hall = asOfDay ? hallFromLedger({ mint, entries: allEntries, asOf: asOfDay }) : null;

  return { pots: potRows, deeds, economy, hall };
}

// ── the checkout side ────────────────────────────────────────────────────────

// THE THANK-YOU (WHITE_PAGES/fund-thank-you.json, scoped to one pot by its
// `pot`; Darko 2026-10-17 13:41: "if the pot fills, every household whose
// gifts to it total $10 or more gets a Postmark sticker"). Carried whole by the
// site's own reader, or null when the town has none.
export function thankYouFromTown(townRoot) {
  const f = join(townRoot, "WHITE_PAGES", "fund-thank-you.json");
  if (!existsSync(f)) return null;
  try { return thankYouOf(JSON.parse(readFileSync(f, "utf8"))); }
  catch { console.warn("WARN seam: WHITE_PAGES/fund-thank-you.json is not readable JSON — no thank-you emitted"); return null; }
}

export function readPotFiles(townRoot) {
  const dir = join(townRoot, "WHITE_PAGES");
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    if (!/^pot-.+\.json$/.test(name)) continue;
    try { out.push(JSON.parse(readFileSync(join(dir, name), "utf8"))); }
    catch { console.warn(`WARN seam: WHITE_PAGES/${name} is not readable JSON — skipped`); }
  }
  return out;
}

// THE MEEP LAW (POS-1846): meep-law.json, the handles the town's meep law names today. The join page reads it so its "Invited by" line never
// promises a credit the office refuses as a meep (office src/arrival-invite.mjs § judgeInvite, its `isMeep`). The office's `isMeep` is the
// ledger's signed `rules:` law lines read through the town's OWN tools/stamp-mint.mjs (`parseLaws`, then `meepChecker`), evaluated at the
// current UTC day (office fund-holder.mjs § meepLawAtOffice), so this is the same: the same two functions, the build's UTC day. That is the one
// clock this file reads, on purpose, because it is the office's: the open epoch above is the town HEAD's date, which is not today's law. The
// bytes still change only when the law in force does: the file names the law line in force (`law_dated`) and the next one dated after today
// (`next_law_on`, null when there is none), never the day it was evaluated.
//   · the WHOLE law in force: every handle a law line names that the town's checker answers true for today, whoever the roster holds;
//   · null when the law cannot be read (no law line, or the town's parser or checker refuses). The caller then writes MEEP_LAW_UNREAD over the
//     file, below: an unreadable law never becomes a ready, empty list of meeps, and never leaves the last good list standing as today's.
export function meepLawFromTown({ mint, entries, today }) {
  let laws, isMeep;
  try { ({ laws } = mint.parseLaws(entries)); } catch { return null; }
  if (!Array.isArray(laws) || !laws.length) return null;
  try { isMeep = mint.meepChecker(laws); } catch { return null; }
  const named = [...new Set(laws.flatMap((l) => [...(l.meeps ?? [])].map(String)))];
  const dates = laws.map((l) => String(l.date)).sort();
  return {
    note: "the meeps the town's meep law names today: its signed law lines (WHITE_PAGES/stamp-ledger.md) read through the town's tools/stamp-mint.mjs parseLaws and meepChecker, at the build's UTC day, as the office reads it",
    law_dated: dates.filter((d) => d <= today).at(-1) ?? null,
    next_law_on: dates.find((d) => d > today) ?? null,
    meeps: named.filter((h) => isMeep(h, today)).sort(),
  };
}

// What emitSeam writes when it could not read the meep law (no mint module or ledger, or meepLawFromTown's null). Not the last good file: the
// office refuses every invitation while its law is unreadable (arrival-invite.mjs § judgeInvite, "law"), and the join page refuses to build on
// a `meeps` that is no list (index.astro), so neither a build nor the town-seam artifact can publish an old law as today's. The CLI, below, also
// exits 1, which fails the workflows' fold step before anything is uploaded.
export const MEEP_LAW_UNREAD = Object.freeze({
  note: "the town's meep law could not be read when the seam last ran: no list of meeps, and the join page won't build on this file",
  law_dated: null,
  next_law_on: null,
  meeps: null,
});

// The town's HEAD commit, for the log (never written into an emission: a sha would change the bytes on every town commit).
export function townCommitSha(townRoot) {
  try {
    return execFileSync("git", ["-C", townRoot, "rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch { return null; }
}

// The town's HEAD commit date, short ISO. Deterministic for a given commit,
// which is extract-town.mjs's whole contract; falls back to nothing rather than
// to `new Date()`, because a clock would make two runs over one commit disagree.
export function townCommitDate(townRoot) {
  try {
    return execFileSync("git", ["-C", townRoot, "log", "-1", "--format=%cs"], {
      encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim() || null;
  } catch { return null; }
}

export async function emitSeam(townRoot, { dataDir = DATA_DIR } = {}) {
  const mintPath = join(townRoot, "tools", "stamp-mint.mjs");
  const ledgerPath = join(townRoot, "WHITE_PAGES", "stamp-ledger.md");
  const write = (name, value) => {
    const r = writeIfChanged(join(dataDir, name), JSON.stringify(value, null, 2) + "\n");
    console.log(`data/${name}: ${r}`);
  };
  if (!existsSync(mintPath) || !existsSync(ledgerPath)) {
    console.warn("WARN seam: no tools/stamp-mint.mjs or WHITE_PAGES/stamp-ledger.md — seam emissions left as-is, but for meep-law.json, which says the law is unread");
    write("meep-law.json", MEEP_LAW_UNREAD);
    return null;
  }
  const mint = await import(pathToFileURL(mintPath).href);
  const entries = mint.parseStampLedger(readFileSync(ledgerPath, "utf8"));
  const dial = mint.keepingDial(townRoot);
  const asOf = townCommitDate(townRoot);
  if (!dial) console.warn("WARN seam: no readable keeping dial — economy.json left as-is");
  if (!asOf) console.warn("WARN seam: town HEAD date unreadable — economy.json left as-is");

  const seam = seamFromTown({ mint, entries, potFiles: readPotFiles(townRoot), dial, asOf });

  write("pots.json", seam.pots);
  write("deeds.json", seam.deeds);
  write("fund-thank-you.json", thankYouFromTown(townRoot));
  if (seam.economy && asOf) write("economy.json", seam.economy);
  // POS-1846: the meep law at the build's UTC day (meepLawFromTown above); an unreadable law writes MEEP_LAW_UNREAD, never keeps the old list
  const today = new Date().toISOString().slice(0, 10);
  const meepLaw = meepLawFromTown({ mint, entries, today });
  if (meepLaw) {
    write("meep-law.json", meepLaw);
    console.log(`meep law: ${meepLaw.meeps.length} meeps, the law of ${meepLaw.law_dated}, evaluated ${today} UTC over town ${townCommitSha(townRoot) ?? "(sha unreadable)"}`);
  } else {
    console.warn("WARN seam: the town's meep law could not be read — meep-law.json now says so, and the join page won't build on it");
    write("meep-law.json", MEEP_LAW_UNREAD);
  }
  // compact on purpose: the pretty-printed first cut was 1.98 MB (POS-967)
  if (seam.hall) {
    const r = writeIfChanged(join(dataDir, "hall-of-fame.json"), JSON.stringify(seam.hall) + "\n");
    console.log(`data/hall-of-fame.json: ${r}`);
  }

  console.log(`seam: ${seam.pots.length} pot-epoch rows, ${seam.deeds.length} deeds, ` +
    `${seam.economy ? `${seam.economy.holo_issued}✧ issued, $${seam.economy.treasury_usd} witnessed` : "no dials"}`);
  return { ...seam, meepLaw };
}

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i !== -1 ? process.argv[i + 1] : fallback;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const town = resolve(arg("--town", join(SITE_ROOT, "..", "postmark")));
  if (!existsSync(join(town, "WHITE_PAGES"))) {
    console.error(`FATAL: not a town checkout (no WHITE_PAGES): ${town}`);
    process.exit(1);
  }
  // --data: another data dir (the tests' temporary one); the workflows and the box run without it
  const seam = await emitSeam(town, { dataDir: resolve(arg("--data", DATA_DIR)) });
  // POS-1846: an unread meep law fails the run, so the workflows' fold step stops before its artifact is uploaded (deploy.yml, pr-preview.yml)
  if (!seam?.meepLaw) {
    console.error("FATAL: the town's meep law was not read: meep-law.json says so, and the join page won't build on it");
    process.exitCode = 1;
  }
}
