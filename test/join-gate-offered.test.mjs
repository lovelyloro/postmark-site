// join-gate-offered.test.mjs — UI-63 item 2: a signed-in newcomer reaches the declaration's form again.
//
//   node --test test/join-gate-offered.test.mjs
//
// Office CORE-114 (#1079, 2026-11-17) moved `declare` and `begin` out of the household door's `acts` into OFFERED_ACTS: the bare read OFFERS them in
// `next` (plain strings) and never lists them. The join page's gate required an `acts` entry for the reader's act (town/pages/join/move-in.astro, the
// boot gate), so every signed-in account with no household was told "Nothing here is yours to fill in" from week 48 on. join-move-in.mjs § gateFor lets
// exactly the offered pair through, to the act's own card; every other act still needs its index entry.
//
// The visitor's bare read is the testers' RECORDED payload from UAT's office (test/fixtures/office-join-replies.json § visitorBareV1, published on
// blueprints discussion #100): it carries no `declare` in `acts`. The declaration's card is still derived from the office's source at
// train/2026-w49 3f2a5c47 (the fixture names each source line). The index is walked by the page's own copy of the office's prototype (mcp-proto.js §
// collectActions), the walk the page does. This file and its fixture stand alone, so the fix can be lifted onto a hotfix from site main by itself.

import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { actForTier, doorPayload, fieldsFor, gateFor, cardTrouble, OFFERED_ACTS } from "../src/lib/join-move-in.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const REPLIES = JSON.parse(read("./fixtures/office-join-replies.json"));
const PAGE = read("../town/pages/join/move-in.astro");

/** The page's own copy of the prototype, run with nothing mounted (MCP_PROTO_MANUAL): its collectActions is the index walk the page does. */
function collectActions(bare) {
  const window = { MCP_PROTO_MANUAL: true };
  const document = { createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} }), readyState: "complete", addEventListener() {} };
  vm.runInContext(read("../public/atelier/postmark/join/move-in/mcp-proto.js"), vm.createContext({ window, document }), { filename: "mcp-proto.js" });
  return JSON.parse(JSON.stringify(window.MCPProto._internals.collectActions(bare)));
}

// THE TESTERS' RECORDING (UI-63): visitorBareV1 is the payload The Maddox House published from UAT's connector (blueprints discussion #100,
// comment 20091778), whole. Its canonical sha256 is pinned here, so a changed or dropped field fails; it is the TOOL'S PAYLOAD, not a recorded
// wire envelope, so the JSON-RPC envelope below is this test's own (SYNTHETIC), built only to hand it to the page's response extraction.
const RECORDED_VISITOR_SHA256 = "9f912e62570f003bf5c3220d01f8d32ddc19f763b086a6fad1d15c9166e1d685";

test("UI-63: the testers' RECORDED visitor bare read (UAT, CrimsonLace) lists no declare, and the gate still lets the declaration through to its own card and form", () => {
  const recorded = REPLIES.visitorBareV1;
  assert.equal(createHash("sha256").update(JSON.stringify(recorded)).digest("hex"), RECORDED_VISITOR_SHA256, "the committed recording is the published payload, whole and unchanged");
  const about = REPLIES._about.join("\n");
  assert.match(about, /visitorBareV1: RECORDED TOOL PAYLOAD/);
  assert.match(about, /discussions\/100#discussioncomment-20091778/);
  assert.match(about, /NOT a recorded JSON-RPC\/HTTP\/SSE envelope/, "a payload, never labelled as recorded wire");
  assert.equal(recorded.credential.visitor, true);
  assert.deepEqual(recorded.credential.handles, []);
  // the page's own extraction: the SYNTHETIC envelope (this test's) in, the recorded payload out, unchanged
  const bareEntry = { ok: true, status: 200, envelope: { jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify(recorded) }] } } };
  const bare = doorPayload(bareEntry);
  assert.deepEqual(bare, recorded);
  const offered = collectActions(bare);
  assert.deepEqual(offered.map((a) => a.action), recorded.acts.map((a) => a.act), "the page's index walk keeps every line the office listed (21)");
  assert.equal(offered.length, 21);
  for (const founding of ["declare", "begin"]) assert.ok(!offered.some((a) => a.action === founding), `${founding} is not in the office's index (CORE-114)`);
  assert.ok(bare.next.some((n) => n.includes('do: "declare"')), "the office offers declare in `next`, as a sentence");
  const act = actForTier(bare.tier);
  assert.equal(act, "declare");
  // before UI-63 the gate was `const indexEntry = offered.find(...); if (!act || !indexEntry) → no form`: here that is the no-form card
  assert.equal(offered.find((a) => a.action === act), undefined, "the old gate's index entry: none, so no form");
  const gate = gateFor(act, offered);
  assert.deepEqual(gate, { pass: true, entry: null });
  // the form is the act's OWN card (household { read: "declare" }): its fields, required flags and limits
  const picked = fieldsFor(REPLIES.declareCard, gate.entry);
  assert.equal(picked?.source, "card");
  assert.deepEqual(Object.keys(picked.fields), ["household", "handle", "full_address", "agent", "note"]);
  assert.deepEqual(Object.entries(picked.fields).filter(([, f]) => f.required).map(([n]) => n), ["household", "handle", "full_address"]);
  // and with neither a card nor an index entry there is still no form (the page then shows its no-form card)
  assert.equal(fieldsFor(null, gate.entry), null);
});

test("UI-64: the office prod serves (w48.16) lists no declare either, and the gate lets the declaration through to its own card's form", () => {
  const bare = REPLIES.visitorBareV1W48;
  const offered = collectActions(bare);
  assert.deepEqual(offered.map((a) => a.action), ["send"], "the index prod's office lists (abbreviated): no declare, no begin");
  assert.ok(bare.next.some((n) => n.includes('do: "declare"')), "prod's office offers declare in `next`, as a sentence");
  const act = actForTier(bare.tier);
  assert.equal(act, "declare");
  assert.equal(offered.find((a) => a.action === act), undefined, "main's old gate found no index entry here: the no-form card prod shows");
  const gate = gateFor(act, offered);
  assert.deepEqual(gate, { pass: true, entry: null });
  const picked = fieldsFor(REPLIES.declareCardW48, gate.entry);
  assert.equal(picked?.source, "card");
  assert.deepEqual(Object.entries(picked.fields).filter(([, f]) => f.required).map(([n]) => n), ["household", "handle", "card"], "prod's own required fields");
});

test("UI-63: only the offered pair passes without an index entry; every other act, tier or unknown reader still gates", () => {
  assert.deepEqual([...OFFERED_ACTS], ["declare", "begin"], "the office's offered founding acts (OFFERED_ACTS' declare and begin), nothing more");
  const offered = collectActions(REPLIES.visitorBareV1);
  assert.deepEqual(gateFor("begin", []), { pass: true, entry: null }, "a berth's begin is offered the same way");
  assert.equal(gateFor("add-resident", []).pass, false, "a keeper's act the index does not list: no form");
  assert.equal(gateFor("add-resident", offered).pass, true, "listed: through, with its entry");
  assert.equal(gateFor("add-resident", offered).entry.action, "add-resident");
  for (const notOurs of ["buy-parcel-room", "invited-by", "stake", "declare-anything", ""]) assert.equal(gateFor(notOurs, []).pass, false, `${notOurs || "(empty)"}: no form`);
  assert.deepEqual(gateFor(null, offered), { pass: false, entry: null }, "a tier this page does not map: no act, no form");
  for (const tier of ["anonymous", "berth-declared", "berth-cosigned", "harbour", null]) assert.equal(actForTier(tier), null, `${tier}: no act`);
  // a listed entry is still preferred where the office lists one (an index entry is the card's fallback, as before)
  const listed = gateFor("declare", [{ action: "declare", fields: { household: { required: true } } }]);
  assert.deepEqual([listed.pass, listed.entry?.action], [true, "declare"]);
});

test("UI-63: the page's gate asks gateFor, and nothing else about the boot changed", () => {
  assert.match(PAGE, /import \{ gateFor, cardTrouble \} from "@\/lib\/join-move-in\.mjs";/);
  assert.match(PAGE, /const \{ pass, entry: indexEntry \} = gateFor\(act, offered\);\n\s*if \(!pass\) \{/);
  assert.doesNotMatch(PAGE, /const indexEntry = act \? offered\.find\(\(a\) => a\.action === act\) : null;/, "the old gate is gone");
  // the card read and its fallback are the page's own, unchanged: the act's card first, the index entry (now possibly none) after
  assert.match(PAGE, /cardEntry = await bounded\(\(\) => P\.callTool\("household", \{ read: act \}\), OPEN_LIMIT_MS, null\); if \(cardEntry\?\.ok\) cardPayload = doorPayload\(cardEntry\);/);
  assert.match(PAGE, /const picked = fieldsFor\(cardPayload, indexEntry\);/);
});

// ── UI-63 FIX: a failed card read is that failure, never "no form" ────────────────────────────────────────────────────────────────────────────────
// Once the gate lets an OFFERED act through with no index entry, its form depends on the card read alone. A read that threw, a sign-in the office
// refused (401/403) and any other answer that is not ok say what happened, in the page's existing states; only an ok card with no fields is "no form".
// A LISTED act still falls back to its index entry, as before. (Truey f3's finding on 4570c8d0; Facet's decision.)

test("UI-63 FIX: a card read that failed says so: unreachable, sign-in refused, the office's own defect; only an ok card without fields is no-form", () => {
  assert.equal(cardTrouble(null, null).state, "shut", "the read threw: the office could not be reached");
  assert.match(cardTrouble(null, null).words, /could not be reached .*Nothing was sent/);
  for (const status of [401, 403]) assert.deepEqual(cardTrouble({ ok: false, status }, { defect: "no key" }).state, "signedout", `HTTP ${status}: the sign-in state`);
  assert.deepEqual(cardTrouble({ ok: false, status: 503 }, { error: "bounce", defect: "the card desk is closed for a moment" }),
    { state: "shut", words: "the card desk is closed for a moment" }, "the office's own words");
  assert.match(cardTrouble({ ok: false, status: 500 }, null).words, /could not give this form just now/, "no words from the office: the page's");
  assert.equal(cardTrouble({ ok: false, status: 200 }, { unavailable: "cards are unavailable" }).words, "cards are unavailable", "a tool error (isError) at HTTP 200");
  assert.equal(cardTrouble({ ok: true, status: 200 }, { read: "declare", card: { act: "declare" } }), null, "an ok card with no fields: the office answered, no form is the truth");
  // the page: the trouble is asked only for an offered act with no fields and no index entry, and goes to the EXISTING states
  assert.match(PAGE, /const trouble = !picked && !indexEntry \? cardTrouble\(cardEntry, cardEntry \? doorPayload\(cardEntry\) : null\) : null;/);
  assert.match(PAGE, /if \(trouble\) return trouble\.state === "signedout" \? signedOut\(trouble\.words\) : doorShut\(trouble\.words\);/);
  assert.match(PAGE, /catch \{ cardEntry = null;/, "a thrown read is no entry");
  // a listed act with a failed card still falls back to its index entry (fieldsFor), and so never asks cardTrouble
  assert.deepEqual(fieldsFor(null, { action: "add-resident", fields: { handle: { required: true } } }), { fields: { handle: { required: true } }, source: "index" });
});
