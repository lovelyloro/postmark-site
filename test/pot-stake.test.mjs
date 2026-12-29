// pot-stake.test.mjs — a stake on a funding pot is made once, whatever becomes of its answer (the Double-Dipping Damselfly).
//
//   node --test test/pot-stake.test.mjs
//
// THE OFFICE HERE ANSWERS IN THE REAL ONE'S ORDER (postmark-office household-apex.mjs, household-stamps.mjs § potStakeViaOffice, pot-stake-exec.mjs §
// clipPotStake): the sign-in (401), whose resident (403), then the pot, then `if_liquid`, then the clip. The preview reads the same ledger and moves
// nothing. The estate read is NOT the ledger: it lags, as the town index's copy does. Every name and number is invented.
// WHAT WAS WRONG: "nothing was staked — try again shortly" over a stake that had landed; trying again made it six.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, launch } from "./helpers/chrome.mjs";
import * as P from "../src/lib/pot-stake.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const WHO = "ada-test", POT = "an-invented-pot", TITLE = "An invented pot";

/** `guard`: this office answers and honours if_liquid. `faults` are spent one a send; `late` lands when somebody calls land(). */
function office({ liquid = 10, guard = true, faults = [] } = {}) {
  const o = { liquid, on: 0, guard, faults, previews: "ok", sends: [], signedIn: true, late: [], shown: 0 };
  const answer = (status, body) => ({ ok: status < 300, status, body });
  const clip = (a) => {
    if (a.if_liquid !== undefined && !guard) return { error: answer(422, { error: "bounce", defect: "stake does not take: if_liquid", hint: "" }) };
    if (a.if_liquid !== undefined && a.if_liquid !== o.liquid) return { error: answer(409, { error: "bounce", defect: `${WHO} holds ${o.liquid} liquid now, not ${a.if_liquid}`, hint: "this call moved nothing", did: "stake" }) };
    return { applied: Math.min(a.stamps, o.liquid) };
  };
  const make = (a) => { const c = clip(a); if (c.error) return c.error; o.liquid -= c.applied; o.on += c.applied;
    return answer(200, { did: "stake", dispatched_to: null, result: { did: "stake", requested: a.stamps, applied: c.applied, balance_after: o.liquid, ...(c.applied ? {} : { reason: "your balance has no stamps free to stake" }), mode: { says: "comes home whole" } } }); };
  const LOST = { ok: false, status: 0, body: null, unreachable: true };
  o.ask = async (a) => {
    if (a.preview) {
      if (o.previews === "lost") return LOST;
      if (o.previews === "unread") return answer(200, { did: "stake", result: { preview: true, stamps: { you_hold: { liquid: 0, staked: 0, unread: "the ledger was not read" }, this_act: { stamps: 0 } } } });
      if (!o.signedIn) return answer(401, { error: "bounce", defect: "that sign-in has ended", hint: "sign in again" });
      const c = clip(a); if (c.error) return c.error;
      return answer(200, { did: "stake", result: { preview: true, did: "stake", ...(guard ? { if_liquid: o.liquid } : {}), stamps: { you_hold: { liquid: o.liquid, staked: o.on }, this_act: { stamps: c.applied, ...(c.applied ? {} : { reason: "your balance has no stamps free to stake" }) } } } });
    }
    o.sends.push(a); const f = faults.shift() ?? "ok";
    if (f === "never") return LOST;
    if (f === "page-never") return answer(200, null);
    if (f === "empty-never") return answer(200, {});
    if (f === "early") return answer(401, { error: "bounce", defect: "that sign-in has ended", hint: "sign in again" });
    if (f === "late") { o.late.push(() => make(a)); return LOST; }
    const r = make(a);
    if (f === "lost") return LOST;
    if (f === "504") return answer(504, null);
    if (f === "tripped") return answer(500, { error: "bounce", defect: "the keeping-stake pass tripped", hint: "logged" });
    if (f === "twice") return make(a);          // the browser sent the dropped request again by itself, and this is the second one's answer
    return r;
  };
  o.tick = () => { o.shown = o.on; };          // the town's index folds the ledger: the books catch up
  o.land = () => { for (const f of o.late.splice(0)) f(); };
  return o;
}
function page(o, n = 3) {
  const p = { tried: null, last: null, chip: 0, clock: 1_000_000, onPot: 0, reads: 0, blind: false };
  p.press = async (m = n) => { p.last = await P.stakeOnce({ ask: o.ask, from: WHO, pot: POT, title: TITLE, n: m, tried: p.tried, onPot: p.onPot, books: async () => { p.reads++; return (p.onPot = p.blind ? null : o.shown); }, now: () => p.clock }); p.tried = p.last.tried; p.chip += p.last.applied; return p.last; };
  p.words = () => [p.last.title, p.last.body].join(" | ");
  return p;
}
/** The reader who does what the page says stops when it says the stake is there. */
const looked = (o, p) => p.last?.kind === "verified" || /your last try is there/.test(p.words());
const FAULTS = ["ok", "lost", "never", "late", "504", "page-never", "empty-never", "tripped", "early", "twice"];

test("every ending against every ending: pressed until the page says it's staked, a stake of three puts three on the pot, and no word on the way is untrue", async () => {
  let runs = 0;
  for (const first of FAULTS) for (const second of FAULTS) for (const landsAfter of [1, 2, 99]) for (const blind of [0, 1, 2, 3, 4]) {
    if (landsAfter !== 1 && first !== "late" && second !== "late") continue;
    const why = `${first}, then ${second}${landsAfter === 1 ? "" : `, landing after press ${landsAfter}`}${blind ? `, look ${blind} lost` : ""}`;
    const o = office({ faults: [first, second] }), p = page(o);
    const real = o.ask; let looks = 0;
    if (blind) o.ask = async (a) => (a.preview && ++looks === blind ? { ok: false, status: 0, body: null, unreachable: true } : real(a));
    let done = false;
    for (let i = 1; i <= 60 && !done; i++) {
      await p.press(); done = looked(o, p); if (done) assert.equal(o.on, 3, why);
      if (p.last.kind === "verified") assert.equal(o.on, 3, `${why}: it says staked, and the ledger holds ${o.on}`);
      assert.doesNotMatch(p.words(), /nothing (was )?staked/, `${why}: "${p.words()}"`);   // nobody here can know that
      if (i === landsAfter) o.land();
      p.clock += 55_000; if (i % 16 === 0) o.tick();
    }
    assert.ok(done, `${why}: following the page gets there (${p.words()})`);
    o.land();
    assert.equal(o.on, 3, `${why}: three on the pot, once, even after the late one arrives`);
    assert.equal(p.chip, p.last.kind === "verified" ? 3 : 0, `${why}: the page's own count moves only on the office's yes`);
    runs++;
  }
  assert.ok(runs > 200, `${runs} runs`);
});

test("an office with no if_liquid: every ending against every ending, the late one landing at any press while the page holds: three once, and no untrue word", async () => {
  let runs = 0;
  const seen = FAULTS.filter((f) => f !== "twice");
  for (const first of seen) for (const second of seen) for (const landsAfter of [1, 2, 3, 4, 5]) for (const blind of [0, 1, 2, 3, 4]) {
    if (landsAfter !== 1 && first !== "late" && second !== "late") continue;
    const why = `${first}, then ${second}, landing ${landsAfter} presses on${blind ? `, look ${blind} lost` : ""}`;
    const o = office({ guard: false, faults: [first, second] }), p = page(o), real = o.ask; let looks = 0, since = 0;
    o.ask = async (a) => { if (!a.preview) since = 0; return a.preview && ++looks === blind ? { ok: false, status: 0, body: null, unreachable: true } : real(a); };
    let done = false;
    for (let i = 1; i <= 60 && !done; i++) {
      const sent = o.sends.length; await p.press(); done = looked(o, p); if (done) assert.equal(o.on, 3, why);
      if (p.last.kind === "verified") assert.equal(o.on, 3, `${why}: it says staked, and the ledger holds ${o.on}`);
      assert.doesNotMatch(p.words(), /nothing (was )?staked|won't send it if the first one landed/, `${why}: "${p.words()}"`);
      if (/Nothing was sent just now/.test(p.words())) assert.equal(o.sends.length, sent, why);
      if (++since === landsAfter) o.land();
      p.clock += 55_000; if (i % 16 === 0) o.tick();
    }
    assert.ok(done, `${why}: following the page gets there (${p.words()})`); o.land();
    assert.equal(o.on, 3, `${why}: three on the pot, once`); assert.equal(p.chip, p.last.kind === "verified" ? 3 : 0, why); runs++;
  }
  assert.ok(runs > 400, `${runs} runs`);
  const o = office({ guard: false }), p = page(o); await p.press(); assert.equal(o.sends.some((a) => "if_liquid" in a), false, "a field this office would refuse is never sent");
});

test("the hold: five minutes from the lost stake, whatever amount is asked, whatever else moved, whatever the office has learned since; then one is sent", async () => {
  const start = async (over = {}) => { const o = office({ guard: false, faults: ["late"] }), p = page(o); Object.assign(o, over); await p.press(); assert.match(p.last.body, /won't send another for five minutes/); return [o, p]; };
  let [o, p] = await start(); p.clock += P.HOLD_MS - 1; await p.press(5); assert.equal(o.sends.length, 1); assert.match(p.last.body, /for about a minute/);
  p.clock += 1; await p.press(); assert.equal(o.sends.length, 1, "time alone sends nothing: the reader is told to look first"); assert.match(p.last.body, /live ledger still doesn't show your last try, so it most likely never arrived.*press again and this page will send it/);
  await p.press(); assert.equal(o.sends.length, 2, "and not for good: one that never arrived must not lock the pot"); assert.equal(p.last.kind, "verified");
  [o, p] = await start(); p.clock += 1000; await p.press(); assert.match(p.last.body, /for about 5 minutes/); assert.match(p.last.body, /10✦ liquid and 0✦ staked/);
  // the office learns if_liquid in between: the first was sent without it, and it could still land after a second
  [o, p] = await start(); const g = office(); g.late = o.late; const was = o.ask; p.clock += 1000;
  p.last = await P.stakeOnce({ ask: async (a) => (a.preview ? g.ask(a) : was(a)), from: WHO, pot: POT, title: TITLE, n: 3, tried: p.tried, now: () => p.clock }); assert.equal(p.last.kind, "unsure"); assert.equal(o.sends.length, 1);
  // a gift arrives while the first is still out: "moved" is not "settled"
  [o, p] = await start(); o.liquid += 2; await p.press(); assert.equal(o.sends.length, 1); await p.press(); assert.equal(o.sends.length, 1); o.land(); assert.equal(o.on, 3);
  // …the same when it arrives before the page's second look
  const e = office({ guard: false, faults: ["late"] }), askE = e.ask; let n = 0; e.ask = async (a) => { if (a.preview && ++n === 2) e.liquid += 2; return askE(a); };
  const q = page(e); await q.press(); assert.match(q.last.body, /moved some other way since.*looks for it there before it sends anything/); await q.press(); assert.equal(e.sends.length, 1); e.land(); assert.equal(e.on, 3);
  // the same amount goes onto ANOTHER pot while the first is still out: an exact match, and nothing on this pot
  const m = office({ guard: false, faults: ["late"] }), askM = m.ask; let other = 0; n = 0; m.ask = async (a) => { if (a.preview && ++n === 2) { m.liquid -= 3; other = 3; } const r = await askM(a); if (a.preview) r.body.result.stamps.you_hold.staked += other; return r; };
  const x = page(m); await x.press(); assert.deepEqual([x.last.kind, x.last.applied, x.last.title, m.on], ["unsure", 0, P.POT_WORDS.found, 0]); assert.match(x.last.body, /can't tell yet if that was on this pot/); assert.equal(x.last.doubt.liquid, 7);
  await x.press(); assert.match(x.last.body, /exactly 3✦ moved.*don't show it on this pot yet.*won't send another for about 20 minutes/); assert.equal(m.sends.length, 1);
  x.blind = true; x.clock += P.BOOKS_MS; await x.press(); assert.match(x.last.body, /couldn't be read just now\. Press stake again to look again/); assert.ok(x.last.tried, "unread books release nothing");
  x.blind = false; await x.press(); assert.match(x.last.body, /show 0✦ from ada-test on this pot, no more than before/); assert.equal(m.sends.length, 1); m.late.length = 0; await x.press(); assert.deepEqual([x.last.kind, m.on], ["verified", 3]);
  // nobody knew what was on the pot before: the page says what the books show, and doesn't compare
  const v = office({ guard: false, faults: ["lost"] }), z = page(v); z.onPot = null; await z.press(); v.tick(); z.clock += P.BOOKS_MS; await z.press(); assert.match(z.last.body, /show 3✦ from ada-test on this pot\. If that includes your last try, you're done/); assert.equal(v.sends.length, 1);
  // the books catch up: said as theirs, not sent again, not counted by the page, and then a stake that's meant goes out
  const k = office({ guard: false, faults: ["lost"] }), y = page(k); await y.press(); assert.equal(y.reads, 0); y.clock += 60_000; await y.press(); assert.equal(y.reads, 1); k.tick(); await y.press(); assert.match(y.last.body, /your last try is there: the town's books show 3✦ from ada-test on this pot, up from 0✦/); assert.deepEqual([y.last.applied, y.last.tried, k.sends.length], [0, null, 1]); await y.press(2); assert.equal(k.on, 5);
  // a refusal in the office's own words settles its own press, so it holds nothing back
  const f = office({ guard: false, faults: ["early"] }), askF = f.ask; n = 0; f.ask = async (a) => (a.preview && ++n === 2 ? { ok: false, status: 0, unreachable: true } : askF(a)); const w = page(f); await w.press(); await w.press(); assert.equal(f.on, 3);
});

test("a stake the browser sent twice by itself, to an office with no if_liquid: no page can stop it, and this one says the stamps went down by more", async () => {
  const o = office({ guard: false, faults: ["twice"] }), p = page(o); await p.press(); assert.equal(o.on, 6); assert.match(p.last.body, /went down by more than that, from 10✦ to 4✦\. Give the town's books about fifteen minutes/);
  const c = page(office({ guard: false })); await c.press(); assert.doesNotMatch(c.last.body, /more than that/);
});

test("the last press is remembered before it is sent, one a resident, past a reload; what isn't a press of this pot's, or is an hour old, is dropped", async () => {
  const box = new Map(), store = () => ({ getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: (k) => box.delete(k) });
  let clock = 5_000_000; const open = () => P.triedKeeper({ pot: POT, store, now: () => clock });
  const o = office({ guard: false, faults: ["late"] }), a = open();
  const stake = (k, ask = o.ask, from = WHO) => P.stakeOnce({ ask, from, pot: POT, title: TITLE, n: 3, tried: k.get(from), onSend: (t) => k.set(from, t), now: () => clock });
  stake(a, (x) => (x.preview ? o.ask(x) : (o.ask(x), new Promise(() => {}))));      // the tab is closed while the stake is out
  await new Promise((r) => setTimeout(r, 5)); assert.equal(o.sends.length, 1);
  const b = open(); assert.equal(b.get(WHO).moves, 3); assert.equal(b.get("bram-test"), null);
  await stake(b, office().ask, "bram-test"); assert.equal(b.get(WHO).moves, 3, "another resident's stake doesn't settle ada's");
  let r = await stake(b); assert.equal(r.kind, "unsure"); assert.equal(o.sends.length, 1); o.land(); r = await stake(b); assert.equal(r.title, P.POT_WORDS.found); assert.ok(r.tried, "still held, until the books say which pot"); clock += P.HOLD_MS; r = await P.stakeOnce({ ask: o.ask, from: WHO, pot: POT, title: TITLE, n: 3, tried: { ...b.get(WHO), onPot: 0 }, books: async () => 3, now: () => clock }); assert.equal(o.sends.length, 1); b.set(WHO, r.tried); assert.equal(open().get(WHO), null);
  b.set(WHO, { from: WHO, pot: POT, liquid: 10, staked: 0, moves: 3, sent: clock, hold: true }); clock += P.KEEP_MS; assert.equal(b.get(WHO), null);
  for (const junk of ["{", "null", "3", "{}", JSON.stringify({ from: "x", pot: POT, liquid: 1, staked: 0, moves: 1, sent: clock }), JSON.stringify({ from: WHO, pot: POT, liquid: "1", staked: 0, moves: 1, sent: clock })]) { box.set(`pm.stake.${POT}.${WHO}`, junk); assert.equal(open().get(WHO), null, junk); }
  const shut = P.triedKeeper({ pot: POT, store: () => { throw new Error("no storage here"); }, now: () => clock }); shut.set(WHO, { from: WHO, pot: POT, liquid: 1, staked: 0, moves: 1, sent: clock }); assert.equal(shut.get(WHO).moves, 1); shut.set(WHO, null); assert.equal(shut.get(WHO), null);
});

test("every stake is checked first: when the check fails nothing is sent, and that's when the page may say nothing was staked", async () => {
  for (const how of ["lost", "unread"]) { const o = office(), p = page(o); o.previews = how; await p.press(); assert.equal(p.last.title, P.POT_WORDS.unchecked, how); assert.equal(o.sends.length, 0); }
  const out = office(); out.signedIn = false; const q = page(out); await q.press(); assert.equal(q.last.title, "that sign-in has ended", "a refusal in the office's words"); assert.equal(out.sends.length, 0);
  const broke = office({ liquid: 0 }), b = page(broke); await b.press(); assert.equal(b.last.title, P.POT_WORDS.nothing); assert.match(b.last.body, /no stamps free/); assert.equal(broke.sends.length, 0, "a stake of nothing isn't sent");
});

test("the last press landed after all: the next one says so and sends nothing; a stake that's meant goes through after that", async () => {
  const o = office({ faults: ["late"] }), p = page(o);
  await p.press(); assert.equal(p.last.kind, "unsure"); assert.match(p.last.body, /10✦ liquid/); assert.match(p.last.body, /It may still be on its way/);
  o.land(); await p.press();
  assert.deepEqual([p.last.title, p.last.applied, o.sends.length, o.on], [P.POT_WORDS.found, 0, 1, 3]); assert.match(p.last.body, /^Nothing was sent just now. Since your last try, exactly 3✦ moved/); o.tick(); await p.press(); assert.match(p.last.body, /your last try is there/);
  await p.press(2); assert.equal(o.on, 5, "and adding to it on purpose works"); assert.equal(p.last.applied, 2);
});

test("stamps that moved some other way are never guessed about, and another resident's press isn't judged by the last one's", async () => {
  const o = office({ faults: ["never"] }), real = o.ask; let looks = 0;
  o.ask = async (a) => { if (a.preview && ++looks === 2) o.liquid = 12; return real(a); };     // a gift arrived meanwhile
  const p = page(o); await p.press();
  assert.equal(p.last.kind, "unsure"); assert.match(p.last.body, /moved some other way since: 12✦ liquid and 0✦ staked/); assert.ok(p.last.tried, "and what happened to this one is still open");
  // three spent on something else in that moment is not three staked, though the liquid balance fell by exactly the stake
  const e = office({ faults: ["never"] }), askE = e.ask; let looksE = 0; e.ask = async (a) => { if (a.preview && ++looksE === 2) e.liquid -= 3; return askE(a); };
  const spent = page(e); await spent.press(); assert.equal(spent.last.kind, "unsure"); assert.equal(spent.last.applied, 0); assert.match(spent.last.body, /7✦ liquid and 0✦ staked/);
  // …nor when they moved between a press nobody could settle and the next one: that press stakes nothing and says why
  const g = office({ faults: ["late"] }), q = page(g); await q.press(); g.land(); g.liquid += 5; await q.press();
  assert.deepEqual([q.last.kind, g.sends.length, g.on], ["unsure", 1, 3]); assert.match(q.last.body, /moved since by some other amount \(12✦ liquid and 3✦ staked now\)/); g.tick(); await q.press(); assert.match(q.last.body, /your last try is there/);
  const tried = { from: "bram-test", pot: POT, liquid: 13, staked: 0, moves: 3, sent: Date.now(), hold: true };
  const r = await P.stakeOnce({ ask: office().ask, from: WHO, pot: POT, title: TITLE, n: 1, tried }); assert.equal(r.applied, 1, "ada's stake is made");
});

test("a clip: what moved is what the page looks for, not what was asked", async () => {
  const o = office({ liquid: 2, faults: ["lost"] }), p = page(o, 5); await p.press();
  assert.deepEqual([p.last.title, p.last.applied, o.on], [P.POT_WORDS.found, 0, 2]); assert.match(p.last.body, /exactly 2✦ moved.*can't tell yet if that was on this pot/);
});

test("what an answer is: a yes is `applied` in the office's envelope; a no is its own 4xx; nothing else is either", () => {
  const a = (body, status = 200) => ({ ok: status < 300, status, body });
  for (const body of [null, {}, [], "x", { applied: 3 }, { result: { applied: 3 } }, { did: "stake" }, { did: "stake", result: {} }, { did: "stake", result: { applied: "3" } }, { did: "stake", result: { applied: 3, preview: true } }])
    assert.equal(P.stakeOf(a(body)), null, JSON.stringify(body));
  assert.equal(P.stakeOf(a({ did: "stake", result: { applied: 3 } }, 502)), null); assert.equal(P.stakeOf(a({ did: "stake", result: { applied: 0 } })).applied, 0);
  assert.equal(P.refusalOf(a({ defect: "x" }, 500)), null, "a fault can come after the write"); assert.equal(P.refusalOf(a(null, 403)), null); assert.equal(P.refusalOf(a({ error: "rate" }, 429)).defect, "rate");
  assert.equal(P.previewOf(a({ did: "stake", result: { preview: true, stamps: { you_hold: { liquid: 1, staked: 0, unread: "x" }, this_act: { stamps: 1 } } } })), null, "an unread ledger's zeros are not a balance");
});

test("the books: what they show of this pot, or that they don't say; read again, bounded, and never thrown", async () => {
  const e = (by_pot) => ({ residents: [{ handle: WHO, escrow: { by_pot } }] });
  assert.equal(P.onPotOf(e([{ pot: POT, staked: 3 }, { pot: "x", staked: 9 }, { pot: POT, staked: 2 }]), WHO, POT), 5); assert.equal(P.onPotOf(e([]), WHO, POT), 0);
  for (const bad of [null, {}, { residents: {} }, e(null), { residents: [{ handle: WHO }] }]) assert.equal(P.onPotOf(bad, WHO, POT), null); assert.equal(P.onPotOf(e([]), "bram-test", POT), null);
  const got = (fetchImpl) => P.askBooks({ base: "https://o.test", token: "t", fetchImpl, limitMs: 20 });
  let asked; assert.deepEqual(await got(async (u, o) => { asked = [u, o.cache]; return { ok: true, json: async () => e([]) }; }), e([])); assert.deepEqual(asked, ["https://o.test/household?read=stamps", "no-store"]);
  for (const f of [() => new Promise(() => {}), async () => { throw new Error("x"); }, async () => ({ ok: false }), async () => ({ ok: true, json: async () => null }), async () => ({ ok: true, json: () => new Promise(() => {}) }), async () => ({ ok: true, json: async () => ({ error: "bounce", residents: [] }) })]) assert.equal(await got(f), null);
});

test("the wait is bounded, for the check and for the stake", async () => {
  const waits = [], real = globalThis.setTimeout; globalThis.setTimeout = (f, ms) => { waits.push(ms); return real(f, 0); };
  let r; try { const ask = P.askOffice({ base: "https://o.test", token: "t", fetchImpl: () => new Promise(() => {}) }); r = await ask({ preview: true }); await ask({}); } finally { globalThis.setTimeout = real; }
  assert.deepEqual(waits, [P.PREVIEW_LIMIT_MS, P.STAKE_LIMIT_MS]); assert.equal(r.timedOut, true);
});

const PAGE = readFileSync(join(ROOT, "town/pages/fund/[pot].astro"), "utf8");
test("the payment check's box can't import, so its words and its limit are held to pot-stake.mjs here; the old sentences are gone", () => {
  assert.ok(PAGE.includes(`say("unsure", ${JSON.stringify(P.VERIFY_UNSURE.title)}, ${JSON.stringify(P.VERIFY_UNSURE.body)});`)); assert.ok(PAGE.includes(`}, ${P.VERIFY_LIMIT_MS}); });`));
  assert.doesNotMatch(PAGE, /nothing was recorded|nothing was staked/);
});

// ── THE BUILT PAGE ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The real page is built alone and pressed in Chrome, with the office above behind it and an estate that never catches up. POT_SHOTS saves whole frames.
const SHOTS = process.env.POT_SHOTS;
test("BUILT, IN A BROWSER (1440 and 390): a lost stake is found on the ledger, pressing again can't stake twice, two Enters are one stake, and a payment check nobody answered says so", { timeout: 170_000 }, async () => {
  const chrome = findChrome(); assert.ok(chrome, "no Chrome/Chromium was found: set CHROME_BIN (this fails rather than skips)");
  const OUT = mkdtempSync(join(ROOT, "node_modules", ".pot-stake-test-")); let b = null, server = null;
  try {
    const src = join(OUT, "town", "pages", "fund"); mkdirSync(src, { recursive: true }); mkdirSync(join(OUT, "public"));
    writeFileSync(join(src, "[pot].astro"), PAGE);
    const { build } = await import("astro");
    await build({ root: ROOT, configFile: false, srcDir: join(OUT, "town"), outDir: join(OUT, "dist"), publicDir: join(OUT, "public"), site: "https://postmark.town", logLevel: "silent", vite: { resolve: { alias: [{ find: "@", replacement: join(ROOT, "src") }] }, logLevel: "silent" } });
    const DIST = join(OUT, "dist"), MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };
    server = http.createServer((req, res) => { let f = normalize(join(DIST, decodeURIComponent(req.url.split("?")[0]))); if (!f.startsWith(DIST + sep)) { res.writeHead(403); return res.end(); } if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html"); if (!existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream" }); res.end(readFileSync(f)); });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const base = `http://127.0.0.1:${server.address().port}`; b = await launch(chrome);
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const open = async (o, verify = null) => {
        const { targetId } = await b.send("Target.createTarget", { url: "about:blank" }); const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true }); const S = (m, p) => b.send(m, p, sessionId);
        await S("Page.enable"); await S("Runtime.enable"); await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 500 });
        await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("pm.oauth.token", ${JSON.stringify(JSON.stringify({ access_token: "invented", obtained: Date.now(), expires_in: 3600 }))}); } catch (e) {}` });
        await S("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
        const fulfil = (requestId, r) => r.unreachable ? S("Fetch.failRequest", { requestId, errorReason: "ConnectionClosed" }).catch(() => {}) : S("Fetch.fulfillRequest", { requestId, responseCode: r.status, responseHeaders: [{ name: "content-type", value: "application/json" }], body: Buffer.from(r.body === null ? "<html>somebody else's page</html>" : JSON.stringify(r.body)).toString("base64") }).catch(() => {});
        const listener = (m) => { if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return; const { requestId, request } = m.params, u = new URL(request.url);
          if (u.origin !== base) return S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }).catch(() => {}); if (!u.pathname.startsWith("/api/")) return S("Fetch.continueRequest", { requestId }).catch(() => {});
          if (u.pathname === "/api/me") return fulfil(requestId, { status: 200, body: { handles: [WHO] } });
          if (u.pathname === "/api/fund/verify") return fulfil(requestId, verify);
          if (u.pathname === "/api/household" && request.method === "GET") return fulfil(requestId, { status: 200, body: { residents: [{ handle: WHO, tenses: { liquid: 10 - o.shown }, escrow: { by_pot: o.shown ? [{ pot: "keeping-ec2", staked: o.shown }] : [] } }] } });
          if (u.pathname === "/api/household") { const { do: act, args } = JSON.parse(request.postData); assert.equal(act, "stake"); return o.ask(args).then((r) => fulfil(requestId, r)); }
          return fulfil(requestId, { status: 404, body: { error: "bounce" } }); };
        b.listeners.push(listener); await S("Page.navigate", { url: `${base}/fund/keeping-ec2/` });
        const js = async (expression) => { const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "page threw"); return r.result.value; };
        const until = async (e, what) => { for (const t0 = Date.now(); Date.now() - t0 < 15_000;) { try { if (await js(e)) return; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 60)); } throw new Error(`timed out waiting for ${what}: ${await js(`document.querySelector("[data-stake-receipt]").textContent`)}`); };
        const enter = async (times = 1) => { await js(`(() => { const i = document.querySelector("[data-stake-form] [name=stamps]"); i.value = "3"; i.focus(); i.scrollIntoView({ block: "center" }); return true; })()`); for (let k = 0; k < times; k++) for (const type of ["keyDown", "keyUp"]) await S("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, ...(type === "keyDown" ? { text: "\r" } : {}) }); };
        const shot = async (name) => { if (!SHOTS) return; const m = await S("Page.getLayoutMetrics"), z = m.cssContentSize; const { data } = await S("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(z.width), height: Math.ceil(z.height), scale: 1 } }); writeFileSync(join(SHOTS, `${name}-${width}.png`), Buffer.from(data, "base64")); };
        return { js, until, enter, shot, reload: () => S("Page.reload"), close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await b.send("Target.closeTarget", { targetId }).catch(() => {}); } };
      };
      const SAID = `document.querySelector("[data-stake-receipt]").textContent`, DONE = `!document.querySelector("[data-stake-receipt]").hidden && !document.querySelector("[data-stake-receipt]").classList.contains("pending")`, READY = `!document.querySelector("[data-stake-form]").hidden && document.querySelector("[data-stake-from]").options.length === 1`, HAVE = `document.querySelector("[data-stake-have]").textContent`;
      // the answer is lost after the stake landed
      let o = office({ faults: ["lost"] }), p = await open(o); await p.js(`localStorage.removeItem("pm.stake.keeping-ec2.${WHO}"); true`); await p.until(READY, "the form"); const chip0 = Number(await p.js(`document.querySelector("[data-staked]").textContent`));
      await p.enter(); await p.until(DONE, "an answer");
      assert.match(await p.js(SAID), /^it looks like your stake landed.*this page asked the ledger: exactly 3✦ moved/); assert.equal(o.on, 3); assert.equal(Number(await p.js(`document.querySelector("[data-staked]").textContent`)), chip0, "not counted: the ledger check can't name the pot");
      assert.equal(await p.js(HAVE), "7✦ liquid · this pot's part isn't clear yet");
      assert.equal(await p.js(`document.activeElement.name`), "stamps", "the keyboard stays where it was"); assert.equal(await p.js(`document.documentElement.scrollWidth <= innerWidth`), true);
      await p.shot("stake-lost-it-landed"); await p.close();
      // it hasn't landed yet: not sure; pressed again after it has: said, not sent
      o = office({ faults: ["late"] }); p = await open(o); await p.js(`localStorage.removeItem("pm.stake.keeping-ec2.${WHO}"); true`); await p.until(READY, "the form"); await p.enter(); await p.until(DONE, "an answer");
      assert.match(await p.js(SAID), /^not sure your stake went through/); await p.shot("stake-not-sure"); o.land(); await p.enter(); await p.until(`${SAID}.includes("Since your last try, exactly 3✦ moved")`, "the last try, found"); assert.equal(o.on, 3); assert.equal(o.sends.length, 1); await p.close();
      // the office running today, which has no if_liquid: the page holds, through a reload too, and finds it when it lands
      o = office({ guard: false, faults: ["late"] }); p = await open(o); await p.js(`localStorage.removeItem("pm.stake.keeping-ec2.${WHO}"); true`); await p.until(READY, "the form"); await p.enter(); await p.until(DONE, "an answer");
      assert.match(await p.js(SAID), /^not sure your stake went through.*won't send another for five minutes/); await p.shot("stake-holding"); await p.enter(); await p.until(`${SAID}.includes("Nothing was sent just now")`, "the hold"); await p.shot("stake-held");
      assert.equal(await p.js(`document.activeElement.name`), "stamps"); assert.equal(await p.js(`document.documentElement.scrollWidth <= innerWidth`), true);
      await p.js(`window.__old = 1; true`); await p.reload(); await p.until(`!window.__old && ${READY}`, "the page again"); await p.enter(); await p.until(`${SAID}.includes("Nothing was sent just now")`, "the hold, after a reload"); assert.equal(o.sends.length, 1);
      o.land(); await p.enter(); await p.until(`${SAID}.includes("Since your last try, exactly 3✦ moved")`, "the stake, found"); assert.equal(o.on, 3); assert.equal(o.sends.length, 1); await p.shot("stake-found-not-placed");
      o.tick(); await p.enter(); await p.until(`${SAID}.includes("your last try is there")`, "the books, caught up"); await p.shot("stake-placed"); assert.equal(o.sends.length, 1); assert.match(await p.js(HAVE), /3✦ already on this pot/); assert.equal(await p.js(`localStorage.getItem("pm.stake.keeping-ec2.${WHO}")`), null); await p.close();
      // a clear yes is still counted, and clears what was remembered
      o = office({ guard: false }); p = await open(o); await p.js(`localStorage.removeItem("pm.stake.keeping-ec2.${WHO}"); true`); await p.until(READY, "the form"); await p.enter(); await p.until(DONE, "an answer"); assert.match(await p.js(SAID), /^staked — your escrow is on the ledger/); assert.equal(Number(await p.js(`document.querySelector("[data-staked]").textContent`)), chip0 + 3); assert.equal(await p.js(HAVE), "7✦ liquid · 3✦ already on this pot"); assert.equal(await p.js(`localStorage.getItem("pm.stake.keeping-ec2.${WHO}")`), null); await p.close();
      // two Enters
      o = office(); p = await open(o); await p.js(`localStorage.removeItem("pm.stake.keeping-ec2.${WHO}"); true`); await p.until(READY, "the form"); await p.enter(2); await p.until(DONE, "an answer"); await new Promise((r) => setTimeout(r, 300)); assert.equal(o.sends.length, 1, "one press at a time"); assert.equal(o.on, 3); await p.close();
      // the sign-in lapsed before the press: nothing is sent, and the keyboard goes to Sign in
      o = office(); p = await open(o); await p.until(READY, "the form"); await p.js(`localStorage.removeItem("pm.oauth.token"); true`); await p.enter(); await p.until(`document.activeElement === document.querySelector("[data-stake-signin]")`, "the keyboard on Sign in"); assert.equal(o.sends.length, 0); await p.close();
      // the payment check, answered by nobody the town knows
      for (const verify of [{ unreachable: true }, { status: 504, body: null }, { status: 200, body: {} }, { status: 500, body: { error: "bounce", defect: "tripped" } }]) {
        p = await open(office(), verify); await p.until(`document.readyState === "complete" && !!document.getElementById("pm-fund-form")`, "the check, and the script that answers it");
        await p.js(`(() => { const f = document.getElementById("pm-fund-form"); f.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); return true; })()`);
        await p.until(`document.getElementById("pm-fund-out").textContent.startsWith(${JSON.stringify(P.VERIFY_UNSURE.title)})`, `the payment check, ${JSON.stringify(verify)}`); await p.close();
      }
      p = await open(office(), { status: 409, body: { error: "bounce", defect: "this transaction is already recorded", hint: "" } }); await p.until(`document.readyState === "complete" && !!document.getElementById("pm-fund-form")`, "the check, and the script that answers it");
      await p.js(`(() => { document.getElementById("pm-fund-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); return true; })()`); await p.until(`document.getElementById("pm-fund-out").textContent.startsWith("this transaction is already recorded")`, "checking again tells the payer it's done"); await p.close();
    }
  } finally { await b?.close(); server?.closeAllConnections?.(); server?.close(); rmSync(OUT, { recursive: true, force: true }); }
});
