// letter-send.test.mjs: a letter from the site goes once, and the page says only what it knows (the Carbon-Copy Cricket).
//
//   node --test test/letter-send.test.mjs
//
// The pretend office below answers in the real one's ORDER (postmark-office src/server.mjs § POST /letters, town-mail.mjs § sendRow, read at 1c3f479):
// the sign-in, the retry key among the letters still waiting, the fields, then the day's id among waiting AND sailed letters, then the write. A boat takes
// what waits, and the key with it. It runs on its own clock, so boats and town midnights pass between presses.
import test from "node:test";
import assert from "node:assert/strict";
import { KEEP_MS, LETTER_WORDS, answerOf, askOffice, draftKeeper, guarded, idsOf, lookOffice, sendOnce, slugOf, sortingLeft, SORTING_MS, townDay, triedKeeper } from "../src/lib/letter-send.mjs";

const at = (s) => Date.parse(s);
const HOUR = 3_600_000;
const LETTER = Object.freeze({ from: "limen", to: "finn", title: "A lamp", thread: "new", body: "It's still lit." });

function town(start) {
  const o = { now: start, waiting: [], sailed: [], readable: true, index: 5 * 60_000, posts: 0, writes: 0 };
  const late = [];
  const boats = () => { while (late.length && late[0].at <= o.now) { const l = late.shift(), now = o.now; o.now = l.at; write(l.p); o.now = now; }
    for (const l of [...o.waiting]) if (Math.floor(o.now / (12 * HOUR)) > Math.floor(l.at / (12 * HOUR))) { o.waiting.splice(o.waiting.indexOf(l), 1); o.sailed.push(l); l.boat = Math.floor(o.now / (12 * HOUR)) * 12 * HOUR; } };
  const write = (p) => {
    const twice = o.waiting.find((l) => l.nonce && l.nonce === p.nonce);
    if (twice) return { status: 202, body: { letter_id: twice.id, duplicate: true, expected_crossing: "x" } };
    if (!p.title || !p.body) return { status: 422, body: { error: "bounce", defect: "incomplete envelope", hint: "required" } };
    const id = `${p.from}-${townDay(o.now)}-to-${p.to}-${slugOf(p.title)}`;
    if ([...o.waiting, ...o.sailed].some((l) => l.id === id)) return { status: 409, body: { error: "bounce", defect: "a letter with this id already exists today", hint: "change the title, or write tomorrow — one slug per correspondent per day" } };
    o.waiting.push({ id, at: o.now, ...p }); o.writes++;
    return { status: 202, body: { letter_id: id, expected_crossing: "x" } };
  };
  o.pass = (ms) => { o.now += ms; boats(); };
  o.letters = () => [...o.waiting, ...o.sailed];
  o.copies = (l) => o.letters().filter((x) => x.body === l.body && x.title === l.title).length;
  // how one press ends: what the office does, and what the page hears
  o.ask = (end) => async (p) => {
    o.posts++; boats();
    if (end === "401") return { status: 401, body: { error: "bounce", defect: "this key isn't known here", hint: "sign in again" } };
    if (end === "429") return { status: 429, body: { error: "rate", defect: "too many", retry_after_s: 5 } };
    if (end === "never arrived") return { unreachable: true };
    if (end === "a proxy's yes, never arrived") return { status: 202, body: null };
    if (end === "lands late") { late.push({ at: o.now + 2 * 60_000, p }); return { unreachable: true }; }   // the office goes on after the page gives up
    const r = write(p);
    if (end === "lost") return { unreachable: true };
    if (end === "504") return { status: 504, body: null };
    if (end === "500 in words") return { status: 500, body: { error: "bounce", defect: "the office tripped" } };
    if (end === "someone else's 200") return { status: 200, body: { ok: true } };
    return r;
  };
  o.look = async () => (o.readable ? {
    pending: { expected_crossing: "x", standing: o.waiting.map((l) => ({ to: l.to, title: l.title, thread: l.thread, letter_id: l.id, written_at: new Date(l.at).toISOString() })) },
    letters: o.sailed.filter((l) => o.now >= l.boat + o.index),   // out of the outbox at once, in the list only at the next index pass
  } : { pending: null, letters: null });
  return o;
}
function page(o, store = new Map()) {
  const s = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  let n = 0;
  const keeper = triedKeeper({ store: () => s, now: () => o.now });
  return { store, keeper, press: (letter, end) => sendOnce({ letter, ask: o.ask(end), look: o.look, keeper, newKey: () => `k${store.size}-${o.now}-${n++}`, now: () => o.now }) };
}
const ENDS = ["clear", "lands late", "lost", "504", "500 in words", "someone else's 200", "never arrived", "a proxy's yes, never arrived", "401", "429"];
const GAPS = { "at once": 60_000, "a boat later, the same town day": 3 * HOUR, "the town's midnight, no boat": 6 * HOUR, "a boat and a midnight": 15 * HOUR, "a day later": 26 * HOUR, "two minutes after a boat, past the town's midnight": 11 * HOUR + 2 * 60_000 };
const STARTS = { "at once": "2026-12-28T15:00:00Z", "a boat later, the same town day": "2026-12-28T23:00:00Z", "the town's midnight, no boat": "2026-12-29T01:00:00Z", "a boat and a midnight": "2026-12-28T22:00:00Z", "a day later": "2026-12-28T22:00:00Z", "two minutes after a boat, past the town's midnight": "2026-12-29T01:00:00Z" };
const settled = (r) => r.kind === "sent" || r.kind === "landed";

/** Whatever a press says has to be so. */
function truthful(o, letter, r, where, posts) {
  if (r.kind === "held") assert.equal(o.posts, posts, `${where}: says nothing was sent just now, and something was`);
  else if (posts !== undefined && r.kind !== "landed") assert.equal(o.posts, posts + 1, where);
  if (settled(r)) assert.equal(o.copies(letter), 1, `${where}: said ${r.kind}, and the town has ${o.copies(letter)}`);
  assert.doesNotMatch(`${r.title} ${r.body}`, /nothing was sent\./i, `${where}: says nothing was sent about a press that went out`);
}

test("every ending after every ending, over every boat and midnight, seen or not: never two of a letter, and pressing on always gets it there", async () => {
  let runs = 0;
  for (const a of ENDS) for (const b of ENDS) for (const gap of Object.keys(GAPS)) for (const readable of [true, false]) for (const reload of [true, false]) {
    const where = `${a} → ${gap} → ${b}${readable ? "" : " (mail unreadable)"}${reload ? " (reloaded)" : ""}`;
    const o = town(at(STARTS[gap])); o.readable = readable;
    let p = page(o);
    const one = await p.press(LETTER, a);
    truthful(o, LETTER, one, where + " [1]");
    if (settled(one)) { runs++; continue; }   // the page shows a receipt: there is no second press of the same letter
    o.pass(GAPS[gap]);
    if (reload) p = page(o, p.store);
    const posts = o.posts, two = await p.press(LETTER, b);
    truthful(o, LETTER, two, where + " [2]", posts);
    // then follow what the page says, with an office that answers
    o.readable = true;
    let r = two; o.pass(5 * 60_000);   // (whatever was still on its way has landed)
    for (let i = 0; i < 6 && !settled(r); i++) { o.pass(10 * 60_000); r = await p.press(LETTER, "clear"); }
    assert.ok(settled(r), `${where}: pressing on never got there (${r.title} / ${r.body})`);
    assert.equal(o.copies(LETTER), 1, `${where}: the town has ${o.copies(LETTER)}`);
    assert.equal(p.keeper.get(LETTER).length, 0, `${where}: something is still remembered after it settled`);
    runs++;
  }
  assert.equal(runs, 10 * 10 * 6 * 2 * 2);
});

test("a lost answer is looked up: the letter in the outbox is said to be there, by its id, and no second one is sent", async () => {
  const o = town(at("2026-12-28T15:00:00Z")), p = page(o);
  const r = await p.press(LETTER, "lost");
  assert.deepEqual([r.kind, r.id, r.sailed], ["landed", "limen-2026-12-28-to-finn-a-lamp", false]);
  assert.equal(o.posts, 1);
});

test("a lost answer nobody can look up is not sure, keeps the key, and the same press again gets the first receipt", async () => {
  const o = town(at("2026-12-28T15:00:00Z")), p = page(o); o.readable = false;
  const r = await p.press(LETTER, "lost");
  assert.deepEqual([r.kind, r.title, r.body], ["unsure", LETTER_WORDS.unsure, LETTER_WORDS.unread]);
  assert.equal((await p.press(LETTER, "clear")).kind, "sent");
  assert.deepEqual([o.writes, o.posts], [1, 2]);
});

test("the way one friend got two: the title changed after a lost answer finds the first letter, and says so before anything else goes", async () => {
  for (const readable of [true, false]) {
    const o = town(at("2026-12-28T15:00:00Z")), p = page(o); o.readable = false;
    await p.press(LETTER, "lost");
    o.readable = readable; o.pass(10 * 60_000);
    const changed = { ...LETTER, title: "A lamp, again" };
    const r = await p.press(changed, "clear");
    assert.equal(r.kind, "held"); assert.match(r.body, readable ? /^Your earlier letter to finn, “A lamp”, went through after all/ : /^Your earlier letter to finn, “A lamp”, got no clear answer, and your outbox can't be read/);
    assert.equal(o.writes, 1, "nothing went");
    assert.equal((await p.press(changed, "clear")).kind, "sent", "and the reader who still wants it can");
    assert.equal(o.writes, 2);
  }
});

test("an earlier letter that never arrived doesn't hold a changed one for good, and another friend's isn't held at all", async () => {
  const o = town(at("2026-12-28T15:00:00Z")), p = page(o);
  await p.press(LETTER, "never arrived");
  assert.equal((await p.press({ ...LETTER, to: "crow" }, "clear")).kind, "sent");
  o.pass(60_000);
  assert.match((await p.press({ ...LETTER, body: "Changed." }, "clear")).body, /could still go through/);
  o.pass(10 * 60_000);
  assert.equal((await p.press({ ...LETTER, body: "Changed." }, "clear")).kind, "sent");
});

test("an older letter of the same title is never mistaken for this one: its words are other words, and it was written before", async () => {
  const o = town(at("2026-12-28T15:00:00Z")), p = page(o);
  assert.equal((await p.press({ ...LETTER, body: "The first one." }, "clear")).kind, "sent");
  o.pass(HOUR);
  const lost = await p.press(LETTER, "lost");   // the office refused it, and the refusal was lost
  assert.equal(lost.kind, "unsure");
  o.pass(10 * HOUR);                            // the first one sails
  const r = await p.press(LETTER, "clear");
  assert.equal(r.kind, "refused"); assert.match(r.title, /already exists today/);
  assert.equal(o.copies(LETTER), 0);
});

test("the office's own 'already exists' after a lost answer: the letter is found if it can be, and nobody is told to change the title if it can't", async () => {
  for (const second of [true, false]) {
    const o = town(at("2026-12-28T23:00:00Z")), p = page(o); o.readable = false;
    await p.press(LETTER, "lost");
    o.pass(2 * HOUR);   // a boat takes it, and its key; the town's day hasn't turned
    const look = o.look; let looks = 0;
    o.look = async () => { o.readable = second && ++looks > 1; return look(); };
    const r = await p.press(LETTER, "clear");
    if (second) assert.deepEqual([r.kind, r.sailed], ["landed", true]);
    else { assert.equal(r.kind, "refused"); assert.match(r.body, /most likely this letter\. Check your outbox before you change the title/); }
    assert.equal(o.copies(LETTER), 1);
  }
});

test("just after a boat, a letter in neither place is not called lost: however often it's pressed nothing goes, and then it's found", async () => {
  const o = town(at("2026-12-29T01:00:00Z")), p = page(o); o.readable = false;
  await p.press(LETTER, "lost");
  o.readable = true; o.index = 20 * 60_000;            // (an index pass missed, too)
  o.pass(11 * HOUR + 60_000);                          // a minute past the noon boat, and the town's midnight long gone
  for (const left of [29, 25]) {
    const r = await p.press(LETTER, "clear");
    assert.equal(r.kind, "held"); assert.match(r.body, new RegExp(`only just crossing.*about ${left} minutes`)); assert.doesNotMatch(r.body, /never arrived/);
    o.pass(4 * 60_000);
  }
  assert.equal(o.posts, 1, "nothing went");
  o.pass(15 * 60_000);
  assert.deepEqual([(await p.press(LETTER, "clear")).kind, o.copies(LETTER)], ["landed", 1]);
});

test("the wait after a boat has an end, for a letter that never arrived, and a changed letter is told once", async () => {
  const o = town(at("2026-12-29T01:00:00Z")), p = page(o);
  await p.press(LETTER, "never arrived");
  o.pass(11 * HOUR + 60_000);
  const other = { ...LETTER, title: "Another lamp" };
  assert.match((await p.press(other, "clear")).body, /could still go through/);
  assert.equal((await p.press(other, "clear")).kind, "sent");
  const o2 = town(at("2026-12-29T01:00:00Z")), p2 = page(o2);
  await p2.press(LETTER, "never arrived");
  o2.pass(11 * HOUR + 60_000);
  assert.match((await p2.press(LETTER, "clear")).body, /only just crossing/);
  o2.pass(SORTING_MS);
  assert.match((await p2.press(LETTER, "clear")).body, /most likely never arrived/);
  assert.equal((await p2.press(LETTER, "clear")).kind, "sent");
});

test("just after a boat, a letter of that title in other words is an answer, not a wait", async () => {
  const o = town(at("2026-12-29T01:00:00Z")), p = page(o); o.index = 0;
  await p.press({ ...LETTER, body: "The first one." }, "clear");
  o.pass(HOUR); assert.equal((await p.press(LETTER, "lost")).kind, "unsure");   // refused, and the refusal was lost
  o.pass(10 * HOUR + 60_000);
  assert.match((await p.press(LETTER, "clear")).body, /not word for word this one/);
});

test("which boats a try could be on: the next one, and the one after when it may have landed late", () => {
  const t = (s) => ({ sent: at(s) });
  assert.equal(sortingLeft(t("2026-12-29T01:00:00Z"), at("2026-12-29T11:54:00Z")), 0);
  assert.equal(sortingLeft(t("2026-12-29T01:00:00Z"), at("2026-12-29T11:57:00Z")), 33, "about to go");
  assert.equal(sortingLeft(t("2026-12-29T01:00:00Z"), at("2026-12-29T12:30:00Z")), 0);
  assert.equal(sortingLeft(t("2026-12-29T01:00:00Z"), at("2026-12-30T00:02:00Z")), 0, "a later boat isn't its boat");
  assert.equal(sortingLeft(t("2026-12-28T23:58:00Z"), at("2026-12-29T12:01:00Z")), 29, "it may have landed after the midnight boat");
});

test("a letter the list still has in its writer's outbox is said to be there, never to have sailed", async () => {
  const o = town(at("2026-12-29T01:00:00Z")), p = page(o); o.readable = false;
  await p.press(LETTER, "lost");
  o.readable = true; o.index = 0; o.pass(14 * HOUR);
  for (const l of o.sailed) l.box = "outbox";          // committed, and not carried: or sent back by the ferry, waiting for a fix
  const r = await p.press(LETTER, "clear");
  assert.deepEqual([r.kind, r.sailed, r.id], ["landed", false, "limen-2026-12-28-to-finn-a-lamp"]);
  // the office's 409 on a first press, for these very words from another browser: found word for word, so nobody is told to change the title
  const o2 = town(at("2026-12-28T23:00:00Z"));
  await page(o2).press(LETTER, "clear");
  o2.pass(2 * HOUR); for (const l of o2.sailed) l.box = "outbox";
  const s = await page(o2).press(LETTER, "clear");
  assert.deepEqual([s.kind, s.sailed, o2.copies(LETTER)], ["landed", false, 1]);
});

test("a no is the office's own words, and settles only its own press", async () => {
  const o = town(at("2026-12-28T15:00:00Z")), p = page(o); o.readable = false;
  assert.deepEqual(await p.press({ ...LETTER, body: "" }, "clear"), { kind: "refused", title: "incomplete envelope", body: "required", status: 422 });
  assert.equal(p.keeper.get(LETTER).length, 0);
  await p.press(LETTER, "lost");
  assert.equal((await p.press(LETTER, "401")).kind, "refused");
  assert.equal(p.keeper.get(LETTER).length, 1, "the lost one is still unsettled");
  assert.equal((await p.press(LETTER, "clear")).kind, "sent"); assert.equal(o.writes, 1);
});

test("what an answer says", () => {
  assert.equal(answerOf({ status: 202, body: { letter_id: "x" } }).say, "yes");
  for (const r of [null, { unreachable: true }, { status: 202, body: null }, { status: 202, body: {} }, { status: 202, body: [] }, { status: 200, body: { ok: true } }, { status: 502, body: { defect: "x" } }, { status: 404, body: null }, { status: 403, body: { error: "bounce" } }])
    assert.equal(answerOf(r).say, "unsure", JSON.stringify(r));
  assert.deepEqual(answerOf({ status: 422, body: { error: "bounce", defect: "d", hint: "h" } }), { say: "no", status: 422, defect: "d", hint: "h" });
});

test("when the office is sure to know a letter again: no boat since, or still the same town day", () => {
  const t = (s) => ({ sent: at(s) });
  assert.equal(guarded(t("2026-12-28T15:00:00Z"), at("2026-12-28T20:00:00Z")), true);
  assert.equal(guarded(t("2026-12-28T23:00:00Z"), at("2026-12-29T02:00:00Z")), true, "a boat, the same town day");
  assert.equal(guarded(t("2026-12-29T01:00:00Z"), at("2026-12-29T07:00:00Z")), true, "a midnight, no boat");
  assert.equal(guarded(t("2026-12-28T23:00:00Z"), at("2026-12-29T06:00:00Z")), false, "both");
  assert.equal(guarded(t("2026-07-01T23:00:00Z"), at("2026-07-02T03:00:00Z")), true, "summer time: 11 PM in the town");
  assert.equal(guarded(t("2026-07-01T23:00:00Z"), at("2026-07-02T04:30:00Z")), false, "summer time: past midnight");
  assert.equal(guarded(t("2026-12-29T01:00:00Z"), at("2026-12-29T11:57:00Z")), false, "a midnight, and a boat about to go");
  assert.equal(idsOf({ ...LETTER, sent: at("2026-12-29T04:58:00Z") }, at("2026-12-29T05:30:00Z")).length, 2, "sent at the turn, it could have either day's id");
});

test("the wire: the site's header, a key, both looks, and a limit on an answer or a body that never comes", async () => {
  const seen = [];
  const f = async (url, init) => { seen.push([url, init]); return { ok: true, status: 202, json: async () => (url.includes("read=mail") ? { standing: [] } : url.includes("ids=") ? { letters: [] } : { letter_id: "x" }) }; };
  await askOffice({ base: "/api", token: "tok", fetchImpl: f })({ ...LETTER, nonce: "k" });
  assert.equal(seen[0][0], "/api/letters"); assert.equal(seen[0][1].headers["x-postmark-channel"], "web"); assert.equal(JSON.parse(seen[0][1].body).nonce, "k");
  const t = { ...LETTER, sent: at("2026-12-28T15:00:00Z") };
  assert.deepEqual(await lookOffice({ base: "/api", token: "tok", fetchImpl: f, now: () => t.sent })([t]), { pending: { standing: [] }, letters: [] });
  assert.equal(seen[1][0], "/api/household?read=mail&view=pending&handle=limen"); assert.equal(seen[1][1].headers.authorization, "Bearer tok");
  assert.equal(seen[2][0], "/api/letters?full=1&ids=limen-2026-12-28-to-finn-a-lamp"); assert.equal(seen[2][1].headers.authorization, undefined, "read as anyone, so nobody's mail is opened");
  const never = () => new Promise(() => {});
  for (const g of [never, async () => ({ ok: true, status: 202, json: never })]) {
    assert.deepEqual(await askOffice({ base: "", token: "t", fetchImpl: g, limitMs: 20 })(LETTER), { unreachable: true });
    assert.deepEqual(await lookOffice({ base: "", token: "t", fetchImpl: g, limitMs: 20 })([t]), { pending: null, letters: null });
  }
});

test("a note about a letter is kept three days and then taken out, whoever it was to, when a letter page opens", () => {
  const m = new Map(), s = { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  let now = at("2026-12-28T15:00:00Z");
  const k = triedKeeper({ store: () => s, now: () => now }), note = (to, key) => ({ key, sum: "s", words: "w", title: "A lamp", thread: "new", from: "limen", to, sent: now });
  k.set({ from: "limen", to: "finn" }, note("finn", "1")); k.set({ from: "limen", to: "crow" }, note("crow", "2")); m.set("pm.letter.tried.limen.wren", "{broken"); m.set("pm.other", "kept");
  now += KEEP_MS - HOUR; k.sweep(); assert.equal(m.size, 3, "only the broken one goes");
  k.set({ from: "limen", to: "crow" }, note("crow", "3"));
  now += 2 * HOUR; k.sweep();
  assert.deepEqual([...m.keys()], ["pm.letter.tried.limen.crow", "pm.other"]); assert.equal(JSON.parse(m.get("pm.letter.tried.limen.crow")).length, 1);
  triedKeeper({ store: () => { throw new Error("private"); } }).sweep();
});

test("what the browser keeps: no words of the letter, nothing past its time, nobody else's draft, and a browser that keeps nothing still sends", async () => {
  const o = town(at("2026-12-28T15:00:00Z")), p = page(o); o.readable = false;
  await p.press(LETTER, "lost");
  assert.ok(![...p.store.values()].join().includes("still lit"));
  o.pass(KEEP_MS + 1); assert.equal(p.keeper.get(LETTER).length, 0);
  const no = () => { throw new Error("private"); }, k = triedKeeper({ store: no, now: () => o.now });
  assert.equal((await sendOnce({ letter: { ...LETTER, title: "Other" }, ask: o.ask("clear"), look: o.look, keeper: k, newKey: () => "z", now: () => o.now })).kind, "sent");
  const m = new Map(), store = () => ({ getItem: (x) => m.get(x) ?? null, setItem: (x, v) => m.set(x, v), removeItem: (x) => m.delete(x) });
  const d = draftKeeper({ store, at: "/mail/compose/" });
  d.save("house-a", { body: "an hour of writing" });
  assert.equal(d.load("house-a").body, "an hour of writing"); assert.equal(d.load("house-b"), null);
  assert.equal(draftKeeper({ store, at: "/mail/compose/?to=crow" }).load("house-a"), null);
  d.save("house-a", { title: "", body: "  " }); assert.equal(m.size, 0, "an emptied letter is forgotten");
  draftKeeper({ store: no, at: "x" }).save("a", { body: "b" });
});
