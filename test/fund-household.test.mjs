// fund-household.test.mjs — the fund page credits the payer's HOUSEHOLD (POS-317, Keemin 2026-10-02).
//
//   node --test test/fund-household.test.mjs
//
// "A signed-in payer sees their household's name and types nothing; a signed-out payer is an outside
// gift." In order:
//   1. the reference: card `<pot>_g<id>`, PayPal `<pot>|g<id>`, bare `<pot>` signed out — the same
//      literal cases postmark-office test/fund-household.test.mjs pins for its reader;
//   2. the row: signed in with a household → "for <name>", and every rail carries the account;
//      signed in with none → an outside gift, said so; signed out → the sign-in line, bare rails;
//   3. the page asks GET /me with the layout's own token, and asks nothing when there is no fresh token;
//   4. nothing on the page asks the payer to type a handle.
//
// The site has no DOM library, so the document is hand-rolled: exactly the calls fund-for.mjs makes.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fundRefFor, cardHref, accountRef } from "../src/lib/fund-ref.mjs";
import { fundFor, paintFundFor, mountFundFor, freshToken } from "../src/lib/fund-for.mjs";

const PAGE = readFileSync(new URL("../town/pages/fund/[pot].astro", import.meta.url), "utf8");
const STRIPE = "https://buy.stripe.com/test_link";

// ── a document with the surface fund-for.mjs touches ────────────────────────
function el(attrs = {}, kids = []) {
  const listeners = {};
  const e = {
    attrs: { ...attrs }, hidden: "hidden" in attrs, textContent: "", value: attrs.value ?? "", children: kids,
    getAttribute: (k) => (k in e.attrs ? e.attrs[k] : null),
    setAttribute: (k, v) => { e.attrs[k] = String(v); },
    removeAttribute: (k) => { delete e.attrs[k]; },
    addEventListener: (ev, fn) => { (listeners[ev] ??= []).push(fn); },
    click: () => (listeners.click ?? []).forEach((fn) => fn()),
    querySelector: (sel) => all([e], sel, true)[0] ?? null,
    querySelectorAll: (sel) => all(kids, sel),
  };
  return e;
}
function matches(e, sel) {
  const m = /^\[([\w-]+)\]$/.exec(sel);
  if (!m) throw new Error(`the stub answers [attr] selectors only, not ${sel}`);
  return m[1] in e.attrs;
}
function all(list, sel, deep = true) {
  const out = [];
  for (const e of list) { if (matches(e, sel)) out.push(e); if (deep) out.push(...all(e.children, sel)); }
  return out;
}
function fundPage() {
  const row = el({ "data-fund-for": "", "data-stripe": STRIPE }, [
    el({ "data-for-when": "household", hidden: "" }, [el({ "data-for-name": "" })]),
    el({ "data-for-when": "no-household", hidden: "" }),
    el({ "data-for-when": "signed-out" }, [el({ "data-for-signin": "" })]),
  ]);
  const body = el({}, [
    row,
    el({ "data-card": "", "data-pot": "keeping-ec2", href: `${STRIPE}?client_reference_id=keeping-ec2` }),
    el({ "data-pp-client": "sb" }),
    el({ "data-usdc-household": "", value: "" }),
    el({ "data-usdc-when": "signed-out" }), el({ "data-usdc-when": "household", hidden: "" }),
    el({ "data-ledger-when": "household", hidden: "" }), el({ "data-ledger-when": "outside" }),
    el({ "data-auth-signin": "" }),
  ]);
  return { querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => all([body], s), body };
}
const pick = (doc, sel, val) => doc.querySelectorAll(sel).find((e) => e.getAttribute(sel.slice(1, -1)) === val);

// ── 1 ───────────────────────────────────────────────────────────────────────

test("1 · the reference: card `<pot>_g<id>`, PayPal `<pot>|g<id>`, bare `<pot>` signed out (the office pins the same cases)", () => {
  assert.equal(fundRefFor("keep", 101, "stripe"), "keep_g101");
  assert.equal(fundRefFor("keep", 101, "paypal"), "keep|g101");
  assert.equal(fundRefFor("keep", null, "stripe"), "keep");
  assert.equal(accountRef(273009068), "g273009068");
  assert.equal(cardHref(STRIPE, "keeping-ec2", 273009068), `${STRIPE}?client_reference_id=keeping-ec2_g273009068`);
  assert.equal(cardHref(STRIPE, "keeping-ec2", null), `${STRIPE}?client_reference_id=keeping-ec2`);
  assert.ok(/^[A-Za-z0-9_-]+$/.test(fundRefFor("keeping-ec2", 273009068, "stripe")), "Stripe's alphabet: letters, digits, - and _");
});

// ── 2 ───────────────────────────────────────────────────────────────────────

test("2 · signed in with a household: \"for <name>\", and the card, PayPal and USDC all carry the account", () => {
  const doc = fundPage();
  const f = fundFor({ verified_github: { id: 273009068, login: "harvey" }, fund_holder: { household: "house-of-harvey", name: "House of Harvey", handle: "amia-semper", rule: "first-resident" } });
  assert.deepEqual(f, { state: "household", account: "273009068", name: "House of Harvey" });
  paintFundFor(doc, f, { stripeLink: STRIPE });
  assert.equal(doc.querySelector("[data-for-name]").textContent, "House of Harvey");
  assert.equal(pick(doc, "[data-for-when]", "household").hidden, false);
  assert.equal(pick(doc, "[data-for-when]", "signed-out").hidden, true);
  assert.equal(doc.querySelector("[data-card]").getAttribute("href"), `${STRIPE}?client_reference_id=keeping-ec2_g273009068`);
  assert.equal(doc.querySelector("[data-pp-client]").getAttribute("data-pp-account"), "273009068");
  assert.equal(doc.querySelector("[data-usdc-household]").value, "g273009068");
  assert.equal(pick(doc, "[data-usdc-when]", "household").hidden, false, "the hash form shows, filled");
  assert.equal(pick(doc, "[data-ledger-when]", "household").hidden, false, "\"Recorded in your name\" shows");
});

test("2 · signed in with no household → an outside gift, said so; signed out → the sign-in line, bare rails", () => {
  const none = fundPage();
  paintFundFor(none, fundFor({ verified_github: { id: 5, login: "new" } }), { stripeLink: STRIPE });
  assert.equal(pick(none, "[data-for-when]", "no-household").hidden, false);
  assert.equal(none.querySelector("[data-card]").getAttribute("href"), `${STRIPE}?client_reference_id=keeping-ec2`, "no household: the bare pot, which the watcher files as an outside gift");
  assert.equal(none.querySelector("[data-pp-client]").getAttribute("data-pp-account"), null);

  const out = fundPage();
  paintFundFor(out, fundFor(null), { stripeLink: STRIPE });
  assert.equal(pick(out, "[data-for-when]", "signed-out").hidden, false);
  assert.equal(out.querySelector("[data-usdc-household]").value, "");
  assert.equal(pick(out, "[data-usdc-when]", "household").hidden, true, "the hash form waits for a household");
  assert.equal(pick(out, "[data-ledger-when]", "outside").hidden, false, "it says outside gift, not \"your name\"");
});

// ── 3 ───────────────────────────────────────────────────────────────────────

test("3 · the page asks GET /me with the layout's token, and asks nothing without a fresh one; the sign-in line presses the layout's", async () => {
  const asked = [];
  const fetchImpl = async (url, init) => { asked.push({ url, auth: init.headers.authorization }); return { ok: true, json: async () => ({ verified_github: { id: 101 }, fund_holder: { name: "The Harbor" } }) }; };
  const store = (t) => ({ getItem: () => (t ? JSON.stringify(t) : null) });
  const doc = fundPage();
  const f = await mountFundFor(doc, { storage: store({ access_token: "tok", obtained: 1000, expires_in: 3600 }), fetchImpl, api: "/api", now: 2000 });
  assert.deepEqual(asked, [{ url: "/api/me", auth: "Bearer tok" }]);
  assert.equal(f.name, "The Harbor");

  const before = asked.length;
  const stale = fundPage();
  const g = await mountFundFor(stale, { storage: store({ access_token: "old", obtained: 1000, expires_in: 1 }), fetchImpl, api: "/api", now: 10_000 });
  assert.equal(asked.length, before, "an expired token asks nothing");
  assert.equal(g.state, "signed-out");
  assert.equal(freshToken(store(null)), null);

  let pressed = 0;
  stale.querySelector("[data-auth-signin]").addEventListener("click", () => { pressed += 1; });
  stale.querySelector("[data-for-signin]").click();
  assert.equal(pressed, 1, "the row's sign-in presses the layout's own");
});

test("3 · a sign-in that lands after the page loads repaints the row and the card on `pm:lens`, and a newer answer is never overwritten by an older one (postmark#5604)", async () => {
  const doc = fundPage();
  const heard = {};
  doc.addEventListener = (ev, fn) => { (heard[ev] ??= []).push(fn); };
  const lens = async () => { for (const fn of heard["pm:lens"] ?? []) fn(); await new Promise((r) => setTimeout(r, 0)); };
  let token = null;
  const storage = { getItem: () => (token ? JSON.stringify(token) : null) };
  const answers = [];
  const fetchImpl = (url, init) => new Promise((resolve) => answers.push({ auth: init.headers.authorization, resolve }));
  const me = (body) => ({ ok: true, json: async () => body });

  // the page loads before the layout has stored the token: signed out, the bare pot, and nothing asked
  const first = await mountFundFor(doc, { storage, fetchImpl, api: "/api", now: 2000 });
  assert.equal(first.state, "signed-out");
  assert.equal(answers.length, 0);
  assert.ok((heard["pm:lens"] ?? []).length === 1, "the row listens for the layout's sign-in event");
  assert.equal(doc.querySelector("[data-card]").getAttribute("href"), `${STRIPE}?client_reference_id=keeping-ec2`);

  // the layout finishes the sign-in and says so: the row asks again and the card carries the account
  token = { access_token: "tok", obtained: 1000, expires_in: 3600 };
  await lens();
  assert.equal(answers.length, 1);
  assert.equal(answers[0].auth, "Bearer tok");
  answers[0].resolve(me({ verified_github: { id: 101 }, fund_holder: { name: "The Harbor" } }));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(doc.querySelector("[data-for-name]").textContent, "The Harbor");
  assert.equal(pick(doc, "[data-for-when]", "household").hidden, false);
  assert.equal(doc.querySelector("[data-card]").getAttribute("href"), `${STRIPE}?client_reference_id=keeping-ec2_g101`, "a card gift now carries the account");

  // two events in a row, answered out of order: the newer answer stands
  await lens();
  await lens();
  answers[2].resolve(me({ verified_github: { id: 101 }, fund_holder: { name: "The Harbor" } }));
  await new Promise((r) => setTimeout(r, 0));
  answers[1].resolve(me(null));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(doc.querySelector("[data-card]").getAttribute("href"), `${STRIPE}?client_reference_id=keeping-ec2_g101`, "the older answer is dropped");

  // a sign-out: the layout removes the token and sends the event; the row goes back to signed out, asking nothing
  token = null;
  await lens();
  assert.equal(answers.length, 3);
  assert.equal(pick(doc, "[data-for-when]", "signed-out").hidden, false);
  assert.equal(doc.querySelector("[data-card]").getAttribute("href"), `${STRIPE}?client_reference_id=keeping-ec2`);
});

test("3 · the live order: the token is stored before the page loads, the layout's `pm:lens` lands before the row's own load answer, and that load answer still paints the account at once (Truey's review of site #669)", async () => {
  const doc = fundPage();
  const heard = {};
  doc.addEventListener = (ev, fn) => { (heard[ev] ??= []).push(fn); };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const storage = { getItem: () => JSON.stringify({ access_token: "tok", obtained: 1000, expires_in: 3600 }) };
  const answers = [];
  const fetchImpl = (url, init) => new Promise((resolve) => answers.push({ resolve }));
  const me = (body) => ({ ok: true, json: async () => body });
  const household = { verified_github: { id: 101 }, fund_holder: { name: "The Harbor" } };

  const mounted = mountFundFor(doc, { storage, fetchImpl, api: "/api", now: 2000 });
  assert.equal(answers.length, 1, "the row asks at load");
  for (const fn of heard["pm:lens"] ?? []) fn();
  assert.equal(answers.length, 2, "the layout's answer lands first and the row asks again");

  answers[0].resolve(me(household));
  await mounted;
  await tick();
  assert.equal(doc.querySelector("[data-card]").getAttribute("href"), `${STRIPE}?client_reference_id=keeping-ec2_g101`, "the load answer paints at once, without waiting for the re-ask");
  answers[1].resolve(me(household));
  await tick();
  assert.equal(doc.querySelector("[data-card]").getAttribute("href"), `${STRIPE}?client_reference_id=keeping-ec2_g101`);

  // the row's own load ask fails while the layout's succeeds: the re-ask on `pm:lens` paints the account (on main the row stayed "Sign in")
  const failed = fundPage();
  const heard2 = {};
  failed.addEventListener = (ev, fn) => { (heard2[ev] ??= []).push(fn); };
  const answers2 = [];
  const mount2 = mountFundFor(failed, { storage, fetchImpl: (url, init) => new Promise((resolve) => answers2.push({ resolve })), api: "/api", now: 2000 });
  answers2[0].resolve({ ok: false, status: 502 });
  await mount2;
  assert.equal(pick(failed, "[data-for-when]", "signed-out").hidden, false);
  for (const fn of heard2["pm:lens"] ?? []) fn();
  answers2[1].resolve(me(household));
  await tick();
  assert.equal(failed.querySelector("[data-card]").getAttribute("href"), `${STRIPE}?client_reference_id=keeping-ec2_g101`);
});

test("3 · a failed read is not an answer, in either order: W, the load answer paints and the re-ask fails (a 502, or a throw); X, the re-ask fails first and the load answer lands after; the Card carries the account both ways, and a real sign-out still clears it (Wright's read and Truey's re-read 2 of site #669)", async () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const household = { verified_github: { id: 101 }, fund_holder: { name: "The Harbor" } };
  for (const failure of ["502", "throw"]) {
    const doc = fundPage();
    const heard = {};
    doc.addEventListener = (ev, fn) => { (heard[ev] ??= []).push(fn); };
    let token = { access_token: "tok", obtained: 1000, expires_in: 3600 };
    const storage = { getItem: () => (token ? JSON.stringify(token) : null) };
    const answers = [];
    const fetchImpl = () => new Promise((resolve, reject) => answers.push({ resolve, reject }));

    const mounted = mountFundFor(doc, { storage, fetchImpl, api: "/api", now: 2000 });
    answers[0].resolve({ ok: true, json: async () => household });
    await mounted;
    assert.equal(doc.querySelector("[data-card]").getAttribute("href"), `${STRIPE}?client_reference_id=keeping-ec2_g101`);

    for (const fn of heard["pm:lens"] ?? []) fn();
    if (failure === "502") answers[1].resolve({ ok: false, status: 502 }); else answers[1].reject(new Error("unreachable"));
    await tick();
    assert.equal(doc.querySelector("[data-card]").getAttribute("href"), `${STRIPE}?client_reference_id=keeping-ec2_g101`, `a ${failure} on the re-ask keeps the account on the Card`);
    assert.equal(pick(doc, "[data-for-when]", "household").hidden, false);

    token = null;
    for (const fn of heard["pm:lens"] ?? []) fn();
    await tick();
    assert.equal(answers.length, 2, "a sign-out asks nothing");
    assert.equal(doc.querySelector("[data-card]").getAttribute("href"), `${STRIPE}?client_reference_id=keeping-ec2`, "a real sign-out clears the account");
  }

  // Truey's order X: `pm:lens`, the re-ask fails first while the load ask is still in flight, then the load answer lands good
  const doc = fundPage();
  const heard = {};
  doc.addEventListener = (ev, fn) => { (heard[ev] ??= []).push(fn); };
  const storage = { getItem: () => JSON.stringify({ access_token: "tok", obtained: 1000, expires_in: 3600 }) };
  const answers = [];
  const mounted = mountFundFor(doc, { storage, fetchImpl: () => new Promise((resolve) => answers.push({ resolve })), api: "/api", now: 2000 });
  for (const fn of heard["pm:lens"] ?? []) fn();
  answers[1].resolve({ ok: false, status: 502 });
  await tick();
  assert.equal(pick(doc, "[data-for-when]", "signed-out").hidden, false, "nothing painted yet: the server-rendered signed-out row stands");
  answers[0].resolve({ ok: true, json: async () => household });
  await mounted;
  await tick();
  assert.equal(doc.querySelector("[data-card]").getAttribute("href"), `${STRIPE}?client_reference_id=keeping-ec2_g101`, "the good load answer paints after an earlier-landing failed re-ask");
});

// ── 4 ───────────────────────────────────────────────────────────────────────

test("4 · nothing on the fund page asks the payer to type a handle; the stale card note is gone", () => {
  assert.ok(!/name="handle"/.test(PAGE), "the USDC form asks for no handle");
  assert.ok(!/name="pp-handle"/.test(PAGE), "the PayPal fold asks for no handle");
  assert.ok(!/Say which handle it is for/.test(PAGE));
  assert.ok(!/a person does the\s+witnessing, so it is not instant/.test(PAGE), "the Stripe watcher witnesses on its timer");
  assert.ok(!/which is which — the two rails/.test(PAGE), "the which-is-which box is gone");
  assert.match(PAGE, /data-fund-for/);
  assert.match(PAGE, /Recorded in your household's name on the town's public ledger\./);
  // an outside gift mints nothing: the signed-out lead says so, and never promises stamps
  const outside = PAGE.match(/<span data-ledger-when="outside">([^]*?)<\/span>/)?.[1] ?? "";
  assert.match(outside, /as a gift from outside the town; it mints no stamps\./);
  const ledgerLine = PAGE.match(/<p class="f-ledger-line">([^]*?)<\/p>/)?.[1] ?? "";
  const shownSignedOut = ledgerLine.replace(/<span data-ledger-when="household" hidden>[^]*?<\/span>/, "");
  // (POS-1001, 2026-11-11: the household line now reads "Any stamps the close
  // mints for it"; until then it read "The stamps it mints", and this probe
  // looked only for "stamps it mints", which the new line no longer contains.)
  assert.ok(ledgerLine && /stamps the close mints/.test(ledgerLine), "the household line is in the ledger line to be hidden");
  assert.ok(!/stamps it mints|stamps the close mints|stake, vote and pay/.test(shownSignedOut), "the signed-out lead never promises stamps");
  // the PayPal and USDC buttons open their panels; no separate disclosure row repeats them
  assert.ok(!/<summary>[^]*?PayPal<\/span>/.test(PAGE) && !/<summary><span class="f-usdc-sum">USDC/.test(PAGE), "no summary row repeats a rail button");
  assert.match(PAGE, /aria-controls="usdc" aria-expanded="false" data-open="usdc">USDC</);
  // the three rails, in order: Card · PayPal · USDC
  const card = PAGE.indexOf(">Card ↗<"), pp = PAGE.indexOf('data-open="pay-paypal">PayPal<'), usdc = PAGE.indexOf('data-open="usdc">USDC<');
  assert.ok(PAGE.indexOf('id="pay-paypal"') > usdc && PAGE.indexOf('id="usdc"') > usdc, "the panels sit right under the button row");
  assert.ok(card > 0 && card < pp && pp < usdc, "Card · PayPal · USDC");
});

test("signed in is signed in: with a fresh token the stake island hides its sign-in before it reads, so a failed read never offers a sign-in already done", () => {
  // Wright's visual review of #213: the signed-in shot showed "Sign in with GitHub to stake" beside
  // the header's signed-in state, because the island only hid its sign-in on a SUCCESSFUL estate read.
  const load = PAGE.slice(PAGE.indexOf("async function load() {"), PAGE.indexOf("sform.addEventListener(\"submit\""));
  const freshGate = load.indexOf("if (!tokenIsFresh(t)) { signinWrap.hidden = false; sform.hidden = true; withdraw(); return; }");
  const hidden = load.indexOf("signinWrap.hidden = true;", freshGate);
  const fetchAt = load.indexOf("fetch(officeBase() + \"/household?read=stamps\"");
  assert.ok(freshGate > 0 && hidden > freshGate && hidden < fetchAt, "the sign-in is hidden once the token is fresh, before the read");
});
