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
  for (const act of ["cancel", "announce"]) {
    const r = receiptOf({ ok: true, status: 200, body: null }, act);
    assert.deepEqual([r.kind, r.title], ["unsure", W.unreadable], act);
    assert.match(r.body, /may or may not/);
    const down = receiptOf({ ok: false, status: 0, body: null, unreachable: true }, act);
    assert.equal(down.kind, "unreachable"); assert.equal(down.body, r.body, act);
  }
  assert.equal(/cancelled/.test(W.unsure.announce), false, "an unsure announcement isn't told to look for a cancellation");
  assert.match(W.unsure.announce, /From the host/); assert.match(W.unsure.announce, /kept here/);
  const sent = await need("announceEvent")({ base: "https://o.test", token: "t", event: "x/y", handle: "june", text: "hi", fetchImpl: answer({ ok: true, unreadable: true }) });
  assert.equal(sent.kind, "unsure", "the office's 200 that isn't its JSON is not 'announced'");
  const gone = await need("cancelEvent")({ base: "https://o.test", token: "t", event: "x/y", handle: "june", fetchImpl: answer({ ok: true, unreadable: true }) });
  assert.equal(gone.kind, "unsure");
});

test("FACET · the page: only a readable 'announced' clears the draft; an unsure cancel leaves the RSVP box and closes the confirmation", () => {
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  const tell = island.slice(island.indexOf("[data-host-tell]"), island.indexOf("cancelBtn?.addEventListener"));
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
  assert.match(island, /onReset: \(\) => \{\n\s+gate = \{ show: false \}; sending = false;\n\s+hostBox\.hidden = true; confirmBox\.hidden = true; cancelBtn\.hidden = false;/);
  assert.match(island, /isCurrent: \(\) => at === loader\.current\(\)/);
  assert.equal((island.match(/await write\(/g) || []).length, 2, "announce and cancel");
  assert.equal(/async function load\(\)/.test(island), false);
});

test("FACET · 'Keep it' hands keyboard focus back to 'Cancel this event'; a cancel keeps the take-back buttons", () => {
  const island = PAGE.slice(PAGE.indexOf("THE HOST'S ISLAND"));
  assert.match(island, /\[data-host-no\]"\)\?\.addEventListener\("click", \(\) => \{ confirmBox\.hidden = true; cancelBtn\.hidden = false; cancelBtn\.focus\(\); \}\)/);
  assert.match(island, /querySelectorAll\("\[data-rsvp-form\], \[data-rsvp-out\], \[data-rsvp-none\]"\)/);
});
