// join-add.test.mjs — THE KEY-SWALLOWING SWALLOWTAIL: a join whose answer is lost is never called unsent, and a slow one is never called in.
//
//   node --test test/join-add.test.mjs
//
// The office below answers in the real one's ORDER (office src/mcp.mjs, src/residency.mjs at 1c3f479): the sign-in and the rate limit first, then
// the retry key, then the handle ("taken"), then the bind, whose answer goes "pending" when it is slow. The key is the office process's own, so a
// restart forgets it; /me can trail the record. Every ending is run after every other, three deep, and followed the way the page tells a reader to.

import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { addResident, addWords, leftParts, leftWords, openAdds, readAdd } from "../src/lib/join-add.mjs";
import { answerProves, askOffice, bounded, keepPlace, officeWords, saveWords } from "../src/lib/lost-answer.mjs";
import { boardSays, boardRefusal, spareBerthSlug, BERTH_SLUG, REFUSED_PREFIXES } from "../src/lib/join-berth.mjs";

const wrap = (payload, isError = false) => ({ ok: !isError, status: 200, envelope: { jsonrpc: "2.0", id: 1, result: { ...(isError ? { isError: true } : {}), content: [{ type: "text", text: JSON.stringify(payload) }] } } });
const page = (status) => ({ ok: status < 400, status, envelope: null, raw: "<html>not the office</html>" });
const done = (result) => wrap({ did: "add-resident", dispatched_to: "request_residency", card: { act: "add-resident" }, result });
const bounce = (code, defect, hint = "") => wrap({ error: "bounce", code, defect, hint }, true);

const ENDINGS = ["ok", "never sent", "answer lost", "504 after", "504 before", "a page for an answer", "slow", "signed out", "busy", "record down"];

function town({ meLag = 0, meDown = false } = {}) {
  const t = { roll: ["keeper"], keys: new Map(), asks: 0, meAsks: 0, landedAt: new Map() };
  t.restart = () => t.keys.clear();
  t.kept = null;   // the words the add that landed carried
  t.ask = (handle, ending, words = null) => async ({ nonce }) => {
    t.asks += 1;
    if (ending === "never sent") throw new Error("Failed to fetch");
    if (ending === "504 before") return page(504);
    if (ending === "signed out") return { ok: false, status: 401, envelope: { error: "bounce", code: 401, defect: "no key at the door" } };
    if (ending === "busy") return bounce(429, "too many calls");
    if (ending === "record down") return bounce(503, "the office cannot reach the town's record right now", "nothing was written");
    let answer;
    if (t.keys.has(nonce)) answer = done({ admitted: t.keys.get(nonce), duplicate: true });
    else if (t.roll.includes(handle)) answer = bounce(409, `the handle "${handle}" is taken`, "someone already lives there; pick a free handle");
    else { t.roll.push(handle); t.kept = words; t.landedAt.set(handle, t.meAsks); t.keys.set(nonce, handle); answer = ending === "slow" ? done({ binding: "pending", handle }) : done({ admitted: handle }); }
    if (ending === "answer lost") throw new Error("Failed to fetch");
    if (ending === "504 after") return page(504);
    if (ending === "a page for an answer") return page(200);
    return answer;
  };
  t.me = async () => { t.meAsks += 1; return meDown ? null : t.roll.filter((h) => !t.landedAt.has(h) || t.meAsks - t.landedAt.get(h) > meLag); };
  return t;
}

test("every ending after every other, three deep, with the office's memory kept or lost and /me true, trailing or down: never two, never a false in, never a false no", async () => {
  let runs = 0;
  for (const a of ENDINGS) for (const b of ENDINGS) for (const c of ENDINGS) for (const restart of [false, true]) for (const me of [{}, { meLag: 2 }, { meDown: true }]) {
    runs += 1;
    const why = [a, b, c, restart ? "the office restarts between" : "", JSON.stringify(me)].join(" → ");
    const t = town(me), open = openAdds();
    const queue = [a, b, c];
    let clock = 0, last = null;
    // the reader does what the page says: the same handle, again, until it says something settled
    for (let press = 0; press < 6; press += 1) {
      last = await addResident({ handle: "wren", open, me: t.me, now: () => clock, wait: async (ms) => { clock += ms; if (restart) t.restart(); },
        ask: (own) => t.ask("wren", queue.shift() ?? "ok")(own) });
      const there = t.roll.includes("wren");
      if (last.say === "in") assert.ok(there, `${why}: called in when nobody is`);
      if (last.say === "no") assert.ok(!there, `${why}: called refused when they're in`);
      if (last.say === "unsure" || last.say === "pending") {
        const words = addWords(last, "wren").join(" ");
        assert.doesNotMatch(words, /Nothing was sent|pick a free handle/i, why);
        if (press < 5) continue;
      }
      break;
    }
    assert.equal(t.roll.filter((h) => h !== "keeper").length <= 1, true, `${why}: ${t.roll}`);
    // with /me readable, a reader who keeps going is always told the truth in the end
    if (last.say !== "no" && !me.meDown) assert.ok(["in", "mine"].includes(last.say), `${why}: still ${last.say}`);
  }
  assert.equal(runs, 6000);
});

test("an add still running is never an admission: the page waits, asks again with the same key, and gets the office's own answer", async () => {
  const keys = [];
  let n = 0, clock = 0;
  const out = await addResident({ handle: "wren", open: openAdds(), me: async () => ["keeper"], now: () => clock, wait: async (ms) => { clock += ms; },
    ask: async ({ nonce }) => { keys.push(nonce); n += 1; return n < 4 ? done({ binding: "pending", handle: "wren" }) : done({ admitted: "wren" }); } });
  assert.equal(out.say, "in"); assert.equal(keys.length, 4); assert.equal(new Set(keys).size, 1, "each ask carried its own key");
  // and one that never finishes stops being waited for, and says so
  const open = openAdds();
  const slow = await addResident({ handle: "wren", open, me: async () => ["keeper"], now: () => clock, wait: async (ms) => { clock += ms; }, ask: async () => done({ binding: "pending", handle: "wren" }) });
  assert.equal(slow.say, "pending"); assert.match(addWords(slow, "wren").join(" "), /aren't in yet/); assert.ok(open.has("wren"), "forgotten while it was still running");
  // a late refusal of that same add is a real no
  const late = await addResident({ handle: "wren", open, me: async () => ["keeper"], ask: async () => bounce(409, "the house changed while you were asking", "ask again") });
  assert.equal(late.say, "no"); assert.equal(open.size, 0);
});

test("a join a person decides, or a berth boarded, is a request, not an admission", () => {
  assert.equal(readAdd(done({ requested: "wren", pr_url: "https://github.com/x/y/pull/1" })).say, "waiting");
  assert.equal(readAdd(done({ boarded: "wren", pr_url: "https://github.com/x/y/pull/1" })).say, "waiting");
  for (const bad of [null, page(200), page(504), wrap({}), wrap([]), wrap(null), wrap({ did: "add-resident", result: {} }), wrap({ did: "add-resident", result: null }), wrap({ error: "x" }, true), wrap({ error: "x" })]) assert.equal(readAdd(bad).say, "unsure", JSON.stringify(bad));
});

test("a handle that was this house's already is said to be theirs, before anything is sent; a stranger's handle is the office's refusal", async () => {
  const t = town();
  assert.equal((await addResident({ handle: "keeper", open: openAdds(), me: t.me, ask: t.ask("keeper", "ok") })).say, "mine"); assert.equal(t.asks, 0);
  // /me down, so it is only found at the office: still never "in"
  const out = await addResident({ handle: "keeper", open: openAdds(), me: async () => null, ask: t.ask("keeper", "ok") });
  assert.equal(out.say, "no"); assert.match(out.defect, /is taken/);
});

test("another handle while the first is in doubt is held once, and says why; a first that turns out to be in is said to be in", async () => {
  for (const lost of ["answer lost", "never sent"]) {
    const t = town(), open = openAdds(), wait = async () => {};
    const first = await addResident({ handle: "wren", open, me: t.me, wait, ask: async (own) => { const r = t.ask("wren", lost); return r(own); } });
    if (first.say === "in") { assert.equal(lost, "answer lost"); continue; }
    const asks = t.asks;
    const second = await addResident({ handle: "lark", open, me: t.me, wait, ask: t.ask("lark", "ok") });
    assert.equal(second.say, "earlier"); assert.equal(t.asks, asks, "a second resident went out unasked");
    assert.match(addWords(second, "lark").join(" "), /wren/);
    assert.equal((await addResident({ handle: "lark", open, me: t.me, wait, ask: t.ask("lark", "ok") })).say, "in", "held more than once");
  }
  const t = town(), open = openAdds(); open.set("wren", { nonce: "k", before: ["keeper"], told: false }); t.roll.push("wren");
  const out = await addResident({ handle: "lark", open, me: t.me, ask: t.ask("lark", "ok") });
  assert.deepEqual([out.say, out.other, out.in], ["earlier", "wren", true]); assert.match(addWords(out, "lark")[0], /wren is in after all/);
});

test("no send waits forever, for its answer or its body", async () => {
  let aborted = false;
  assert.equal(await bounded((signal) => new Promise(() => signal.addEventListener("abort", () => { aborted = true; })), 20, "late"), "late");
  assert.equal(aborted, true);
  assert.equal(await bounded(async () => "in time", 1000, "late"), "in time");
  const out = await addResident({ handle: "wren", open: openAdds(), me: async () => ["keeper"], wait: async () => {}, limitMs: 10, ask: () => new Promise(() => {}) });
  assert.equal(out.say, "unsure");
});

test("what an answer proves: the office's yes, the office's no, and everything else neither", () => {
  assert.equal(answerProves({ status: 201, data: { ok: true } }), "yes");
  assert.equal(answerProves({ status: 409, data: { defect: "held" } }), "no");
  // (Facet on site #766 and town #6018: a refusal inside a 200, and a gateway's JSON 4xx, are neither)
  for (const [status, data] of [[200, { error: "x" }], [200, { defect: "x" }], [403, { error: "forbidden", message: "gateway" }], [0, null], [200, null], [200, {}], [200, []], [403, null], [404, null], [500, { defect: "tripped" }], [502, null], [504, null]]) assert.equal(answerProves({ status, data }), "unsure", `${status} ${JSON.stringify(data)}`);
  assert.equal(answerProves(), "unsure");
  assert.equal(officeWords({ defect: "a", hint: "b" }), "a — b"); assert.equal(officeWords(null), null);
});

test("the board: a lost answer is never \"nothing was sent\"; a held berth is told from a held handle; a spare name always fits the berth's rule", () => {
  for (const receiver of [true, false]) for (const [st, d] of [[0, null], [200, null], [200, {}], [500, { defect: "the office tripped" }], [502, null], [504, null], [403, null]]) {
    const w = boardRefusal(st, d, { receiver });
    assert.doesNotMatch(w, /Nothing was sent/i, `${st}`); assert.match(w, /can't tell whether it took a berth/, `${st}`);
    assert.match(w, receiver ? /keeps the handle you chose/ : /frees itself after seven days/);
  }
  assert.equal(boardSays(201, { berth: "wren", key: "k" }, "wren").say, "yes");
  assert.equal(boardSays(201, { berth: "lark", key: "k" }, "wren").say, "unsure", "another berth's key");
  assert.equal(boardSays(409, { defect: '"wren" is already held — it is a live berth' }, "wren").say, "held");
  assert.equal(boardSays(409, { defect: `"wren" is already held — it is a resident's address` }, "wren").say, "no");
  assert.equal(boardSays(429, { defect: "the gangplank is busy" }, "wren").say, "no");
  for (const h of ["wr", "wren", "a-handle-of-exactly-31-characte", "a-very-long-handle-that-goes-to-forty-ch", "ab-cd-ef-gh-ij-kl-mn-op-qr-st-uv-wx-yz"]) for (const x of [0, 0.5, 0.999999]) {
    const s = spareBerthSlug(h, () => x);
    assert.match(s, BERTH_SLUG, s); assert.notEqual(s, h); assert.doesNotMatch(s, /--/); assert.ok(!REFUSED_PREFIXES.some((p) => s.startsWith(p)));
  }
});

test("a \"taken\" handle is read by whose it is: the one this page just sent is in; one that may have been theirs before is not called new", async () => {
  // sent, the answer lost, the office's memory gone: "taken", and /me names it, and it wasn't there before
  const t = town(), open = openAdds();
  open.set("wren", { nonce: "gone", before: ["keeper"], told: false }); t.roll.push("wren");
  const out = await addResident({ handle: "wren", open, me: t.me, ask: t.ask("wren", "ok") });
  assert.equal(out.say, "in"); assert.equal(open.size, 0);
  // /me couldn't be read before the send, so whether it was theirs already isn't known: never "in", and nothing is written over their page
  let n = 0;
  const maybe = await addResident({ handle: "keeper", open: openAdds(), me: async () => (n++ ? ["keeper"] : null), wait: async () => {}, ask: town().ask("keeper", "ok") });
  assert.equal(maybe.say, "mine");
});

test("a save on the resident page: the office's no in its own words; no clear answer is neither saved nor refused, and says the same save again is safe", async () => {
  assert.equal(saveWords({ status: 403, data: { defect: "not yours" } }), "not yours");
  // a 4xx in somebody else's JSON is a gateway's, not the office's: neither saved nor refused
  assert.match(saveWords({ status: 400, data: { error: "bad" } }), /can't tell whether that saved/);
  // the edge's own 413 is a page, not the office's words, and still a no: "save again" would never work
  assert.equal(answerProves({ status: 413, data: null }), "no"); assert.match(saveWords({ status: 413, data: null }), /^that was too big to send/);
  for (const r of [{ status: 0, data: null }, { status: 200, data: null }, { status: 200, data: {} }, { status: 504, data: null }, { status: 503, data: { defect: "the record tripped" } }]) {
    const w = saveWords(r); assert.match(w, /can't tell whether that saved\. Save again/); assert.doesNotMatch(w, /Nothing was|said no/);
  }
  assert.match(saveWords({ status: 503, data: { defect: "the record tripped" } }), /^the office tripped: the record tripped\./);
  assert.deepEqual(await askOffice({ url: "u" }, { fetchFn: async () => { throw new Error("cut"); } }), { status: 0, data: null });
  assert.deepEqual(await askOffice({ url: "u" }, { ms: 10, fetchFn: async () => ({ status: 200, json: () => new Promise(() => {}) }) }), { status: 0, data: null }, "a stalled body held the page");
  assert.deepEqual(await askOffice({ url: "u" }, { fetchFn: async () => ({ status: 504, json: async () => { throw new Error("html"); } }) }), { status: 504, data: null });
});

test("no page the site writes from says a lost send didn't happen (text pin), but for the ones another open fix already carries", async () => {
  const { readdirSync, readFileSync, statSync } = await import("node:fs");
  // the fund page (site #767), the RSVP (#766) and the conversations page (#712) have their own fixes
  const CARRIED = /fund\/\[pot\]\.astro|lib\/rsvp\.mjs|conversations\/index\.astro/;
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = `${d}/${n}`; return statSync(p).isDirectory() ? walk(p) : [p]; });
  // fileURLToPath: a URL's own pathname is /C:/… on Windows, and nothing opens it (Truey on site #774)
  const root = fileURLToPath(new URL("..", import.meta.url));
  const bad = [...walk(`${root}src`), ...walk(`${root}town`)].filter((f) => /\.(mjs|astro)$/.test(f) && !CARRIED.test(f)).flatMap((f) => readFileSync(f, "utf8").split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l) && /(couldn't|could not|can't|didn't)[^"`]*(reach|answer)[^`]*nothing was (sent|saved|changed|recorded|minted|staked|said)/i.test(l) && !/reload/i.test(l)
      // true where they stand: a ballot PREVIEW writes nothing, and the move-in page's boot has only read
      && !/Preview again shortly/.test(l) && !/return doorShut\(/.test(l)).map((l) => `${f.slice(root.length)}: ${l.trim().slice(0, 120)}`));
  assert.deepEqual(bad, []);
});

test("the keyboard goes back to the button that was pressed, and only when nobody has moved it since", () => {
  const body = {}, button = { isConnected: true, disabled: false, n: 0, focus() { this.n += 1; } }, doc = { body, activeElement: button };
  let back = keepPlace(doc); doc.activeElement = body; back(); assert.equal(button.n, 1);
  back = keepPlace({ body, activeElement: body }); back(); assert.equal(button.n, 1, "nobody had it");
  doc.activeElement = button; back = keepPlace(doc); doc.activeElement = { other: true }; back(); assert.equal(button.n, 1, "taken from a reader who had moved on");
  doc.activeElement = button; back = keepPlace(doc); doc.activeElement = body; button.isConnected = false; back(); assert.equal(button.n, 1, "given to a button that is gone");
});

test("the reader signs out while an add is being asked about: nothing more is sent as them, no answer is painted, and the same handle later gets the first one's receipt", async () => {
  for (const when of ["during the ask", "between asks"]) {
    const t = town(), open = openAdds(); let here = true;
    const ask = t.ask("wren", "answer lost");
    const out = await addResident({ handle: "wren", open, me: t.me, still: () => here, wait: async () => { if (when === "between asks") here = false; }, ask: async (own) => { if (when === "during the ask") here = false; return ask(own); } });
    assert.equal(out.say, "left", when); assert.equal(t.asks, 1, `${when}: asked again as someone who had left`); assert.ok(open.has("wren"));
    here = true;
    assert.equal((await addResident({ handle: "wren", open, me: t.me, ask: t.ask("wren", "ok") })).say, "in"); assert.deepEqual(t.roll, ["keeper", "wren"]);
  }
});

test("a clear yes that lands just after the reader signs out is not painted, and isn't lost: the same handle gets its receipt", async () => {
  const t = town(), open = openAdds(); let here = true; const ask = t.ask("wren", "ok");
  const out = await addResident({ handle: "wren", open, me: t.me, still: () => here, ask: async (own) => { const r = await ask(own); here = false; return r; } });
  assert.deepEqual([out.say, out.entry], ["left", null]); assert.deepEqual(t.roll, ["keeper", "wren"]);
  assert.equal((await addResident({ handle: "wren", open, me: t.me, ask: t.ask("wren", "ok") })).say, "in");
});

test("after a reload the page has forgotten what it sent: \"taken\" never tells a reader to pick another handle without saying it may be theirs, and doing as it says settles it", async () => {
  const t = town({ meLag: 1 }), send = () => addResident({ handle: "wren", open: openAdds(), me: t.me, wait: async () => {}, ask: t.ask("wren", "ok") });
  t.roll.push("wren"); t.landedAt.set("wren", t.meAsks + 1); // in, and /me hasn't caught up
  const out = await send(); assert.equal(out.say, "no");
  assert.match(addWords(out, "wren")[1], /If you've just sent wren yourself, they may be in already: wait a minute and send again/);
  const again = await send(); assert.equal(again.say, "mine"); assert.match(addWords(again, "wren").join(" "), /that's them: they're in/); assert.deepEqual(t.roll, ["keeper", "wren"]);
});

// THE FIRST WORDS (Truey on site #774): an answer is lost, the reader improves the card and sends the same handle again. The retry key gives back the
// first ask's receipt, so the first words are the ones kept. What the page says is checked against what the pretend office really holds.
test("the card changed between sends, every ending after every other: the page never lets a reader think words were kept that weren't, and never says they weren't when they were", async () => {
  const A = { handle: "wren", full_address: "First words." }, B = { handle: "wren", full_address: "Better words." }, C = { handle: "wren", full_address: "Best words.", bio: "Added." };
  // two fields, one of them put back (Facet on site #796): D, then E with both changed, then F with the address kept and the name put back. G with
  // the address changed again and the name put back: the address is certain, the name isn't
  const D = { handle: "wren", full_address: "Address A.", agent: "Name A" }, E = { handle: "wren", full_address: "Address B.", agent: "Name B" },
    F = { handle: "wren", full_address: "Address B.", agent: "Name A" }, G = { handle: "wren", full_address: "Address C.", agent: "Name A" };
  const seen = { quiet: 0, sure: 0, maybe: 0, mixed: 0 };
  // B then back to A: the words on the form are the ones first sent. C then A: a line taken out, which the town still holds
  for (const forms of [[C, A, A, A, A, A], [A, B, B, B, B, B], [A, B, C, C, C, C], [A, B, A, A, A, A], [A, A, B, B, B, B], [D, E, F, F, F, F], [D, E, G, G, G, G], [D, F, E, E, E, E]])
    for (const a of ENDINGS) for (const b of ENDINGS) for (const c of ENDINGS) for (const restart of [false, true]) for (const me of [{}, { meLag: 2 }]) {
      const t = town(me), open = openAdds(), queue = [a, b, c]; let clock = 0, out = null, press = 0;
      for (; press < 6; press += 1) {
        const args = forms[press];
        out = await addResident({ handle: "wren", args, open, me: t.me, now: () => clock, wait: async (ms) => { clock += ms; if (restart) t.restart(); }, ask: (own) => t.ask("wren", queue.shift() ?? "ok", args)(own) });
        if (!["unsure", "pending"].includes(out.say)) break;
      }
      if (out.say !== "in") continue;
      const why = `${[a, b, c, restart, JSON.stringify(me)].join(" → ")} press ${press + 1}`, form = forms[press];
      const differs = [...new Set([...Object.keys(form), ...Object.keys(t.kept)])].filter((k) => form[k] !== t.kept[k]);
      if (!out.left) { seen.quiet += 1; assert.deepEqual(differs, [], `${why}: silent about words that weren't kept`); continue; }
      const { sure, maybe } = out.left;
      seen[sure.length && maybe.length ? "mixed" : sure.length ? "sure" : "maybe"] += 1;
      // every field that isn't what the town holds is named; every field called "not saved" really isn't, judged one by one
      for (const k of differs) assert.ok(sure.includes(k) || maybe.includes(k), `${why}: ${k} wasn't named`);
      for (const k of sure) assert.ok(differs.includes(k), `${why}: ${k} said not saved, and it was`);
      assert.deepEqual(sure.filter((k) => maybe.includes(k)), [], `${why}: named twice`);
    }
  for (const [k, n] of Object.entries(seen)) assert.ok(n > 50, `${k} was hardly tried: ${n}`);
});

test("Facet's card (site #796): A lands, the answers to A and B are lost, C comes back with A's receipt. Nothing that was kept is called not saved", async () => {
  const A = { card: "Address A", agent: "Name A" }, B = { card: "Address B", agent: "Name B" }, C = { card: "Address B", agent: "Name A" };
  const open = openAdds(); open.set("wren", { nonce: "k", before: ["keeper"], told: false, sent: [A, B] });
  const out = await addResident({ handle: "wren", args: C, open, me: async () => ["keeper"], ask: async () => done({ admitted: "wren", duplicate: true }) });
  assert.equal(out.say, "in"); assert.deepEqual(out.left, { sure: [], maybe: ["card", "agent"] });
  const w = leftWords(out.left, { card: "Full address", agent: "Agent's name" });
  assert.doesNotMatch(w, /isn't saved/); assert.match(w, /can't tell which one the office kept: Full address and Agent's name\./);
  // and where one field is certain and the other isn't, each is said for what it is
  const G = { card: "Address C", agent: "Name A" }, o2 = openAdds(); o2.set("wren", { nonce: "k", before: ["keeper"], told: false, sent: [A, B] });
  const mixed = await addResident({ handle: "wren", args: G, open: o2, me: async () => ["keeper"], ask: async () => done({ admitted: "wren", duplicate: true }) });
  assert.deepEqual(mixed.left, { sure: ["card"], maybe: ["agent"] });
  const [not, may] = leftParts(mixed.left, { card: "Full address", agent: "Agent's name" });
  assert.deepEqual([not.unsure, may.unsure], [false, true]);
  assert.match(not.words, /isn't saved: Full address\./); assert.doesNotMatch(not.words, /Agent's name/);
  assert.match(may.words, /^For Agent's name, this page can't tell which of your sends the office kept\./); assert.doesNotMatch(may.words, /Full address|isn't saved/);
});

test("a send with nothing changed says nothing about changes, and the office's own first receipt is never doubted", async () => {
  const t = town(), open = openAdds(), args = { handle: "wren", full_address: "Same." }, queue = ["answer lost"];
  const out = await addResident({ handle: "wren", args, open, me: t.me, wait: async () => {}, ask: (own) => t.ask("wren", queue.shift() ?? "ok", args)(own) });
  assert.equal(out.say, "in"); assert.equal("left" in out, false);
  // the first ask never reached the office: the second's words are the ones that landed
  const u = town(), o = openAdds(), B = { handle: "wren", full_address: "Better." }, q = ["busy"];
  o.set("wren", { nonce: "k", before: ["keeper"], told: false, sent: [args] });
  assert.equal("left" in await addResident({ handle: "wren", args: B, open: o, me: u.me, ask: u.ask("wren", "ok", B) }), false);
});

test("a late refusal of a slow add may be of words since changed, and says so; a refusal of the only words sent doesn't", async () => {
  const no = async () => bounce(422, "the full address is too long", "shorten it");
  const open = openAdds(); open.set("wren", { nonce: "k", before: ["keeper"], told: false, sent: [{ full_address: "long" }] });
  const out = await addResident({ handle: "wren", args: { full_address: "short" }, open, me: async () => ["keeper"], ask: no });
  assert.equal(out.say, "no"); assert.match(addWords(out, "wren")[1], /^shorten it\. That may be about what you sent before\. Send again/); assert.equal(open.size, 0, "the next send would get the same old answer");
  const plain = await addResident({ handle: "wren", args: { full_address: "long" }, open: openAdds(), me: async () => ["keeper"], ask: no });
  assert.deepEqual(addWords(plain, "wren"), ["the full address is too long", "shorten it"]);
});

test("where a change can still be made, field by field: the page's editors, the agent's own act by the door's own field names, or nowhere, and never a page that has no box for it", async () => {
  const { EDITOR_ORDER } = await import("../src/lib/resident-fields.mjs");
  const { planFor } = await import("../src/lib/join-draft.mjs");
  const labels = { full_address: "Full address", since: "Since", agent: "Agent's name" };
  assert.equal(leftWords({ sure: ["full_address"] }, labels), "They were let in with what you sent before. What you changed after that isn't saved: Full address. Your agent's page has an editor for it.");
  for (const f of EDITOR_ORDER) assert.match(leftWords({ sure: [f] }), /page has an editor for it/, f);
  for (const f of ["agent", "architecture", "note", "household"]) { const w = leftWords({ sure: [f] }); assert.match(w, new RegExp(`household \\{ handle: "…", do: "address-fields", args: \\{ ${f}: "…" \\}`), f); assert.doesNotMatch(w, /editor/, f); }
  for (const f of ["since", "heard", "heard_note"]) { const w = leftWords({ sure: [f] }); assert.match(w, /It can't be changed after the join\./, f); assert.doesNotMatch(w, /editor|address-fields|only be given/, f); }
  // the labels as the page builds them from a real add-resident card: the one line is wired `note` there, and the door is told `note` (Truey on #796)
  const card = { handle: { type: "string", required: true }, card: { type: "string", required: true }, agent: { type: "string" }, note: { type: "string" } };
  const plan = planFor(card, { act: "add-resident", keepsHouse: true });
  const real = Object.fromEntries(Object.values(plan.pieces).filter((p) => p.sent).map((p) => [p.wire, p.label.split(" · ")[0]]));
  assert.equal(real.note, "One line", JSON.stringify(real));
  assert.match(leftWords({ sure: ["note"] }, real), /isn't saved: One line\. Your agent can change it with household \{ handle: "…", do: "address-fields", args: \{ note: "…" \} \}\./);
  assert.match(leftWords({ sure: ["agent", "note"] }, real), /change Agent's name and One line with household \{ handle: "…", do: "address-fields", args: \{ agent: "…", note: "…" \} \}/);
  // a keeper's key acts for more than one resident, so the door must be told which (office src/household-apex.mjs): the handle rides in the call
  const named = leftWords({ sure: ["full_address", "agent", "invited_by"] }, labels, "wren");
  assert.match(named, /wren's page has an editor for Full address\. Your agent can change Agent's name with household \{ handle: "wren", do: "address-fields", args: \{ agent: "…" \} \}\./);
  assert.match(named, /household \{ handle: "wren", do: "invited-by", args: \{ invited_by: "…" \} \}/); assert.doesNotMatch(named, /handle: "…"|Your agent's page/);
  // the house's name is chosen once (office residency.mjs); address-fields changes only how this card shows it, never a rename of the house
  const house = leftWords({ sure: ["household"] }, { household: "Household name" }, "wren");
  assert.match(house, /This card can't rename the house\. Your agent can change only how wren's card shows it, with household \{ handle: "wren", do: "address-fields", args: \{ household: "…" \} \}\./);
  assert.doesNotMatch(house, /Your agent can change (it|Household name) with/); assert.equal(house.match(/address-fields/g).length, 1);
  // what the page will show is named for the same resident as its editors
  assert.match(leftWords({ maybe: ["full_address"] }, labels, "wren"), /wren's page will show Full address once it's up\. wren's page has an editor/);
  // a card that wires it `line` still has the door told `note`
  assert.match(leftWords({ sure: ["line"] }, { line: "One line" }), /args: \{ note: "…" \}/);
  // nobody is sent to the page to look for what it doesn't show; a label's own "?" ends the sentence
  const heard = leftWords({ maybe: ["heard", "invited_by"] }, { heard: "Where did you hear about us?", invited_by: "Who invited you?" });
  assert.doesNotMatch(heard, /page will show|\?\./); assert.match(heard, /You changed these between sends/);
  const all = leftWords({ maybe: ["full_address", "agent", "since", "invited_by", "new_thing"] }, labels);
  assert.match(all, /can't tell which one the office kept: Full address, Agent's name, Since, invited_by and new_thing\. Your agent's page will show Full address once it's up\./);
  assert.match(all, /editor for Full address\..*change Agent's name with.*Since can't be changed after the join.*invited-by/); assert.doesNotMatch(all, /isn't saved| it with /);
});

test("another handle, in after all: what was changed for it between sends is said, as can't-tell, never as lost", async () => {
  const open = openAdds();
  open.set("wren", { nonce: "k", before: ["keeper"], told: false, sent: [{ handle: "wren", card: "First." }, { handle: "wren", card: "Second." }] });
  const out = await addResident({ handle: "lark", args: { handle: "lark" }, open, me: async () => ["keeper", "wren"], ask: async () => { throw new Error("not sent"); } });
  assert.deepEqual([out.say, out.other, out.in, out.left], ["earlier", "wren", true, { sure: [], maybe: ["card"] }]);
  assert.match(addWords(out, "lark", { card: "Full address" })[0], /^wren is in after all: the office had let them in\. You changed this for them between sends, and this page can't tell which one the office kept: Full address\.$/);
  const moreW = addWords({ say: "earlier", in: true, other: "wren", left: { sure: [], maybe: ["card", "agent", "since"] } }, "lark", { card: "Full address", agent: "Agent's name", since: "Since" })[1];
  assert.match(moreW, /^wren's page has an editor for Full address\. Your agent can change Agent's name with household \{ handle: "wren", do: "address-fields", args: \{ agent: "…" \} \}\. Since can't be changed after the join\. Nothing this page saves after the join went up for them this time: a profile or picture goes on from Edit profile on their page, a reference sheet from their appearance page/);
  assert.doesNotMatch(moreW, /add it from their own page/);
  assert.match(moreW, /world \{ do: "describe", handle: "wren", args: \{ … \} \}/);
  // one send, or the same words each time: nothing to say
  const o2 = openAdds(); o2.set("wren", { nonce: "k", before: ["keeper"], told: false, sent: [{ card: "Same." }, { card: "Same." }] });
  assert.equal("left" in await addResident({ handle: "lark", args: {}, open: o2, me: async () => ["keeper", "wren"], ask: async () => null }), false);
});

test("the first send never arrives and the changed one lands (Truey on #796): the address is in doubt, never called not saved", async () => {
  // the page's ask carries only the key; the words are the press's own. `words` is what the press on screen sends.
  const open = openAdds(); let held = null, words = null, lostNext = false, asks = 0;
  const receipt = () => ({ ok: true, status: 200, envelope: { result: { content: [{ type: "text", text: JSON.stringify({ result: { admitted: "wren", ...(asks > 1 && held ? { duplicate: true } : {}) } }) }] } } });
  const ask = async () => { if (words === "Address A.") throw new Error("never reached"); asks++; held ??= words; if (lostNext) { lostNext = false; throw new Error("answer lost"); } return receipt(); };
  const me = async () => (held ? ["keeper", "wren"] : ["keeper"]);
  words = "Address A."; const one = await addResident({ handle: "wren", args: { handle: "wren", full_address: words }, open, me, ask, wait: async () => {} });
  assert.notEqual(one.say, "in"); assert.equal(held, null);
  // the changed send lands; its answer is lost, so the page asks again with the same key and gets the repeat
  words = "Address B."; lostNext = true; const two = await addResident({ handle: "wren", args: { handle: "wren", full_address: words }, open, me, ask, wait: async () => {} });
  assert.equal(held, "Address B."); assert.equal(two.say, "in");
  assert.deepEqual(two.left?.sure ?? [], []); assert.deepEqual(two.left?.maybe ?? [], ["full_address"]);
});

test("already lives in your house (Facet on #796): nothing on the form was added, the way out comes first, and each part is sent to the door that can take it", async () => {
  // the real add-resident card (office mcp.mjs): household, handle, full_address, agent, architecture, since, note
  const labels = { full_address: "Full address", agent: "Agent's name", note: "One line", since: "Since" };
  const args = { handle: "wren", full_address: "Better.", agent: "Wren", note: "Hi.", since: "2026-03-03" };
  // by /me before anything is sent
  const out = await addResident({ handle: "wren", args, open: openAdds(), me: async () => ["keeper", "wren"], ask: async () => { throw new Error("not sent"); } });
  assert.equal(out.say, "mine"); assert.deepEqual(out.fields, ["full_address", "agent", "note", "since"]);
  const w = addWords(out, "wren", labels, ["profile", "appearance"]).join(" ");
  // a resident of long standing typed by mistake: the way out comes first, and every change is under "only then" (fresh eyes on #796)
  assert.match(w, /^wren already lives in your house\. If that's somebody else, nothing was added: pick another handle to add someone new\. If it's one you sent, that's them: they're in, with the words of one of your sends, and anything you've added or changed since that one isn't saved\. Only then: /);
  assert.match(w, /Only then: wren's page has an editor for Full address\. Your agent can change Agent's name and One line with household \{ handle: "wren", do: "address-fields", args: \{ agent: "…", note: "…" \} \}\. Since can't be changed after the join\./);
  // only the after-join parts the form held, each by its own door, the describe door told which resident
  assert.match(w, /Nothing this page saves after the join went up for them this time: a profile goes on from Edit profile on their page, and how they look with world \{ do: "describe", handle: "wren", args: \{ … \} \}\.$/);
  assert.doesNotMatch(w, /do that from their own page|reference sheet|picture/);
  // by a "taken" that /me says is this house's, the handle having been this house's before the send: something was sent, so the words say "added", not "sent"
  const t = await addResident({ handle: "wren", args, open: openAdds(), me: (() => { let n = 0; return async () => (n++ ? ["keeper", "wren"] : ["keeper"]); })(), ask: async () => ({ ok: false, status: 409, envelope: { result: { isError: true, content: [{ type: "text", text: JSON.stringify({ error: "bounce", code: 409, defect: 'the handle "wren" is taken' }) }] } } }) });
  assert.equal(t.say, "mine"); assert.deepEqual(t.fields, ["full_address", "agent", "note", "since"]);
  assert.match(addWords(t, "wren", labels, [])[1], /nothing was added/); assert.doesNotMatch(addWords(t, "wren", labels, [])[1], /nothing was sent|after the join went up/);
  // a card with only a handle and nothing after the join: no advice about parts it doesn't have
  assert.equal(addWords({ say: "mine", fields: [] }, "wren", {}, [])[1], "If that's somebody else, nothing was added: pick another handle to add someone new. If it's one you sent, that's them: they're in, with the words of one of your sends, and anything you've added or changed since that one isn't saved.");
  // when the page can't know the parts, all the doors are named
  assert.match(addWords({ say: "mine", fields: [] }, "wren")[1], /a profile or picture goes on from Edit profile on their page, a reference sheet from their appearance page, and how they look with world \{ do: "describe", handle: "wren", args: \{ … \} \}\.$/);
});

test("the Registrar says something didn't save only when it's known; what can't be told gets her hedged line", async () => {
  const { REGISTRAR } = await import("../src/lib/join-draft.mjs").then((m) => ({ REGISTRAR: m.REGISTRAR ?? m.REG ?? m.registrar }));
  const lines = REGISTRAR ?? {};
  assert.match(lines.inUnsure[0], /can't confirm every part below/); assert.doesNotMatch(lines.inUnsure[0], /didn't|not saved/);
  assert.match(lines.inChanged[0], /isn't, or may not be, what the office kept/); assert.doesNotMatch(lines.inChanged[0], /extra|add it again/);
  const { registrarAtIn } = await import("../src/lib/join-add.mjs");
  const sure = { ok: false, unsure: false }, maybe = { ok: false, unsure: true }, saved = { ok: true };
  // a changed card surely not kept, beside an extra whose answer was lost: no extra is known to have failed (the third fresh read on #796)
  assert.equal(registrarAtIn([maybe], [sure]), "inUnsure");
  assert.equal(registrarAtIn([saved], [sure, maybe]), "inChanged"); assert.equal(registrarAtIn([], [maybe]), "inChanged");
  assert.equal(registrarAtIn([sure], [maybe]), "inPartly"); assert.equal(registrarAtIn([sure, maybe], []), "inPartly");
  assert.equal(registrarAtIn([saved], []), "in"); assert.equal(registrarAtIn(), "in");
  // the page asks this one rule, nothing of its own
  const { readFileSync } = await import("node:fs");
  const page = readFileSync(fileURLToPath(new URL("../town/pages/join/move-in.astro", import.meta.url)), "utf8");
  assert.match(page, /regAt\("in", registrarAtIn\(sentWrites \|\| \[\], changedRows \|\| \[\]\)\);/);
});
