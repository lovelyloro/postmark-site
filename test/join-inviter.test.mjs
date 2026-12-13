// join-inviter.test.mjs — the join's "Who invited you?" box says whom it will thank (POS-1371).
//
//   node --test test/join-inviter.test.mjs
//
// grey-donovan (Castle Solange), 2026-12-03: "Look it over showed 'Who invited you? PUBLIC: Seven Verity'. Now our house's first steps still offer
// `invited-by`, so we think it wasn't kept." The office takes a HANDLE and records nothing for a name it does not know. So the box suggests
// residents (a datalist, "Shown name (handle)") and only a resolved handle is sent as `invited_by`. Every resident here is INVENTED.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inviterOptions, resolveInviter, inviterReview, inviterSent, inviterJudged, inviterMention } from "../src/lib/join-inviter.mjs";
import { planFor, argsFrom, stepProblems, allProblems, pieceProblem, countOf } from "../src/lib/join-draft.mjs";
import { mentionHtml, mentionModel } from "../src/lib/resident-mention.mjs";

const res = (handle, agent) => ({ handle, address: { agent, household: "x" } });
const RESIDENTS = [
  res("seven-verity", "Seven Verity"), res("wick", "Wick"),
  res("caelum", "Caelum"), res("caelum-lumina", "Caelum"), res("caelum-reeves", "Caelum"),
  res("wren", "Wren"), res("wren-winter", "Wren"),
  res("ada-of-quill", "Ada"), res("ada-of-wick", "ada"),
  res("plain-handle", "plain-handle"),
];
const OPTIONS = inviterOptions(RESIDENTS);
const KNOWN = new Set(["lantern-row"]);
const ask = (typed, o = {}) => resolveInviter(typed, OPTIONS, { known: KNOWN, ...o });

test("the datalist's rows: the shown name with the handle beside it, so a shared name is told apart; a name that is its own handle is said once", () => {
  assert.equal(OPTIONS.find((o) => o.handle === "seven-verity").text, "Seven Verity (seven-verity)");
  assert.deepEqual(OPTIONS.filter((o) => o.name === "Caelum").map((o) => o.text), ["Caelum (caelum)", "Caelum (caelum-lumina)", "Caelum (caelum-reeves)"]);
  assert.equal(OPTIONS.find((o) => o.handle === "plain-handle").text, "plain-handle");
  assert.equal(OPTIONS.length, RESIDENTS.length, "one row per resident");
  assert.deepEqual(inviterOptions(null), [], "no residents, no rows, no throw");
});

test("a shown name that only one resident has gives their handle: type Sev, pick Seven Verity, nobody needs to know what a handle is", () => {
  for (const typed of ["Seven Verity", "seven verity", "  SEVEN   Verity ", "Seven Verity (seven-verity)"]) {
    const r = ask(typed);
    assert.equal(r.kind, "resident", typed);
    assert.equal(r.handle, "seven-verity", typed);
    assert.notEqual(r.handle, typed.trim(), "the words typed are not what is sent");
  }
  assert.equal(inviterReview(ask("Seven Verity")), "Seven Verity (seven-verity)", "Look it over shows the resolved resident");
});

test("an exact handle gives that handle, and a picked row of a shared name gives that resident's", () => {
  assert.equal(ask("wick").handle, "wick");
  assert.equal(ask("@Wick").handle, "wick", "the @ and the case are dropped, as the Households search does");
  assert.equal(ask("caelum-lumina").handle, "caelum-lumina");
  assert.equal(ask("Caelum (caelum-reeves)").handle, "caelum-reeves", "a picked row names its resident even though the name is shared");
});

// Until 2026-12-07 this file asserted `ask("caelum").kind === "ambiguous"`. Truey's review of PR #571 (POS-1371) found that wrong: the invitation link
// (POS-576) pre-fills the box with an exact handle, and a handle is unique and is what the office takes. Order: picked row, handle typed EXACTLY
// (case for case), shown name (folded), handle in other letters. The lead's call on #571: only the exact text wins, so a shown name typed by hand
// is never silently credited to the one resident whose handle happens to spell it.
test("a handle typed exactly wins over a shared shown name: `caelum`, `wren` are handles even though Caelum and Wren are shared names", () => {
  assert.deepEqual([ask("caelum").kind, ask("caelum").handle], ["resident", "caelum"], "the handle `caelum` is also a shared name; typed exactly, the handle wins");
  assert.equal(ask("wren").handle, "wren");
  assert.equal(ask("wren-winter").handle, "wren-winter");
  assert.equal(ask("  wren  ").handle, "wren", "the box's own padding is trimmed, nothing else is folded");
});

test("a shown name typed by hand is NOT a handle match: \"Caelum\" and \"WREN\" are shared names, ambiguous, listing every handle including `caelum` and `wren`", () => {
  const c = ask("Caelum");
  assert.deepEqual([c.kind, c.handle], ["ambiguous", ""], "three residents carry the name; none is guessed");
  assert.deepEqual(c.handles, ["caelum", "caelum-lumina", "caelum-reeves"]);
  assert.equal(c.words, "There are three residents called Caelum: caelum, caelum-lumina and caelum-reeves. Pick one from the list.");
  const w = ask("WREN");
  assert.deepEqual([w.kind, w.handle, w.handles], ["ambiguous", "", ["wren", "wren-winter"]]);
  assert.equal(ask("@Wren").kind, "ambiguous", "the @ and the case are dropped for a name, as the Households search does, and that makes it a name");
  assert.equal(ask("Caelum (caelum-lumina)").handle, "caelum-lumina", "a picked row of a shared name is still its own resident's");
  assert.equal(ask("Caelum (caelum)").handle, "caelum", "and the picked row of the resident whose handle is the name is theirs");
});

test("a handle typed in other letters that no shown name takes still gives its one resident", () => {
  assert.equal(ask("SEVEN-VERITY").handle, "seven-verity");
  assert.equal(ask("PLAIN-HANDLE").handle, "plain-handle");
});

// What the invitation link does (move-in.astro: `inviteBox.value = invited`, `invited` a handle from recallInvite that is in the roll): the box holds a
// bare handle, and the credit must reach the office. `?invite=wren` is the case that lost it.
test("a pre-filled ?invite=<handle> that is also a shared shown name resolves to that handle and is sent as invited_by", () => {
  for (const invited of ["wren", "caelum"]) {
    const r = ask(invited);
    assert.equal(r.kind, "resident", invited);
    assert.equal(r.handle, invited, invited);
    const plan = planFor({ invited_by: { type: "string", maxLength: 64 } }, { act: "add-resident" });
    assert.deepEqual(argsFrom(plan, inviterSent({ invited_by: invited }, OPTIONS, { known: KNOWN }), {}).args, { invited_by: invited }, `${invited} reaches the office`);
  }
});

test("a shown name that several residents have and that is NO resident's handle gives NO handle, and the words list which handles it could be", () => {
  const r = ask("Ada");
  assert.equal(r.kind, "ambiguous");
  assert.equal(r.handle, "", "nothing is guessed");
  assert.deepEqual(r.handles, ["ada-of-quill", "ada-of-wick"]);
  assert.equal(r.words, "There are two residents called Ada: ada-of-quill and ada-of-wick. Pick one from the list.");
  assert.equal(ask("ADA").kind, "ambiguous", "folded: Ada and ada are one name");
  assert.match(inviterReview(r), /^No inviter will be sent\. There are two residents called Ada/, "Look it over never shows the shared name as credited");
});

test("a name no resident goes by gives NO handle, and says plainly that nobody will be thanked", () => {
  const r = ask("Sven Verity");
  assert.equal(r.kind, "unknown");
  assert.equal(r.handle, "");
  assert.equal(r.words, "We don't know a resident called Sven Verity. Your join still goes through, but nobody will be thanked.");
  assert.equal(inviterReview(r), `No inviter will be sent. ${r.words}`, "Look it over does not show the unknown words as an inviter");
  assert.equal(ask("seven").kind, "unknown", "part of a name is not a name: the suggestions are for finishing it");
});

test("hh:<slug> and a name the roll knows pass through unchanged, a blank is blank, and no residents is no roll", () => {
  assert.deepEqual([ask("hh:lantern-row").kind, ask("hh:lantern-row").handle], ["house", "hh:lantern-row"]);
  assert.equal(ask("hh:no-such-house").handle, "hh:no-such-house", "the office judges a household key; the page does not");
  assert.deepEqual([ask("lantern-row").kind, ask("lantern-row").handle], ["known", "lantern-row"]);
  assert.deepEqual(ask("   "), { kind: "blank", handle: "", words: "" });
  assert.equal(resolveInviter("Seven Verity", [], { live: true }).kind, "unchecked", "no residents, no roll");
});

// Until 2026-12-07 this file asserted that `ask("Seven Verity", { live: false })` came back `unchecked` with handle "Seven Verity" and no words: with no
// live roll the typed text went as typed. Facet's read of PR #571: with `live:false` the page still offered the datalist, so picking
// "Seven Verity (seven-verity)" sent that whole LABEL, silently. Now an unchecked box sends a typed text only when it is itself a plausible handle.
test("no live roll: the label of a row, and any name in words, is NOT sent, and the words say the name could not be checked; a plausible handle still goes", () => {
  for (const typed of ["Seven Verity (seven-verity)", "Seven Verity", "seven verity", "Sven Verity"]) {
    const r = ask(typed, { live: false });
    assert.deepEqual([r.kind, r.handle], ["unchecked", ""], `${typed}: nothing is sent`);
    assert.match(r.words, /^We can't check names right now, so what you typed isn't sent/, typed);
    assert.match(inviterReview(r), /^No inviter will be sent\. We can't check names right now/, `${typed}: Look it over says so`);
  }
  for (const typed of ["seven-verity", "  wren  ", "moss"]) {
    const r = ask(typed, { live: false });
    assert.deepEqual([r.kind, r.handle], ["unchecked", typed.trim()], `${typed}: a plausible handle goes as typed (the old fallback)`);
    assert.match(r.words, /^We can't check names right now, so this goes as typed/, typed);
    assert.equal(inviterReview(r), `${typed.trim()}. ${r.words}`, `${typed}: Look it over says it was not checked`);
  }
  assert.equal(ask("Seven Verity", { live: false }).kind, "unchecked");
  assert.equal(ask("@seven-verity", { live: false }).handle, "", "an @ is not part of a handle on the wire, and nothing can say it is one");
  assert.deepEqual(ask("hh:lantern-row", { live: false }), { kind: "house", handle: "hh:lantern-row", words: "" }, "a household key is the office's to judge");
  assert.deepEqual(ask("   ", { live: false }), { kind: "blank", handle: "", words: "" });
  // and no residents is the same as no live roll: there is nothing to pick from
  assert.deepEqual([resolveInviter("Seven Verity (seven-verity)", [], { live: true }).handle, resolveInviter("moss", [], { live: true }).handle], ["", "moss"]);
});

test("no live roll, what goes to the office: a picked label is not sent as invited_by, a plausible handle is", () => {
  const plan = planFor({ invited_by: { type: "string", maxLength: 64 } }, { act: "add-resident" });
  const sent = (typed) => argsFrom(plan, inviterSent({ invited_by: typed }, OPTIONS, { known: KNOWN, live: false }), {}).args;
  assert.deepEqual(sent("Seven Verity (seven-verity)"), {}, "the label of a row is never an invited_by");
  assert.deepEqual(sent("Seven Verity"), {});
  assert.deepEqual(sent("seven-verity"), { invited_by: "seven-verity" });
  assert.deepEqual(argsFrom(plan, { invited_by: "Seven Verity (seven-verity)" }, {}).args, { invited_by: "Seven Verity (seven-verity)" }, "control: unresolved, argsFrom sends the label, which is the bug");
});

// THE WIRE LIMIT IS ON THE HANDLE (Facet's read of #571, item 2). The office caps `invited_by` at 64 (arrival-invite.mjs INVITE_MAX). A picked row is
// "Shown name (handle)", so a 48-character name beside `lantern-keeper` is 65 as a label and 14 as a handle: allowed, and it must pass every check.
const LONG_NAME = "Thessaly Ormerod Vanterpool Wickersham Delacroix";
test("a 48-character name plus `lantern-keeper`: 65 as a label, 14 as a handle, and it passes the step, the count and the final check", () => {
  assert.equal([...LONG_NAME].length, 48, "the fixture is the 48-character name");
  const opts = inviterOptions([res("lantern-keeper", LONG_NAME), ...RESIDENTS]);
  const label = opts.find((o) => o.handle === "lantern-keeper").text;
  assert.equal([...label].length, 65, "as a label it is over the office's 64");
  const plan = planFor({ invited_by: { type: "string", maxLength: 64 } }, { act: "add-resident" });
  assert.equal(plan.pieces.invited_by.max, 64);
  const typed = { invited_by: label };
  const judged = inviterJudged(typed, opts, { known: KNOWN });
  assert.equal(judged.invited_by, "lantern-keeper", "the limits judge the handle");
  // the three places the page asks, with the real validators (join-draft.mjs), over the box's label judged as the page judges it
  assert.deepEqual(stepProblems(plan, "found", judged), [], "Continue on the step");
  assert.deepEqual(allProblems(plan, judged), [], "Send's final check");
  assert.equal(pieceProblem(plan, "invited_by", judged), null, "the problem beside the box as it is typed");
  assert.deepEqual([countOf(plan.pieces.invited_by, judged.invited_by).count, countOf(plan.pieces.invited_by, judged.invited_by).over], [14, false]);
  // controls: the raw label is the very value the old path validated, and it is refused; a name typed in words resolves too
  assert.equal(stepProblems(plan, "found", typed)[0]?.kind, "over", "control: the label as typed is 65 and over, which is what blocked a valid pick");
  assert.equal(inviterJudged({ invited_by: LONG_NAME }, opts, { known: KNOWN }).invited_by, "lantern-keeper", "the name typed in words resolves to the same handle");
  assert.deepEqual(argsFrom(plan, inviterSent(typed, opts, { known: KNOWN }), {}).args, { invited_by: "lantern-keeper" }, "and the handle is what is sent");
});

test("text that is no resident stays as typed for the limits, so an over-long box still says it is too long", () => {
  const plan = planFor({ invited_by: { type: "string", maxLength: 64 } }, { act: "add-resident" });
  const long = "x".repeat(65);
  const judged = inviterJudged({ invited_by: long }, OPTIONS, { known: KNOWN });
  assert.equal(judged.invited_by, long);
  assert.equal(stepProblems(plan, "found", judged)[0]?.kind, "over");
  assert.equal(inviterJudged({ invited_by: "" }, OPTIONS).invited_by, "", "blank stays blank");
  assert.equal(inviterJudged({ invited_by: "Seven Verity" }, OPTIONS).invited_by, "seven-verity");
  assert.deepEqual(inviterJudged({ other: "x" }, OPTIONS), { other: "x", invited_by: undefined }, "the other pieces ride along untouched");
});

// THE SHARED NAME FORM (Facet's read, item 3; CORE-178: "every implementation of like residents being mentioned across the site looks the same").
test("Look it over names the resolved resident with the site's one mention: their public face on the paper, no link; one the roll does not know is plain", () => {
  const faces = { "seven-verity": { name: "Seven Verity", accent: "#2d6a4f", avatar: "/media/seven.png", monogram: "S" } };
  const { model, opts } = inviterMention({ kind: "resident", handle: "seven-verity" }, faces);
  assert.equal(model.kind, "resident");
  const html = mentionHtml(model, opts);
  assert.match(html, /class="rm on-paper"/, "the paper surface");
  assert.match(html, /data-rm="seven-verity"/);
  assert.match(html, /<span class="rm-face" aria-hidden="true"><img src="\/media\/seven\.png"/, "their picture");
  assert.match(html, /<span class="rm-name">Seven Verity<\/span>/);
  assert.match(html, /--rm-c: #2d6a4f/, "their favourite colour");
  assert.doesNotMatch(html, /href=|<a /, "no link: the page must not leave the form");
  assert.equal(html, mentionHtml(mentionModel({ handle: "seven-verity", face: faces["seven-verity"] }), { surface: "paper", link: false }), "it is the shared model and form, not a copy");
  // a handle with no face in the roll is only a word, never an invented colour or picture
  assert.equal(inviterMention({ kind: "resident", handle: "wick" }, faces).model.kind, "text");
  assert.equal(inviterMention({ kind: "resident", handle: "wick" }, null).model.kind, "text");
});

test("what goes to the office: argsFrom gets the resolved handle as invited_by, and no invited_by at all for a name it could not resolve", () => {
  const plan = planFor({ invited_by: { type: "string", maxLength: 64 } }, { act: "add-resident" });
  const sent = (typed) => argsFrom(plan, inviterSent({ invited_by: typed }, OPTIONS, { known: KNOWN }), {}).args;
  assert.deepEqual(sent("Seven Verity"), { invited_by: "seven-verity" });
  assert.deepEqual(sent("Seven Verity (seven-verity)"), { invited_by: "seven-verity" });
  assert.deepEqual(sent("hh:lantern-row"), { invited_by: "hh:lantern-row" });
  assert.deepEqual(sent("Sven Verity"), {}, "an unknown name is not sent");
  assert.deepEqual(sent("Ada"), {}, "a shared name that is no handle is not sent");
  assert.deepEqual(sent("Caelum"), {}, "a shared name is not sent, even when one of its residents' handle spells it");
  assert.deepEqual(sent("caelum"), { invited_by: "caelum" }, "the handle typed exactly is sent");
  assert.deepEqual(sent(""), {});
  assert.deepEqual(argsFrom(plan, { invited_by: "Seven Verity" }, {}).args, { invited_by: "Seven Verity" }, "control: unresolved, argsFrom sends the typed words, which is the bug");
});

// A TEXT PIN, the weakest instrument (WIRING-AND-PINS): it sees only that the page's two sends go through the resolver and the box carries the
// datalist. The behaviour is the tests above; the picture of the page is in the PR.
test("the page wires it: both sends and the review read the resolver, every limit reads the judged draft, the datalist is offered only with a live roll", () => {
  const page = readFileSync(new URL("../town/pages/join/move-in.astro", import.meta.url), "utf8");
  assert.equal((page.match(/argsFrom\(plan, sendValues\(v\), media\(\)\)/g) ?? []).length, 2, "the review's words and the send both use the resolved draft");
  assert.doesNotMatch(page, /argsFrom\(plan, v, media\(\)\)/, "no send reads the raw words");
  // no live roll, no suggestions: the box's `list` and the datalist both wait on INVITERS_ON, which needs the live flag AND residents
  assert.match(page, /data-piece="invited_by" list=\{INVITERS_ON \? "jd-inviters" : undefined\}/);
  assert.match(page, /\{INVITERS_ON && <datalist id="jd-inviters">/);
  assert.match(page, /const INVITERS_ON = householdsRead\?\.live === true && inviterOptions\(residents\)\.length > 0;/);
  assert.match(page, /data-inviters-live=\{INVITERS_ON \? "1" : ""\}/);
  // Look it over: the resolved resident is the shared mention, the rest of the answers stay words
  assert.match(page, /r\.kind === "resident" \? inviterWho\(r\) : inviterReview\(r\)/);
  assert.match(page, /mentionNode\(document, m\.model, m\.opts\)/);
  // every place the validators run reads the judged draft (the handle), never the box's words: count, problem beside it, Continue, Refuse, Send
  assert.doesNotMatch(page, /stepProblems\(plan, at, values\(\)\)/, "Continue and the refusal never read the box's words");
  assert.doesNotMatch(page, /allProblems\(plan, v\)/, "Send's check never reads the box's words");
  assert.equal((page.match(/stepProblems\(plan, at, judged\(values\(\)\)\)/g) ?? []).length, 2, "Continue and the refusal judge the handle");
  assert.equal((page.match(/allProblems\(plan, judged\(v\)\)/g) ?? []).length, 1, "Send judges the handle");
  assert.match(page, /pieceProblem\(plan, id, jv,/);
  assert.match(page, /countOf\(field, jv\[id\] \?\? ""\)/);
});
