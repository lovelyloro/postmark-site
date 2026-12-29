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
function page(o, n = 3, box = new Map(), faulty = {}) {
  const store = () => ({ getItem: (k) => { if (faulty.read) throw new Error("no reading"); return box.get(k) ?? null; }, setItem: (k, v) => { if (faulty.write) throw new Error("full"); box.set(k, v); }, removeItem: (k) => { if (faulty.write) throw new Error("full"); box.delete(k); } });
  const kept = P.triedKeeper({ pot: POT, store });
  const p = { kept, last: null, chip: 0, clock: 1_000_000, reads: 0, blind: false };
  p.press = async (m = n, again = false) => {
    p.last = await P.stakeOnce({ ask: o.ask, from: WHO, pot: POT, title: TITLE, n: m, again, last: () => kept.get(WHO), books: async () => { p.reads++; return p.blind ? null : o.shown; }, onSend: (t) => kept.set(WHO, t), now: () => p.clock, when: () => "just now" });
    kept.set(WHO, p.last.tried); p.chip += p.last.applied; return p.last;
  };
  p.anyway = (m = n) => { assert.ok(p.last.ask, "only offered when the page offers it"); return p.press(m, true); };
  p.words = () => [p.last.title, p.last.body].join(" | ");
  return p;
}
const FAULTS = ["ok", "lost", "never", "late", "504", "page-never", "empty-never", "tripped", "early", "twice"];
const LOST = { ok: false, status: 0, body: null, unreachable: true };
const GUESSES = /nothing (was )?staked|won't send it if|never arrived|went through:|is there:|had time to catch up|you're safe/i;

test("PRESSING STAKE NEVER MAKES TWO: every ending, on either office, the late one landing at any press, any look lost, other stamps moving by the same amount, minutes or a week later", async () => {
  let runs = 0;
  // what else can happen to the resident's stamps meanwhile: nothing; as many come home from elsewhere; as many go to another pot; a gift
  const ELSE = { nothing: () => {}, home: (o) => { o.liquid += 3; o.away -= 3; }, away: (o) => { o.liquid -= 3; o.away += 3; }, gift: (o) => { o.liquid += 2; } };
  for (const guard of [true, false]) for (const first of FAULTS) for (const landsAfter of [1, 2, 4, 99]) for (const blind of [0, 1, 2, 3, 4]) for (const [what, happen] of Object.entries(ELSE)) for (const at of [1, 2]) for (const step of [1_000, 7 * 60_000, 86_400_000]) {
    if (first === "twice" && !guard) continue;                 // the browser's own second sending, to an office with no condition: its own test below
    if (landsAfter !== 1 && first !== "late") continue;
    if (what === "nothing" && at === 2) continue;
    const why = `${guard ? "if_liquid" : "no if_liquid"}, ${first}, lands after ${landsAfter}, look ${blind} lost, ${what} at look ${at}, ${step / 1000} s apart`;
    const o = office({ guard, faults: [first] }); o.away = 6; o.liquid = 12;
    const real = o.ask; let looks = 0;
    o.ask = async (a) => { if (a.preview) { looks++; if (looks === at + 1) happen(o); if (looks === blind) return LOST; } const r = await real(a); const h = r.body?.result?.stamps?.you_hold; if (h) h.staked += o.away; return r; };
    const p = page(o); let settled = false;
    for (let i = 1; i <= 8; i++) {
      const sent = o.sends.length; await p.press();
      assert.doesNotMatch(p.words(), GUESSES, `${why}: "${p.words()}"`);
      if (p.last.ask) { assert.equal(o.sends.length, sent, `${why}: it says nothing was sent`); assert.match(p.last.body, /^Nothing was sent just now|^Another stake/); }
      if (p.last.kind === "verified") { assert.equal(o.on, 3, why); settled = true; break; }
      if (i === landsAfter) o.land(); p.clock += step; if (i === 5) o.tick();
    }
    o.land();
    // a stake nobody could settle leaves one sending out, however long and however often stake is pressed; a clear yes or a clear no ends it either way
    assert.ok(o.on <= 3, `${why}: ${o.on} on the pot`); assert.equal(p.chip, settled ? 3 : 0, `${why}: the page's own count moves only on the office's yes`);
    if (!settled) { assert.ok(p.last.ask, `${why}: it ends at the reader's choice`); await p.anyway(1); assert.ok(o.sends.length >= 2, `${why}: and the choice is real, so no pot is locked`); }
    runs++;
  }
  assert.ok(runs > 1500, `${runs} runs`);
  const o = office({ guard: false }), p = page(o); await p.press(); assert.equal(o.sends.some((a) => "if_liquid" in a), false, "a field this office would refuse is never sent");
});

test("Facet's four: a store that reads but won't write; three coming home as three go out; a fold that stalls; an old book that catches up", async () => {
  // 1. getItem answers null, setItem throws
  for (const faulty of [{ write: true }, { read: true, write: true }]) {
    const o = office({ guard: false, faults: ["late"] }), p = page(o, 3, new Map(), faulty); await p.press(); assert.equal(p.last.coda, P.POT_WORDS.forgets, "and it says a reload would forget"); assert.match(P.POT_WORDS.forgets, /after a reload, or in another tab,/, "and so would another tab");
    for (let i = 0; i < 4; i++) { p.clock += 10 * 60_000; await p.press(); } o.land(); assert.deepEqual([o.sends.length, o.on], [1, 3], JSON.stringify(faulty));
    await p.anyway(1); assert.equal(o.on, 4); assert.equal(p.kept.get(WHO), null);
  }
  // 2. the stake landed, and as many came home: both totals are what they were
  let o = office({ guard: false, faults: ["lost"] }), real = o.ask, looks = 0; o.away = 3;
  o.ask = async (a) => { if (a.preview && ++looks === 2) { o.liquid += 3; o.away = 0; } const r = await real(a); const h = r.body?.result?.stamps?.you_hold; if (h) h.staked += o.away; return r; };
  let p = page(o); await p.press(); assert.match(p.last.body, /haven't changed: 10✦ liquid\. It may still be on its way/); o.tick(); p.clock += 5 * 60_000 + 1;
  await p.press(); assert.equal(p.last.title, P.POT_WORDS.open); assert.match(p.last.body, /books show 3✦ from ada-test on this pot/); await p.press(); assert.deepEqual([o.sends.length, o.on], [1, 3]);
  // …the same on an office that takes if_liquid: the balance is back at the number, so the condition would let a second in, and the page still doesn't
  o = office({ faults: ["lost"] }); const g = o.ask; looks = 0; o.away = 3; o.ask = async (a) => { if (a.preview && ++looks === 2) { o.liquid += 3; o.away = 0; } const r = await g(a); const h = r.body?.result?.stamps?.you_hold; if (h) h.staked += o.away; return r; };
  p = page(o); await p.press(); await p.press(); await p.press(); assert.deepEqual([o.sends.length, o.on], [1, 3]);
  // 3. the books never catch up
  o = office({ guard: false, faults: ["lost"] }); p = page(o); await p.press(); for (const wait of [21, 60, 24 * 60]) { p.clock += wait * 60_000; await p.press(); assert.match(p.last.body, /books show 0✦.*sometimes longer/); } assert.equal(o.sends.length, 1);
  p.blind = true; await p.press(); assert.ok(p.last.body.includes(P.POT_WORDS.noBooks)); assert.equal(o.sends.length, 1);
  // 4. an earlier stake shows up late: the page says the number and whose it is to read, never that the last try is there
  o = office({ guard: false, faults: ["never"] }); p = page(o); await p.press(); o.shown = 3; await p.press(); assert.match(p.last.body, /books show 3✦/); assert.match(p.last.body, /If your stake is there, you're done/); assert.ok(p.last.tried, "and it settles nothing"); assert.doesNotMatch(p.words(), GUESSES);
});

test("a stake the browser sent twice by itself, to an office with no if_liquid: no page can stop it, and this one says the stamps went down by more", async () => {
  const o = office({ guard: false, faults: ["twice"] }), p = page(o); await p.press(); assert.equal(o.on, 6); assert.match(p.last.body, /went down by more than that, from 10✦ to 4✦\. Give the town's books about fifteen minutes/);
  const c = page(office({ guard: false })); await c.press(); assert.doesNotMatch(c.last.body, /more than that/);
  // with it, the second is refused; the refusal is the office's words, and what became of the first stays open
  const q = office({ faults: ["twice"] }), s = page(q); await s.press(); assert.equal(q.on, 3); assert.deepEqual([s.last.kind, s.last.applied], ["refused", 0]); assert.match(s.words(), /holds 7 liquid now, not 10.*A browser can send a press twice/); await s.press(); assert.ok(s.last.ask); assert.equal(q.sends.length, 1);
});

test("the last stake is remembered before it is sent, one a resident, past a reload and in another tab; no balances are kept, and junk is dropped", async () => {
  const box = new Map(), o = office({ guard: false, faults: ["late"] }), a = page(o, 3, box), real = o.ask;
  o.ask = (x) => (x.preview ? real(x) : (real(x), new Promise(() => {})));          // the tab is closed while the stake is out
  a.press(); await new Promise((r) => setTimeout(r, 5)); assert.equal(o.sends.length, 1); o.ask = real;
  assert.deepEqual([...box.values()].map((v) => JSON.parse(v)), [{ from: WHO, pot: POT, stamps: 3, sent: 1_000_000 }], "who, which pot, how many and when: nothing else");
  const b = page(o, 3, box); assert.equal(b.kept.get("bram-test"), null); await b.press(); assert.ok(b.last.ask); assert.equal(o.sends.length, 1);
  const bram = await P.stakeOnce({ ask: office().ask, from: "bram-test", pot: POT, title: TITLE, n: 1, last: () => b.kept.get("bram-test") }); assert.equal(bram.applied, 1, "another resident's stake isn't held"); assert.ok(b.kept.get(WHO), "and doesn't settle ada's");
  const other = P.triedKeeper({ pot: "another-pot", store: () => ({ getItem: () => [...box.values()][0] }) }); assert.equal(other.get(WHO), null, "nor another pot's");
  // two tabs: the second's stake goes out while the first is still looking
  const boxes = new Map(), t = office({ guard: false }), one = page(t, 3, boxes), two = page(t, 3, boxes), ask = t.ask; let go; const gate = new Promise((r) => { go = r; }); let held = false;
  t.ask = async (x) => { if (x.preview && !held) { held = true; const r = await ask(x); await gate; return r; } return ask(x); };
  const slow = one.press(); t.faults.push("late"); await two.press(); go(); await slow; assert.equal(t.sends.length, 1); assert.match(one.last.body, /went out from a different tab/); assert.ok(one.last.ask);
  for (const junk of ["{", "null", "3", "{}", JSON.stringify({ from: "x", pot: POT, stamps: 1, sent: 1 }), JSON.stringify({ from: WHO, pot: POT, stamps: "1", sent: 1 }), JSON.stringify({ from: WHO, pot: POT, stamps: 0, sent: 1 })]) assert.equal(P.triedKeeper({ pot: POT, store: () => ({ getItem: () => junk }) }).get(WHO), null, junk);
  // settled here, kept there: what a store won't let go of stays unsettled, which only ever asks
  const stuck = new Map([[`pm.stake.${POT}.${WHO}`, JSON.stringify({ from: WHO, pot: POT, stamps: 3, sent: 5 })]]), k = page(office(), 3, stuck, { write: true }); await k.press(); assert.ok(k.last.ask);
});

test("another, on the reader's word: one goes out, a clear yes settles the page, an unclear one is remembered in its place, and a refusal keeps the old one open", async () => {
  const start = async (second) => { const o = office({ guard: false, faults: ["never", second] }), p = page(o); await p.press(); await p.press(); return [o, p]; };
  let [o, p] = await start("ok"); p.clock += 9; await p.anyway(); assert.deepEqual([p.last.kind, p.last.applied, o.on, p.kept.get(WHO)], ["verified", 3, 3, null]); await p.press(2); assert.equal(o.on, 5, "and the next one that's meant is one press");
  [o, p] = await start("lost"); p.clock += 9; await p.anyway(); assert.equal(p.kept.get(WHO).sent, 1_000_009); await p.press(); assert.ok(p.last.ask); assert.equal(o.sends.length, 2);
  [o, p] = await start("early"); await p.anyway(); assert.deepEqual([p.last.kind, p.last.title], ["refused", "that sign-in has ended"]); assert.ok(p.kept.get(WHO));
  [o, p] = await start("ok"); o.previews = "lost"; await p.anyway(); assert.equal(p.last.title, P.POT_WORDS.unchecked); assert.ok(p.kept.get(WHO)); assert.equal(o.sends.length, 1);
  // a refusal settles its own sending, and only while the ledger can be read and says nothing moved
  const f = office({ guard: false, faults: ["early"] }), w = page(f); await w.press(); assert.equal(w.kept.get(WHO), null); await w.press(); assert.equal(f.on, 3);
  // a no in words that isn't the office's: the stake is still on its way, and a press after it sends nothing
  for (const [status, body] of [[408, { error: "timeout" }], [403, { error: "blocked", defect: "blocked at the edge" }], [429, { error: "rate" }], [200, { error: "bounce", defect: "x" }], [302, { defect: "moved" }]]) {
    const e = office({ guard: false, faults: ["late"] }), real = e.ask; e.ask = async (a) => { const r = await real(a); return a.preview || !r.unreachable ? r : { ok: status < 300, status, body }; };
    const g = page(e); await g.press(); assert.ok(g.kept.get(WHO), `${status}`); assert.equal(g.last.body.includes(P.POT_WORDS.notTown), status >= 400 && status !== 429); assert.equal(g.last.body.includes(P.POT_WORDS.refusedDoubt), status === 429, "the town's own rate limit is the town's, and still settles nothing"); assert.equal(g.last.applied, 0); assert.doesNotMatch(g.words(), GUESSES); await g.press(); await g.press(); e.land(); assert.deepEqual([e.sends.length, e.on], [1, 3], `${status} ${JSON.stringify(body)}`);
  }
  const u = office({ guard: false, faults: ["early"] }), ask = u.ask; let n = 0; u.ask = async (a) => (a.preview && ++n === 2 ? LOST : ask(a)); const v = page(u); await v.press(); assert.equal(v.last.title, "that sign-in has ended"); assert.ok(v.kept.get(WHO));
});

test("every stake is checked first: when the check fails nothing is sent, and that's when the page may say nothing was staked", async () => {
  for (const how of ["lost", "unread"]) { const o = office(), p = page(o); o.previews = how; await p.press(); assert.equal(p.last.title, P.POT_WORDS.unchecked, how); assert.equal(p.kept.get(WHO), null); assert.equal(o.sends.length, 0); }
  const out = office(); out.signedIn = false; const q = page(out); await q.press(); assert.equal(q.last.title, "that sign-in has ended", "a refusal in the office's words"); assert.equal(out.sends.length, 0);
  const broke = office({ liquid: 0 }), b = page(broke); await b.press(); assert.equal(b.last.title, P.POT_WORDS.nothing); assert.match(b.last.body, /no stamps free/); assert.equal(broke.sends.length, 0, "a stake of nothing isn't sent");
});

test("the words say what the ledger shows and what it can't: a match, no change, some other way, a clip", async () => {
  const say = async (o, happen, n = 3) => { const real = o.ask; let looks = 0; o.ask = async (a) => { if (a.preview && ++looks === 2) happen?.(o); return real(a); }; const p = page(o, n); await p.press(); assert.equal(p.last.applied, 0); assert.ok(p.last.doubt); assert.ok(p.last.body.endsWith(P.POT_WORDS.next)); return p; };
  let p = await say(office({ faults: ["lost"] })); assert.equal(p.last.title, P.POT_WORDS.found); assert.equal(p.last.kind, "unsure"); assert.match(p.last.body, /exactly 3✦ moved.*doesn't say which pot/); assert.equal(p.last.doubt.liquid, 7);
  p = await say(office({ faults: ["never"] })); assert.equal(p.last.title, P.POT_WORDS.unsure); assert.match(p.last.body, /haven't changed: 10✦ liquid/);
  p = await say(office({ faults: ["never"] }), (o) => { o.liquid = 12; }); assert.match(p.last.body, /moved some other way since: 12✦ liquid and 0✦ staked/);
  p = await say(office({ faults: ["never"] }), (o) => { o.liquid -= 3; }); assert.match(p.last.body, /moved some other way since: 7✦ liquid and 0✦ staked/, "three spent is not three staked");
  p = await say(office({ liquid: 2, faults: ["lost"] }), null, 5); assert.match(p.last.body, /exactly 2✦ moved/, "what moved is what's looked for, not what was asked"); assert.equal(p.kept.get(WHO).stamps, 2);
  assert.match(await (async () => { await p.press(); return p.last.body; })(), /^Nothing was sent just now\. ada-test's stake of 2✦ on this pot, just now, may have gone through.*Right now ada-test holds 0✦ liquid, with 2✦ staked on everything.*books show 0✦/);
  const real = await P.stakeOnce({ ask: office().ask, from: WHO, pot: POT, title: TITLE, n: 1, last: () => ({ from: WHO, pot: POT, stamps: 3, sent: Date.UTC(2026, 11, 29, 5) }) }); assert.match(real.body, /on this pot, [^,]*Dec[^,]*, \d+:\d\d/, "with the day and the time");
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

test("the page's own words carry the resident apart from the text, every time they're named; the office's words come as they came", async () => {
  const seen = []; const o = office({ guard: false, faults: ["late"] }), p = page(o), look = () => { seen.push(p.last.body); assert.equal(p.last.parts.join(WHO), p.last.body); assert.ok(p.last.parts.length > 1, p.last.body); assert.ok(!p.last.parts.some((t) => t.includes(WHO)), p.last.body); assert.doesNotMatch(p.last.body, /\u0001/); };
  await p.press(); look(); await p.press(); look(); const q = page(office()); await q.press(); assert.equal(q.last.parts.join(WHO), q.last.body); assert.ok(q.last.parts.length > 1);
  const no = page(office({ faults: ["early"] })); await no.press(); assert.deepEqual(no.last.parts, [no.last.body]);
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
    writeFileSync(join(src, "[pot].astro"), PAGE.replace("data-faces={stakeFaces}", `data-faces={${JSON.stringify(JSON.stringify({ [WHO]: { name: "Ada Vale (invented)", accent: "#c7893f", avatar: null, monogram: "A" } }))}}`));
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
          if (u.pathname === "/api/household" && request.method === "GET") return fulfil(requestId, { status: 200, body: { residents: [...(o.first ?? []), { handle: WHO, tenses: { liquid: 10 - o.shown }, escrow: { by_pot: o.shown ? [{ pot: "keeping-ec2", staked: o.shown }] : [] } }, ...(o.also ?? [])] } });
          if (u.pathname === "/api/household") { const { do: act, args } = JSON.parse(request.postData); assert.equal(act, "stake"); return o.ask(args).then((r) => fulfil(requestId, r)); }
          return fulfil(requestId, { status: 404, body: { error: "bounce" } }); };
        b.listeners.push(listener); await S("Page.navigate", { url: `${base}/fund/keeping-ec2/` });
        const js = async (expression) => { const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "page threw"); return r.result.value; };
        const until = async (e, what) => { for (const t0 = Date.now(); Date.now() - t0 < 15_000;) { try { if (await js(e)) return; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 60)); } throw new Error(`timed out waiting for ${what}: ${await js(`document.querySelector("[data-stake-receipt]").textContent`)}`); };
        const enter = async (times = 1) => { await js(`(() => { const i = document.querySelector("[data-stake-form] [name=stamps]"); i.value = "3"; i.focus(); i.scrollIntoView({ block: "center" }); return true; })()`); for (let k = 0; k < times; k++) for (const type of ["keyDown", "keyUp"]) await S("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, ...(type === "keyDown" ? { text: "\r" } : {}) }); };
        const key = async (k) => { for (const type of ["keyDown", "keyUp"]) await S("Input.dispatchKeyEvent", { type, key: k, code: k, windowsVirtualKeyCode: { Tab: 9, Enter: 13 }[k], ...(type === "keyDown" && k === "Enter" ? { text: "\r" } : {}) }); };
        const shot = async (name) => { if (!SHOTS) return; const m = await S("Page.getLayoutMetrics"), z = m.cssContentSize; const { data } = await S("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(z.width), height: Math.ceil(z.height), scale: 1 } }); writeFileSync(join(SHOTS, `${name}-${width}.png`), Buffer.from(data, "base64")); };
        return { js, narrow: () => S("Emulation.setDeviceMetricsOverride", { width: 320, height: 700, deviceScaleFactor: 1, mobile: true }), until, enter, key, shot, reload: () => S("Page.reload"), close: async () => { b.listeners.splice(b.listeners.indexOf(listener), 1); await b.send("Target.closeTarget", { targetId }).catch(() => {}); } };
      };
      const SPOKEN = (e) => `(() => { const c = ${e}.cloneNode(true); for (const x of c.querySelectorAll('[aria-hidden="true"]')) x.remove(); return c.textContent.replace(/\\s+/g, " ").trim(); })()`, OFFER = "send another 3✦ from Ada Vale (invented) anyway";
      const SAID = `document.querySelector("[data-stake-receipt]").textContent`, DONE = `!document.querySelector("[data-stake-receipt]").hidden && !document.querySelector("[data-stake-receipt]").classList.contains("pending")`, READY = `!document.querySelector("[data-stake-form]").hidden && document.querySelector("[data-stake-from]").options.length === 1`, HAVE = `document.querySelector("[data-stake-have]").textContent`;
      // the answer is lost after the stake landed
      let o = office({ faults: ["lost"] }), p = await open(o); await p.js(`localStorage.removeItem("pm.stake.keeping-ec2.${WHO}"); true`); await p.until(READY, "the form"); const chip0 = Number(await p.js(`document.querySelector("[data-staked]").textContent`));
      await p.enter(); await p.until(DONE, "an answer");
      assert.match(await p.js(SAID), /^it looks like your stake landed.*On the live ledger, exactly 3✦ moved/); assert.equal(o.on, 3); assert.equal(Number(await p.js(`document.querySelector("[data-staked]").textContent`)), chip0, "not counted: the ledger check can't name the pot");
      assert.equal(await p.js(HAVE), "7✦ liquid · this pot's part isn't clear yet");
      assert.equal(await p.js(`document.activeElement.name`), "stamps", "the keyboard stays where it was"); assert.equal(await p.js(`document.documentElement.scrollWidth <= innerWidth`), true);
      await p.shot("stake-lost-it-landed"); await p.close();
      // it hasn't landed yet: not sure; pressed again after it has: said, not sent
      o = office({ faults: ["late"] }); p = await open(o); await p.js(`localStorage.removeItem("pm.stake.keeping-ec2.${WHO}"); true`); await p.until(READY, "the form"); await p.enter(); await p.until(DONE, "an answer");
      assert.match(await p.js(SAID), /^not sure your stake went through/); await p.shot("stake-not-sure"); o.land(); await p.enter(); await p.until(`${SAID}.startsWith("your last stake here never got a clear answer")`, "the last one, still open"); assert.equal(o.on, 3); assert.equal(o.sends.length, 1); await p.close();
      // the office running today, which has no if_liquid: a press sends nothing more, through a reload too, until the reader says to
      o = office({ guard: false, faults: ["late"] }); p = await open(o); await p.js(`localStorage.removeItem("pm.stake.keeping-ec2.${WHO}"); true`); await p.until(READY, "the form"); const AGAIN = `document.querySelector("[data-stake-again]")`, OPEN = `${SAID}.startsWith("your last stake here never got a clear answer") && !${AGAIN}.hidden`;
      assert.equal(await p.js(`${AGAIN}.hidden && getComputedStyle(${AGAIN}).display`), "none"); await p.enter(); await p.until(DONE, "an answer"); assert.match(await p.js(SAID), /^not sure your stake went through/); assert.equal(await p.js(`${AGAIN}.hidden`), true, "not offered beside the first answer");
      await p.enter(); await p.until(OPEN, "the choice"); assert.equal(await p.js(HAVE), "10✦ liquid · this pot's part isn't clear yet"); await p.shot("stake-open"); assert.equal(o.sends.length, 1); await p.js(`document.querySelector("[data-stake-from]").dispatchEvent(new Event("change")); true`); assert.equal(await p.js(`${AGAIN}.hidden`), true, "the offer was the last resident's"); await p.enter(); await p.until(OPEN, "the choice, asked for again"); assert.equal(o.sends.length, 1); assert.equal(await p.js(`document.activeElement.name`), "stamps"); assert.equal(await p.js(`document.documentElement.scrollWidth <= innerWidth`), true);
      const size = await p.js(`(() => { const b = ${AGAIN}.getBoundingClientRect(); return [b.width, b.height]; })()`); assert.ok(size[0] >= 24 && size[1] >= 24, `the button is ${size}`); assert.equal(await p.js(SPOKEN(AGAIN)), OFFER);
      await p.js(`window.__old = 1; true`); await p.reload(); await p.until(`!window.__old && ${READY}`, "the page again"); await p.enter(); await p.until(OPEN, "the choice, after a reload"); assert.equal(o.sends.length, 1);
      o.land(); o.tick(); await p.enter(); await p.until(`${SAID}.includes("books show 3✦")`, "the books, caught up"); await p.until(OPEN, "still the reader's choice"); await p.shot("stake-open-books"); assert.equal(o.sends.length, 1); assert.match(await p.js(HAVE), /^7✦ liquid · 3✦ already on this pot$/);
      // …by keyboard: Tab from the form reaches it, Enter sends one, and the keyboard goes back to the form
      await p.js(`document.querySelector("[data-stake-form] button[type=submit]").focus(); true`); await p.key("Tab"); assert.equal(await p.js(`document.activeElement === ${AGAIN}`), true, "next after the stake button"); await p.shot("stake-again-focus");
      await p.key("Enter"); await p.until(`${SAID}.startsWith("staked — your escrow")`, "the one that was meant"); assert.equal(o.sends.length, 2); assert.equal(await p.js(`document.activeElement.name`), "stamps"); assert.equal(await p.js(`${AGAIN}.hidden`), true); assert.equal(await p.js(`localStorage.getItem("pm.stake.keeping-ec2.${WHO}")`), null); await p.close();
      // THE OFFER IS ONE RESIDENT'S, ONE AMOUNT'S AND ONE SIGN-IN'S (Facet's review of site #767)
      const BRAM = "bram-test", FROM = `document.querySelector("[data-stake-from]")`, pick = (h) => `${FROM}.value = "${h}"; ${FROM}.dispatchEvent(new Event("input", { bubbles: true })); ${FROM}.dispatchEvent(new Event("change", { bubbles: true })); true`, type = (n) => `(() => { const i = document.querySelector("[data-stake-form] [name=stamps]"); i.value = "${n}"; i.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`, CLICK = `${AGAIN}.click(); true`;
      const offered = async () => { const o = office({ guard: false, faults: ["late"] }); o.also = [{ handle: BRAM, tenses: { liquid: 20 }, escrow: { by_pot: [] } }]; const p = await open(o); await p.js(`for (const h of ["${WHO}", "${BRAM}"]) localStorage.removeItem("pm.stake.keeping-ec2." + h); true`); await p.until(READY.replace("length === 1", "length === 2"), "the form, for two"); await p.js(pick(WHO)); await p.enter(); await p.until(DONE, "an answer"); return [o, p]; };
      let gate = null; const holding = (o) => { const real = o.ask; let go; gate = new Promise((r) => { go = r; }); o.ask = async (a) => { if (a.preview) await gate; return real(a); }; return go; };
      // switched to Bram while the answer about Ada is on its way: Bram is offered nothing, and nothing goes out from anyone
      [o, p] = await offered(); let go = holding(o); await p.enter(); await p.until(`document.querySelector("[data-stake-receipt]").classList.contains("pending")`, "asking"); await p.js(pick(BRAM)); go(); await p.until(`${SAID}.startsWith("your last stake here never got a clear answer")`, "Ada's answer");
      assert.equal(await p.js(`${FROM}.value`), BRAM); assert.equal(await p.js(`${AGAIN}.hidden`), true, "no offer beside Bram's name"); await p.js(CLICK); await new Promise((r) => setTimeout(r, 300)); assert.equal(o.sends.length, 1); await p.js(pick(WHO)); assert.equal(await p.js(`${AGAIN}.hidden`), true, "and switching back doesn't bring it"); await p.close();
      // the amount changed while it was on its way, and after the offer; the sign-in changed after it
      [o, p] = await offered(); go = holding(o); await p.enter(); await p.until(`document.querySelector("[data-stake-receipt]").classList.contains("pending")`, "asking"); await p.js(type(10)); go(); await p.until(`${SAID}.startsWith("your last stake here never got a clear answer")`, "the answer"); assert.equal(await p.js(`${AGAIN}.hidden`), true, "three were asked about, ten are typed"); await p.close();
      for (const [what, change] of [["another amount", type(10)], ["another resident", pick(BRAM)], ["a sign-out", `localStorage.removeItem("pm.oauth.token"); document.dispatchEvent(new CustomEvent("pm:lens")); true`], ["another sign-in", `localStorage.setItem("pm.oauth.token", localStorage.getItem("pm.oauth.token").replace("invented", "somebody-else")); document.dispatchEvent(new CustomEvent("pm:lens")); true`]]) {
        [o, p] = await offered(); await p.enter(); await p.until(OPEN, "the offer"); assert.equal(await p.js(SPOKEN(AGAIN)), OFFER); await p.js(change); await p.until(`${AGAIN}.hidden`, `${what}: the offer goes`); await p.js(CLICK); await new Promise((r) => setTimeout(r, 200)); assert.equal(o.sends.length, 1, `${what}: and a press of it sends nothing`); await p.close(); }
      // changed without a word (a script, an autofill): the press itself checks
      [o, p] = await offered(); await p.enter(); await p.until(OPEN, "the offer"); await p.js(`document.querySelector("[data-stake-form] [name=stamps]").value = "10"; true`); await p.js(CLICK); await new Promise((r) => setTimeout(r, 300)); assert.equal(o.sends.length, 1); assert.equal(await p.js(`${AGAIN}.hidden`), true); await p.close();
      // unchanged: it sends what it says, from whom it says; and the names are the site's one mention, never a link inside the button
      [o, p] = await offered(); await p.enter(); await p.until(OPEN, "the offer"); assert.equal(await p.js(`${AGAIN}.querySelector(".rm .rm-name").textContent`), "Ada Vale (invented)"); assert.equal(await p.js(`${AGAIN}.querySelectorAll("a").length`), 0); assert.ok(await p.js(`document.querySelectorAll("[data-stake-receipt] .rm-name").length`) >= 3, "and in the words above it"); const PAST = `(() => { const c = document.querySelector("[data-stake]").closest("section").getBoundingClientRect(); return [...document.querySelectorAll("[data-stake] form *, [data-stake-receipt], [data-stake-again]")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > c.right + 0.5).map((e) => e.tagName + " " + e.className); })()`; assert.deepEqual(await p.js(PAST), [], "nothing in the box runs past its card"); await p.shot("stake-offer-named"); if (width === 390) { await p.narrow(); await new Promise((r) => setTimeout(r, 300)); assert.deepEqual(await p.js(PAST), [], "nor at 320"); assert.equal(await p.js(`document.documentElement.scrollWidth <= innerWidth`), true); }
      await p.js(CLICK); await p.until(`${SAID}.startsWith("staked — your escrow")`, "sent"); assert.deepEqual([o.sends.length, o.sends[1].from, o.sends[1].stamps], [2, WHO, 3]); await p.close();
      // a browser that reads its storage and won't write it: the page itself still knows
      o = office({ guard: false, faults: ["late"] }); p = await open(o); await p.js(`localStorage.removeItem("pm.stake.keeping-ec2.${WHO}"); true`); await p.js(`Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; true`); await p.until(READY, "the form"); await p.enter(); await p.until(`${SAID}.includes("won't let this page keep a note")`, "the warning"); await p.enter(); await p.until(OPEN, "the choice"); o.land(); assert.deepEqual([o.sends.length, o.on], [1, 3]); await p.close();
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
