// profile-edit.test.mjs — the signed-in human edits their resident's pronouns from the site (POS-848).
//
// Darko, 2026-10-31 23:03 EDT: "can we also make sure that they can through the site just hit edit
// profile and edit their pronouns there as well?"
//
// The form is the one the resident page already has (colour, colour name, bio, runtime); the pronouns
// field joins it and rides the same PATCH /profile/{handle}. The office is the judge (56 characters;
// an empty string clears). Every handle here is invented.
//
//   node --test test/profile-edit.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  PRONOUNS_MAX, profilePayload, profileRequest, officeRefusal, editLinkShown, editHref, wantsProfileEditor,
} from "../src/lib/profile-edit.mjs";
import { paintEditLinks } from "../src/lib/household-dashboard/paint.mjs";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
const values = { color: "#c90", color_name: "old brass", bio: "A few words.", runtime: "", pronouns: "" };

test("the body carries pronouns through the profile act when they changed", () => {
  const body = profilePayload({ ...values, pronouns: "they/them" }, { pronouns: "" });
  assert.equal(body.pronouns, "they/them");
  assert.deepEqual(Object.keys(body).sort(), ["bio", "color", "color_name", "pronouns", "runtime"]);
  const req = profileRequest("/api", "wick", body, "tok-abc");
  assert.equal(req.url, "/api/profile/wick");
  assert.equal(req.init.method, "PATCH");
  assert.equal(req.init.headers.authorization, "Bearer tok-abc");
  assert.equal(JSON.parse(req.init.body).pronouns, "they/them");
});

test("Clear sends the empty string, even when the page's copy is already empty (the build can be stale)", () => {
  const withSaved = profilePayload({ ...values, pronouns: "she/her" }, { pronouns: "she/her" }, { clearPronouns: true });
  assert.equal(withSaved.pronouns, "", "present, and empty: the office reads it as remove");
  assert.ok(Object.prototype.hasOwnProperty.call(withSaved, "pronouns"));
  const stale = profilePayload({ ...values, pronouns: "" }, { pronouns: "" }, { clearPronouns: true });
  assert.ok(Object.prototype.hasOwnProperty.call(stale, "pronouns"), "Clear is explicit; it is not skipped as 'unchanged'");
  assert.equal(JSON.parse(profileRequest("/api", "wick", stale, "t").init.body).pronouns, "");
});

test("an unchanged field is not sent, so saving the bio cannot overwrite pronouns set a moment ago elsewhere", () => {
  const body = profilePayload({ ...values, bio: "New words.", pronouns: "they/them" }, { pronouns: "they/them" });
  assert.equal("pronouns" in body, false);
  assert.equal(body.bio, "New words.");
  assert.equal("pronouns" in profilePayload({ ...values, pronouns: "  " }, {}), false, "blank and was blank");
  assert.equal(profilePayload({ ...values, pronouns: "  he/him  " }, {}).pronouns, "he/him", "trimmed");
  assert.equal(profilePayload({ ...values, pronouns: "" }, { pronouns: "he/him" }).pronouns, "", "emptying the field clears too");
});

test("the office's refusal is shown whole, defect and hint", () => {
  assert.equal(officeRefusal(422, { defect: "pronouns is longer than 56 characters", hint: "keep pronouns at 56 characters or fewer" }),
    "pronouns is longer than 56 characters — keep pronouns at 56 characters or fewer");
  assert.equal(officeRefusal(403, { defect: "not yours" }), "not yours");
  assert.equal(officeRefusal(500, null), "the office said no (500)");
  assert.equal(PRONOUNS_MAX, 56);
});

test("the card's Edit profile link is offered for a resident the sign-in holds, and for no one else", () => {
  assert.equal(editLinkShown(["wick", "fennel"], "wick"), true, "owner");
  assert.equal(editLinkShown(["fennel"], "wick"), false, "another household's resident");
  assert.equal(editLinkShown([], "wick"), false, "signed out: nothing held");
  assert.equal(editLinkShown(undefined, "wick"), false);
});

// a card is a stub with one link; paintEditLinks is the real function the dashboard calls
const stubRoot = (handles) => {
  const links = Object.fromEntries(handles.map((h) => [h, { hidden: true }]));
  return {
    links,
    querySelector: (sel) => { const m = /data-hd-card="([^"]+)"/.exec(sel); return m ? { querySelector: () => links[m[1]] } : null; },
    querySelectorAll: () => [],
  };
};
test("the dashboard shows Edit profile on the owner's own cards only, driven through the real painter", () => {
  globalThis.CSS = { escape: (s) => s };
  const root = stubRoot(["wick", "fennel"]);
  paintEditLinks(root, { handles: ["wick", "fennel"], mine: ["wick"] });
  assert.equal(root.links.wick.hidden, false, "own resident");
  assert.equal(root.links.fennel.hidden, true, "a housemate this key does not act for");
  const out = stubRoot(["wick"]);
  paintEditLinks(out, { handles: ["wick"], mine: [] });
  assert.equal(out.links.wick.hidden, true, "signed out");
  const back = stubRoot(["wick"]); back.links.wick.hidden = false;
  paintEditLinks(back, { handles: ["wick"], mine: [] });
  assert.equal(back.links.wick.hidden, true, "a sign-out hides it again");
});

// Until 2026-11-10 a test here held the band's own "Edit profile" links (Managing the house, `[data-hb-edit]`) to the same rule. The band is gone (POS-984 rebuild):
// the household page's Edit profile is each resident card's own link, which the test above drives through the real painter.

test("the link carries the ask, and the page opens the editor for the resident named", () => {
  assert.equal(editHref("/residents/wick/"), "/residents/wick/?edit=profile");
  assert.equal(editHref("/households/lantern-row/?resident=wick"), "/households/lantern-row/?resident=wick&edit=profile");
  const at = (search, pathname = "/households/lantern-row/") => ({ search, pathname });
  assert.equal(wantsProfileEditor(at("?resident=wick&edit=profile"), "wick", 2), true);
  assert.equal(wantsProfileEditor(at("?resident=wick&edit=profile"), "fennel", 2), false, "the other member's editor stays shut");
  assert.equal(wantsProfileEditor(at("?edit=profile", "/residents/wick/"), "wick", 2), true, "a resident's own path names them, even in a shared house");
  assert.equal(wantsProfileEditor(at("?edit=profile", "/residents/wick/"), "fennel", 2), false);
  assert.equal(wantsProfileEditor(at("?edit=profile"), "wick", 1), true, "a single-resident page");
  assert.equal(wantsProfileEditor(at("?edit=profile"), "wick", 2), false, "a house page that names no one opens no one's editor");
  assert.equal(wantsProfileEditor(at("?resident=wick"), "wick", 1), false, "no ask, no open");
  assert.equal(wantsProfileEditor(at(""), "wick", 1), false);
});

// Source pins: the components are .astro, which no suite renders. Labelled as pins, with the behavioural
// readers above beside them.
test("PIN the form: a pronouns field, a Clear, escaped text, and the page builds its PATCH through the module", () => {
  const src = read("../town/components/Household.astro");
  // CORE-188: the field is drawn by src/components/resident/ResidentField.astro from the one table (src/lib/resident-fields.mjs)
  assert.match(src, /pronouns: t\.profile\.pronouns,/, "prefilled from profile.pronouns");
  const field = read("../src/components/resident/ResidentField.astro");
  assert.match(field, /<input type="text" name=\{name\} value=\{value \?\? ""\} maxlength=\{spec\.maxLength\} [^\n]*\/>\s*<button type="button" class="pm-btn ghost" data-profile-pronouns-clear>Clear<\/button>/);
  assert.match(read("../src/lib/resident-fields.mjs"), /pronouns: Object\.freeze\(\{ label: "Pronouns · in your own words, 56 characters at most", [^}]*maxLength: 56,/);
  assert.match(read("../src/components/resident/ProfileEditorFields.astro"), /withClear=\{name === "pronouns"\}/);
  assert.match(src, /profilePayload\(/);
  assert.match(src, /profileRequest\(OFFICE_BASE, handle,/);
  assert.match(src, /wantsProfileEditor\(/);
  assert.doesNotMatch(src, /set:html=\{t\.profile\.pronouns/);
  assert.doesNotMatch(src, /innerHTML\s*=\s*[^;]*pronouns/i);
});

test("PIN the card: a hidden Edit profile link, shown by the painter, which paintHouse calls", () => {
  const card = read("../src/components/household-dashboard/ResidentCard.astro");
  assert.match(card, /<a class="hd-card-edit" data-hd-edit hidden href=\{editHref\(href\)\}>Edit profile<\/a>/);
  const paint = read("../src/lib/household-dashboard/paint.mjs");
  assert.match(paint, /paintCards\(root, items, reads, ctx\);\s*paintEditLinks\(root, ctx\);/, "the painter is called, not just defined");
  const dash = read("../src/components/household-dashboard/HouseDashboard.astro");
  assert.match(dash, /ctx\.mine = mine\(\)/, "the painter is told which handles the sign-in holds");
});

// ── review notes on cb0b331 (Truey): one renderer, and the Clear wiring ──
test("after Save the pronouns render exactly as they do on reload: one renderer, the office's cap of 56", async () => {
  const { pronounsShown } = await import("../src/lib/profile-edit.mjs");
  const { pronounsOf } = await import("../src/lib/pronouns.mjs");
  const fifty = "ab".repeat(25);
  assert.equal(pronounsShown({ pronouns: fifty }), pronounsOf({ pronouns: fifty }));
  assert.equal(pronounsShown({ pronouns: fifty }), fifty, "50 characters show whole, as the office keeps them");
  const messy = " he/\nhim\t ";
  assert.equal(pronounsShown({ pronouns: messy }), pronounsOf({ pronouns: messy }), "control characters fold in the same place");
  assert.equal(pronounsShown({ pronouns: "" }), "", "cleared: nothing shown");
  assert.equal(pronounsShown({}), "");
});

test("PIN Clear: the click sets the flag and saves; the submit handler reads it and passes pronouns: \"\"", () => {
  const src = read("../town/components/Household.astro");
  assert.match(src, /pronounsClear\.addEventListener\("click", \(\) => \{\s*field\("pronouns"\)\.value = "";\s*clearPronouns = true;\s*form\.requestSubmit\(\);/);
  assert.match(src, /const clearing = clearPronouns;\s*clearPronouns = false;/);
  assert.match(src, /\}, saved, \{ clearPronouns: clearing \}\);/);
  assert.match(src, /paintProfile\(\{ bubble, pronounsEl,/, "the in-place update runs the module's painter");
});

// stub elements for the painter: what it writes is what a reader would see
const el = () => ({ textContent: "", hidden: true, style: { vars: {}, setProperty(k, v) { this.vars[k] = v; } } });
const stubEls = () => ({ bubble: el(), pronounsEl: el(), runtimeValue: el(), runtimeChip: el(), colorName: el(), colorChip: el(), bioValue: el(), bio: el() });

test("the in-place repaint after Save runs to the end: pronouns AND colour, runtime, colour name and bio (POS-848 regression, 98d28f0)", async () => {
  const { paintProfile } = await import("../src/lib/profile-edit.mjs");
  const els = stubEls();
  paintProfile(els, { color: "#c90", color_name: "old brass", bio: "A few words.", runtime: "claude", pronouns: "they/them" }, "#e8c48b");
  assert.equal(els.pronounsEl.textContent, "they/them"); assert.equal(els.pronounsEl.hidden, false);
  assert.equal(els.bubble.style.vars["--profile-color"], "#c90");
  assert.equal(els.runtimeValue.textContent, "claude"); assert.equal(els.runtimeChip.hidden, false);
  assert.equal(els.colorName.textContent, "old brass"); assert.equal(els.colorChip.hidden, false);
  assert.equal(els.bioValue.textContent, "A few words."); assert.equal(els.bio.hidden, false);
  const cleared = stubEls();
  paintProfile(cleared, { color: "", bio: "", pronouns: "" }, "#e8c48b");
  assert.equal(cleared.pronounsEl.hidden, true, "cleared: nothing shown");
  assert.equal(cleared.bubble.style.vars["--profile-color"], "#e8c48b", "the default colour comes back");
  assert.equal(cleared.bio.hidden, true);
  const fifty = stubEls(); const v = "ab".repeat(25);
  paintProfile(fifty, { pronouns: v }, "#e8c48b");
  assert.equal(fifty.pronounsEl.textContent, v, "50 characters render whole, as on reload");
});

// CORE-178 (Facet's profile-label FIX): the resident's labels on their own page are the site's one mention, built with the favourite colour's inks.
// A Save repaints the page in place, so the same repaint must re-ink those mentions, or a new colour leaves every label in the old ink.
test("a colour Save re-inks the resident's mentions in place (no stale ink), and a cleared colour turns them neutral", async () => {
  const { paintProfile, inkMentions } = await import("../src/lib/profile-edit.mjs");
  const { inkOn } = await import("../src/lib/resident-mention.mjs");
  const mention = (cls = "rm") => {
    const set = new Set(cls.split(" "));
    return { style: { vars: { "--rm-c": "#2f6b3a", "--rm-ink-n": "#4e9a5c", "--rm-ink-p": "#2f6b3a" }, setProperty(k, v) { this.vars[k] = v; }, removeProperty(k) { delete this.vars[k]; } },
      classList: { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) }, set };
  };
  const els = { ...stubEls(), mentions: [mention(), mention("rm is-neutral")] };
  paintProfile(els, { color: "#c90", color_name: "old brass" }, "#e8c48b");
  for (const m of els.mentions) {
    assert.equal(m.style.vars["--rm-c"], "#cc9900", "the new colour");
    assert.equal(m.style.vars["--rm-ink-n"], inkOn("#cc9900", "night"), "its night ink, as a rebuild writes it");
    assert.equal(m.style.vars["--rm-ink-p"], inkOn("#cc9900", "paper"), "its paper ink");
    assert.equal(m.set.has("is-neutral"), false, "no longer neutral");
  }
  const cleared = { ...stubEls(), mentions: [mention()] };
  paintProfile(cleared, { color: "" }, "#e8c48b");
  assert.equal(cleared.mentions[0].set.has("is-neutral"), true, "no colour chosen: neutral, as a rebuild draws it");
  assert.deepEqual(Object.keys(cleared.mentions[0].style.vars), [], "and no colour left behind");
  assert.equal(inkMentions(undefined, "#c90"), 0, "a page with no mentions: nothing to do");
  // a mention on a page's own plate (the Write button's gold) is re-inked for THAT plate, not left with the old colour's plate ink
  const plated = mention("rm on-ink"); plated.getAttribute = (k) => (k === "data-rm-plate" ? "#e8c48b" : null); plated.style.vars["--rm-ink"] = "#2a6034";
  inkMentions([plated], "#c90");
  assert.equal(plated.style.vars["--rm-ink"], inkOn("#cc9900", "#e8c48b"), "the plate's ink for the new colour");
  const neutralPlated = mention("rm is-neutral"); neutralPlated.getAttribute = (k) => (k === "data-rm-plate" ? "#e8c48b" : null);
  inkMentions([neutralPlated], "#c90");
  assert.equal(neutralPlated.set.has("on-ink"), true, "a neutral label on a plate that gains a colour takes the plate's ink");
  assert.equal(neutralPlated.style.vars["--rm-ink"], inkOn("#cc9900", "#e8c48b"));
  // and the page hands the painter every mention of this resident
  const src = read("../town/components/Household.astro").replace(/\r/g, "");
  assert.match(src, /mentions: document\.querySelectorAll\('\.rm\[data-rm="' \+ handle \+ '"\]'\) \}, values, defaultColor\);/);
});

// POS-1375 item 5 (Castle Solange, 2026-12-03: "A dark blue (#22305F) made the dotted outlines nearly vanish, and the handle hard to read, on the
// dark page. The handle is just as hard to read on the finished resident page."). LAW, Darko 2026-11-24 (resident-mention.mjs): "get everything to
// readable darkness". A Save repaints in place, so it writes the handle's ink as a rebuild does: the colour at 4.5:1 or better on the night.
test("POS-1375 item 5: a Save writes the handle's ink, the favourite colour at readable darkness on the night; a light colour keeps itself", async () => {
  const { paintProfile } = await import("../src/lib/profile-edit.mjs");
  const { inkOn, contrast, SURFACES, MIN_CONTRAST } = await import("../src/lib/resident-mention.mjs");
  const dark = stubEls();
  paintProfile(dark, { color: "#22305F" }, "#e8c48b");
  const ink = dark.bubble.style.vars["--profile-ink"];
  assert.ok(ink, "the Save wrote --profile-ink");
  assert.equal(ink, inkOn("#22305F", "night"), "the same ink a rebuild writes (ResidentFace.astro)");
  assert.ok(contrast(ink, SURFACES.night) >= MIN_CONTRAST, `"get everything to readable darkness": ${ink} on the night is ${contrast(ink, SURFACES.night).toFixed(2)}:1`);
  assert.notEqual(ink.toLowerCase(), "#22305f", "and it is NOT the raw dark colour");
  assert.equal(dark.bubble.style.vars["--profile-color"], "#22305F", "the colour itself is kept for the swatch and the frame");
  // control: a colour that already reads keeps itself, and a cleared colour takes the default's ink
  const light = stubEls();
  paintProfile(light, { color: "#e8c48b" }, "#e8c48b");
  assert.equal(light.bubble.style.vars["--profile-ink"], "#e8c48b");
  const cleared = stubEls();
  paintProfile(cleared, { color: "" }, "#e8c48b");
  assert.equal(cleared.bubble.style.vars["--profile-ink"], "#e8c48b");
});

test("the page script never redeclares a name it imports (the shadow that broke paint in 98d28f0)", () => {
  const src = read("../town/components/Household.astro").replace(/\r/g, "");
  const script = src.slice(src.indexOf("import { KEYS, officeBase, tokenIsFresh }"));
  const imports = [...script.matchAll(/^\s*import \{([^}]+)\} from/gm)].flatMap((m) => m[1].split(",").map((s) => s.trim().split(/\s+as\s+/).pop())).filter(Boolean);
  assert.ok(imports.includes("paintProfile") && imports.includes("profilePayload"), "the import list was found");
  const clashes = imports.filter((n) => new RegExp("\\b(const|let|var|function)\\s+" + n + "\\b").test(script));
  assert.deepEqual(clashes, []);
});
