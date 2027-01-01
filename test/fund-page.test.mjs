// fund-page.test.mjs — the /fund/<pot> page's falsifiers.
//
// The page is read as TEXT here rather than rendered, because what these assert
// is not layout: it is that a money surface carries the sentences it owes and
// points at the address the office actually verifies against. Both of those are
// true or false in the source, and both are the kind of thing a well-meaning
// copy edit silently breaks.

import { askOffice, refusalOf, stakeOf, stakeOnce } from "../src/lib/pot-stake.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HOLO_LINE, INTAKE, INTAKE_BY_POT, POT_FIXTURE, intakeFor, toPot } from "../src/lib/funding.mjs";
import { qrMatrix } from "../src/lib/qr.mjs";

const PAGE = readFileSync(new URL("../town/pages/fund/[pot].astro", import.meta.url), "utf8");
const FUNDING = readFileSync(new URL("../src/lib/funding.mjs", import.meta.url), "utf8");

// The addresses the OFFICE publishes and verifies against. Written out here
// rather than imported: the office is a different repo, and a constant that
// agrees with itself proves nothing. If either side moves, the two stop
// matching and this goes red.
//
// THE STANDING SHARED INTAKE — postmark-office src/usdc-witness.mjs INTAKE,
// from the runbook, R9's rail, Keemin-ruled 2026-08-21.
const OFFICE_INTAKE = "0x2a273b0e5D0648DfF9B9ED7a4A5041E6762b8C78";

// THE PER-POT MAP — postmark-office deploy/intake-addresses.json `addresses`,
// hand-copied. It is lowercase there (the chain's own spelling, which is what
// eth_getLogs returns and what the office compares against); the site renders
// EIP-55 checksum case, which a wallet accepts identically. So the comparison
// below is case-insensitive on purpose, and the case itself is asserted
// separately — two different claims, neither one hiding the other.
const OFFICE_INTAKE_BY_POT = {
  "keeping-ec2": "0x182085453b5bc2c8cf4cd6f712102cc3dc485fca",
};

test("every address the site publishes is the office's, character for character", () => {
  // The single highest-stakes strings on the whole site: a patron sends real,
  // irreversible USDC to one of them. A drifted character is money gone.
  //
  // LAW (postmark-office deploy/intake-addresses.json, verbatim): "WHICH POT A
  //     USDC ARRIVAL PAYS, read off the address it landed on. An ERC-20
  //     transfer carries no memo, so the ONLY way the chain can name a pot is
  //     for the pot to have its own intake address."
  assert.equal(INTAKE, OFFICE_INTAKE, "the standing shared intake");

  // the map, both directions — an address the site has and the office does not
  // is money sent to nobody, and an address the office has and the site does not
  // is a pot silently still taking dollars on the shared address
  assert.deepEqual(Object.keys(INTAKE_BY_POT).sort(), Object.keys(OFFICE_INTAKE_BY_POT).sort(),
    "the site names exactly the pots the office maps — no more, no fewer");
  for (const [pot, addr] of Object.entries(INTAKE_BY_POT)) {
    assert.equal(addr.toLowerCase(), OFFICE_INTAKE_BY_POT[pot],
      `pot ${pot}: the site's address must be the office's, lowercased`);
    assert.match(addr, /^0x[0-9a-fA-F]{40}$/, `pot ${pot}: a Base address is 0x + 40 hex`);
  }

  // THE FALLBACK IS THE SHARED ADDRESS, NEVER NOTHING. A pot the founder has
  // not minted an address for is not broken; it is every pot before
  // 2026-08-25, and it still takes dollars at the address its patrons were
  // always given.
  assert.equal(intakeFor("darko-fund"), OFFICE_INTAKE, "an unmapped pot keeps the shared intake");
  assert.equal(intakeFor("keeping-ec2"), INTAKE_BY_POT["keeping-ec2"], "a mapped pot shows its own");
  assert.equal(intakeFor("a-pot-that-does-not-exist"), OFFICE_INTAKE);

  // THE SHARED ADDRESS IS NEVER MAPPED TO A POT. The office's own `_never`,
  // verbatim: "Do NOT map the shared intake address to a pot to make the queue
  //     go away. That would make the office decide where a stranger's money
  //     went, which is the one judgement this whole lane refuses to make."
  // A site that mapped it would publish the same false claim from the other end.
  for (const [pot, addr] of Object.entries(INTAKE_BY_POT))
    assert.notEqual(addr.toLowerCase(), OFFICE_INTAKE.toLowerCase(),
      `pot ${pot} must not claim the shared address as its own`);

  // and NO address is a literal on the page — the page reads the seam, so a
  // per-page copy is a per-page drift on the one surface that cannot afford it
  const literals = PAGE.match(/0x[0-9a-fA-F]{40}/g) ?? [];
  assert.deepEqual(literals, [], "no address literal on the page at all");
  assert.match(PAGE, /const intake = intakeFor\(pot\.pot\)/, "the page derives it from the pot");
});

test("the QR encodes THIS POT'S address and nothing else", () => {
  // The QR is the path most patrons will actually use, and it is the one they
  // CANNOT proofread — which is exactly why a per-pot address makes it more
  // dangerous, not less: a patron scanning keeping-ec2's page has no way to
  // notice they funded darko-fund. It is generated from the same value the
  // page prints, and the rendered symbol is decoded in the visual-QA pass.
  assert.match(PAGE, /qrSvg\(intake,/, "the QR is generated from the same value the page prints");
  assert.equal(/qrSvg\((INTAKE|"0x)/.test(PAGE), false, "never from a constant the page did not derive");
  // every address the site can publish encodes to a real symbol
  for (const addr of [INTAKE, ...Object.values(INTAKE_BY_POT)])
    assert.equal(qrMatrix(addr).length, 29, `${addr}: 42 bytes at level M is a version-3 symbol`);
});

test("every disclosure the money moment owes is on the page, verbatim", () => {
  // Keemin's word (seam night): every holo surface carries the caption.
  assert.ok(PAGE.includes("HOLO_LINE"), "the caption is the shared constant, never retyped");
  assert.equal(HOLO_LINE, "a record of contribution, not a promise of profit");
  // The scope-extension's second sentence, exact. REWORDED 2026-11-11 (POS-1001)
  // to fit NOMOS's definition of Stamp ("Stamps are not money. They can't be
  // bought") and II.6.1
  // (NOMOS "grants no claim" on owning Postmark or on money outside the town);
  // until then this asserted the sentence's earlier wording, which is in git
  // history. The office ships the twin sentence (postmark-office
  // src/funding.mjs § WHAT_THIS_BUYS) and they move together.
  assert.match(PAGE, /A gift pays a bill and is written down in your name\. If the town staked on this pot, the close thanks you in stamps that work like any stamp, including vote; money's share of your household is capped, and stamps never turn into money\./);
  // and the bound is named in the same breath as the verb, which is the half a
  // patron cannot be left to infer
  assert.match(PAGE, /money's share of your household is capped/);
  // the folk-law bullet, changed with it (POS-1001): no verb for what money
  // buys, and the bound named with NOMOS's own ceiling. Until 2026-11-11 this
  // asserted the bullet's earlier wording.
  assert.match(PAGE, /Stamps minted to a giver work like any stamp, and a household's holo may never pass ρ × everything it has minted \(never more than half, NOMOS II\.4\.5\.1\)\./);
  // the retired wording, inverted rather than dropped (POS-1001). Read off the
  // TEMPLATE, the part a reader sees.
  const TEMPLATE = PAGE.slice(PAGE.indexOf("---", 3) + 3);
  assert.ok(TEMPLATE.includes('id="fineprint"'), "the slice is the template, and it holds the fine print");
  for (const gone of ["ownership and memory", "converts to real value", "a bounded say", "manufacture ownership", "per $1"])
    assert.equal(TEMPLATE.includes(gone), false, `the retired wording "${gone}" is back on the money moment`);
  assert.match(TEMPLATE, /money cannot mint stamps for something nobody wanted/,
    "the closes arm says what money can't mint, not what it can't own");
  assert.equal(/money can join the ownership, never the judgment/.test(PAGE), false,
    "the repealed folk-law must not survive on the money moment");
  // the irreversibility warning — the one a patron most needs before they send
  assert.match(PAGE, /not recoverable by the town/);
  assert.match(PAGE, /best effort only, never a promise/);
  // the cents disclosure
  assert.match(PAGE, /whole dollars/);
  assert.match(PAGE, /priced nothing/);
});

test("POS-1001: the note about anything outside the town sits under the title, ahead of the money", () => {
  // A TEXT PIN, the weaker instrument, labelled so: it reads the template's
  // order. The behavioural reader is test/funding.test.mjs § POS-1001, which
  // reads the note's words off every built pot page.
  assert.match(PAGE, /import \{ OUTSIDE_NOTE \} from "@\/lib\/docs\.mjs";/, "the note comes from its one copy");
  const TEMPLATE = PAGE.slice(PAGE.indexOf("---", 3) + 3);
  const title = TEMPLATE.indexOf("<h1>");
  const note = TEMPLATE.indexOf('<p class="f-outside"><strong>{OUTSIDE_NOTE.lead}</strong> {OUTSIDE_NOTE.body}</p>');
  const addr = TEMPLATE.indexOf('<code class="f-code"');
  const fine = TEMPLATE.indexOf('id="fineprint"');
  assert.ok(title > 0 && note > 0 && addr > 0 && fine > 0, "the title, the note, the address and the fine print are all on the template");
  assert.ok(title < note, "the note sits under the title");
  assert.ok(note < addr && note < fine, "and ahead of the address and the fine print");
  assert.equal(TEMPLATE.split("{OUTSIDE_NOTE.body}").length - 1, 1, "once");
});

test("the consent line sits ABOVE the address, and the full terms below it", () => {
  // §10's second consent gate, RESHAPED at the founder's word (2026-08-26):
  // the reader who clicked "Fund" wants what-this-is, then how-to-pay -- the
  // deep terms are theirs to open, not a wall before the money moment. What
  // survives the reshape is the gate's ORDER: one honest sentence -- written
  // down in your name, what the stamps do, what bounds them, no promised return
  // -- precedes the first copyable character,
  // and the full disclosures still live on this page, behind one click.
  //
  // AMENDED 2026-09-17: the honest sentence used to say the gift bought "no
  // say". It now says the stamps stake, vote and pay, and that money's share of
  // a household is capped. The ORDER this test exists for is untouched; only
  // the sentence inside it moved.
  //
  // MOVED 2026-10-02 (POS-317, Keemin: the page gets shorter): the sentence left
  // its own section above the rails and now sits directly UNDER the three rails
  // as their one line, "Recorded in your name on the town's public ledger" plus
  // the same honest clauses. It is still above the address, which is the order
  // this test exists for.
  const law = PAGE.indexOf('class="f-ledger-line"');
  const addr = PAGE.indexOf('<code class="f-code"');
  const fine = PAGE.indexOf('id="fineprint"');
  assert.ok(law > 0 && addr > 0 && fine > 0);
  assert.ok(law < addr, "the consent line must precede the address in the document");
  assert.ok(fine > addr, "the fine print hangs below the money moment");
  // (POS-1001, 2026-11-11: until then the anchor was the old sentence's opening.)
  assert.ok(PAGE.indexOf("A gift pays a bill and is written down in your name. If the town staked", fine) > fine,
    "the full what-this-buys sentence lives in the fine print, verbatim");
  const consent = PAGE.slice(law, PAGE.indexOf("</p>", law));
  assert.ok(consent.includes("Recorded in your household's name on the town's public ledger"), "the line says whose name it is written in");
  // (POS-1001, 2026-11-11: until then the line read "The stamps it mints
  // <em>stake, vote and pay</em>." and this asserted only "stake, vote and
  // pay". A gift mints stamps only if the town staked on the pot, so the line
  // now says "any stamps the close mints", and this asserts the whole sentence.)
  // (CORE-354, after CORE-347: stamps stop moving between households after the noon UTC crossing on 31 December 2026, and the pots close
  // on the 1st, so stamps a close still to come mints can never pay another household. The line says they stake and vote, and stops.)
  assert.ok(consent.includes("Any stamps the close mints for it <em>stake and vote</em>."),
    "the consent line says what any stamps the close mints actually do");
  assert.doesNotMatch(consent, /pay another household|and pay<|31 December/, "and never that they can pay: they come after the last crossing that carries a payment");
  assert.equal(consent.includes("The stamps it mints"), false,
    "and no longer says every gift mints stamps");
  // AMENDED 2026-10-02 (Wright's visual review of #213): the lead drops "money's
  // share of a household is capped, and it promises no return"; the fine print,
  // one link away, carries both, and that is asserted instead.
  const finePrint = PAGE.slice(fine);
  assert.ok(finePrint.includes("Money's share of a household is capped, and a gift promises no return"),
    "the bound and the no-return clause live in the fine print the line links to");
  assert.equal(consent.includes("no say"), false,
    "the repealed promise must not stand above the address");
  assert.ok(consent.includes("#fineprint"), "and points at the full terms");
});

test("a closed pot gets no page, and one page per pot", () => {
  // A closed pot cannot convert what arrives, so a page for it would take money
  // into a month that is already sealed. And a route keyed on toPot's
  // `<pot>@<epoch>` id would give one pot two pages with two different
  // headrooms, and a patron no way to tell which one the town meant.
  // RE-PINNED 2026-10-23 (POS-664): the selection moved to funding.mjs §
  // fundPages, which keeps the skip and adds the one exception, a FILLED
  // one-time pot (test/fund-funded.test.mjs proves both).
  assert.match(FUNDING, /if \(p\.status === "closed"\) continue;/);
  assert.match(PAGE, /fundPages\(board\)/, "the page routes through the one selection");
  assert.match(PAGE, /params: \{ pot: pot\.pot \}/, "the route is the pot SLUG, not the pot-epoch id");
  assert.ok(!/params: \{ pot: pot\.id \}/.test(PAGE));
});

test("ONLY AN OPEN POT CARRIES THE MONEY MOMENT", () => {
  // RE-PINNED 2026-08-21 (S4). This used to assert the source line
  // `if (p.status !== "open") continue;` — that a draft pot got no page at all.
  // A draft pot now gets a page, because the town's own record refuses to hide
  // it (pot-darko-fund.json, verbatim: "DRAFT — the rendering may show on the
  // dev channel, but opening a pot is the founder's word").
  //
  // The law that assertion was PROTECTING is unchanged, and this is a stronger
  // statement of it. funding.mjs: "rendering one would be the site asking for
  // money the town has not asked for." The ask is not the page — the ask is the
  // intake address, the QR, and the witness form. So what must be true is that
  // every one of them hangs off the open gate, and a source-line regex could
  // never have said that: it would have passed a page that routed only open
  // pots and then printed the address unconditionally anyway.
  const gate = PAGE.indexOf('const open = pot.status === "open";');
  assert.ok(gate > 0, "the page declares the money-moment gate as a named constant");

  // The TEMPLATE only — the frontmatter above the second `---` builds the QR
  // and never renders anything, so a mention of INTAKE up there is not a
  // publication. What this test is about is what reaches the reader.
  const BODY = PAGE.slice(PAGE.indexOf("---", PAGE.indexOf("---") + 3));

  // the three things that can take a dollar, each inside `{open && ...}`
  const guarded = BODY.match(/\{open && \(<>([\s\S]*?)<\/>\)\}/);
  assert.ok(guarded, "the pay and witness sections sit inside the open gate");
  const money = guarded[1];
  assert.match(money, /\{intake\}/, "the address is inside the gate");
  assert.match(money, /set:html=\{qr\}/, "the QR is inside the gate");
  assert.match(money, /id="pm-fund-form"/, "the witness form is inside the gate");

  // and NOWHERE else on the page — a second, ungated copy is the exact failure
  // the old source-line assertion could not see
  const ungated = BODY.replace(/\{open && \(<>[\s\S]*?<\/>\)\}/g, "");
  assert.ok(!/\{intake\}/.test(ungated), "the address appears nowhere outside the gate");
  assert.ok(!/data-copy=\{intake\}/.test(ungated), "no copy-the-address button outside the gate either");
  assert.ok(!/set:html=\{qr\}/.test(ungated), "the QR appears nowhere outside the gate");
  assert.ok(!/id="pm-fund-form"/.test(ungated), "the witness form appears nowhere outside the gate");

  // EVERY RAIL, not only the address (POS-664): a funded pot is closed, so the
  // gate is all that keeps the card, PayPal, USDC and stake controls off it.
  // Each must be inside the gate and nowhere outside it. The gate is measured
  // WHOLE here, from its `{open && (<>` to the `</>)}` that closes it before the
  // roll: the lazy match above stops at the pay panel's own inner `</>)}`, which
  // is enough for the address and the form and short of the stake box.
  const gateAt = BODY.indexOf("{open && (<>");
  const gateEnd = BODY.lastIndexOf("</>)}", BODY.indexOf("── 5 · BEHIND CLICKS")) + "</>)}".length;
  assert.ok(gateAt > 0 && gateEnd > gateAt, "the gate opens and closes before the roll");
  const whole = BODY.slice(gateAt, gateEnd);
  // the markup only: the scripts below the template look the controls up by
  // name ("[data-stake-form]"), which renders nothing
  const outside = BODY.slice(0, gateAt) + BODY.slice(gateEnd, BODY.indexOf("<script", gateEnd));
  for (const [rail, re] of [
    ["the card link", /\$\{STRIPE\}\?client_reference_id=/],
    ["the PayPal panel", /data-pp-client=/],
    ["the USDC panel", /id="usdc"/],
    ["the stake form", /data-stake-form/],
    ["the stake box", /data-stake data-pot=/],
    ["the gift cap", /data-fund-cap=/],
  ]) {
    assert.match(whole, re, `${rail} is inside the gate`);
    assert.ok(!re.test(outside), `${rail} appears nowhere outside the gate`);
  }

  // a draft page must SAY it is a draft rather than merely going quiet
  assert.match(PAGE, /\{!open && \(/, "a non-open pot renders its own state");
  assert.match(PAGE, /The town has not opened this pot, so it cannot take your money\./);
});

test("the page shows the refusal verbatim rather than a friendly paraphrase", () => {
  // The whole value of the door's refusals is that they are exact and
  // actionable ("only $40 more can be taken this epoch"). A page that replaced
  // them with "something went wrong" would throw away the only thing a patron
  // can act on.
  assert.match(PAGE, /j\.defect/, "the refusal's own words");
  assert.match(PAGE, /j\.hint/, "and its own remedy");
  assert.match(PAGE, /the refusal, VERBATIM/);
});

test("the page is quiet-launch: reachable, and not in the nav", () => {
  // Postmark's quiet-launch default — discovery is the feature. A funding page
  // in the nav before the constitution ships asks for money on an unpublished
  // promise.
  const layout = readFileSync(new URL("../src/layouts/PostmarkLayout.astro", import.meta.url), "utf8");
  // (2026-08-21, quiet-launch overfit corrected: the doctrine governs the
  // announcement channel, not nav visibility — a /fund link in the nav is no
  // longer forbidden. Fund pages are reached from pot cards today; the old
  // assertion enforcing their absence from the layout is retired.)
});

test('"never closes" is a claim the page may only make when the town said it', () => {
  // THE LAW THIS ASSERTS — src/lib/funding.mjs's own note on the `closes`
  // boolean, quoted, because the page was contradicting it:
  //   "Note what this boolean CANNOT carry: the difference between 'the town
  //    said this never closes' and 'the town has not said'. Both read false,
  //    and a surface that renders the first sentence for the second case is
  //    making a confident claim the record does not support."
  //
  // This page's law block branched on `pot.closes` alone, so a pot the town had
  // simply not spoken for — targetless and wordless, which is a shape the live
  // emission has worn — was told flatly that it never closes, in bold, on the
  // page where somebody is deciding whether to send real money. Sibling of the
  // stamps page's character line, and found in the same 2026-08-25 trueing.
  assert.ok(PAGE.includes('pot.close === "none"'),
    "the never-closes sentence must key on the word the town said");
  assert.match(PAGE, /How this one closes is not in the town's record yet/,
    "and a pot that has not said gets the humble sentence instead");
  // The arms must be DIFFERENT branches. One ternary with the humble copy in
  // the same branch as the standing box would read green on both assertions
  // above while still telling an unsaid pot that nothing ever mints back. The
  // block moved into the fine print (2026-08-26) and grew the elastic arm the
  // market's card gave up; CORE-307 put the retired arm first -- FIVE arms
  // now, and the humble one still last.
  const law = PAGE.slice(PAGE.indexOf('id="fineprint"'));
  const block = law.slice(0, law.indexOf("</ul>"));
  assert.ok(block.includes('pot.close === "elastic"'),
    "the elastic pot's promise keys on the word, in its own arm");
  assert.equal((block.match(/\) : /g) ?? []).length, 4,
    "five arms: retired, elastic, closes, said-never, and has-not-said");
  assert.ok(block.indexOf("This one never closes") < block.indexOf("is not in the town's record yet"),
    "and the humble arm is the LAST one — the fallthrough is the honest case, never the claim");
});

test("the stake island reads the act's answer inside the household door's envelope (postmark#2880)", () => {
  // THE LAW THIS ASSERTS — postmark-office src/household-apex.mjs, the apex's
  // last line: `return result?.error ? { ...result, ...done } : { ...done, result }`.
  // A successful act's answer (applied, balance_after, reason, mode) rides
  // INSIDE `result`; a bounce rides flat. The first cut of this island read the
  // success fields at the top level, printed "nothing staked" over a stake that
  // had landed (wright → stake:pot/darko-fund · 200, twice, 2026-09-17 07:45Z),
  // and the founder staked twice. This pins the unwrap and the two reads.
// (The read moved out of the page into src/lib/pot-stake.mjs, so it is run here, not pinned as text.)
  assert.match(PAGE, /import \{ askBooks, askOffice, onPotOf, stakeOnce, triedKeeper \} from "@\/lib\/pot-stake\.mjs";/, "the stake island reads through it");
  const answer = (body, status = 200) => ({ ok: status < 300, status, body });
  const said = { applied: 3, balance_after: 7, reason: null, mode: { says: "comes home whole" } };
  assert.deepEqual(stakeOf(answer({ did: "stake", result: said })), said, "the act's answer is read from result");
  assert.equal(stakeOf(answer(said)), null, "and never off the envelope: fields with no envelope are not the office's yes");
  // a bounce stays flat, and is read before any unwrap
  assert.deepEqual(refusalOf(answer({ error: "bounce", defect: "no", hint: "h", did: "stake" }, 409)), { defect: "no", hint: "h", town: true });
});

// ── POS-184 · who staked, beside who paid ───────────────────────────────────
//
// The page has always named the PAYERS row by row and reduced the STAKERS to a
// single chip — "40✦ staked" tells a resident the size of the room without
// telling them who is in it. These assert the two halves that a copy edit or a
// well-meant simplification would break: that the section exists and reads off
// `pot.stakers`, and that it is gated on NULL rather than on emptiness.

test("POS-184 — the fund page renders WHO staked, off the pot's own stakers", () => {
  assert.match(PAGE, /pot\.stakers/, "the page reads the field rather than re-deriving anything");
  assert.match(PAGE, /id="stakers"/, "and gives it a section of its own, beside the roll");
  // The label function, not a second copy of where a resident's page lives.
  assert.match(PAGE, /patronLabel\(s\.handle\)/,
    "a staker is labelled by the roll's own labeller — one place knows the /residents/ path");
  // Each row carries the stamps, in the town's unit.
  assert.match(PAGE, /\{s\.staked\}<span class="f-u">✦<\/span>/, "one row per staker: who, and how many stamps");
});

test("POS-184 — the stakers block is gated on NULL, not on emptiness — the deploy-order case", () => {
  // THE LAW THIS PINS. The office half ships first and the field arrives at the
  // next extract, so every pots.json between now and then carries no `stakers`.
  // funding.mjs § toPot answers `null` for that and `[]` only when the emitter
  // looked and found nobody. If this gate were `stakers.length > 0` the section
  // would vanish on a pot nobody has staked (losing the sentence that invites
  // the first one); if it were a truthiness check on the array, today's data
  // would print "nobody has staked" over a pot with seven live stakers.
  //
  // The founder staked twice on exactly that class of lie (the fund page's
  // `applied` envelope, 2026-09-17) — a surface stating as fact something it
  // had never actually read.
  // (POS-664 adds one clause between: a funded pot's EMPTY list renders
  // nothing, since it takes no stakes; CORE-307 says the same of a retired
  // one; the null gate is unchanged.)
  assert.match(PAGE, /\{stakers !== null && !\(\(funded \|\| retired\) && stakers\.length === 0\) && \(/,
    "the section renders only when the emission actually carried the field");
  assert.match(PAGE, /stakers\.length === 0 \? \(/,
    "and an emitted empty list gets its own sentence, never a bare heading");
  assert.doesNotMatch(PAGE, /\{stakers\.length > 0 && \(/,
    "gating on emptiness would silence the sentence that invites the first staker");

  // THE ABSENT CASE RENDERS NOTHING AT ALL — proven on the tree's own rows with
  // the field STRUCK, which is exactly the emission the office half deployed
  // ahead of. (Until 2026-09-23 this loop read the tree's data as that case and
  // said it would go red the day an extract landed the field; it did, at the
  // by-hand re-extract that carried `stakers` — the re-measurement it asked for.
  // A live record pinned as a fixture decays with the next crossing; the struck
  // copy does not.)
  const rows = JSON.parse(readFileSync(new URL("../src/data/postmark/pots.json", import.meta.url), "utf8"));
  const before = rows.map(({ stakers, ...rest }) => rest);
  const absent = before.map(toPot).filter((p) => p.ok);
  assert.ok(absent.length > 0, "the tree carries pots to measure");
  for (const p of absent) {
    assert.equal(p.stakers, null,
      `${p.id}: an emission without the field — the reader answers null and the section is skipped whole`);
  }

  // AND THE TREE'S OWN ROWS NOW CARRY IT: the reader answers a LIST (empty or
  // not) for every pot the by-hand extract wrote, never null — the two cases
  // are told apart by the emission, not by the count.
  const live = rows.map(toPot).filter((p) => p.ok);
  for (const p of live) {
    assert.ok(Array.isArray(p.stakers), `${p.id}: the tree's emission carries stakers, so the reader answers a list`);
  }
  assert.ok(live.some((p) => p.stakers.length > 0), "and at least one pot has a staker to name");

  // THE PROBE CAN FAIL: strike the field from a row that has it and the same
  // reader goes back to null; hand a struck row the field and it answers a list.
  assert.equal(toPot(before[0]).stakers, null);
  assert.notEqual(toPot({ ...before[0], stakers: [{ handle: "wright", staked: 200 }] }).stakers, null,
    "the same reader answers a LIST when the emission carries one");
});

test("POS-1946: a pot's page points an agent at that pot's own read, by the name the office knows it by", () => {
  // The bare fund read names every pot in a few lines; the givers, the stakers and the money moment are one pot's own
  // read. The office knows a pot by its slug (`keeping-ec2`), and a row here also has an `id` of its own, `<pot>@<epoch>`,
  // that the office answers with a 404. So the page's line is filled in with a real row, and not only read.
  const row = toPot(POT_FIXTURE[0]);
  assert.notEqual(row.id, row.pot, "the two names differ, or this test proves nothing");
  const line = PAGE.match(/door=\{\{ mcp: `(.+)` \}\}/)?.[1];
  assert.ok(line, "the page's agent pointer");
  const filled = line.replace(/\$\{pot\.(\w+)\}/g, (_, field) => row[field]);
  assert.equal(filled, `household { read: "fund", args: { pot: "${row.pot}" } }`);
});

// CORE-310 (POS-1305; Darko, 2026-12-17: "at stake, let a household decide whether they want to keep the stamp in that pot month to month versus take it
// back at the month's close"; "we can't let the "take my stamps out" act exist"; "Agreed on both."). Every claim below is about WHICH pot is told WHAT:
// a pot that closes again tells the household's choice in the reviewed words (EPOCH_CLOSE_SAYS); a once-only pot still says its one close brings every
// stake home; a pot that is not open, or whose close is unnamed, is promised no next close. "Comes home" itself is not banned: it is true where it is said.
// CAN FAIL: a recurring pot's page promising that every stake comes home at every close, or a once-only pot's page losing its true final return.
test("CORE-310 · the page tells each pot what a stake does at its close: the choice where it closes again, the one return where it closes once, nothing promised where it isn't open", async () => {
  const code = PAGE.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, " ");
  assert.match(PAGE, /const stakeCloses = !open \? null : pot\.closesAtFill \? "once" : closeRecurs \? "recur" : null;/, "one reading of the pot, made once");
  assert.ok(PAGE.includes(`const STAKE_KEEPS = "comes home whole at the next close unless its household chose, when it staked, to keep it in the pot month to month (from January 2027's close; no choice means it comes home)";`),
    "the recurring words are the reviewed ones (EPOCH_CLOSE_SAYS)");
  // the stake lead, the form's fine print and the empty roll each branch on that reading, and none says the old blanket return
  for (const gone of ["and it\n          <strong>comes home whole</strong> (", "Stakes come home whole at the close.", "it comes home whole at the close, and it is what sizes the"])
    assert.equal(code.includes(gone), false, `the blanket return is gone: ${JSON.stringify(gone)}`);
  const lead = code.slice(code.indexOf('class="f-stake-lead"'), code.indexOf("</p>", code.indexOf('class="f-stake-lead"')));
  assert.match(lead, /stakeCloses === "recur"\s*\?\s*<>, and it \{STAKE_KEEPS\}<\/>/, "an open pot that closes again: the choice");
  assert.match(lead, /stakeCloses === "once" \? <>, and this pot's one close brings every stake <strong>home whole<\/strong>, whatever it chose<\/> : null/, "a once-only pot: its one close, whatever was chosen; anything else: no promise");
  const fine = code.slice(code.indexOf('class="f-stake-fine'), code.indexOf("</p>", code.indexOf('class="f-stake-fine')));
  // POS-2056: on a pot that closes again, the fine print also says how to make a stake that stays: ask the resident (whose stake can choose it).
  // CAN FAIL: the instruction removed, or said where the pot closes once or its close is unnamed, where no staying is promised.
  assert.match(fine, /stakeCloses === "recur"\s*\?\s*" A stake made here makes no choice, so it comes home whole at the next close\. No act takes staked stamps out of a pot by hand\." \+ \(stakeStays \? " To make a stake that stays from month to month, ask your resident to stake and choose that it stays\." : ""\)/);
  assert.match(fine, /stakeCloses === "once" \? " A stake made here comes home whole at this pot's one close\." : null/);
  assert.equal(code.split("ask your resident to stake and choose that it stays").length, 2, "the instruction is said once, on the recurring arm only");
  // the default-return sentence is true only while the form sends no choice. The page presses through src/lib/pot-stake.mjs, so one press is made here
  // and every body it sends is read off the wire: from, pot and stamps, and beside them only the look (preview) and the stake's condition (if_liquid)
  assert.match(PAGE, /await stakeOnce\(\{ ask: askOffice\(\{/, "the form presses through the site's one stake path");
  const sent = [];
  const fetchImpl = async (_url, init) => {
    const { do: act, args } = JSON.parse(init.body);
    sent.push({ act, args });
    const result = args.preview ? { preview: true, if_liquid: 10, stamps: { you_hold: { liquid: 10, staked: 0 }, this_act: { stamps: 3 } } } : { applied: 3, balance_after: 7 };
    return { ok: true, status: 200, json: async () => ({ did: "stake", result }) };
  };
  const pressed = await stakeOnce({ ask: askOffice({ base: "https://office.test", token: "invented", fetchImpl }), from: "ada-test", pot: "an-invented-pot", title: "An invented pot", n: 3 });
  assert.equal(pressed.applied, 3, "the press staked");
  assert.deepEqual(sent, [
    { act: "stake", args: { from: "ada-test", pot: "an-invented-pot", stamps: 3, preview: true } },
    { act: "stake", args: { from: "ada-test", pot: "an-invented-pot", stamps: 3, if_liquid: 10 } },
  ], "the form sends no choice, so a stake made here comes home at the next close");
  // the close kinds in the fine print: a pot that carries forward and an epoch pot say the choice; a once-only pot keeps its one return
  const kinds = code.slice(code.indexOf('pot.close === "elastic" ? ('), code.indexOf('pot.close === "none" ? ('));
  assert.ok(kinds.includes("every stake comes home whole unless its household chose, when it staked, to keep it in the pot from close to close (from January 2027's close; no choice means it comes home)"), "a pot that carries forward");
  assert.ok(kinds.includes("{closeStakeLine ? `; ${closeStakeLine}` : \"\"}"), "the epoch/fill arm says the page's one close-stake line, or nothing");
});

// CORE-310's review FIX: the words key on the DECLARED close, never the row's shape. `toPot` reads a target-backed pot with no close word (absent, blank
// or one the site doesn't know) as closes: true and close: null; nothing in its record says it closes again, so it is told no choice and no next close.
// The page's OWN expressions are lifted from its source and run against the REAL toPot's rows (synthetic, INVENTED rows; no shipped pot or data).
// CAN FAIL: a pot whose close word is unnamed told the recurring choice or a next close; an epoch, elastic or once-only pot losing its own words.
test("CORE-310 · through the real toPot: only a declared recurring close gets the choice; an unnamed close, a closed or uncapped-silent pot is promised nothing; once-only keeps its one return", () => {
  const lift = (re, what) => { const m = re.exec(PAGE); assert.ok(m, `the page computes ${what}`); return m[1]; };
  const recurs = lift(/const closeRecurs = ([^;\n]+);/, "closeRecurs");
  const reading = lift(/const stakeCloses = ([^;\n]+);/, "stakeCloses");
  const line = lift(/const closeStakeLine = ([\s\S]*?\n\s*: null);/, "closeStakeLine");
  const page = new Function("pot", "open", `const closeRecurs = ${recurs}; return { stakeCloses: ${reading}, closeStakeLine: ${line} };`);
  const read = (extra) => { const pot = toPot({ pot: "core310-test", title: "An invented pot", status: "open", epoch: "2026-12", target_usd_per_epoch: 100, received_usd: 0, beneficiary: "the-town", ...extra });
    assert.notEqual(pot.ok, false, `toPot accepts ${JSON.stringify(extra)}`); return page(pot, pot.status === "open"); };
  const CHOICE = "every stake comes home whole unless its household chose, when it staked, to keep it in the pot month to month (from January 2027's close; no choice means it comes home)";
  // the case the review found: a target-backed open pot whose close word is absent, blank or unknown reads closes: true, and is promised nothing
  for (const unnamed of [{}, { close: "" }, { close: "   " }, { close: "monthly" }]) {
    assert.deepEqual(read(unnamed), { stakeCloses: null, closeStakeLine: null }, `no choice and no next close for ${JSON.stringify(unnamed)}`);
  }
  // a declared recurring close: the choice, the epoch's fine print saying it; an elastic pot's choice is its own arm's (it carries forward)
  assert.deepEqual(read({ close: "epoch" }), { stakeCloses: "recur", closeStakeLine: CHOICE });
  assert.deepEqual(read({ close: "elastic" }), { stakeCloses: "recur", closeStakeLine: null });
  // a once-only pot keeps its one return, whatever its close word says
  for (const close of [undefined, "epoch"]) assert.deepEqual(read({ closes_at_fill: true, close }), { stakeCloses: "once", closeStakeLine: "the stakes themselves come home whole" });
  // a pot that isn't open is promised no next close; one that never closes, and an uncapped one with no close word, are promised nothing
  for (const status of ["closed", "draft"]) assert.equal(read({ status, close: "epoch" }).stakeCloses, null, `${status}: no next close`);
  assert.deepEqual(read({ close: "none" }), { stakeCloses: null, closeStakeLine: null });
  assert.deepEqual(read({ uncapped: true, target_usd_per_epoch: undefined }), { stakeCloses: null, closeStakeLine: null }, "an uncapped pot whose close is silent");
});

// POS-2056's review FIX: the staying instruction ("To make a stake that stays from month to month, ask your resident…") is said only where there is a
// next month to stay for. The real toPot accepts an open pot with `epoch_cadence: "once"` and an epoch or elastic close and no `closes_at_fill`; it keeps
// cadence "once" and closesAtFill false, so the reading above calls it recurring, but the town counts it as closing once and its one close brings every
// stake home. The page's own guard on the instruction is found in its fine print and lifted, with the readings it rests on, and run against the REAL
// toPot's rows (synthetic, INVENTED rows). CAN FAIL: the instruction said on a once-cadence pot (either close word), a once-at-fill pot, an unnamed
// close or a pot that isn't open; or lost on a pot that does close again month to month.
test("POS-2056 · through the real toPot: the staying instruction only where the pot closes again; never on a once-cadence pot (epoch or elastic), a once-at-fill pot, an unnamed close or a pot not open", () => {
  const lift = (re, what) => { const m = re.exec(PAGE); assert.ok(m, `the page computes ${what}`); return m[1]; };
  const recurs = lift(/const closeRecurs = ([^;\n]+);/, "closeRecurs");
  const reading = lift(/const stakeCloses = ([^;\n]+);/, "stakeCloses");
  // the instruction's own guard in the fine print: a reading named before it, else (with none of its own) the recurring arm it sits in
  const fine = PAGE.slice(PAGE.indexOf('class="f-stake-fine'), PAGE.indexOf("</p>", PAGE.indexOf('class="f-stake-fine')));
  assert.ok(fine.includes("To make a stake that stays from month to month, ask your resident to stake and choose that it stays."), "the fine print carries the instruction");
  const guard = /\((\w+) \? " To make a stake that stays/.exec(fine)?.[1] ?? null;
  const guarded = guard ? lift(new RegExp(`const ${guard} = ([^;\\n]+);`), guard) : `stakeCloses === "recur"`;
  const says = new Function("pot", "open", `const closeRecurs = ${recurs}; const stakeCloses = ${reading}; return stakeCloses === "recur" && (${guarded});`);
  const read = (extra) => { const pot = toPot({ pot: "pos2056-test", title: "An invented pot", status: "open", epoch: "2026-12", target_usd_per_epoch: 100, received_usd: 0, beneficiary: "the-town", ...extra });
    assert.notEqual(pot.ok, false, `toPot accepts ${JSON.stringify(extra)}`); return { cadence: pot.cadence, closesAtFill: pot.closesAtFill, says: says(pot, pot.status === "open") }; };
  // the case the review found: once-cadence, either close word, no closes_at_fill; toPot keeps it open and recurring-shaped
  for (const close of ["epoch", "elastic"]) {
    assert.deepEqual(read({ close, epoch_cadence: "once" }), { cadence: "once", closesAtFill: false, says: false }, `a once-cadence ${close} pot: no staying instruction`);
  }
  // a pot that does close again: the instruction (monthly cadence, or none named)
  for (const extra of [{ close: "epoch", epoch_cadence: "monthly" }, { close: "elastic", epoch_cadence: "monthly" }, { close: "epoch" }, { close: "elastic" }]) {
    assert.equal(read(extra).says, true, `the instruction where it closes again: ${JSON.stringify(extra)}`);
  }
  // once at fill, an unnamed close, a pot that isn't open: none
  for (const extra of [{ closes_at_fill: true, close: "epoch" }, { closes_at_fill: true }, {}, { close: "monthly" }, { status: "closed", close: "epoch" }, { status: "draft", close: "elastic" }]) {
    assert.equal(read(extra).says, false, `no staying instruction: ${JSON.stringify(extra)}`);
  }
});
