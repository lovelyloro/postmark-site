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
  assert.match(island, /hostGate\(/);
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
