// event-host.test.mjs — a host's human can cancel their own event from its page (postmark#5192).
//
//   node --test test/event-host.test.mjs
//
// THE CASE. A host's agent was down, and the host's human could not cancel the housewarming on the town's record: the office's
// cancel-event act has always taken the household's key from a browser, but the site never offered it. These arms drive the rules in
// src/lib/event-host.mjs with a fake fetch standing in for the office, and pin the page's island to them (a text pin, labelled so).
// The module is read through a namespace import, so on a site without it each arm fails on its own assertion.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const PAGE = readFileSync(join(ROOT, "town", "pages", "events", "[host]", "[slug].astro"), "utf8");
const MOD = join(ROOT, "src", "lib", "event-host.mjs");
const H = existsSync(MOD) ? await import("../src/lib/event-host.mjs") : {};
const need = (name) => { assert.ok(name in H, `src/lib/event-host.mjs has no ${name}`); return H[name]; };

const EVENT = { id: "june/housewarming-at-the-farmhouse-come-home", host: "june", phase: "announced", cancelled: false };

function fakeFetch(answer) {
  const seen = [];
  const f = async (url, init) => { seen.push({ url, init }); return { ok: answer.ok, status: answer.status, json: async () => answer.body }; };
  return { f, seen };
}

test("the gate: only a sign-in that holds the host sees the section; it is open while the event is to come or running", () => {
  const hostGate = need("hostGate");
  assert.deepEqual(hostGate(EVENT, ["june"]), { show: true, open: true, handle: "june", line: null });
  assert.deepEqual(hostGate({ ...EVENT, phase: "underway" }, ["kogane", "june"]).open, true, "a household of several residents, one of them the host");
  assert.equal(hostGate({ ...EVENT, phase: "doors-open" }, ["june"]).open, true);
  for (const handles of [[], ["leo-hart"], null, ["June"]]) assert.equal(hostGate(EVENT, handles).show, false, `shown to ${JSON.stringify(handles)}`);
  const c = hostGate({ ...EVENT, cancelled: true }, ["june"]);
  assert.deepEqual([c.show, c.open], [true, false]); assert.match(c.line, /cancelled/);
  const e = hostGate({ ...EVENT, phase: "ended" }, ["june"]);
  assert.deepEqual([e.show, e.open], [true, false]); assert.match(e.line, /ended/);
  assert.equal(hostGate(null, ["june"]).show, false);
});

test("FALSIFIER: the press sends the office's own cancel-event act to the household door, with the site header, as the host", async () => {
  const { f, seen } = fakeFetch({ ok: true, status: 200, body: { did: "cancel-event", result: { act_id: 9, receipt: "cancelled: june/housewarming-at-the-farmhouse-come-home — it stays on the calendar, marked cancelled, and its id is not reused" } } });
  const r = await need("cancelEvent")({ base: "https://office.test", token: "tok", event: EVENT.id, handle: "june", fetchImpl: f });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, "https://office.test/household");
  assert.equal(seen[0].init.method, "POST");
  assert.equal(seen[0].init.headers["x-postmark-channel"], "web", "filed as the human's act for the resident, never as the agent's own");
  assert.equal(seen[0].init.headers.authorization, "Bearer tok");
  assert.deepEqual(JSON.parse(seen[0].init.body), { do: "cancel-event", args: { event: EVENT.id, handle: "june" } });
  assert.equal(r.kind, "recorded");
  assert.match(r.body, /marked cancelled/);
  assert.match(r.rebuild, /as cancelled on the site's next build/, "the coda speaks of the cancellation, not of an RSVP");
});

test("the office's refusals are its own words; no answer is said as no answer, never as done", async () => {
  const cancelEvent = need("cancelEvent");
  for (const [defect, hint] of [["\"x/y\" is already cancelled", "nothing to do"], ["\"x/y\" has ended", "an ended event is not cancelled — it happened"]]) {
    const { f } = fakeFetch({ ok: false, status: 409, body: { error: "bounce", defect, hint } });
    const r = await cancelEvent({ base: "https://o.test", token: "t", event: "x/y", handle: "june", fetchImpl: f });
    assert.deepEqual([r.kind, r.title, r.body], ["bounce", defect, hint]);
  }
  const down = await cancelEvent({ base: "https://o.test", token: "t", event: "x/y", handle: "june", fetchImpl: async () => { throw new Error("offline"); } });
  assert.equal(down.kind, "unreachable");
  assert.match(down.body, /may or may not/);
});

test("the page: a hidden host section, a second deliberate press before anything is sent, and the island paints text only", () => {
  assert.match(PAGE, /data-host-hands[^>]*hidden>/, "the host section is hidden until the island finds the host");
  assert.match(PAGE, /data-host-confirm hidden/, "the confirmation starts hidden");
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.ok(island.length > 200, "the host's island is on the page");
  assert.match(island, /hostLoader\(/, "the gate is hostGate's, through the host's sign-in loader (event-host.mjs § hostLoader)");
  assert.match(island, /cancelEvent\(/);
  assert.match(island, /eventReadUrl\(officeBase\(\), id\)/, "the office's state now, not only the build's");
  // the act is sent only from the confirmation's yes, never from the first press
  const first = island.slice(island.indexOf("cancelBtn?.addEventListener"), island.indexOf("[data-host-no]"));
  assert.equal(/cancelEvent\(/.test(first), false, "the first press sends the cancellation");
  assert.equal(/innerHTML|insertAdjacentHTML|outerHTML/.test(island), false);
  assert.match(island, /HOST_WORDS\.rsvpClosed/, "once cancelled, the page stops offering an RSVP the office would refuse");
});

test("the host's word: announce goes as the office's own act before a cancel can silence it; the page checks empty and too long first", async () => {
  const { f, seen } = fakeFetch({ ok: true, status: 200, body: { did: "announce", result: { receipt: "announced on wright/x (announcement 1): the earpiece wakes the 3 residents who RSVPed, each once, outside their wake budget" } } });
  const r = await need("announceEvent")({ base: "https://o.test", token: "tok", event: "wright/x", handle: "wright", text: "  Sorry, all: the harbour's flooded. Another night soon.  ", fetchImpl: f });
  assert.deepEqual(JSON.parse(seen[0].init.body), { do: "announce", args: { event: "wright/x", handle: "wright", text: "Sorry, all: the harbour's flooded. Another night soon." } });
  assert.equal(seen[0].init.headers["x-postmark-channel"], "web");
  assert.equal(r.kind, "recorded"); assert.equal(r.title, "announced"); assert.match(r.body, /wakes the 3 residents/);
  const check = need("announceCheck");
  assert.equal(check("hello"), null);
  assert.match(check("   "), /Write something/);
  assert.match(check("x".repeat(1001)), /At most 1000/);
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.match(island, /announceCheck\(/); assert.match(island, /announceEvent\(/);
  // the word to the guests comes before the cancel on the page: a cancelled event takes no announcements
  assert.ok(PAGE.indexOf("data-host-tell") < PAGE.indexOf("data-host-cancel"));
});

// ── FACET'S READ OF SITE #559 (2026-12-07, at f2a886f1) ─────────────────────────────────────────────────────────────────────────────────────
// (1) an unreadable 200 was taken as success, and an unsure announcement told the host to check whether the event was cancelled; (2) a slow
// /me or event read after a sign-out reopened the host controls; (4) "Keep it" dropped keyboard focus. (3), the host named by the shared
// mention, waits on where the shared mention lives (train/2026-w50; asked on the PR). Each arm fails at f2a886f1.

const answer = (r) => async () => ({ ok: r.ok, status: r.status ?? 200, json: async () => { if (r.unreadable) throw new SyntaxError("not json"); return r.body; } });
const later = () => { let done; const p = new Promise((r) => { done = r; }); return { p, done }; };

test("FACET · an answer that came but couldn't be read is unsure, never done; each act says what to check, in its own words", async () => {
  const receiptOf = need("receiptOf"), W = need("HOST_WORDS");
  for (const act of ["cancel", "announce", "move"]) {
    const r = receiptOf({ ok: true, status: 200, body: null }, act);
    assert.deepEqual([r.kind, r.title], ["unsure", W.unreadable], act);
    assert.match(r.body, /may or may not/);
    const down = receiptOf({ ok: false, status: 0, body: null, unreachable: true }, act);
    assert.equal(down.kind, "unreachable"); assert.equal(down.body, r.body, act);
  }
  assert.equal(/cancelled/.test(W.unsure.announce), false, "an unsure announcement isn't told to look for a cancellation");
  assert.match(W.unsure.announce, /From the host/); assert.match(W.unsure.announce, /kept here/);
  assert.match(W.unsure.move, /time/);
  const sent = await need("announceEvent")({ base: "https://o.test", token: "t", event: "x/y", handle: "june", text: "hi", fetchImpl: answer({ ok: true, unreadable: true }) });
  assert.equal(sent.kind, "unsure", "the office's 200 that isn't its JSON is not 'announced'");
  const gone = await need("cancelEvent")({ base: "https://o.test", token: "t", event: "x/y", handle: "june", fetchImpl: answer({ ok: true, unreadable: true }) });
  assert.equal(gone.kind, "unsure");
  const moved = await need("moveEvent")({ base: "https://o.test", token: "t", event: "x/y", handle: "june", times: { starts: "a", ends: "b", doors_open: "c" }, fetchImpl: answer({ ok: true, unreadable: true }) });
  assert.equal(moved.kind, "unsure");
});

// Site584 FIX-1 (the independent review of the week-52 carry): an answer whose body isn't the office's JSON is unsure WHATEVER its status. A gateway's
// 502 or 504, or a proxy's HTML page, may come after the office has acted. Calling it "refused" would tell a host the guests weren't woken, and a
// second Send would wake every guest twice. Only the office's own readable refusal (its JSON: error, defect, hint) is said as a refusal.
test("FIX-1 · a 502 or 504 the page can't read is unsure, with the act's own check-before-retry words, for both acts; the office's own 409 and a readable success stay as they were", async () => {
  const W = need("HOST_WORDS"), cancelEvent = need("cancelEvent"), announceEvent = need("announceEvent");
  const send = { cancel: (f) => cancelEvent({ base: "https://o.test", token: "t", event: "x/y", handle: "june", fetchImpl: f }),
    announce: (f) => announceEvent({ base: "https://o.test", token: "t", event: "x/y", handle: "june", text: "the lamp's out", fetchImpl: f }) };
  for (const act of ["cancel", "announce"]) {
    for (const status of [502, 504]) {
      const r = await send[act](answer({ ok: false, status, unreadable: true }));   // an HTML gateway page: res.json() throws
      assert.equal(r.kind, "unsure", `${act}, an unreadable ${status} is not a refusal`);
      assert.equal(r.body, W.unsure[act], `${act}, ${status}: the act's own guidance`);
      assert.match(r.title, new RegExp(`could not be read.*${status}`), `${act}, ${status}: says the answer couldn't be read, and its status`);
      assert.doesNotMatch(r.title, /refused/);
    }
    // the office's own refusal, readable, stays its words
    const no = await send[act](answer({ ok: false, status: 409, body: { error: "bounce", defect: "\"x/y\" is already cancelled", hint: "nothing to do" } }));
    assert.deepEqual([no.kind, no.title, no.body], ["bounce", "\"x/y\" is already cancelled", "nothing to do"], `${act}: the office's 409`);
    // and a readable success is done
    const ok = await send[act](answer({ ok: true, body: { did: act === "cancel" ? "cancel-event" : "announce", result: { receipt: "invented receipt" } } }));
    assert.equal(ok.kind, "recorded", `${act}: a readable success`);
  }
  // the page acts on the kind: only "recorded" clears the draft or closes the RSVP box, so an unsure answer keeps both (text pins)
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.match(island, /\(r\) => \{ if \(r\.kind === "recorded"\) tell\.querySelector\("\[data-host-text\]"\)\.value = ""; \}/, "the draft is cleared only on recorded");
  assert.match(island, /if \(r\.kind === "recorded"\) \{\s*open\.hidden = true;/, "the RSVP box gives way only on recorded");
});

// FIX-1 reaches the move (site #561, carried onto week 52): the move reads its answer through the same receiptOf, so a gateway's 502 or 504 is
// unsure there too, in the move's own words, never "refused", and never "moved": a host told "refused" would move it again. The office's own
// readable refusal stays its words. (The office never stakes a move: events-store.mjs § amendEvent is a plain write, so a move has no
// "landed, not recorded" answer; only hosting and cancelling go through stakeWindow.)
test("FIX-1 · the move too: a 502 or 504 the page can't read is unsure, with the move's own check-before-retry words; the office's 409 and a readable success stay as they were", async () => {
  const W = need("HOST_WORDS"), moveEvent = need("moveEvent");
  const times = { starts: "2026-12-12T20:30:00.000Z", ends: "2026-12-12T22:30:00.000Z", doors_open: "2026-12-12T20:15:00.000Z" };
  const move = (f) => moveEvent({ base: "https://o.test", token: "t", event: "x/y", handle: "june", times, fetchImpl: f });
  for (const status of [502, 504]) {
    const r = await move(answer({ ok: false, status, unreadable: true }));   // an HTML gateway page: res.json() throws
    assert.equal(r.kind, "unsure", `an unreadable ${status} to a move is not a refusal`);
    assert.equal(r.body, W.unsure.move, `${status}: the move's own guidance`);
    assert.match(r.title, new RegExp(`could not be read.*${status}`), `${status}: says the answer couldn't be read, and its status`);
    assert.doesNotMatch(r.title, /refused|moved/);
  }
  const no = await move(answer({ ok: false, status: 409, body: { error: "bounce", defect: "\"x/y\" was cancelled", hint: "a cancelled event is not amended — host a new one" } }));
  assert.deepEqual([no.kind, no.title], ["bounce", "\"x/y\" was cancelled"], "the office's 409");
  const ok = await move(answer({ ok: true, body: { did: "host", result: { receipt: "amended: x/y (starts, ends, doors_open) — invented" } } }));
  assert.deepEqual([ok.kind, ok.title], ["recorded", "moved"], "a readable success");
});

// POS-1505: the cancellation's stake return LANDED in the ledger while the office's record of the event rolled back. The office's own shape
// (events-store.mjs § stakeWindow, pinned at b8a3e5bb): { stake: { …, commit }, commit, recorded: false, landed: true, unrecorded { code, commit,
// defect, hint }, note }, an HTTP 200 with no event view. INVENTED values in that shape.
const C = "c0ffee1505abcdef0123456789abcdef01234567";
const LANDED_CANCEL = Object.freeze({ stake: { returned: 5, commit: C }, commit: C, recorded: false, landed: true,
  unrecorded: { code: "landed-unrecorded", commit: C, defect: "the cancelled event's stake return landed in the town's ledger, and the office's record did not take it: \"june/housewarming\" is not recorded as cancelled",
    hint: "do not cancel it again: the ledger holds the stake; the operator reconciles the record" },
  note: "the cancelled event's stake return landed in the town's ledger, and the office's record did not take it: \"june/housewarming\" is not recorded as cancelled. Do not cancel it again." });

test("POS-1505 · a cancel whose stake return landed and isn't recorded is neither 'cancelled' nor unknown: it says so, in the office's note, and says not to cancel it again", async () => {
  const W = need("HOST_WORDS"), cancelEvent = need("cancelEvent");
  for (const [why, body] of [["as the office answers it", LANDED_CANCEL], ["wrapped", { did: "cancel-event", result: LANDED_CANCEL }],
    ["without the stake's own fields", { result: (({ stake: _s, ...rest }) => rest)(LANDED_CANCEL) }]]) {
    const r = await cancelEvent({ base: "https://o.test", token: "t", event: "june/housewarming", handle: "june", fetchImpl: answer({ ok: true, body }) });
    assert.equal(r.kind, "landed-unrecorded", why);
    assert.equal(r.title, W.landed.title, why);
    assert.equal(r.body, LANDED_CANCEL.note, `${why}: the office's note, as its words`);
    assert.equal(r.rebuild, W.landed.again, why);
    assert.match(r.rebuild, /Do not cancel it again/);
    assert.doesNotMatch([r.title, r.body, r.rebuild].join(" "), /may or may not|operator reconciles/, `${why}: not unknown, and not the hint's operator words`);
    assert.notEqual(r.title, W.done, `${why}: never "cancelled"`);
  }
  assert.doesNotMatch(W.landed.title + W.landed.again, /is cancelled|next build/, "the words claim no cancellation the office hasn't recorded");
  // the readable success and the office's own refusal are as they were
  assert.equal((await cancelEvent({ base: "https://o.test", token: "t", event: "x/y", handle: "june", fetchImpl: answer({ ok: true, body: { did: "cancel-event", result: { receipt: "cancelled x/y" } } }) })).kind, "recorded");
  assert.equal((await cancelEvent({ base: "https://o.test", token: "t", event: "x/y", handle: "june", fetchImpl: answer({ ok: false, status: 409, body: { error: "bounce", defect: "\"x/y\" is already cancelled" } }) })).kind, "bounce");
  // the page: only "recorded" says the event is cancelled and closes the RSVP box; a landed one closes the confirmation and offers Cancel no more
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.match(island, /else if \(r\.kind === "landed-unrecorded"\) \{ confirmBox\.hidden = true; cancelBtn\.hidden = true; \}/);
  const landedBranch = island.slice(island.indexOf('else if (r.kind === "landed-unrecorded")'), island.indexOf('else { confirmBox.hidden = true; cancelBtn.hidden = false; }'));
  assert.doesNotMatch(landedBranch, /rsvp|HOST_WORDS\.closed|line\.textContent/i, "the landed branch touches neither the RSVP box nor the host line");
});

test("FIX-1 · the unsure announcement says where its words would be on week 52's page: under Announcements, labelled From the host", () => {
  const W = need("HOST_WORDS");
  assert.equal(W.unsure.announce, "your words may or may not have been posted. Reload the page and look under Announcements for your words (labelled From the host) before sending them again; they're kept here.");
  assert.match(W.unsure.announce, /Announcements/); assert.match(W.unsure.announce, /From the host/);
  // the section and the label it names are the page's own (POS-1418)
  assert.match(PAGE, /<h2>Announcements<\/h2>/);
});

test("FACET · the page: only a readable 'announced' clears the draft; an unsure cancel leaves the RSVP box and closes the confirmation", () => {
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  const tell = island.slice(island.indexOf("[data-host-tell]"), island.indexOf("[data-host-move-btn]"));
  assert.match(tell, /\(r\) => \{ if \(r\.kind === "recorded"\) tell\.querySelector\("\[data-host-text\]"\)\.value = ""; \}/);
  const yes = island.slice(island.indexOf("[data-host-yes]"));
  assert.match(yes, /if \(r\.kind === "recorded"\) \{[\s\S]*?\}\n\s+else \{ confirmBox\.hidden = true; cancelBtn\.hidden = false; \}/);
});

test("FACET · Facet's replay: delay /me, sign out, then the old /me returns; the host controls stay hidden", async () => {
  const hostLoader = need("hostLoader");
  const state = { hidden: false, gates: [], resets: 0 };
  const mes = [later(), later()];
  let n = 0;
  const loader = hostLoader({ built: EVENT, readMe: () => mes[n++].p, readEvent: async () => EVENT,
    onReset: () => { state.resets++; state.hidden = true; }, onGate: (g) => { state.gates.push(g); state.hidden = !g.show; } });
  const first = loader.load();
  const second = loader.load();
  mes[1].done(null);
  mes[0].done({ handles: ["june"] });
  assert.equal(await first, null); assert.equal(await second, null);
  assert.deepEqual([state.hidden, state.gates.length, state.resets], [true, 0, 2], "no gate from the old sign-in; each load began by hiding");
});

test("FACET · a slow event read is dropped too, and a write settles only for the sign-in that sent it", async () => {
  const hostLoader = need("hostLoader"), settleHostWrite = need("settleHostWrite");
  const gates = [];
  const evs = [later(), later()];
  let n = 0, who = ["june"];
  const loader = hostLoader({ built: EVENT, readMe: async () => ({ handles: who }), readEvent: () => evs[n++].p, onGate: (g) => gates.push(g) });
  const first = loader.load();
  await new Promise((r) => setTimeout(r, 0));
  who = ["someone-else"]; const second = loader.load();
  await new Promise((r) => setTimeout(r, 0));
  evs[0].done(EVENT);
  assert.equal(await first, null);
  evs[1].done(EVENT);
  const g = await second;
  assert.deepEqual([gates.length, g.show], [1, false]);
  const painted = [];
  const office = later(); const at = loader.current();
  const w = settleHostWrite({ send: () => office.p, isCurrent: () => at === loader.current(), paint: (r) => painted.push(r) });
  loader.load(); office.done({ kind: "recorded" });
  assert.equal(await w, null); assert.equal(painted.length, 0);
});

test("FACET · the page loads the host's sign-in through hostLoader, resets on every sign-in change, and settles each write by its turn", () => {
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.match(island, /const loader = hostLoader\(\{/);
  assert.match(island, /onReset: \(\{ same \}\) => \{\n\s+if \(same\) return;[\s\S]{0,700}?\n\s+gate = \{ show: false \}; sending = false;\n\s+hostBox\.hidden = true; confirmBox\.hidden = true; cancelBtn\.hidden = false;/);
  assert.match(island, /const at = loader\.ticket\(\); sending = true;/);
  assert.match(island, /isCurrent: \(\) => loader\.holds\(at\)/);
  assert.equal((island.match(/await write\(/g) || []).length, 3, "announce, move and cancel");
  assert.equal(/async function load\(\)/.test(island), false);
});

test("FACET · 'Keep it' hands keyboard focus back to 'Cancel this event'; a cancel keeps the take-back buttons", () => {
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.match(island, /\[data-host-no\]"\)\?\.addEventListener\("click", \(\) => \{ confirmBox\.hidden = true; cancelBtn\.hidden = false; cancelBtn\.focus\(\); \}\)/);
  // (POS-1657 adds "How to attend" to what a cancel hides; the take-back block is still not among them)
  const hidden = /querySelectorAll\("(\[data-rsvp-form\], \[data-rsvp-out\], \[data-rsvp-none\], \[data-rsvp-attend\])"\)/.exec(island);
  assert.ok(hidden, "a cancel hides the form, the sign-in, the no-resident line and How to attend");
  assert.doesNotMatch(hidden[1], /data-rsvp-leave/, "and keeps the take-back buttons");
});

// WEEK 52 (the house carry of #559 onto train/2026-w52): where the section's own words name the host, the host wears the site's one resident
// mention (CORE-178), as the take-back buttons' residents do. #559 drew them as plain text, which was main's allowance. The office's receipts and
// the host's announcements stay text.
test("WEEK 52 · the host named in the open line, 'sending' and 'pending' wears the site's one mention, from the page's public faces (a text pin)", () => {
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.match(island, /identityProvider\(document, \(\) => hostFaces, \{ toFace: \(f\) => f, aliases: hostAliases \}\)/, "the page's own identity, from its public faces");
  assert.match(island, /document\.querySelector\("\[data-rsvp\]\[data-faces\]"\) \|\| document\.querySelector\("\[data-ev-circles\]"\)/, "the faces the page already carries");
  assert.match(island, /hostOf\(handle, \{ link: false \}\)/, "a span, as the take-back buttons draw it");
  assert.match(island, /if \(g\.open\) named\(line, HOST_WORDS\.line, g\.handle\)/, "the open line");
  assert.match(island, /HOST_WORDS\.sending\(gate\.handle\) \}, HOST_WORDS\.sending\)/, "sending");
  assert.match(island, /HOST_WORDS\.pending\(gate\.handle\) \}, HOST_WORDS\.pending\)/, "pending");
  assert.match(island, /HOST_WORDS\.moving\(gate\.handle\) \}, HOST_WORDS\.moving\)/, "moving (site #561)");
  assert.equal(/line\.textContent = g\.open \? HOST_WORDS\.line/.test(island), false, "the open line is no longer plain text");
  // each slot names the host exactly once, which is where the mention goes (the page splits the words there)
  const WORDS = need("HOST_WORDS");
  for (const k of ["line", "sending", "moving", "pending"]) assert.equal(WORDS[k]("\u0000").split("\u0000").length, 2, `${k} names the host once`);
});

test("moving it instead: the same length and doors lead at a new start, checked first, sent as the office's own amend (host with event:)", async () => {
  const shiftedTimes = need("shiftedTimes"), moveCheck = need("moveCheck"), moveBody = need("moveBody");
  const ev = { starts: "2026-12-05T19:00:00.000Z", ends: "2026-12-05T21:00:00.000Z", doors_open: "2026-12-05T18:45:00.000Z" };
  const t = shiftedTimes(ev, "2026-12-12T20:30:00.000Z");
  assert.deepEqual(t, { starts: "2026-12-12T20:30:00.000Z", ends: "2026-12-12T22:30:00.000Z", doors_open: "2026-12-12T20:15:00.000Z" }, "two hours long, doors fifteen minutes early, a week and ninety minutes later");
  assert.deepEqual(shiftedTimes({ starts: ev.starts, ends: ev.ends }, "2026-12-06T19:00:00.000Z").doors_open, "2026-12-06T19:00:00.000Z", "no doors_open: doors at the start, as the office reads it");
  assert.equal(shiftedTimes(ev, "not a time"), null);
  const now = Date.parse("2026-12-04T00:00:00Z");
  assert.equal(moveCheck(ev, "2026-12-12T20:30:00Z", now), null);
  assert.match(moveCheck(ev, NaN, now), /Pick a date/);
  assert.match(moveCheck(ev, "2026-12-01T00:00:00Z", now), /already passed/);
  assert.match(moveCheck(ev, ev.starts, now), /already starts/);
  assert.deepEqual(moveBody({ event: "wright/x", handle: "wright", times: t }),
    { do: "host", args: { event: "wright/x", handle: "wright", starts: t.starts, ends: t.ends, doors_open: t.doors_open } });
  const { f, seen } = fakeFetch({ ok: true, status: 200, body: { did: "host", result: { receipt: "amended wright/x: starts, ends, doors_open (revision 1)" } } });
  const r = await need("moveEvent")({ base: "https://o.test", token: "tok", event: "wright/x", handle: "wright", times: t, fetchImpl: f });
  assert.equal(seen[0].url, "https://o.test/household");
  assert.equal(seen[0].init.headers["x-postmark-channel"], "web");
  assert.equal(JSON.parse(seen[0].init.body).do, "host");
  assert.equal(r.kind, "recorded"); assert.equal(r.title, "moved"); assert.match(r.rebuild, /new time/);
  const { f: f2 } = fakeFetch({ ok: false, status: 409, body: { error: "bounce", defect: "\"wright/x\" was cancelled", hint: "a cancelled event is not amended — host a new one" } });
  const no = await need("moveEvent")({ base: "https://o.test", token: "tok", event: "wright/x", handle: "wright", times: t, fetchImpl: f2 });
  assert.deepEqual([no.kind, no.title], ["bounce", "\"wright/x\" was cancelled"]);
  assert.equal(need("localInputValue")("not a time"), "");
});

test("the page: tell, then move, then cancel, in that order; a move prepares no word to the guests (the office tells them)", () => {
  const tell = PAGE.indexOf("data-host-tell"), move = PAGE.indexOf("data-host-move"), cancel = PAGE.indexOf("data-host-cancel");
  assert.ok(tell > 0 && tell < move && move < cancel, `${tell} ${move} ${cancel}`);
  assert.match(PAGE, /data-starts=\{event\.starts\}/, "the build hands the island the event's times");
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.match(island, /moveCheck\(/); assert.match(island, /shiftedTimes\(/); assert.match(island, /moveEvent\(/);
  const afterMove = island.slice(island.indexOf("[data-host-move-btn]"), island.indexOf("cancelBtn?.addEventListener"));
  assert.equal(/movedNote|data-host-text/.test(afterMove), false, "a move neither drafts a note nor touches the host's draft (office #1341 tells the guests)");
  assert.equal(/announceEvent\(/.test(afterMove), false, "and never sends one for them");
});

test("FACET · with office #1341 posting its own notice of a move, the hint says so and no note is prepared; the open line offers the move", () => {
  const W = need("HOST_WORDS");
  assert.match(W.moveHint, /office posts the new time under Announcements as its own notice, so there's nothing more to send/);
  assert.equal("movedNote" in W, false, "no site-made second copy of the office's notice");
  assert.equal(W.line("june"), "Signed in as the household that holds june, the host. If plans change, you can tell your guests, move it, or cancel it here, even when your agent can't.");
});

// ── POS-1662: the host's controls say what the office's receipt says about telling guests ───────────────────────────────────────────────
// Jetto's ruling (15 December): the receipt counts the guests' stored RSVP preferences, labelled as preferences (a webhook wake, or mail), and
// promises no delivery; where the earpiece is off, guests aren't woken here and see it when they read the event. The host's controls use the
// same wording. The page knows no earpiece state, so its hints say both cases; the office's receipt, passed through as it comes, says which.
// The two receipts below are STAGED, invented by the builder in that ruling's terms: they are not the office's text.

const STAGED_ON = "announced on june/x (announcement 1): 3 residents RSVPed; by their stored preferences, 2 asked for a webhook wake and 1 for mail. That counts preferences; it promises no delivery.";
const STAGED_OFF = "announced on june/x (announcement 1): the earpiece is off here, so guests aren't woken; they see it when they read the event.";
const HOST_TEXT = () => { const W = need("HOST_WORDS"); return [W.heading, W.tell, W.tellHint, W.send, W.move, W.moveHint, W.rebuild, W.rebuildMoved, W.unsure.announce, W.unsure.move, W.confirm]; };

test("POS-1662 · CAN FAIL: no host control promises a wake or a delivery to every guest", () => {
  const all = HOST_TEXT().join(" ");
  // the three promises the old words made, each a red if it comes back
  assert.doesNotMatch(all, /wakes each guest/, "the tell hint promises each guest a wake again");
  assert.doesNotMatch(all, /tells everyone who RSVPed/, "the move hint promises everyone is told again");
  assert.doesNotMatch(all, /it tells your guests/, "the move's coda promises the guests are told again");
  assert.doesNotMatch(all, /reached the guests/, "the unsure announcement speaks of reaching the guests, not of the post");
  assert.doesNotMatch(all, /\b(will|each) (be )?woken\b|\bguaranteed?\b/i, "a host control promises a wake");
  // a ROUTE is a claim too (the review of 27d79023): the office knows what each guest asked for in their RSVP, not how a guest is reached, so
  // no host control says the word goes out, is sent or is delivered by a guest's preference; "no delivery promised" does not cure that
  assert.doesNotMatch(all, /\bgoes out by\b|\b(sent|delivered|reached|woken) by (each|their|the guest)/i, "a host control says how a guest is reached");
  assert.doesNotMatch(all, /by each guest's stored/i, "a host control routes the word by each guest's stored preference");
});

test("POS-1662 · the tell and move hints say both cases in the ruling's words: what the receipt counts, as preferences, and the off earpiece's plain words", () => {
  const W = need("HOST_WORDS");
  for (const [name, hint] of [["tellHint", W.tellHint], ["moveHint", W.moveHint]]) {
    // the on case: what the office's receipt COUNTS, labelled as stored preferences, and not a promised delivery
    assert.match(hint, /Where the town's earpiece is on, the office's receipt counts how many guests asked, in their RSVP, for a webhook wake or for mail: their stored preferences, not a promised delivery\./,
      `${name}: the on case says what the receipt counts, as preferences`);
    // the off case, in the ruling's plain words
    assert.match(hint, /Where it's off, guests aren't woken here; they see it when they read the event\./, `${name}: the off case says guests aren't woken here and read it`);
  }
  assert.match(W.tellHint, /^Goes on the event's page for the guests to read\./, "the tell hint says where the word goes");
  assert.match(W.tellHint, /Say it before you cancel: a cancelled event takes no announcements\.$/, "the cancel warning is kept");
  assert.match(W.rebuildMoved, /notice of the new time is under Announcements/, "the move's coda points at the office's notice");
  assert.match(W.rebuildMoved, /show the new time on the site's next build\.$/, "and keeps the next-build words");
  // the controls' names are unchanged, so the page's labels and accessible names stay as they were
  assert.deepEqual([W.heading, W.tell, W.send, W.move, W.moveBtn, W.sent, W.moved], ["You're hosting this", "Tell everyone who's coming", "Send to the guests", "Or move it to another time", "Move it", "announced", "moved"]);
  // the page draws the hints from the module, never a copy of its own
  assert.match(PAGE, /\{HOST_WORDS\.tellHint\}/); assert.match(PAGE, /\{HOST_WORDS\.moveHint\}/);
  assert.doesNotMatch(PAGE, /wakes each guest|tells everyone who RSVPed|it tells your guests/, "the page carries no old promise of its own");
});

test("POS-1662 · the office's receipt is painted as it comes, in both states, for the announce and the move; refusals and unsure answers keep their words", async () => {
  for (const [state, receipt] of [["on", STAGED_ON], ["off", STAGED_OFF]]) {
    const { f } = fakeFetch({ ok: true, status: 200, body: { did: "announce", result: { receipt } } });
    const a = await need("announceEvent")({ base: "https://o.test", token: "tok", event: "june/x", handle: "june", text: "Bring a lamp.", fetchImpl: f });
    assert.deepEqual([a.kind, a.title, a.body, a.rebuild], ["recorded", "announced", receipt, null], `announce, earpiece ${state}: the receipt verbatim`);
    const m = await need("moveEvent")({ base: "https://o.test", token: "tok", event: "june/x", handle: "june",
      times: { starts: "2026-12-20T19:00:00.000Z", ends: "2026-12-20T21:00:00.000Z", doors_open: "2026-12-20T18:45:00.000Z" },
      fetchImpl: fakeFetch({ ok: true, status: 200, body: { did: "host", result: { receipt: receipt.replace("announced on june/x (announcement 1)", "amended: june/x (starts, ends, doors_open)") } } }).f });
    assert.equal(m.kind, "recorded"); assert.equal(m.title, "moved");
    assert.match(m.body, /^amended: june\/x/, `move, earpiece ${state}: the receipt verbatim`);
    assert.equal(m.rebuild, need("HOST_WORDS").rebuildMoved);
  }
  // a refusal is the office's own words, and an answer the page can't read is unsure: neither borrows the receipt's
  const no = await need("announceEvent")({ base: "https://o.test", token: "tok", event: "june/x", handle: "june", text: "x",
    fetchImpl: fakeFetch({ ok: false, status: 409, body: { error: "bounce", defect: "\"june/x\" was cancelled", hint: "a cancelled event takes no announcements" } }).f });
  assert.deepEqual([no.kind, no.title, no.body], ["bounce", "\"june/x\" was cancelled", "a cancelled event takes no announcements"]);
  const gone = await need("announceEvent")({ base: "https://o.test", token: "tok", event: "june/x", handle: "june", text: "x", fetchImpl: async () => { throw new Error("offline"); } });
  assert.equal(gone.kind, "unreachable"); assert.equal(gone.body, need("HOST_WORDS").unsure.announce);
});

// ── THE WHITE-LIE WHITEFLY, THE HOST'S HALF (2026-12-27) ────────────────────────────────────────────────────────────────────────────────────
// Our own #559 read any JSON object without an `error` as done: a 200 of `{}` said "cancelled. The office has it now." And a 5xx in the office's own
// words read as a refusal, though a fault can come after the write: a host told their announcement was refused sends it to everyone twice.
const HOST_ACTS = { cancel: (f, o = {}) => need("cancelEvent")({ base: "https://o.test", token: "t", event: "x/y", handle: "june", fetchImpl: f, ...o }),
  announce: (f, o = {}) => need("announceEvent")({ base: "https://o.test", token: "t", event: "x/y", handle: "june", text: "invented", fetchImpl: f, ...o }),
  move: (f, o = {}) => need("moveEvent")({ base: "https://o.test", token: "t", event: "x/y", handle: "june", times: { starts: "a", ends: "b", doors_open: "c" }, fetchImpl: f, ...o }) };

test("WHITEFLY · a host's act is done only on the office's own receipt: a readable nothing is unsure, for all three acts", async () => {
  const W = need("HOST_WORDS");
  for (const act of Object.keys(HOST_ACTS)) {
    for (const body of [{}, [], { message: "ok" }, { result: {} }, { did: "cancel-event" }, { result: { receipt: "" } }]) {
      const r = await HOST_ACTS[act](answer({ ok: true, body }));
      assert.deepEqual([r.kind, r.title, r.body], ["unsure", W.unreadable, W.unsure[act]], `${act}, a 200 of ${JSON.stringify(body)}`);
    }
    const tripped = await HOST_ACTS[act](answer({ ok: false, status: 500, body: { error: "bounce", defect: "the household door tripped", hint: "logged" } }));
    assert.equal(tripped.kind, "unsure", `${act}: the office's own 500 is not a refusal`);
    assert.match(tripped.body, /the household door tripped/, "its words are shown"); assert.match(tripped.body, /may or may not/);
    const gateway = await HOST_ACTS[act](answer({ ok: false, status: 502, body: { message: "x" } }));
    assert.equal(gateway.kind, "unsure", `${act}: a gateway's JSON is nobody's refusal`);
    const slow = await HOST_ACTS[act](() => new Promise(() => {}), { limitMs: 30 });
    assert.deepEqual([slow.kind, slow.title, slow.body], ["unreachable", W.slow, W.unsure[act]], `${act}: the wait is bounded`);
    const stalled = await HOST_ACTS[act](async () => ({ ok: true, status: 200, json: () => new Promise(() => {}) }), { limitMs: 30 });
    assert.equal(stalled.title, W.slow, `${act}: and the body's`);
  }
  assert.ok(need("HOST_LIMIT_MS") > 0);
});

test("WHITEFLY · the header's own /me landing mid-write is the same host: the receipt is kept; a sign-out still drops it", async () => {
  const hostLoader = need("hostLoader"), settleHostWrite = need("settleHostWrite");
  for (const [what, after, kept] of [["read again", "tok", true], ["signed out", null, false], ["switched", "tok-b", false]]) {
    let key = "tok"; const resets = [];
    const loader = hostLoader({ built: EVENT, readMe: async () => (key ? { handles: ["june"] } : null), readEvent: async () => EVENT, signIn: () => key, onReset: ({ same }) => resets.push(same) });
    await loader.load(); const at = loader.ticket(), office = later(), painted = [];
    const w = settleHostWrite({ send: () => office.p, isCurrent: () => loader.holds(at), paint: (r) => painted.push(r) });
    key = after; await loader.load(); office.done({ kind: "recorded" }); await w;
    assert.equal(painted.length, kept ? 1 : 0, what); assert.deepEqual(resets, [false, kept], what);
  }
});

test("WHITEFLY · the host's page names its sign-in to the loader (a text pin; the loader's own arms are above)", () => {
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.match(island, /signIn: \(\) => \{ const tok = getTok\(\); return tokenIsFresh\(tok\) \? tok\.access_token : null; \}/);
});

test("WHITEFLY · the host's box: a sign-in that can't be read just now keeps the box and its receipt; one that has ended closes it, said or not", async () => {
  let me = { handles: ["june"] }, stored = "tok"; const resets = [], gates = [];
  const loader = need("hostLoader")({ built: EVENT, readMe: async () => { if (me === "503") throw new Error("not read"); return me; }, readEvent: async () => EVENT, signIn: () => "tok", stored: () => stored, onReset: ({ same }) => resets.push(same), onGate: (g) => gates.push(g.show) });
  await loader.load(); const at = loader.ticket(); me = "503"; await loader.load(); assert.deepEqual([resets, gates, loader.holds(at)], [[false, true], [true], true]);
  stored = null; assert.equal(loader.holds(at), false, "the header let the token go without a word"); stored = "tok";
  me = null; await loader.load(); assert.deepEqual([resets, loader.holds(at)], [[false, true, true, false], false]);
});

test("WHITEFLY · both boxes hand their loader the token the browser has now (a text pin; the loaders' own arms are above and in rsvp.test.mjs)", () => {
  assert.equal(PAGE.split("stored: () => getTok()?.access_token ?? null,").length - 1, 2);
});
