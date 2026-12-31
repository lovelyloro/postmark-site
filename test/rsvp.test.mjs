// rsvp.test.mjs — the RSVP form on the event page (POS-211, second half, 2026-09-25).
//
//   node --test test/rsvp.test.mjs
//
// The rules live in src/lib/rsvp.mjs and are judged here with a stubbed fetch
// standing in for the office: CI runs these. The built-page arms read
// dist-town/ when the event pages are built and SKIP when they are not
// (POS-177's guard: on the page each arm reads), and are judged against the
// committed calendar.json, whatever it holds. That is the empty calendar until
// the office's door lands, so the fixture's rendered proof is the lane's
// variant build, as calendar.test.mjs says of the first half.

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  rsvpGate, handleChoice, harnessOf, budgetOf, rsvpBody, receiptOf, submitRsvp,
  BUDGET_DEFAULT, BUDGET_MAX, OPEN_PHASES, SECRET_LINE, REBUILD_LINE,
} from "../src/lib/rsvp.mjs";
import { eventsOf, eventParams } from "../src/lib/calendar.mjs";
import { identityProvider } from "../src/lib/resident-identity.mjs";

const ROOT = join(import.meta.dirname, "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8");
const SAMPLE = JSON.parse(read("test", "fixtures", "calendar.sample.json"));
const COMMITTED = JSON.parse(read("src", "data", "postmark", "calendar.json"));
const COMING = SAMPLE.coming[0];
const PAGE = read("town", "pages", "events", "[host]", "[slug].astro");     // CORE-82: the event page lives at /events/<host>/<slug>/
// the RSVP island's own script, to its </script>: on week 52 the host's island (#559, postmark#5192) follows it on the page, with its own
// sign-in loader and writes, so a slice to the end of the file would count the host's code as the RSVP island's (the Site559 carry)
const RSVP_ISLAND = ((i) => PAGE.slice(i, PAGE.indexOf("</script>", i)))(PAGE.indexOf("THE RSVP ISLAND"));

// A stand-in for the office: records every call, answers with `answer`.
function stubFetch(answer = { status: 200, json: { did: "rsvp", result: { harness: { kind: "mail" }, budget: 6, receipt: "ok" } } }) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init?.method, headers: init?.headers, body: init?.body === undefined ? undefined : JSON.parse(init.body) });
    if (answer instanceof Error) throw answer;
    return { ok: answer.status >= 200 && answer.status < 300, status: answer.status, json: async () => answer.json };
  };
  return { calls, fetchImpl };
}

// ── which events take the form ───────────────────────────────────────────────

test("the form is offered while the event is announced, doors-open or underway, and not cancelled", () => {
  assert.deepEqual([...OPEN_PHASES], ["announced", "doors-open", "underway"]);
  for (const phase of OPEN_PHASES) assert.equal(rsvpGate({ phase, cancelled: false }).open, true, phase);
  assert.equal(rsvpGate(COMING).open, true, "the fixture's coming event");
  assert.equal(rsvpGate(SAMPLE.now[0]).open, true, "the fixture's doors-open event");
});

test("no form on an ended event, and none on a cancelled one: one line each", () => {
  const ended = rsvpGate({ ...COMING, phase: "ended" });
  assert.equal(ended.open, false);
  assert.match(ended.line, /^RSVPs closed/);
  const cancelled = rsvpGate({ ...COMING, cancelled: true });
  assert.equal(cancelled.open, false);
  assert.match(cancelled.line, /^Cancelled/);
  assert.equal(rsvpGate({ phase: "underway", cancelled: true }).open, false, "cancelled wins over an open phase");
  assert.equal(rsvpGate({ phase: "something-new" }).open, false, "a phase the site does not know takes no form");
});

// ── the resident ─────────────────────────────────────────────────────────────

test("one resident is prefilled and read-only; several are a choice with none chosen; none is no form", () => {
  assert.deepEqual(handleChoice(["wright"]), { mode: "one", handles: ["wright"], value: "wright" });
  assert.deepEqual(handleChoice(["wright", "rei"]), { mode: "several", handles: ["wright", "rei"], value: null });
  assert.equal(handleChoice([]).mode, "none");
  assert.equal(handleChoice(undefined).mode, "none");
  assert.equal(handleChoice(["wright", "wright", " "]).mode, "one", "a repeated or blank handle is not a second resident");
});

// ── the exact body ───────────────────────────────────────────────────────────

test("FALSIFIER: webhook, one resident, budget 10 posts exactly POST /household { do: rsvp, args: { event, handle, harness, budget } }", async () => {
  const { calls, fetchImpl } = stubFetch();
  const choice = handleChoice(["wright"]);
  const body = rsvpBody({ event: COMING.id, handle: choice.value, url: "https://hooks.example.net/pm", budget: "10" });
  await submitRsvp({ base: "/api", token: "tok-1", body, fetchImpl });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/household");
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].headers.authorization, "Bearer tok-1");
  assert.deepEqual(calls[0].body, {
    do: "rsvp",
    args: { event: "wright/reading-by-the-lamp", handle: "wright", harness: { kind: "webhook", url: "https://hooks.example.net/pm" }, budget: 10 },
  });
});

test("no webhook address is the guest list: event and handle only, no harness and no budget (2026-09-27)", async () => {
  const { calls, fetchImpl } = stubFetch();
  await submitRsvp({ base: "/api", token: "t", body: rsvpBody({ event: COMING.id, handle: "wright", url: "", budget: "" }), fetchImpl });
  assert.deepEqual(calls[0].body, { do: "rsvp", args: { event: COMING.id, handle: "wright" } });
  const blank = rsvpBody({ event: COMING.id, handle: "rei", url: "   ", budget: 60 });
  assert.deepEqual(blank.args, { event: COMING.id, handle: "rei" }, "a blank address is the guest list");
});

test("the webhook's field is `url`, the key the office's judgeRsvp takes; no address, no harness", () => {
  assert.deepEqual(Object.keys(harnessOf({ url: "https://a.example" })), ["kind", "url"]);
  assert.equal(harnessOf({}), null);
  assert.equal(budgetOf(null), BUDGET_DEFAULT);
  assert.equal(budgetOf("12"), 12);
  assert.equal(BUDGET_MAX, 60);
});

// ── the receipt ──────────────────────────────────────────────────────────────

test("a recorded RSVP reads the act's answer inside the door's envelope: kind, receipt, budget", async () => {
  const { fetchImpl } = stubFetch({ status: 200, json: { did: "rsvp", dispatched_to: "rsvp", result: {
    event: COMING.id, handle: "wright", harness: null, budget: 9,
    receipt: `RSVPed to ${COMING.id}: you are on the guest list`,
  } } });
  const r = await submitRsvp({ base: "/api", token: "t", body: rsvpBody({ event: COMING.id, handle: "wright" }), fetchImpl });
  assert.equal(r.kind, "recorded");
  assert.equal(r.title, "you're on the guest list");
  assert.equal(r.webhook, false);
  assert.equal(r.receipt, `RSVPed to ${COMING.id}: you are on the guest list`);
  assert.equal(r.budget, 9);
  assert.equal(r.fellBack, null);
  assert.equal(r.secret, null);
  assert.equal(r.rebuild, REBUILD_LINE);
});

test("a webhook that did not echo: on the guest list, and fell_back carried with its sentence", () => {
  const r = receiptOf({ ok: true, status: 200, json: { result: {
    harness: null, fell_back: "url did not echo the nonce", budget: 6,
    receipt: `RSVPed to ${COMING.id}: the webhook was not registered (url did not echo the nonce), so you are on the guest list with no wakes`,
  } } });
  assert.equal(r.title, "you're on the guest list");
  assert.equal(r.fellBack, "url did not echo the nonce");
  assert.match(r.receipt, /on the guest list with no wakes$/);
});

test("the secret renders only when the envelope carries it", () => {
  const note = "shown once; not shown again — keep it where your harness can read it";
  const withSecret = receiptOf({ ok: true, status: 200, json: { result: { harness: { kind: "webhook", url: "https://a.example" }, budget: 10, receipt: "r", secret: "a".repeat(64), secret_note: note } } });
  assert.equal(withSecret.secret, "a".repeat(64));
  assert.equal(withSecret.secretNote, note, "the office's own note rides with the secret");
  assert.equal(receiptOf({ ok: true, status: 200, json: { result: { harness: { kind: "webhook" }, receipt: "r", secret_note: note } } }).secretNote, "", "no secret, no note");
  for (const secret of [undefined, null, "", 42]) {
    const r = receiptOf({ ok: true, status: 200, json: { result: { harness: { kind: "webhook" }, budget: 10, receipt: "r", ...(secret === undefined ? {} : { secret }) } } });
    assert.equal(r.secret, null, `secret ${JSON.stringify(secret)} must not render`);
  }
  assert.equal(SECRET_LINE, "Copy it now; it is not shown again.");
});

test("the secret is read at harness.secret (the ruling) and at the top level (the contract's example); the harness's wins", () => {
  const inHarness = receiptOf({ ok: true, status: 200, json: { did: "rsvp", result: { harness: { kind: "webhook", url: "https://a.example", secret: "h".repeat(64) }, budget: 6, receipt: "r" } } });
  assert.equal(inHarness.secret, "h".repeat(64));
  const both = receiptOf({ ok: true, status: 200, json: { result: { harness: { kind: "webhook", secret: "h1" }, secret: "t1", receipt: "r" } } });
  assert.equal(both.secret, "h1");
  const neither = receiptOf({ ok: true, status: 200, json: { result: { harness: { kind: "webhook", secret: "" }, secret: null, receipt: "r" } } });
  assert.equal(neither.secret, null);
});

test("a bounce is the office's own words: defect as the title, hint as the body", async () => {
  const { fetchImpl } = stubFetch({ status: 422, json: { error: "bounce", defect: "a webhook url is https", hint: "got http://" } });
  const r = await submitRsvp({ base: "/api", token: "t", body: rsvpBody({ event: COMING.id, handle: "wright", kind: "webhook", url: "http://a.example" }), fetchImpl });
  assert.deepEqual(r, { kind: "bounce", title: "a webhook url is https", body: "got http://" });
  assert.equal(receiptOf({ ok: false, status: 500, json: null }).kind, "unsure", "a 500 with no words is nobody's refusal: it may have come after the write");
});

test("the office unreachable is its own answer, and it never says nothing was recorded: nobody knows that", async () => {
  const { fetchImpl } = stubFetch(new Error("offline"));
  const r = await submitRsvp({ base: "/api", token: "t", body: rsvpBody({ event: COMING.id, handle: "wright" }), fetchImpl });
  assert.deepEqual(r, { kind: "unsure", why: "silent" });
  assert.doesNotMatch(read("src", "lib", "rsvp.mjs").replace(/^\s*(\/\/|\*).*$/gm, ""), /nothing was recorded/, "the sentence is gone from the code");
});

// ── the page's island ────────────────────────────────────────────────────────

test("the event page's island posts through rsvpBody/submitRsvp and paints with textContent, never innerHTML", () => {
  const island = RSVP_ISLAND;
  assert.ok(island.length > 100, "the island is on the page");
  assert.match(island, /rsvpBody\(/);
  assert.match(island, /submitRsvp\(/);
  assert.match(island, /handleChoice\(/);
  assert.match(island, /textContent/);
  assert.equal(/innerHTML|insertAdjacentHTML|outerHTML/.test(island), false, "the office's words reach the page as markup");
  assert.equal(/\sset:html\s*=/.test(PAGE), false);
});

// ── the built pages ──────────────────────────────────────────────────────────

const DIST = join(ROOT, "dist-town");
const eventFile = (e) => { const p = eventParams(e.id); return p && join(DIST, "calendar", p.host, p.slug, "index.html"); };
const committedEvents = eventsOf(COMMITTED).filter((e) => eventParams(e.id));
const builtEvents = committedEvents.filter((e) => existsSync(eventFile(e)));
const notBuilt = committedEvents.length === 0 ? "the committed calendar holds no events" : builtEvents.length === 0 && "dist-town/calendar/<host>/<slug>/ is not built";

test("BUILT: an open event carries the form; a cancelled or ended one carries its line and no form", { skip: notBuilt }, () => {
  for (const e of builtEvents) {
    const html = readFileSync(eventFile(e), "utf8");
    const gate = rsvpGate(e);
    assert.match(html, /data-rsvp\b/, `${e.id}: no RSVP section`);
    if (gate.open) {
      assert.match(html, /data-rsvp-form/, `${e.id} is open and has no form`);
      assert.doesNotMatch(html, /data-rsvp-closed/, `${e.id} is open and says closed`);
      assert.match(html, /name="budget"[^>]*value="6"|value="6"[^>]*name="budget"/, `${e.id}: the budget does not default to 6`);
      assert.doesNotMatch(html, /name="kind"/, `${e.id}: a delivery choice is back (mail and Letta were removed 2026-09-27)`);
      assert.match(html, /data-rsvp-experimental/, `${e.id}: the webhook is not under its experimental fold`);
      assert.match(html, /data-rsvp-attend/, `${e.id}: no "how to attend" line`);
      assert.doesNotMatch(html, /value="letta"|name="conversation"/, `${e.id}: the letta choice is back (removed 2026-09-27)`);
    } else {
      assert.doesNotMatch(html, /data-rsvp-form/, `${e.id} is ${e.cancelled ? "cancelled" : e.phase} and still has a form`);
      assert.match(html, /data-rsvp-closed/, `${e.id}: closed with no line saying so`);
      assert.ok(html.includes(gate.line.replace(/'/g, "&#39;")) || html.includes(gate.line), `${e.id}: the closed line is not "${gate.line}"`);
    }
  }
});

test("the receipt carries the office's wakes_note, and nothing when it sends none", () => {
  const note = "By mail: one letter per ferry crossing …";
  assert.equal(receiptOf({ ok: true, status: 200, json: { result: { harness: null, receipt: "r", wakes_note: note } } }).wakesNote, note);
  assert.equal(receiptOf({ ok: true, status: 200, json: { result: { harness: null, receipt: "r" } } }).wakesNote, "");
});

// ── taking an RSVP back (postmark#5191) ──────────────────────────────────────
//
// A namespace import, so on a site without the change each arm fails on its own assertion rather than the file failing to load.
import * as R from "../src/lib/rsvp.mjs";
const need = (name) => { assert.equal(typeof R[name], "function", `rsvp.mjs has no ${name}`); return R[name]; };

test("TAKE BACK · the body is the office's own rsvp act with withdraw: true, and nothing else rides", async () => {
  assert.deepEqual(need("withdrawBody")({ event: "vermillion/ppsp-night-sky-with-nyx", handle: "leo-hart" }),
    { do: "rsvp", args: { event: "vermillion/ppsp-night-sky-with-nyx", handle: "leo-hart", withdraw: true } });
  const seen = [];
  const fetchImpl = async (url, init) => { seen.push({ url, init }); return { ok: true, status: 200, json: async () => ({ did: "rsvp", result: { event: "a/b", handle: "leo-hart", withdrawn: true, receipt: "withdrawn: leo-hart is off the guest list of a/b." } }) }; };
  const r = await submitRsvp({ base: "https://office.test", token: "tok", body: need("withdrawBody")({ event: "a/b", handle: "leo-hart" }), fetchImpl });
  assert.equal(seen[0].url, "https://office.test/household");
  assert.equal(seen[0].init.headers["x-postmark-channel"], "web", "the human's act is filed as the human's (office-write.mjs)");
  assert.deepEqual(JSON.parse(seen[0].init.body).args.withdraw, true);
  assert.equal(r.kind, "recorded");
  assert.equal(r.withdrawn, true);
  assert.equal(r.title, R.WITHDRAWN_TITLE ?? "(none)");
  assert.match(r.receipt, /off the guest list/);
  assert.equal(r.title === "you're on the guest list", false, "a withdrawal never reads as joining");
  assert.equal(r.rebuild, R.WITHDRAWN_REBUILD_LINE, "the coda speaks of the name leaving, not of an RSVP arriving");
});

test("TAKE BACK · a refusal is still the office's own words (not on the list, ended)", async () => {
  const r = receiptOf({ ok: false, status: 409, json: { error: "bounce", defect: "leo-hart is not on the guest list of \"a/b\"", hint: "there is nothing to take back" } });
  assert.deepEqual([r.kind, r.title, r.body], ["bounce", "leo-hart is not on the guest list of \"a/b\"", "there is nothing to take back"]);
});

test("TAKE BACK · offered only for the signed-in residents the office has on the list now; an unread list offers nothing", () => {
  const onListOf = need("onListOf"), residentsOf = need("residentsOf");
  assert.deepEqual(onListOf(["leo-hart", "pip"], ["fluffy", "leo-hart"]), ["leo-hart"]);
  assert.deepEqual(onListOf(["leo-hart", "leo-hart", " "], ["leo-hart"]), ["leo-hart"]);
  assert.deepEqual(onListOf(["pip"], ["leo-hart"]), []);
  assert.deepEqual(onListOf([], null), []);
  assert.deepEqual(residentsOf({ event: { rsvps: { total: 1, residents: ["leo-hart"] } } }), ["leo-hart"]);
  assert.deepEqual(residentsOf({ event: { rsvps: { total: 0, residents: [] } } }), []);
  assert.equal(residentsOf({ error: "bounce" }), null, "no list is unknown, never nobody");
});

test("TAKE BACK · the island asks the office for the list now, posts withdrawBody through submitRsvp, and paints text; the harness box teaches the call", () => {
  const island = RSVP_ISLAND;
  assert.match(island, /withdrawBody\(/);
  assert.match(island, /leavePainter\(/);
  assert.match(island, /readGuestList\(\{ url: eventReadUrl/);
  assert.match(island, /eventReadUrl\(officeBase\(\), event\)/);
  assert.equal(/innerHTML|insertAdjacentHTML|outerHTML/.test(island), false);
  assert.match(PAGE, /data-rsvp-leave\b/);
  assert.match(PAGE, /withdraw: true \} \}`/, "the 'RSVP from your harness' box shows the take-back call");
});

// ── FACET'S FIRST READ ON SITE #558 (2026-12-06, at ddf167d7) ───────────────────────────────────────────────────────────────────────────────
// Three page gaps: (1) a sign-out, or a sign-in with no resident, hid the form and left its take-back buttons standing, and a late read from
// the old sign-in could draw them back; (2) the buttons lived inside the open gate, so a cancelled event never offered them, though office
// #1311 lets a cancelled event be left before it ends; (3) the buttons named residents by bare handle, not the site's one mention (CORE-178).
// Each arm below FAILS on ddf167d7 (no leaveGate, no leavePainter, the block inside `gate.open`, the handle as textContent).

// A small document: just enough of the DOM for the painter and the mention to draw into.
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.dataset = {}; this.hidden = false; this.listeners = {}; this.style = { setProperty() {} }; }
  append(...xs) { for (const x of xs) this.children.push(typeof x === "string" ? { text: x } : x); }
  appendChild(x) { this.children.push(x); return x; }
  replaceChildren(...xs) { this.children = []; this.append(...xs); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
  click() { for (const f of this.listeners.click || []) f(); }
  set className(v) { this.attrs.class = v; } get className() { return this.attrs.class ?? ""; }
  set textContent(v) { this.children = [{ text: String(v) }]; }
  get textContent() { return this.children.map((c) => (c.text !== undefined ? c.text : c.textContent)).join(""); }
  querySelector(sel) { const c = sel.replace(/^\./, ""); return this.find((n) => n !== this && n.className.split(" ").includes(c)); }
  find(pred) { if (pred(this)) return this; for (const c of this.children) { const f = c instanceof El ? c.find(pred) : null; if (f) return f; } return null; }
}
const DOC = { createElement: (t) => new El(t), createTextNode: (t) => ({ text: String(t) }) };
const later = () => { let done; const p = new Promise((r) => { done = r; }); return { p, done }; };

test("FACET 1 · a sign-out (or a sign-in with no resident) clears the take-back buttons, and a list that lands after it is dropped", async () => {
  const leavePainter = need("leavePainter");
  const box = new El("div"), list = new El("div");
  const slow = later();
  const painter = leavePainter({ doc: DOC, box, list, readList: () => slow.p, onPress() {} });
  const first = painter.paint(["leo-hart"]);
  painter.clear();                                   // signed out before the office answered
  slow.done(["leo-hart"]);                           // ...the old sign-in's list arrives now
  assert.equal(await first, false, "the late list is the old sign-in's");
  assert.equal(list.children.length, 0, "no button comes back");
  assert.equal(box.hidden, true);

  const now = leavePainter({ doc: DOC, box, list, readList: async () => ["leo-hart"], onPress() {} });
  assert.equal(await now.paint(["leo-hart"]), true);
  assert.equal(list.children.length, 1); assert.equal(box.hidden, false);
  now.clear();
  assert.deepEqual([list.children.length, box.hidden], [0, true], "clear() takes every button and hides the box");
});

test("FACET 1 · of two paints, only the later one draws: an earlier sign-in's slower list can't overwrite the current one", async () => {
  const leavePainter = need("leavePainter");
  const box = new El("div"), list = new El("div");
  const answers = [later(), later()];
  let n = 0;
  const painter = leavePainter({ doc: DOC, box, list, readList: () => answers[n++].p, onPress() {} });
  const a = painter.paint(["pip"]);                  // the household that held pip
  const b = painter.paint(["leo-hart"]);             // switched households
  answers[1].done(["leo-hart"]); assert.equal(await b, true);
  answers[0].done(["pip"]); assert.equal(await a, false);
  assert.deepEqual(list.children.map((c) => c.dataset.rsvpLeaveAs), ["leo-hart"]);
});

test("FACET 1 · the page: every way out of the form (signed out, no resident) clears the buttons, and a late /me is dropped", () => {
  const island = RSVP_ISLAND;
  const show = island.slice(island.indexOf("const show = (which) =>"), island.indexOf("const line = (cls, text)"));
  assert.match(show, /if \(which !== "form"\) \{ leaver\?\.clear\(\);/, "show('out') and show('none') take the buttons too");
  assert.match(island, /const loader = signInLoader\(\{/, "the sign-in loads as turns (rsvp.mjs § signInLoader, tested below)");
  assert.match(island, /leaver: \{ clear: \(\) => leaver\?\.clear\(\), paint: \(h\) => leaver\?\.paint\(h\) \}/);
  assert.match(island, /document\.addEventListener\("pm:lens", load\);/);
});

test("FACET 2 · taking an RSVP back stays open on a cancelled event until it ends (office #1311), wider than the form's gate", () => {
  const leaveGate = need("leaveGate");
  for (const phase of OPEN_PHASES) {
    assert.equal(leaveGate({ phase, cancelled: true }).open, true, `cancelled, ${phase}`);
    assert.equal(leaveGate({ phase, cancelled: false }).open, true, phase);
    assert.equal(rsvpGate({ phase, cancelled: true }).open, false, "the form itself still closes on a cancellation");
  }
  assert.equal(leaveGate({ phase: "ended", cancelled: true }).open, false, "an ended event's list is the record");
  assert.equal(leaveGate({ phase: "ended" }).open, false);
  assert.equal(leaveGate(null).open, false);
});

// POS-1657. Office POS-1655 (in release/2026-w52) serves a cancelled event as `phase: "cancelled"`; the office still takes an RSVP back until
// `ends` (events-store.mjs withdrawRsvp). CAN FAIL: a gate that reads only OPEN_PHASES closes every cancelled event in the new shape.
test("POS-1657 · a cancelled event read as phase 'cancelled' can be left until it ends, judged at the office's read, never after", () => {
  const leaveGate = need("leaveGate");
  const at = Date.parse("2026-12-22T12:00:00Z");
  const cancelled = (ends) => ({ phase: "cancelled", cancelled: true, starts: "2026-12-22T11:00:00Z", ends });
  assert.deepEqual(leaveGate(cancelled("2026-12-22T14:00:00Z"), at), { open: true, line: R.LEAVE_LINE_CANCELLED }, "still to end: open, with the cancelled event's line");
  assert.equal(leaveGate(cancelled("2026-12-22T12:00:00Z"), at).open, false, "ending at the read: closed, as the office refuses");
  assert.equal(leaveGate(cancelled("2026-12-22T10:00:00Z"), at).open, false, "ended: closed");
  assert.equal(leaveGate(cancelled(undefined), at).open, false, "no end to judge by: closed, never assumed open");
  assert.equal(leaveGate({ phase: "cancelled", cancelled: false, ends: "2026-12-22T14:00:00Z" }, at).open, false, "the phase alone opens nothing");
  assert.equal(rsvpGate(cancelled("2026-12-22T14:00:00Z")).open, false, "and the form stays closed");
});

test("FACET 2 · the page draws the take-back block outside the open gate, by leaveGate, with the receipt beside it", () => {
  const box = PAGE.slice(PAGE.indexOf("data-rsvp data-event={event.id}"), PAGE.indexOf('<section class="cal-how'));
  const closed = box.indexOf("<p data-rsvp-closed>{gate.line}</p>");
  const leaveAt = box.indexOf("data-rsvp-leave hidden");
  assert.ok(closed > 0 && leaveAt > closed, "the block comes after the open/closed branch, not inside `gate.open`");
  assert.match(box, /\{leave\.open && \(/);
  assert.match(box, /\{\(gate\.open \|\| leave\.open\) && <div class="cal-rsvp-out" data-rsvp-receipt/);
  assert.match(PAGE, /const leave = leaveGate\(event, readAt \? Date\.parse\(readAt\) : undefined\);/, "judged at the office's read (POS-1657)");
  const island = RSVP_ISLAND;
  assert.match(island, /if \(box && \(form \|\| leaveBox\)\)/, "the island runs on a cancelled page that has buttons and no form");
  assert.match(island, /if \(!form \|\| c\.mode === "none"\) return;/, "with no form, the loader still shows the buttons; fill() has nothing to fill");
});

test("FACET 3 · each resident on a button is the page's mention, as a span inside the button; a resident the faces don't name keeps the handle", async () => {
  const leavePainter = need("leavePainter"), leaveLabelParts = need("leaveLabelParts");
  assert.deepEqual(leaveLabelParts("leo-hart", false), ["Take back my RSVP (", { handle: "leo-hart" }, ")"]);
  assert.deepEqual(leaveLabelParts("pip", true), ["Take back ", { handle: "pip" }, "'s RSVP"]);
  const box = new El("div"), list = new El("div");
  const asked = [];
  const nameOf = (h) => { asked.push(h); if (h !== "leo-hart") return null; const s = new El("span"); s.className = "rm"; s.textContent = "Leo Hart"; return s; };
  const pressed = [];
  const painter = leavePainter({ doc: DOC, box, list, readList: async () => ["leo-hart", "pip"], nameOf, onPress: (h) => pressed.push(h) });
  await painter.paint(["leo-hart", "pip"]);
  const [leo, pip] = list.children;
  assert.deepEqual(asked, ["leo-hart", "pip"]);
  assert.equal(leo.find((n) => n.tagName === "SPAN")?.className, "rm", "the mention sits inside the button");
  assert.equal(leo.find((n) => n.tagName === "A"), null, "and holds no link");
  assert.equal(leo.textContent, "Take back Leo Hart's RSVP");
  assert.equal(pip.textContent, "Take back pip's RSVP", "no face for pip: the plain handle, the honest floor");
  leo.click(); assert.deepEqual(pressed, ["leo-hart"]);
});

test("FACET 3 · the page hands the painter the site's one mention as a span, from the build's faces (the conversation's, or the cancelled page's own)", () => {
  const island = RSVP_ISLAND;
  assert.match(island, /nameOf: \(h\) => residentOf\(h, \{ link: false \}\)/);
  assert.match(island, /identityProvider\(document, \(\) => leaveFaces, \{ toFace: \(f\) => f, aliases: leaveAliases \}\)/);
  assert.match(island, /box\.dataset\.faces \? box : document\.querySelector\("\[data-ev-circles\]"\)/);
  assert.equal(/textContent = on\.length/.test(island), false, "the old bare-handle label is gone");
  assert.match(PAGE, /const leaveFaces = leave\.open && !carriesSpeakerFaces\(sections\) \? publicFaces\(/);
});

// ── FACET'S SECOND READ ON SITE #558 (2026-12-06, at dd438aa5) ──────────────────────────────────────────────────────────────────────────────
// (1) A write's success that lands after a sign-out repainted the take-back buttons from the old household's residents. Facet's replay:
// withdraw one of two residents, sign out, then the success arrives, and the other resident's button comes back. (2) The take-back line
// promised "RSVP again" on a cancelled event, which the office refuses. Each arm fails at dd438aa5 (no settleWrite, no leave.line).

test("FACET 2nd · Facet's replay: withdraw one of two, sign out, the success lands: no button comes back and no receipt is painted", async () => {
  const leavePainter = need("leavePainter"), settleWrite = need("settleWrite");
  const box = new El("div"), list = new El("div");
  let onList = ["leo-hart", "pip"];
  const painter = leavePainter({ doc: DOC, box, list, readList: async () => onList, onPress() {} });
  let turn = 1;                                       // the page's sign-in turn (load()'s loadTurn)
  const handles = ["leo-hart", "pip"];
  await painter.paint(handles);
  assert.equal(list.children.length, 2);
  const office = later(); const painted = [];
  const at = turn;
  const pending = settleWrite({ send: () => office.p, isCurrent: () => at === turn, paint: (r) => painted.push(r), repaint: () => painter.paint(handles) });
  turn++; painter.clear();                            // signed out while the office was answering
  onList = ["pip"];                                   // leo-hart is off the list now
  office.done({ kind: "recorded" });
  assert.equal(await pending, null, "the old sign-in's answer is dropped");
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual([list.children.length, box.hidden, painted.length], [0, true, 0], "no button for pip, no receipt");
});

test("FACET 2nd · a write still on its own sign-in settles as before: the receipt, and the buttons repainted only when it was recorded", async () => {
  const settleWrite = need("settleWrite");
  const seen = [];
  const run = (r) => settleWrite({ send: async () => r, isCurrent: () => true, paint: (x) => seen.push(["paint", x.kind]), repaint: () => seen.push(["repaint"]) });
  assert.deepEqual(await run({ kind: "recorded" }), { kind: "recorded" });
  await run({ kind: "bounce" });
  assert.deepEqual(seen, [["paint", "recorded"], ["repaint"], ["paint", "bounce"]]);
});

test("FACET 2nd · the page: both writes (the RSVP form and a take-back button) settle through settleWrite against the sign-in that sent them", () => {
  const island = RSVP_ISLAND;
  // one function sends both acts (the Whitefly), so there is one place to guard: both callers go through it, and nothing else posts
  assert.equal((island.match(/submitRsvp\(\{/g) || []).length, 1, "one post on the page");
  assert.equal((island.match(/await settleWrite\(\{/g) || []).length, 1);
  assert.match(island, /const mine = \+\+writes, at = loader\.ticket\(\);/, "the ticket is taken as the write is sent");
  assert.match(island, /isCurrent: \(\) => mine === writes && loader\.holds\(at\)/);
  assert.match(island, /write\(withdrawBody\(\{/); assert.match(island, /write\(rsvpBody\(\{/);
  assert.equal(/const r = await submitRsvp/.test(island), false, "no write paints its answer unguarded");
  assert.match(island, /if \(which !== "form"\) \{ leaver\?\.clear\(\); if \(receipt\) \{ receipt\.hidden = true; receipt\.replaceChildren\(\); \} \}/, "a sign-out takes a pending receipt too");
  assert.match(island, /onBegin: \(\{ same \}\) => \{ if \(same\) return; wasOn = keyboardHere\(\); sending = false;/, "a new sign-in isn't locked out by the old one's write");
});

test("FACET 2nd · a cancelled event's take-back line promises no RSVP the office would refuse", () => {
  const leaveGate = need("leaveGate");
  const open = leaveGate({ phase: OPEN_PHASES[0] });
  assert.match(open.line, /RSVP again any time before it ends/);
  const gone = leaveGate({ phase: OPEN_PHASES[0], cancelled: true });
  assert.equal(/RSVP again/.test(gone.line), false);
  assert.match(gone.line, /cancelled/);
  assert.match(gone.line, /can't take a new one/);
  assert.equal(leaveGate({ phase: "ended", cancelled: true }).line, "");
  assert.match(PAGE, /<p class="soft" data-rsvp-leave-line>\{leave\.line\}<\/p>/);
});

test("the take-back buttons are styled: the island draws them, so the scoped sheet reaches them through :global()", () => {
  // Found making the whole-page pictures (Facet's second read): Astro scopes the page's <style> by attribute, `.cal-rsvp-btn[data-astro-cid-…]`,
  // and a button the island creates carries no such attribute, so it showed as a bare browser button. Fails at dd438aa5.
  const css = PAGE.slice(PAGE.lastIndexOf("<style>"));
  assert.match(css, /\.cal-rsvp-btn, \.cal-rsvp-leave-btns :global\(\.cal-rsvp-btn\) \{/);
  assert.match(css, /\.cal-rsvp-leave-btns :global\(\.cal-rsvp-btn-quiet\) \{/);
  assert.equal(/^\s*\.cal-rsvp-btn-quiet \{/m.test(css), false, "no scoped-only rule left for a class only the island draws");
});

// ── FACET'S THIRD READ ON SITE #558 (2026-12-07, at 7601f1af) ───────────────────────────────────────────────────────────────────────────────
// "Switch A → B while A's guest-list read is pending; hold B's /me, then let A's list arrive. A's take-back button appears in B's lens until
// B's /me finishes." The fix: each load begins by clearing the buttons (signInLoader). These arms drive the caller path itself, the loader with
// a delayed /me, not just two painter calls; each fails at 7601f1af (no signInLoader).

test("FACET 3rd · Facet's replay: A's list lands while B's /me is held; no A button in B's lens, then B's own", async () => {
  const leavePainter = need("leavePainter"), signInLoader = need("signInLoader");
  const box = new El("div"), list = new El("div");
  const lists = { a: later(), b: later() };
  let lens = "a";
  const painter = leavePainter({ doc: DOC, box, list, readList: () => lists[lens].p, onPress() {} }); // each read is the list of the lens it starts in
  const reads = [];
  const leaver = { clear: () => painter.clear(), paint: (h) => { reads.push(h); return painter.paint(h); } };
  const mes = { a: later(), b: later() };
  const shown = [];
  const loader = signInLoader({ readMe: () => mes[lens].p, show: (w) => { shown.push(w); if (w !== "form") painter.clear(); }, leaver });
  const loadA = loader.load();
  mes.a.done({ handles: ["a-res"] }); await loadA;   // A signed in; A's list read is now in flight
  assert.deepEqual(reads, [["a-res"]]);
  lens = "b"; const loadB = loader.load();            // switched to B; B's /me is held
  lists.a.done(["a-res"]);                            // A's list arrives now
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual([list.children.length, box.hidden], [0, true], "no A button while B's /me is pending");
  mes.b.done({ handles: ["b-res"] }); await loadB;
  lists.b.done(["b-res"]); await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(list.children.map((c) => c.dataset.rsvpLeaveAs), ["b-res"], "then B's own button, from B's own read");
  assert.deepEqual(shown, ["form", "form"]);
  assert.equal(loader.current(), 2);
});

test("FACET 3rd · a /me that lands after a later load is dropped; no fresh sign-in shows the way in and clears the buttons", async () => {
  const signInLoader = need("signInLoader");
  const seen = [], cleared = [], painted = [];
  const mes = [later(), later()];
  let n = 0;
  const loader = signInLoader({ readMe: () => mes[n++].p, show: (w) => seen.push(w), onChoice: (c) => seen.push("choice:" + c.mode),
    leaver: { clear: () => cleared.push(1), paint: (h) => painted.push(h) }, onBegin: () => seen.push("begin") });
  const first = loader.load(), second = loader.load();
  mes[1].done(null);                                   // the second (current) load: signed out
  mes[0].done({ handles: ["a-res"] });                 // the first answers late
  assert.equal(await first, null);
  assert.equal(await second, null);
  assert.deepEqual(seen, ["begin", "begin", "out"], "the late /me painted nothing and chose nothing");
  assert.deepEqual([cleared.length, painted.length], [2, 0], "each load cleared the buttons as it began");
});

test("FACET 3rd · a sign-in with residents fills the choice, shows the form and paints its own buttons; one with none shows the way to add one", async () => {
  const signInLoader = need("signInLoader");
  const run = async (me) => { const seen = []; const l = signInLoader({ readMe: async () => me, show: (w) => seen.push(w),
    onChoice: (c) => seen.push(c.mode), leaver: { clear() {}, paint: (h) => seen.push(h) } }); await l.load(); return seen; };
  assert.deepEqual(await run({ handles: ["leo-hart"] }), ["one", "form", ["leo-hart"]]);
  assert.deepEqual(await run({ residents: [] }), ["none", "none"]);
  assert.deepEqual(await run({ visitor: true, handles: ["x"] }), ["none", "none"], "a visitor holds no resident");
});

// ── POS-1722 · KOGANE AND EMILY'S K3 NOTES (week 52's test walk, Discussion #100) ───────────────────────────────────────────────────────────
// (1) A page reader that takes only a button's own text read "Take back my RSVP ()": each button now says its visible words as its label too.
// (2) After a refresh or a sign-in, "I'm coming" stood beside "Take back my RSVP" with nothing saying the resident was already on the list.
// CAN FAIL: the first three arms fail at 76a24825 (no label, no line). The last holds the new line to the rule the buttons already keep, and fails if
// the line is written before the late-list check. The mentions here are the site's real ones, from INVENTED faces.
const FACES_1722 = { "ada-test": { name: "Ada Vale" }, "bram-test": { name: "Bram", accent: "#c7893f" }, "ada-two-test": { name: "Ada Vale" }, "long-test": { name: "L".repeat(60) } };
const mentionOf = identityProvider(DOC, () => FACES_1722, { toFace: (f) => f });
const nameOf1722 = (h) => mentionOf(h, { link: false });
// what a person sees on the button: its text without the picture's initial, which is aria-hidden
const visible = (n) => (n.text !== undefined ? n.text : n.getAttribute("aria-hidden") === "true" ? "" : n.children.map(visible).join(""));
const painted1722 = async (mine, onList, nameOf = nameOf1722) => {
  const box = new El("div"), list = new El("div"), listed = new El("p");
  let answer = onList;
  const painter = need("leavePainter")({ doc: DOC, box, list, listed, readList: async () => { if (answer instanceof Error) throw answer; return answer; }, nameOf, onPress() {} });
  await painter.paint(mine);
  return { box, list, listed, painter, say: (a) => { answer = a; }, labels: () => list.children.map((b) => b.getAttribute("aria-label")), seen: () => list.children.map(visible) };
};

test("POS-1722 · each take-back button's label is exactly the words it shows, for one resident, for several, and for one the faces don't name", async () => {
  const one = await painted1722(["ada-test"], ["ada-test", "someone-else-test"]);
  assert.deepEqual(one.labels(), ["Take back my RSVP (Ada Vale)"]);
  assert.deepEqual(one.labels(), one.seen(), "the label is the visible words");
  const two = await painted1722(["ada-test", "bram-test", "nobody-test"], ["ada-test", "bram-test", "nobody-test"]);
  assert.deepEqual(two.labels(), ["Take back Ada Vale's RSVP", "Take back Bram's RSVP", "Take back nobody-test's RSVP"], "each its own resident; no face: the plain handle, as shown");
  assert.deepEqual(two.labels(), two.seen());
  const floor = await painted1722(["ada-test"], ["ada-test"], () => { throw new Error("no faces"); });
  assert.deepEqual([floor.labels(), floor.seen()], [["Take back my RSVP (ada-test)"], ["Take back my RSVP (ada-test)"]], "a drawing that throws keeps the handle in both");
  const long = await painted1722(["long-test"], ["long-test"]);
  assert.deepEqual(long.labels(), long.seen(), "a shortened name is labelled as it is shown");
});

test("POS-1722 · two residents who show the same name still get two different labels, each beginning with the words on its button", async () => {
  const twins = await painted1722(["ada-test", "ada-two-test", "bram-test"], ["ada-test", "ada-two-test", "bram-test"]);
  assert.deepEqual(twins.labels(), ["Take back Ada Vale's RSVP (ada-test)", "Take back Ada Vale's RSVP (ada-two-test)", "Take back Bram's RSVP"]);
  twins.labels().forEach((l, i) => assert.ok(l.startsWith(twins.seen()[i]), "the visible words come first"));
});

test("POS-1722 · the line names who is already on the list, from the office's list, and goes with the buttons", async () => {
  const p = await painted1722(["ada-test", "bram-test", "ada-two-test"], ["bram-test", "ada-test"]);
  assert.equal(visible(p.listed), "Already on the guest list: Ada Vale, Bram", "only the residents the office has on the list");
  assert.equal(p.listed.find((n) => n.tagName === "A"), null, "drawn as the buttons draw them");
  p.say(["bram-test"]); await p.painter.paint(["ada-test", "bram-test"]);
  assert.equal(visible(p.listed), "Already on the guest list: Bram", "one taken back: the line follows");
  p.say([]); await p.painter.paint(["ada-test", "bram-test"]);
  assert.deepEqual([visible(p.listed), p.box.hidden], ["", true], "nobody on the list: no line");
  p.say(["ada-test"]); await p.painter.paint(["ada-test"]);
  p.say(new Error("office down")); await p.painter.paint(["ada-test"]);
  assert.deepEqual([visible(p.listed), p.box.hidden], ["", true], "a list that can't be read says nothing, never a guess");
  p.say(["ada-test"]); await p.painter.paint(["ada-test"]);
  p.painter.clear();
  assert.equal(visible(p.listed), "", "a sign-out takes the line with the buttons");
});

test("POS-1722 · a list that lands after a sign-out writes no line", async () => {
  const box = new El("div"), list = new El("div"), listed = new El("p"), slow = later();
  const painter = need("leavePainter")({ doc: DOC, box, list, listed, readList: () => slow.p, nameOf: nameOf1722, onPress() {} });
  const first = painter.paint(["ada-test"]);
  painter.clear(); slow.done(["ada-test"]);
  assert.equal(await first, false);
  assert.equal(visible(listed), "");
});

// ── THE WHITE-LIE WHITEFLY (2026-12-27): AN ANSWER THAT ISN'T CLEAR ─────────────────────────────────────────────────────────────────────────
// "nothing was recorded" was said when the RSVP was on the list; "you're on the guest list" when nobody had been added. The table below runs every
// way an answer can end against what the office really did, for both acts, one try and then another, and reads the last thing the page said against
// the guest list. THE OFFICE HERE ANSWERS IN THE REAL ONE'S ORDER (server.mjs POST /household, events-store.mjs rsvpAtOffice and withdrawRsvp): the
// sign-in first (401), then the event (409), then the list; it refuses a second take-back by name, and takes a second RSVP. Every name is invented.
// CAN FAIL at be318db: every arm (no unsureReceipt, no refresh, "nothing was recorded").

const W = R;
const WHO = "ada-listed-test", EV = "readerkeeper-test/reading-by-the-lamp-test";
const PAGE_504 = "<html>Gateway Time-out</html>";
function whiteflyOffice({ on = false } = {}) {
  const o = { on, acts: 0, listReadable: true, fault: "none", signedIn: true };
  const answer = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => { if (typeof body === "string") return JSON.parse(body); return body; } });
  o.fetch = async (url, init) => {
    if (String(url).includes("/calendar/")) {
      if (!o.listReadable) throw new TypeError("Failed to fetch");
      return answer(200, { event: { id: EV, rsvps: { total: o.on ? 1 : 0, residents: o.on ? [WHO] : [] } } });
    }
    const { args } = JSON.parse(init.body);
    if (o.fault === "never") throw new TypeError("Failed to fetch");               // the request never arrived
    if (o.fault === "page-never") return answer(504, PAGE_504);
    if (o.fault === "ok-page-never") return answer(200, PAGE_504);
    if (o.fault === "ok-empty-never") return answer(200, {});
    let out;
    if (!o.signedIn || o.fault === "early") out = [401, { error: "bounce", defect: "that sign-in has ended", hint: "sign in again" }];
    else if (args.withdraw && !o.on) out = [409, { error: "bounce", defect: `${WHO} is not on the guest list of "${EV}"`, hint: "there is nothing to take back" }];
    else { o.on = !args.withdraw; o.acts++; out = [200, { did: "rsvp", result: { event: EV, handle: WHO, act_id: o.acts, ...(args.withdraw ? { withdrawn: true } : { harness: null }), receipt: "invented receipt" } }]; }
    if (o.fault === "lost") throw new TypeError("Failed to fetch");                // it arrived, and the answer didn't
    if (o.fault === "page") return answer(504, PAGE_504);
    if (o.fault === "gateway-json") return answer(502, { message: "Internal server error" });
    if (o.fault === "tripped") return answer(500, { error: "bounce", defect: "the household door tripped", hint: "logged" });
    return answer(...out);
  };
  return o;
}
/** The page's own wiring, without the page: one box, its buttons, its doubts, its last receipt. */
function whiteflyPage(o) {
  const box = new El("div"), list = new El("div"), said = [], doubts = new Set();
  const painter = need("leavePainter")({ doc: DOC, box, list, readList: () => need("readGuestList")({ url: `https://o.test/calendar/${EV}`, fetchImpl: o.fetch }), onPress() {} });
  const press = async (act) => {
    const body = act === "leave" ? R.withdrawBody({ event: EV, handle: WHO }) : rsvpBody({ event: EV, handle: WHO });
    await R.settleWrite({ send: () => submitRsvp({ base: "https://o.test", token: "t", body, fetchImpl: o.fetch }), isCurrent: () => true, paint: (r) => said.push(r),
      repaint: () => painter.paint([WHO]), look: () => painter.refresh([WHO]), asked: need("askedOf")(body), doubts });
    await new Promise((r) => setTimeout(r, 0));
  };
  return { press, said, last: () => said.at(-1), words: () => [said.at(-1).title, said.at(-1).body, said.at(-1).note].filter(Boolean).join(" | "), buttons: () => list.children.length, painter, box, list };
}
const FAULTS = ["none", "lost", "never", "page", "page-never", "ok-page-never", "ok-empty-never", "gateway-json", "tripped", "early"];
/** Is what the page says true of the list? A plain "you're on/off the guest list" must be; nothing may say the list is what it isn't. */
function honest(p, o, why) {
  const last = p.last(), words = p.words();
  if (last.kind === "recorded" || last.kind === "settled") assert.equal(/you're off/.test(last.title) ? false : true, o.on, `${why}: "${words}" and the list says ${o.on ? "on" : "off"}`);
  if (last.kind === "unsure") {
    assert.match(last.title, /^not sure/, why);
    if (/is on it now|still has/.test(last.body)) assert.equal(o.on, true, `${why}: "${words}"`);
    if (/is off it now|doesn't have/.test(last.body)) assert.equal(o.on, false, `${why}: "${words}"`);
  }
  assert.doesNotMatch(words, /nothing was recorded|refused \(/, why);
}

test("WHITEFLY · every ending, both acts, one try after another (200 pairs, the list readable or not): the last thing said is true of the guest list, and following it gets there", async () => {
  let runs = 0;
  for (const act of ["join", "leave"]) for (const first of FAULTS) for (const second of FAULTS) for (const readable of [true, false]) {
    const o = whiteflyOffice({ on: act === "leave" }), p = whiteflyPage(o), why = `${act}: ${first}, then ${second}, list ${readable ? "readable" : "not readable"}`;
    await p.painter.paint([WHO]);
    o.listReadable = readable;
    o.fault = first; await p.press(act); honest(p, o, `${why} (after the first)`);
    if (readable) assert.equal(p.buttons(), o.on ? 1 : 0, `${why}: the button follows the list after the first`);
    o.fault = second; await p.press(act); honest(p, o, why);
    if (readable) assert.equal(p.buttons(), o.on ? 1 : 0, `${why}: and after the second`);
    // follow it: with the town well again, one more press always lands, whatever came before
    o.fault = "none"; o.listReadable = true; await p.press(act);
    assert.equal(o.on, act === "join", `${why}: one more press gets there`);
    assert.equal(p.buttons(), act === "join" ? 1 : 0, `${why}: and the button with it`);
    runs++;
  }
  assert.equal(runs, 400);
});

test("WHITEFLY · an earlier try nobody could settle isn't unsaid by a later refusal, until a receipt or a list settles it", async () => {
  const o = whiteflyOffice(), p = whiteflyPage(o);
  o.listReadable = false; o.fault = "lost"; await p.press("join");
  assert.equal(p.last().kind, "unsure"); assert.match(p.last().body, /couldn't be read either/);
  o.fault = "early"; await p.press("join");
  assert.equal(p.last().kind, "bounce"); assert.equal(p.last().title, "that sign-in has ended", "the office's words for this try");
  assert.equal(p.last().note, W.EARLIER_LINE, "and that the one before it may have gone through (it did)");
  o.listReadable = true; await p.press("join");
  assert.equal(p.last().note, undefined, "the list was read: nothing left to doubt"); assert.equal(p.buttons(), 1, "and it shows the RSVP that landed");
  o.listReadable = false; await p.press("join");
  assert.equal(p.last().note, undefined, "a refusal with no doubt behind it says only itself");
});

test("WHITEFLY · a browser that sends a dropped take-back again gets the second one's refusal: the office's words stand, and the button goes with the list", async () => {
  const o = whiteflyOffice({ on: true }), p = whiteflyPage(o);
  await p.painter.paint([WHO]); assert.equal(p.buttons(), 1);
  o.on = false;                                        // the first sending took it
  await p.press("leave");
  assert.equal(p.last().kind, "bounce"); assert.match(p.last().title, /is not on the guest list/);
  assert.equal(p.buttons(), 0);
});

test("WHITEFLY · when the list can't be read the buttons that are there stay, so there is one to press again; a sign-in's own first read still guesses nothing", async () => {
  const o = whiteflyOffice({ on: true }), p = whiteflyPage(o);
  await p.painter.paint([WHO]); const button = p.list.children[0];
  o.listReadable = false; o.fault = "lost"; await p.press("leave");
  assert.equal(p.list.children[0], button, "the same button, not a new one: the keyboard keeps its place on it");
  assert.equal(p.box.hidden, false);
  await p.painter.paint([WHO]);
  assert.equal(p.buttons(), 0, "paint(), the sign-in's read: no list, no button");
});

test("WHITEFLY · a yes is the office's receipt for the act that was asked; a no is its own 4xx; everything else is unsure", () => {
  const good = { did: "rsvp", result: { act_id: 1, receipt: "r" } }, off = { did: "rsvp", result: { act_id: 1, withdrawn: true, receipt: "r" } };
  assert.equal(receiptOf({ ok: true, status: 200, json: good, withdraw: false }).kind, "recorded");
  assert.equal(receiptOf({ ok: true, status: 200, json: off, withdraw: true }).kind, "recorded");
  assert.equal(receiptOf({ ok: true, status: 200, json: good, withdraw: true }).kind, "unsure", "asked to leave, told of a joining");
  assert.equal(receiptOf({ ok: true, status: 200, json: off, withdraw: false }).kind, "unsure", "asked to join, told of a leaving");
  for (const json of [null, undefined, [], {}, "", "ok", 1, true, { result: {} }, { result: null }, { result: [] }, { ok: true }, { did: "rsvp" }, { result: { receipt: "" } }, { result: { receipt: 7 } }])
    assert.equal(receiptOf({ ok: true, status: 200, json }).kind, "unsure", `a 200 of ${JSON.stringify(json)}`);
  for (const status of [400, 401, 403, 404, 409, 413, 422, 429]) {
    assert.equal(receiptOf({ ok: false, status, json: { error: "bounce", defect: "d", hint: "h" } }).kind, "bounce", `the office's ${status}`);
    assert.equal(receiptOf({ ok: false, status, json: null }).kind, "unsure", `somebody else's ${status}`);
    assert.equal(receiptOf({ ok: false, status, json: good }).kind, "unsure", `a receipt under a ${status} is neither`);
  }
  for (const status of [500, 502, 503, 504, 520]) for (const json of [null, { message: "x" }, { error: "bounce", defect: "d" }])
    assert.equal(receiptOf({ ok: false, status, json }).kind, "unsure", `${status} ${JSON.stringify(json)}: a fault can come after the write`);
});

test("WHITEFLY · the wait is bounded, the answer and its body both; a webhook gets longer than the office's own challenge; giving up looks at the list", async () => {
  assert.ok(W.WEBHOOK_LIMIT_MS > 10_000 + W.RSVP_LIMIT_MS, "the office gives a webhook 10 s to echo (events.mjs WEBHOOK_TIMEOUT_MS)");
  for (const [stall, fetchImpl] of [["no answer", (seen) => (_u, init) => { seen.push(init.signal); return new Promise(() => {}); }],
    ["a stalled body", (seen) => async (_u, init) => { seen.push(init.signal); return { ok: true, status: 200, json: () => new Promise(() => {}) }; }]]) {
    const seen = [];
    const r = await submitRsvp({ base: "https://o.test", token: "t", body: rsvpBody({ event: EV, handle: WHO }), fetchImpl: fetchImpl(seen), limitMs: 30 });
    assert.deepEqual(r, { kind: "unsure", why: "slow" }, stall);
    assert.equal(seen[0].aborted, true, `${stall}: the request is given up`);
    assert.equal(await need("readGuestList")({ url: "https://o.test/calendar/a/b", fetchImpl: fetchImpl(seen), limitMs: 30 }), null, `${stall}: the list read is bounded too`);
  }
  // which limit is used: the default follows the body
  const waits = []; const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => { waits.push(ms); return real(f, ms, ...a); };
  try {
    const ok = async () => ({ ok: true, status: 200, json: async () => ({ result: { receipt: "r" } }) });
    await submitRsvp({ base: "", token: "t", body: rsvpBody({ event: EV, handle: WHO }), fetchImpl: ok });
    await submitRsvp({ base: "", token: "t", body: rsvpBody({ event: EV, handle: WHO, url: "https://a.example" }), fetchImpl: ok });
  } finally { globalThis.setTimeout = real; }
  assert.deepEqual(waits, [W.RSVP_LIMIT_MS, W.WEBHOOK_LIMIT_MS]);
});

test("WHITEFLY · the header's own /me landing mid-press is the same sign-in: the office's yes is kept; a sign-out or a switch still drops it", async () => {
  const signInLoader = need("signInLoader");
  for (const [what, keyAfter, kept] of [["the same sign-in read again", "tok-a", true], ["a sign-out", null, false], ["a switch", "tok-b", false], ["a sign-out and in again", "tok-a2", false]]) {
    let key = "tok-a"; const begins = [], cleared = [];
    const loader = signInLoader({ readMe: async () => (key ? { handles: [WHO] } : null), show() {}, signIn: () => key, onBegin: (b) => begins.push(b.same), leaver: { clear: () => cleared.push(1), paint() {} } });
    await loader.load();
    const at = loader.ticket(), office = later(), painted = [];
    const w = R.settleWrite({ send: () => office.p, isCurrent: () => loader.holds(at), paint: (r) => painted.push(r.kind), repaint() {} });
    key = keyAfter; await loader.load();
    office.done({ kind: "recorded" }); await w;
    assert.equal(painted.length, kept ? 1 : 0, what);
    assert.deepEqual(begins, [false, kept], `${what}: the load says which it is`);
    assert.equal(cleared.length, kept ? 1 : 2, `${what}: another sign-in's buttons go at once; the same one's stay`);
  }
  // signed out twice in a row is nobody, never "the same"
  const nobody = signInLoader({ readMe: async () => null, show() {}, signIn: () => null }); await nobody.load(); const t = nobody.ticket(); await nobody.load();
  assert.equal(nobody.holds(t), false);
});

test("WHITEFLY · a sign-out while the list is being asked drops it too", async () => {
  const slow = later(); let here = true; const painted = [];
  const w = R.settleWrite({ send: async () => ({ kind: "unsure", why: "silent" }), isCurrent: () => here, paint: (r) => painted.push(r), repaint() {}, look: () => slow.p, asked: { act: "join", handle: WHO }, doubts: new Set() });
  await new Promise((r) => setTimeout(r, 0)); here = false; slow.done([WHO]);
  assert.equal(await w, null); assert.equal(painted.length, 0);
});

test("WHITEFLY · the press is free again as soon as a refusal is painted, not after the list is read", async () => {
  const slow = later(); const seen = [];
  const w = R.settleWrite({ send: async () => ({ kind: "bounce", title: "no", body: "" }), isCurrent: () => true, paint: () => seen.push("paint"), repaint() {}, look: () => slow.p, asked: { act: "join", handle: WHO }, doubts: new Set(), free: () => seen.push("free") });
  await new Promise((r) => setTimeout(r, 0)); assert.deepEqual(seen, ["paint", "free"]); slow.done([]); await w;
});

test("WHITEFLY · a webhook: the lost secret is said, with the way to a new one; an address the office already holds says why there's no secret", () => {
  const asked = { act: "join", handle: WHO, webhook: true };
  for (const residents of [[WHO], [], null]) assert.equal(need("unsureReceipt")({ why: "silent" }, asked, residents).note, `${W.WEBHOOK_UNSURE_LINE} ${W.WEBHOOK_AGAIN_LINE}`, "the same words whatever the list says: it can't show whose the webhook was");
  assert.equal(R.unsureReceipt({ why: "silent" }, asked, [], { canRetry: false }).note, W.WEBHOOK_UNSURE_LINE, "and nobody is told to press a form that isn't there");
  assert.equal(R.unsureReceipt({ why: "silent" }, { ...asked, webhook: false }, [WHO]).note, "");
  // one webhook a resident, for all their events: a changed address costs the secret they hold, so it's the last thing said, with what it costs
  assert.match(W.WEBHOOK_UNSURE_LINE, /^If you sent the same address your webhook already had, the secret you have still works\. If you sent a new address and the town took it for this RSVP, it made a new secret, which replaced your old one for all your events/); assert.doesNotMatch(W.WEBHOOK_UNSURE_LINE, /keep it: it still works/, "never said of every secret: a new address that landed replaced it"); assert.match(W.WEBHOOK_AGAIN_LINE, /^RSVP again with the same address\./);
  assert.match(W.WEBHOOK_AGAIN_LINE, /only a different address gets you a new one.*one webhook for all your events.*replaces the address and the secret for every one/); assert.doesNotMatch(W.WEBHOOK_UNSURE_LINE + W.WEBHOOK_AGAIN_LINE, /\?v=/);
  const note = "this webhook is already registered for you: not challenged again, and its secret is not shown again";
  assert.equal(receiptOf({ ok: true, status: 200, json: { result: { harness: { kind: "webhook" }, harness_note: note, receipt: "r" } } }).harnessNote, note);
  assert.match(RSVP_ISLAND, /if \(r\.harnessNote\) receipt\.append/);
});

test("WHITEFLY · nobody is told to press a form that isn't there (the host cancelled meanwhile)", () => {
  const gone = need("unsureReceipt")({ why: "silent" }, { act: "join", handle: WHO }, [], { canRetry: false });
  assert.doesNotMatch(gone.body, /Press/); assert.match(gone.body, /Reload/);
});

test("WHITEFLY · each of the three things that settles a doubt ends it: a receipt, a list that shows the act, a list that was read", async () => {
  for (const how of ["receipt", "settled", "list read"]) {
    const o = whiteflyOffice(), p = whiteflyPage(o);
    o.listReadable = false; o.fault = "lost"; await p.press("join"); assert.equal(p.last().kind, "unsure");
    if (how === "receipt") { o.fault = "none"; await p.press("join"); assert.equal(p.last().kind, "recorded"); }
    if (how === "settled") { o.listReadable = true; await p.press("join"); assert.equal(p.last().kind, "settled"); }
    if (how === "list read") { o.listReadable = true; o.fault = "early"; await p.press("join"); assert.equal(p.last().kind, "bounce"); }
    o.listReadable = false; o.fault = "early"; await p.press("join");
    assert.deepEqual([p.last().kind, p.last().note], ["bounce", undefined], `${how}: a later refusal has nothing earlier to speak of`);
  }
});

test("WHITEFLY · a look that lands after a sign-out draws nothing; the list is never read from a cache", async () => {
  const box = new El("div"), list = new El("div"), slow = later();
  const painter = need("leavePainter")({ doc: DOC, box, list, readList: () => slow.p, onPress() {} });
  const looking = painter.refresh([WHO]); painter.clear(); slow.done([WHO]);
  assert.deepEqual(await looking, [WHO], "it still answers what it read");
  assert.deepEqual([list.children.length, box.hidden], [0, true], "and draws no button");
  let init = null; await need("readGuestList")({ url: "https://o.test/calendar/a/b", fetchImpl: async (_u, i) => { init = i; return { ok: true, json: async () => ({ event: { rsvps: { residents: [] } } }) }; } });
  assert.equal(init.cache, "no-store", "a list from before the press would settle nothing");
});

test("WHITEFLY · a redraw keeps the keyboard: the same residents redraw nothing; when one leaves, the other's new button takes it, and with none left the page is told", async () => {
  const box = new El("div"), list = new El("div"), doc = { ...DOC, activeElement: null }; let on = [WHO, "bram-listed-test"], lost = 0;
  El.prototype.focus = function () { doc.activeElement = this; }; El.prototype.matches = () => true;
  try {
    const painter = need("leavePainter")({ doc, box, list, readList: async () => on, onPress() {}, onLost: () => { lost++; } });
    const both = [WHO, "bram-listed-test"];
    await painter.paint(both); const [ada, bram] = list.children;
    await painter.refresh(both); assert.equal(list.children[0], ada, "the same list: the same buttons"); assert.equal(list.children[1], bram);
    bram.focus(); on = ["bram-listed-test"]; await painter.refresh(both);
    assert.equal(list.children.length, 1); assert.notEqual(list.children[0], bram, "control: redrawn, its words change when it stands alone");
    assert.equal(doc.activeElement, list.children[0], "Bram's new button has the keyboard"); assert.equal(lost, 0);
    on = []; await painter.refresh(both); assert.equal(lost, 1, "nobody left: the page says where the keyboard goes");
  } finally { delete El.prototype.focus; delete El.prototype.matches; }
});

test("WHITEFLY · the page hands settleWrite what it needs (text pins, each for a piece the browser arms don't reach)", () => {
  assert.match(RSVP_ISLAND, /asked: askedOf\(body\), doubts,/); assert.match(RSVP_ISLAND, /canRetry: \(\) => !!form && !form\.hidden,/);
  assert.match(RSVP_ISLAND, /onBegin: \(\{ same \}\) => \{ if \(same\) return; wasOn = keyboardHere\(\); sending = false; doubts\.clear\(\); unclear = null; if \(receipt\) \{ receipt\.hidden = true; receipt\.replaceChildren\(\); \} \}/, "another sign-in keeps nothing of the last one's");
  assert.match(RSVP_ISLAND, /const keep = unclear;\n\s*show\("out"\); if \(keep\) paint\(keep\);/, "a press with a lapsed sign-in keeps the unsure note beside Sign in");
  assert.match(RSVP_ISLAND, /signIn: \(\) => \{ const tok = getTok\(\); return tokenIsFresh\(tok\) \? tok\.access_token : null; \}/);
});

test("WHITEFLY · not read is not signed out: a failed re-read of the same sign-in changes nothing on the page; the office's 401 ends it, and so does a token the browser has let go of without a word", async () => {
  const signInLoader = need("signInLoader");
  const make = () => { const s = { key: "tok-a", stored: "tok-a", me: { handles: [WHO] }, shown: [], begins: [], cleared: 0, painted: 0 };
    s.loader = signInLoader({ readMe: async () => { if (s.me === "503") throw new Error("not read"); return s.me; }, show: (w) => s.shown.push(w), signIn: () => s.key, stored: () => s.stored, onBegin: (b) => s.begins.push(b.same), leaver: { clear: () => s.cleared++, paint: () => s.painted++ } }); return s; };
  const s = make(); await s.loader.load(); const at = s.loader.ticket(); s.me = "503"; await s.loader.load(); await s.loader.load();
  assert.deepEqual([s.shown, s.begins, s.cleared, s.loader.holds(at)], [["form"], [false, true, true], 1, true], "the form, the receipt and the buttons stay, and an answer on its way still lands");
  s.me = null; await s.loader.load(); assert.deepEqual([s.shown.at(-1), s.begins.at(-1), s.loader.holds(at)], ["out", false, false], "a 401 is an end");
  const first = make(); first.me = "503"; await first.loader.load(); assert.deepEqual(first.shown, ["out"], "a sign-in never read has nothing to keep, and the page isn't left blank");
  await first.loader.load(); assert.deepEqual(first.shown, ["out", "out"]); first.me = { handles: [WHO] }; await first.loader.load(); assert.equal(first.shown.at(-1), "form");
  const other = make(); await other.loader.load(); other.key = other.stored = "tok-b"; other.me = "503"; await other.loader.load(); assert.equal(other.shown.at(-1), "out", "another sign-in that can't be read keeps nothing of the last one's");
  // the page's header forgets a 401'd token and says nothing; an hour that runs out mid-press forgets nothing
  const quiet = make(); await quiet.loader.load(); const t = quiet.loader.ticket(); quiet.key = null; assert.equal(quiet.loader.holds(t), true, "run out: still that person's answer"); quiet.stored = null; assert.equal(quiet.loader.holds(t), false, "let go: nobody's"); quiet.stored = "tok-b"; assert.equal(quiet.loader.holds(t), false);
});

test("WHITEFLY · the page's own sentences carry the name apart from the words, so it can be drawn as the site's one mention; the office's never do", () => {
  for (const act of ["join", "leave"]) for (const residents of [[WHO], [], null]) { const r = need("unsureReceipt")({ why: "tripped", defect: `about ${WHO}` }, { act, handle: WHO }, residents);
    if (residents === null) { assert.deepEqual([r.who, r.words], [undefined, undefined], "a sentence with no place for the name carries none to draw"); assert.equal(r.body.split(WHO).length - 1, 1, "the name only where the office put it"); continue; }
    assert.equal(r.who, WHO); assert.equal(r.words(WHO), r.body); const cut = r.words("\u0000").split("\u0000"); assert.equal(cut.length, 2, "named once"); assert.ok(cut[0].includes(`about ${WHO}`), "the office's words are left as they came"); }
  assert.equal(receiptOf({ ok: false, status: 409, json: { error: "bounce", defect: `${WHO} is not on the list` } }).words, undefined);
});
