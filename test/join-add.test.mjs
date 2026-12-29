// join-add.test.mjs — THE KEY-SWALLOWING SWALLOWTAIL: a join whose answer is lost is never called unsent, and a slow one is never called in.
//
//   node --test test/join-add.test.mjs
//
// The office below answers in the real one's ORDER (office src/mcp.mjs, src/residency.mjs at 1c3f479): the sign-in and the rate limit first, then
// the retry key, then the handle ("taken"), then the bind, whose answer goes "pending" when it is slow. The key is the office process's own, so a
// restart forgets it; /me can trail the record. Every ending is run after every other, three deep, and followed the way the page tells a reader to.

import test from "node:test";
import assert from "node:assert/strict";
import { addResident, addWords, openAdds, readAdd } from "../src/lib/join-add.mjs";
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
  t.ask = (handle, ending) => async ({ nonce }) => {
    t.asks += 1;
    if (ending === "never sent") throw new Error("Failed to fetch");
    if (ending === "504 before") return page(504);
    if (ending === "signed out") return { ok: false, status: 401, envelope: { error: "bounce", code: 401, defect: "no key at the door" } };
    if (ending === "busy") return bounce(429, "too many calls");
    if (ending === "record down") return bounce(503, "the office cannot reach the town's record right now", "nothing was written");
    let answer;
    if (t.keys.has(nonce)) answer = done({ admitted: t.keys.get(nonce), duplicate: true });
    else if (t.roll.includes(handle)) answer = bounce(409, `the handle "${handle}" is taken`, "someone already lives there; pick a free handle");
    else { t.roll.push(handle); t.landedAt.set(handle, t.meAsks); t.keys.set(nonce, handle); answer = ending === "slow" ? done({ binding: "pending", handle }) : done({ admitted: handle }); }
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
  // the fund page (site #767), the RSVP (#766), the letter pages (#772) and the conversations page (#712) have their own fixes
  const CARRIED = /fund\/\[pot\]\.astro|lib\/rsvp\.mjs|mail\/compose\.astro|mail\/with\/\[pair\]\.astro|conversations\/index\.astro/;
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = `${d}/${n}`; return statSync(p).isDirectory() ? walk(p) : [p]; });
  const root = new URL("..", import.meta.url).pathname;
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
