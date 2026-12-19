// freshness-live.test.mjs — what the hand-poll is allowed to claim.
//
//   node --test test/freshness-live.test.mjs
//
// THE LAW THESE ASSERT, verbatim from its source:
//
//   LOGOS/INDEX.md § the atomic laws, 5 — "A rendering may say less than its
//   source, never other." The whole design of the poll answers this clause: it
//   refreshes the pane and the profile's plain strings, and it REPORTS the
//   prose rather than repainting it, because repainting markdown client-side
//   would need a second renderer and a second renderer is a second answer. So
//   the sentences below are the surface under test — a poll that overclaims is
//   the failure mode, not a poll that says too little.
//
//   LOGOS/reads-and-affordances.md § the decoupling — "every READ is a
//   projection with a policy". The static page is one projection and the live
//   poll is another; the poll's job is to make the difference legible, which is
//   why the office's `settled_as_of` is quoted back rather than swallowed.
//
// THE ONE THAT MATTERS MOST is L3. The site and the office ride their own
// trains and either may land first, so a live office that does not stamp
// freshness is not hypothetical — it is the state of the world for as long as
// the two releases are apart. The tempting bug is to fold that into "nothing
// has moved", which is a page reporting an all-clear it never received.

import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import { describePoll, describeFailure, movedFields, PAPER_LABEL, TENSE_PHRASE, pollOffice, POLL_TIMEOUT_MS } from "../src/lib/freshness.mjs";

const stamp = (fields, extra = {}) => ({ freshness: { tense: "written", settled_as_of: "abc123def456", fields, ...extra } });
const settledCard = () => stamp({
  "address.body": { tense: "settled", act: "address-body" },
  "address.data": { tense: "settled", act: "address-fields" },
  home: { tense: "settled", act: "home" },
  profile: { tense: "settled", act: "profile" },
  window_state: { tense: "settled", act: "window" },
}, { tense: "settled" });

// ═══════════════════════════════════════════════════════════════════════════

test("L1 · a poll that found nothing says so, and names the record it agrees with", () => {
  const said = describePoll(settledCard(), { paneReloaded: true });
  assert.equal(said.cls, "ok");
  assert.match(said.text, /^Polled just now/, "the founder's word for the top rung, said literally");
  assert.match(said.text, /nothing has moved/);
  assert.match(said.text, /record abc123de\b/, "the sha is quoted back so the claim is checkable");
  assert.doesNotMatch(said.text, /settled/,
    "a settled field is one that did not move — the line never lists the fields that are fine");
});

test("L2 · a poll that found movement names each paper AND its tense, never one without the other", () => {
  const said = describePoll(stamp({
    "address.body": { tense: "settled", act: "address-body" },
    "address.data": { tense: "settled", act: "address-fields" },
    home: { tense: "written", act: "home" },
    profile: { tense: "settled", act: "profile" },
    window_state: { tense: "pending", act: "window", seq: 41 },
  }), { paneReloaded: true });

  assert.equal(said.cls, "warn");
  assert.match(said.text, /2 things have moved/);
  assert.match(said.text, /their home page \(already in the record, not yet in the page\)/);
  assert.match(said.text, /their window \(made at the door, settling at the next ferry crossing\)/);
  assert.match(said.text, /The window above has been reloaded and is current\./,
    "the pane is the one thing the poll genuinely made current — it may say so, and only when it did");
  assert.match(said.text, /still the baked copy/,
    "and it must say what it did NOT repaint, or a visitor reads a stale paragraph as fresh");

  // …and it must not claim a reload it did not perform.
  const unopened = describePoll(stamp({ home: { tense: "written", act: "home" } }), { paneReloaded: false });
  assert.doesNotMatch(unopened.text, /reloaded/);
  assert.match(unopened.text, /1 thing has moved/, "one is singular");
});

test("L3 · AN OFFICE THAT DOES NOT STAMP is its own answer, never an all-clear", () => {
  for (const card of [{}, { freshness: null }, { freshness: {} }, null, undefined]) {
    const said = describePoll(card, { paneReloaded: true });
    assert.match(said.text, /does not stamp freshness yet/,
      `an office with no stamp must say so — got: ${said.text}`);
    assert.doesNotMatch(said.text, /nothing has moved/,
      "THE FALSIFIER: folding 'cannot tell' into 'nothing moved' is a page reporting an all-clear it never received");
    assert.equal(said.cls, null, "not green — the poll learned nothing to be green about");
  }
});

test("L4 · a paper the office grows and this file has not learned is still NAMED, never dropped", () => {
  const said = describePoll(stamp({ doorplate: { tense: "written", act: "doorplate" } }));
  assert.match(said.text, /1 thing has moved since this page was built: doorplate \(already in the record/,
    "an unnamed change is still a change; dropping it would make the line read 'nothing moved'");
  assert.equal(said.cls, "warn");

  // the same for a rung this file has not learned
  const rung = describePoll(stamp({ profile: { tense: "hearsay" } }));
  assert.match(rung.text, /their profile \(hearsay\)/);
});

test("L5 · movedFields is the whole filter, and it holds nothing back", () => {
  assert.deepEqual(movedFields(null), []);
  assert.deepEqual(movedFields({}), []);
  assert.deepEqual(movedFields({ fields: {} }), []);
  assert.deepEqual(movedFields({ fields: { profile: { tense: "settled" } } }), []);
  assert.deepEqual(movedFields({ fields: { profile: {} } }), [],
    "a field with no tense at all is not evidence of movement — the office always stamps one");
  assert.equal(movedFields({ fields: {
    "address.body": { tense: "written" }, "address.data": { tense: "pending" },
    home: { tense: "settled" }, profile: { tense: "written" }, window_state: { tense: "pending" },
  } }).length, 4);
});

test("L6 · a poll that FAILED leaves the page standing and says which way it went", () => {
  const said = describeFailure(new Error("the office answered 503"));
  assert.equal(said.cls, "warn");
  assert.match(said.text, /the office answered 503/, "the reason is quoted, not summarised into 'something went wrong'");
  assert.match(said.text, /Nothing on this page has changed/,
    "THE FALSIFIER: a failed poll that read like a successful one would be the worst outcome of all — a visitor trusting a stale page BECAUSE they refreshed it");
  assert.doesNotMatch(said.text, /Polled just now/, "nothing was polled");
  assert.match(describeFailure(undefined).text, /\(network\)/, "and a throw with no message still names a cause");
});

test("L7 · every rung the office can stamp has a phrase, and `settled` deliberately has none", () => {
  // The office's rungs are settled / written / pending (paper-fresh.mjs § TENSE).
  assert.deepEqual(Object.keys(TENSE_PHRASE).sort(), ["pending", "written"]);
  assert.equal(TENSE_PHRASE.settled, undefined,
    "settled has no phrase because it is never said out loud — see L1");
  // and every field the office composes today is named for a human
  for (const field of ["address.body", "address.data", "home", "profile", "window_state"])
    assert.ok(PAPER_LABEL[field], `${field} is a paper the office stamps and this map must name it`);
});

// ── THE ALL-CLEAR CICADA: the all-clear names what it checked ─────────────────────────────────────────────────────────
//
// The report (2026-12-11, 00:06Z): six minutes after a crossing delivered eight letters to a resident, Poll the office on that
// resident's page answered "nothing has moved", on a page whose received count and bell still showed the earlier crossing. The
// office's freshness stamp covers papers only; the sentence read as an all-clear on the whole page. Same law as above: a poll
// that overclaims is the failure mode.

function cicada(describe) {
  const said = describe(settledCard(), { paneReloaded: true });
  assert.equal(said.cls, "ok");
  assert.match(said.text, /on their papers \(card, home page, profile and window\) nothing has moved/,
    "the all-clear names the papers it looked at, so it is not read as an all-clear on the whole page");
  assert.match(said.text, /Letters aren't part of this check/, "and says, once, that the mail is not");
  assert.match(said.text, /On those papers, the office is serving exactly what this page was built from/,
    "the middle sentence is scoped to the papers too, so no sentence of the all-clear stands as a claim about the whole page");
  assert.match(said.text, /record abc123de\b/, "the record is still quoted back");
  return true;
}

test("THE ALL-CLEAR CICADA · an all-clear names its papers and says letters aren't checked", () => {
  cicada(describePoll);
});

test("THE ALL-CLEAR CICADA · a poll that found movement is unchanged (it names fields, and claims nothing about mail)", () => {
  const said = describePoll(stamp({ home: { tense: "written", act: "home" } }), { paneReloaded: false });
  assert.equal(said.cls, "warn");
  assert.doesNotMatch(said.text, /nothing has moved/);
});

test("THE ALL-CLEAR CICADA · the poll's answer is a status message: a screen reader hears it without moving focus (WCAG 4.1.3)", () => {
  const page = readFileSync(new URL("../town/components/Household.astro", import.meta.url), "utf8");
  const line = page.match(/<p [^>]*data-fresh-line=\{t\.handle\}[^>]*>/);
  assert.ok(line, "the poll's answer line is where this test expects it");
  assert.match(line[0], /role="status"/, "the line that says what the poll found is announced, not only drawn");
});

// ── THE POLL GIVES UP: a slow office ends in the honest failure line, never a locked button ─────────────────────────────
//
// The report (2026-12-15, ~19:07 UTC): with the office slow, Poll the office sat on "Asking the office…" for more than four
// minutes, its button locked, because the request had no limit and a request that never settles never reaches describeFailure.
// The town's own read of the same door (page-fallback.mjs) gives up after eight seconds; the poll now does the same. Every office
// here is invented and every wait is short.


// an office that never answers, unless the request is aborted (as a real fetch would be)
const silentOffice = (log = {}) => (url, opts = {}) => new Promise((_, reject) => {
  log.signal = opts.signal;
  opts.signal?.addEventListener("abort", () => { log.aborted = true; reject(Object.assign(new Error("aborted"), { name: "AbortError" })); });
});
// an office that answers its headers, then never sends the body
const stallingOffice = () => async () => ({ ok: true, status: 200, json: () => new Promise(() => {}) });

test("THE POLL GIVES UP · an office that never answers ends in the failure line within the limit, and the request is aborted", async () => {
  const log = {};
  const started = Date.now();
  await assert.rejects(pollOffice("https://office.test/api/residents/moss", silentOffice(log), 60),
    (e) => e.name === "TimeoutError" && /^waited \d+ seconds$/.test(e.message));
  assert.ok(Date.now() - started < 1000, "it gave up near its limit, not minutes later");
  assert.ok(log.signal, "the request carried an abort signal");
  assert.equal(log.aborted, true, "and the browser's request was aborted, not left hanging");
  const said = describeFailure(Object.assign(new Error(`waited ${Math.round(POLL_TIMEOUT_MS / 1000)} seconds`), { name: "TimeoutError" }));
  assert.equal(said.text, "The office didn't answer (waited 8 seconds). Nothing on this page has changed — try again in a moment.");
  assert.equal(said.cls, "warn");
});

test("THE POLL GIVES UP · an office that answers its headers and then stalls is bounded too", async () => {
  await assert.rejects(pollOffice("https://office.test/api/residents/moss", stallingOffice(), 60), (e) => e.name === "TimeoutError");
});

test("THE POLL GIVES UP · a prompt office is unchanged: the card comes back, a non-OK answer names its status", async () => {
  const card = { handle: "moss", freshness: { tense: "settled", fields: {} } };
  assert.deepEqual(await pollOffice("u", async () => ({ ok: true, status: 200, json: async () => card }), 1000), card);
  await assert.rejects(pollOffice("u", async () => ({ ok: false, status: 503, json: async () => ({}) }), 1000), /the office answered 503/);
});

test("THE POLL GIVES UP · the limit is the town's own for this door, and the page's poll goes through it", () => {
  assert.equal(POLL_TIMEOUT_MS, 8000, "the same eight seconds page-fallback.mjs gives the same read");
  const page = readFileSync(new URL("../town/components/Household.astro", import.meta.url), "utf8");
  const island = page.slice(page.indexOf('import { describePoll'), page.indexOf("describeFailure(error);"));
  assert.match(island, /pollOffice\(`\$\{API\}\/residents\//, "the poll's request is the bounded one");
  assert.doesNotMatch(island, /await fetch\(`\$\{API\}\/residents\//, "and no unbounded request to the same door is left beside it");
});

// THE FLIPS: each removes one piece of the bound from a copy of freshness.mjs; the matching oracle must go red, not hang.
const FRESHNESS = () => readFileSync(new URL("../src/lib/freshness.mjs", import.meta.url), "utf8");
const loadVariant = async (text) => import("data:text/javascript;base64," + Buffer.from(text).toString("base64"));
const settlesWithin = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error(`still waiting after ${ms} ms`), { name: "AssertionError" })), ms))]);
// Each oracle resolves "caught" only when the variant is still waiting (or did not abort) where the fix would have given up.
const hangs = (variant, office) => settlesWithin(variant.pollOffice("u", office, 60), 1000)
  .then(() => { throw new Error("answered"); }, (e) => { if (e.name === "AssertionError") throw e; throw new Error("gave up"); });
const neverAborts = async (variant) => {
  const log = {};
  await variant.pollOffice("u", silentOffice(log), 60).catch(() => {});
  assert.equal(log.aborted, true, "the browser's request is aborted at the limit");
};
const GIVES_UP = [
  ["no-limit", "}, ms);\n  });", "}, 1e9); timer.unref?.();\n  });", "the poll has no working limit (the office never answers)", (v) => hangs(v, silentOffice())],
  ["body-unbounded", "try { return await Promise.race([ask, limit]); }", "try { limit.catch(() => {}); return await ask; }", "the limit only aborts, so a body that stalls past the abort is waited on forever", (v) => hangs(v, stallingOffice())],
  ["no-abort", "      if (ctl) ctl.abort();\n", "", "the poll gives up but leaves the browser's request running", neverAborts],
];
for (const [label, from, to, why, oracle] of GIVES_UP) {
  test(`FLIP ${label}: red where ${why}`, async () => {
    const text = FRESHNESS();
    assert.ok(text.includes(from), `the flip's anchor is still in freshness.mjs: ${label}`);
    const variant = await loadVariant(text.split(from).join(to));
    await assert.rejects(oracle(variant), (e) => e?.name === "AssertionError", `${label} must be caught`);
  });
}

test("THE POLL GIVES UP · a keyboard press keeps the reader's place: focus comes back to the button when it unlocks (WCAG 2.4.3)", () => {
  const page = readFileSync(new URL("../town/components/Household.astro", import.meta.url), "utf8");
  const handler = page.slice(page.indexOf('button.addEventListener("click", async () => {', page.indexOf("data-fresh-poll")), page.indexOf("describeFailure(error);") + 400);
  const remembered = handler.indexOf("const hadFocus = document.activeElement === button;");
  const disabled = handler.indexOf("button.disabled = true;");
  assert.ok(remembered >= 0 && remembered < disabled, "whether the button had focus is read before disabling it (a disabled button drops focus)");
  const finallyAt = handler.indexOf("} finally {");
  const unlock = handler.indexOf("button.disabled = false;", finallyAt);
  const back = handler.indexOf("if (hadFocus && lost) button.focus();", finallyAt);
  assert.ok(finallyAt >= 0 && unlock > finallyAt && back > unlock, "after the button unlocks, a lost focus goes back to it, on every ending");
  assert.match(handler, /const lost = !document\.activeElement \|\| document\.activeElement === document\.body;/,
    "only a LOST focus is moved: a reader who has tabbed elsewhere meanwhile is left where they are");
});
