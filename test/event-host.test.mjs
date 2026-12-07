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

// ── FACET'S FIRST READ ON SITE #561 (2026-12-06, at c0683b47) ───────────────────────────────────────────────────────────────────────────────
// "the carried HOST_WORDS.line(h) names the host as a bare handle. Use the shared picture-and-coloured-underlined-name form there." Both arms
// fail at c0683b47: the words were one string with the handle inside, set as textContent.
test("FACET · the host's line is two halves around the host, the words unchanged", () => {
  const W = need("HOST_WORDS");
  assert.equal(typeof W.line, "undefined", "no string that carries the host's bare handle");
  assert.equal(W.lineBefore + "june" + W.lineAfter,
    "Signed in as the household that holds june, the host. If plans change, you can tell your guests, move it, or cancel it here, even when your agent can't.");
});

test("FACET · the page draws the host as the site's one mention, and the island only chooses which line shows", () => {
  const sec = PAGE.slice(PAGE.indexOf("data-host-hands"), PAGE.indexOf("data-host-open"));
  assert.match(sec, /<span data-host-line-open hidden>\{HOST_WORDS\.lineBefore\}<ResidentMention handle=\{event\.host\} \/>\{HOST_WORDS\.lineAfter\}<\/span>/);
  assert.match(PAGE, /^import ResidentMention from "@\/components\/ResidentMention\.astro";$/m);
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.equal(/HOST_WORDS\.line\(/.test(island), false, "the handle is never written into the line as text");
  assert.match(island, /showLine\(g\.open \? null : g\.line\)/);
  assert.match(island, /showLine\(HOST_WORDS\.closed\.cancelled\)/, "after a cancel the line becomes the closed words, the mention hidden");
  assert.match(island, /lineClosed\.textContent = words \?\? ""/);
});

// ── FACET'S READS OF SITE #559 AND #561 (2026-12-07, at f2a886f1 and 261b6713) ──────────────────────────────────────────────────────────────
// (1) an unreadable 200 was taken as success, and an unsure announcement told the host to check whether the event was cancelled; (2) a slow
// /me or event read after a sign-out reopened the host controls; (3) sending/moving/pending named the host by bare handle; (4) "Keep it"
// dropped keyboard focus; (5) with office #1341 telling guests of a move, the hint and the prepared note were wrong. Each arm fails at 261b6713.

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
  const first = loader.load();                      // signed in as June's household; /me is slow
  const second = loader.load();                     // the header's sign-out fires pm:lens
  mes[1].done(null);                                // no sign-in now
  mes[0].done({ handles: ["june"] });               // June's old /me lands late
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
  await new Promise((r) => setTimeout(r, 0));       // June's /me is in; her event read is pending
  who = ["someone-else"]; const second = loader.load();
  await new Promise((r) => setTimeout(r, 0));
  evs[0].done(EVENT);                               // June's event read lands after the switch
  assert.equal(await first, null);
  evs[1].done(EVENT);
  const g = await second;
  assert.deepEqual([gates.length, g.show], [1, false], "only the current sign-in's gate, and it does not hold the host");
  const painted = [];
  const office = later(); const at = loader.current();
  const w = settleHostWrite({ send: () => office.p, isCurrent: () => at === loader.current(), paint: (r) => painted.push(r) });
  loader.load(); office.done({ kind: "recorded" });
  assert.equal(await w, null); assert.equal(painted.length, 0, "the old sign-in's 'cancelled' is not painted");
});

test("FACET · the page loads the host's sign-in through hostLoader, resets on every sign-in change, and settles each write by its turn", () => {
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.match(island, /const loader = hostLoader\(\{/);
  assert.match(island, /onReset: \(\) => \{\n\s+gate = \{ show: false \}; sending = false;\n\s+hostBox\.hidden = true; confirmBox\.hidden = true; cancelBtn\.hidden = false;/);
  assert.match(island, /isCurrent: \(\) => at === loader\.current\(\)/);
  assert.equal((island.match(/await write\(/g) || []).length, 3, "announce, move and cancel");
  assert.equal(/async function load\(\)/.test(island), false);
  assert.match(island, /document\.addEventListener\("pm:lens", load\);/);
});

test("FACET · the island's own lines name the host as the site's mention, never by bare handle", () => {
  const W = need("HOST_WORDS");
  for (const k of ["sending", "moving", "pending"]) {
    assert.ok(Array.isArray(W[k]) && W[k].length === 2 && W[k].every((x) => typeof x === "string"), `${k} is [before, after]`);
  }
  assert.deepEqual(W.pending, ["asking the office to cancel this event as ", "…"]);
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.match(island, /const hostNode = \(\) => lineOpen\.querySelector\("\.rm"\)\?\.cloneNode\(true\) \?\? document\.createTextNode\(gate\.handle \?\? ""\);/);
  assert.match(island, /p\.append\(before, hostNode\(\), after\)/);
  for (const k of ["sending", "moving", "pending"]) assert.match(island, new RegExp(`paint\\(\\{ kind: "pending", who: HOST_WORDS\\.${k} \\}\\)`));
  assert.equal(/HOST_WORDS\.(sending|moving|pending)\(/.test(island), false, "no line takes the handle as text");
});

test("FACET · 'Keep it' hands keyboard focus back to 'Cancel this event'", () => {
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.match(island, /\[data-host-no\]"\)\?\.addEventListener\("click", \(\) => \{ confirmBox\.hidden = true; cancelBtn\.hidden = false; cancelBtn\.focus\(\); \}\)/);
});

test("FACET · with office #1341 telling the guests of a move, the hint says so and no note is prepared; a cancel keeps the take-back buttons", () => {
  const W = need("HOST_WORDS");
  assert.match(W.moveHint, /office tells everyone who RSVPed/);
  assert.equal(/aren't woken/.test(W.moveHint), false);
  assert.equal("movedNote" in W, false, "no site-made second copy of the office's notice");
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.match(island, /querySelectorAll\("\[data-rsvp-form\], \[data-rsvp-out\], \[data-rsvp-none\]"\)/);
  assert.equal(/\[data-rsvp-leave\]"\)\) el\.hidden/.test(island), false, "postmark#5191: a cancelled event may still be left");
});
