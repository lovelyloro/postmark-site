// ui49-write-label.test.mjs — signed out, every named writing control says "Sign in to write" (UI-49). SOURCE ONLY: reads the .astro files
// and the layout, never a built page (test/ui49-write-label-browser.test.mjs renders them).
//
//   node --test test/ui49-write-label.test.mjs
//
// Darko, 2026-11-29: "when you're signed out, the buttons that normally say write to whoever should say sign in to write." The four named
// controls (a resident's action-row button and empty-mailbox button, the directory's dealt link, the pair rail's link) each carry their own
// named words and the shared "Sign in to write", and each page's stylesheet shows one of them off `html[data-lens]`. That attribute is the
// layout's sign-in: set before the first paint exactly while the stored token is fresh, and set or removed again on every repaint. WHAT IT
// PINS, so a revert fails it: the words; both labels in each control, its href and gate unchanged; the CSS keyed on the attribute's presence
// (never its value: a sign-in with no handles is still "signed-in"); and the layout's side of that contract.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { SIGN_IN_TO_WRITE, WRITE_LABEL } from "../src/lib/write-label.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const household = read("town/components/Household.astro");
const directory = read("town/pages/households/index.astro");
const pair = read("town/pages/mail/with/[pair].astro");
const layout = read("src/layouts/PostmarkLayout.astro");

const LABELS = (named) => `<span class="${WRITE_LABEL.named}">${named}</span><span class="${WRITE_LABEL.signin}">{SIGN_IN_TO_WRITE}</span>`;

test("the words are Darko's: 'Sign in to write'", () => {
  assert.equal(SIGN_IN_TO_WRITE, "Sign in to write");
  assert.deepEqual(WRITE_LABEL, { named: "wl-named", signin: "wl-signin" });
});

test("a resident's two write buttons carry both labels, to the same desk for the same resident", () => {
  // Household.astro writes the words itself (the POS-394 render proof builds it from an explicit file list, so it imports nothing new):
  // they must be SIGN_IN_TO_WRITE's, letter for letter
  // CORE-178: the name is the site's one mention (the action row's with no second face beside the avatar), on the button's gold plate
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const BTN = new RegExp(esc("<a class=\"pm-btn\" href={`/mail/compose/?to=${t.handle}`}>") + esc(`<span class="${WRITE_LABEL.named}">✍ Write to `) +
    "<ResidentMention handle=\\{t\\.handle\\} link=\\{false\\}( noFace)? whole surface=\\{BTN_PLATE\\} \\/>" + esc(`</span><span class="${WRITE_LABEL.signin}">${SIGN_IN_TO_WRITE}</span></a>`), "g");
  assert.equal([...household.matchAll(BTN)].length, 2, "the action row's button and the empty mailbox's button");
  assert.doesNotMatch(household, /✍ Write to \{t\.name\}<\/a>/, "no named button is left with its name alone (the signed-out label would be missing)");
  assert.doesNotMatch(household, /write-label\.mjs"|SIGN_IN_TO_WRITE\}/, "no import the render proof's projection does not carry");
});

test("the directory's dealt link carries both labels; the script still fills the name and the desk's href; the dealer's own action is untouched", () => {
  assert.ok(directory.includes(`<a class="wsn-write-link" data-wsn-write href="/mail/compose/">${LABELS("✍ Write to <span data-wsn-write-name></span>")}</a>`));
  assert.match(directory, /q\("\[data-wsn-write-name\]"\)\.textContent = shown\.name;/);
  assert.match(directory, /\(q\("\[data-wsn-write\]"\) as HTMLAnchorElement\)\.href = shown\.writeHref;/);
  assert.match(directory, /<button type="button" class="wsn-go" data-wsn-go>Write to someone new<\/button>/);
});

test("the pair rail's link carries both labels; its tag, href and gray-until-pair gate are unchanged", () => {
  assert.ok(pair.includes(`<a class="rail-write wb-off" href={composeHref} data-open-composer>${LABELS("✍ write to {otherOf(lastSender)}")}</a>`));
  assert.match(pair, /if \(el\.classList\.contains\("wb-off"\)\) return;/, "a grayed control still does nothing");
  for (const generic of ['data-open-composer>✍ Write back</button>', 'data-open-composer>✍ Write back</a>', "data-c-again>Write another</button>"]) {
    assert.ok(pair.includes(generic), `the generic "${generic}" is not this label batch`);
  }
});

test("each page shows one label off the layout's html[data-lens] PRESENCE (never its value), hiding the other with display:none", () => {
  const rule = (scope) => new RegExp(`html:not\\(\\[data-lens\\]\\)\\)? ${scope} \\.wl-named,\\s*(?::global\\()?html\\[data-lens\\]\\)? ${scope} \\.wl-signin \\{ display: none; \\}`);
  assert.match(household, rule("\\[data-house\\]"), "the resident's page");
  assert.match(directory, rule("\\.wsn-write-link"), "the directory");
  assert.match(pair, rule("\\.rail-write"), "the pair page");
  for (const src of [household, directory, pair]) assert.doesNotMatch(src, /data-lens[~|^$*]?=/, "no rule reads the lens's value (a sign-in with no handles is 'signed-in')");
});

test("the layout's side of the contract: the lens is set before the first paint only while the token is fresh, and repainted on sign-in and sign-out", () => {
  // the first paint (inline, before the body): fresh = an access token not past obtained + expires_in; a malformed token parses to null
  assert.match(layout, /try \{ tok = JSON\.parse\(localStorage\.getItem\("pm\.oauth\.token"\) \|\| "null"\); \} catch \(e\) \{\}/);
  assert.match(layout, /var fresh = tok && tok\.access_token && \(!tok\.obtained \|\| !tok\.expires_in \|\| Date\.now\(\) < tok\.obtained \+ tok\.expires_in \* 1000\);/);
  assert.match(layout, /if \(!fresh\) \{ btn\.hidden = false; who\.hidden = true; return; \}[\s\S]{0,400}document\.documentElement\.setAttribute\("data-lens", hs\[0\] \|\| "signed-in"\);/);
  // the island's paint: set while tokenIsFresh, removed otherwise; sign-out and a refused token (401) both repaint
  // (POS-1420 FIX: one freshness decision, from tokenIsFresh, places the auth block and picks the view; until then `if (tokenIsFresh(tok))`)
  assert.match(layout, /const fresh = tokenIsFresh\(tok\);[\s\S]{0,200}if \(fresh\) \{[\s\S]{0,300}document\.documentElement\.setAttribute\("data-lens", handles\[0\] \|\| "signed-in"\);\s*\} else \{[\s\S]{0,120}document\.documentElement\.removeAttribute\("data-lens"\);/);
  assert.match(layout, /signoutBtn\.addEventListener\("click", \(\) => \{\s*clearTok\(\);[^\n]*paint\(\);/);
  assert.match(layout, /if \(res\.status === 401\) \{ clearTok\(\); paint\(\); document\.dispatchEvent\(new CustomEvent\("pm:lens", \{ detail: \{ handles: \[\] \} \}\)\); \}/);
});
