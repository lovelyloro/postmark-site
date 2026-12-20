// resident-identity.test.mjs — the Site's one renderer as the World reader's speaker identity (CORE-178; the World hook is WLD-248).
//
// CONTRACT (Facet, CORE-178, relayed 2026-11-24 15:59Z): "identityForSpeaker(handle) → fresh Element | null, optional in createCircleReader and
// the World home-column consumers. A valid whole identity replaces face + name only; time and actions stay. An absent, null, invalid, reused
// or throwing result keeps the existing face/default path. The whole identity must stay accessible, never decorative or aria-hidden." And the
// split: "the Site supplies its ONE renderer (your shared resident-mention form) and its deliberate human handling."
//
// WHAT THIS PROVES NOW, AND WHAT WAITS. This proves the Site's half: the provider's answers (resident-identity.mjs), that mountRoom hands it
// to createCircleReader only when given, and that the Conversations page wires it (text pins). It cannot prove the byline: the installed World
// package (50f…) does not carry WLD-248, so no reader here calls the hook. That proof needs the blessed World tag carrying WLD-248, the site's
// resolver and an installed-package readback, with the pinned World hand-in.
//
//   node --test test/resident-identity.test.mjs
//   CORE178_MOUNT_MODULE=<a circle-reader-mount.mjs> node --test test/resident-identity.test.mjs   (also runs the union-with-CORE-177 arm)

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { identityProvider, speakerFace, speakerPicture } from "../src/lib/resident-identity.mjs";
import { inkOn } from "../src/lib/resident-mention.mjs";

const UNION = process.env.CORE178_MOUNT_MODULE || null;
const { mountRoom } = await import(UNION ? pathToFileURL(UNION).href : "../src/lib/circle-reader-mount.mjs");

// a minimal document: elements that remember their attributes and children
const doc = {
  createElement(tag) {
    const e = { tag, attrs: {}, children: [],
      setAttribute(k, v) { e.attrs[k] = String(v); }, getAttribute(k) { return e.attrs[k] ?? null; },
      appendChild(c) { e.children.push(c); return c; },
      get textContent() { return e.children.map((c) => c.textContent).join(""); } };
    return e;
  },
  createTextNode: (t) => ({ textContent: String(t) }),
};
const FACES = {
  "wren-alder": { name: "Wren Alder", avatar: "/media/wren-card.jpg", color: "#2f6b3a" },
  pale: { name: "Pale", avatar: "https://elsewhere.example/p.png", color: "red" },
  door: { name: "Door", avatar: "https://media.postmark.town/media/door-card.jpg", color: "#abc" },
};
const provide = identityProvider(doc, () => FACES);
const heard = (n) => (n.attrs?.["aria-hidden"] === "true" ? "" : (n.children ? n.children.map(heard).join("") : n.textContent));

test("CONTRACT: a resident the faces name gets the site's one mention, a whole accessible identity: picture, then name in their colour, to their page", () => {
  const id = provide("wren-alder");
  assert.equal(id.tag, "a");
  assert.equal(id.attrs.class, "rm rm-speaker");
  assert.equal(id.attrs.href, "/residents/wren-alder/");
  assert.equal(id.attrs["aria-hidden"], undefined, "CONTRACT: the whole identity is never aria-hidden");
  assert.equal(id.attrs.style, `--rm-c: #2f6b3a; --rm-ink-n: ${inkOn("#2f6b3a", "night")}; --rm-ink-p: ${inkOn("#2f6b3a", "paper")}`);
  const [face, name] = id.children;
  assert.equal(face.attrs.class, "rm-face");
  assert.equal(face.children[0].attrs.src, "/media/wren-card.jpg");
  assert.equal(name.textContent, "Wren Alder");
  assert.equal(heard(id), "Wren Alder", "a screen reader hears the name: the face is the only decorative part");
});

test("CONTRACT: a FRESH element per call, so a reader never moves one statement's identity into another", () => {
  const a = provide("wren-alder"), b = provide("wren-alder");
  assert.notEqual(a, b);
  assert.notEqual(a.children[0], b.children[0]);
});

// CORE-178 for WLD-256 (Facet's settled contract): World's breadcrumb is already a button, so it asks `identityForSpeaker(handle, { link: false })` for
// the same identity as a span, with no anchor nested in its control. ONLY an explicit `false` opts out; every other call draws today's linked identity.
const shape = (n) => (n.children ? { tag: n.tag, attrs: { ...n.attrs }, children: n.children.map(shape) } : { text: n.textContent });
const withoutHref = (s) => { const { href, ...attrs } = s.attrs; return { ...s, attrs }; };
test("WLD-256: link:false gives the same identity as a fresh accessible span, no anchor, no href; nothing else changes", () => {
  const linked = provide("wren-alder");
  const plain = provide("wren-alder", { link: false });
  assert.equal(plain.tag, "span", "a span, to sit inside World's breadcrumb button");
  assert.equal(plain.attrs.href, undefined, "no href");
  const anchors = (n) => (n.tag === "a" ? 1 : 0) + (n.children ?? []).reduce((s, c) => s + anchors(c), 0);
  assert.equal(anchors(plain), 0, "no anchor anywhere inside it");
  assert.equal(plain.attrs["aria-hidden"], undefined, "still a whole accessible identity, never aria-hidden");
  assert.equal(heard(plain), heard(linked), "a screen reader hears the same name");
  // the same name, face, colour (ink variables), underline (the name's class) and recorded handle: the only difference is the tag and the href
  assert.deepEqual({ ...shape(plain), tag: "a" }, withoutHref(shape(linked)), "identical apart from the anchor and its href");
  // a renamed resident: the current identity, the recorded handle kept, under both forms
  const aliased = identityProvider(doc, () => FACES, { aliases: { "wren-old": "wren-alder" } });
  const a1 = aliased("wren-old"), a2 = aliased("wren-old", { link: false });
  assert.equal(a2.attrs["data-rm"], "wren-old", "the recorded handle is kept");
  assert.equal(heard(a2), "Wren Alder", "the current name");
  assert.deepEqual({ ...shape(a2), tag: "a" }, withoutHref(shape(a1)));
  // fresh every call
  const p2 = provide("wren-alder", { link: false });
  assert.notEqual(plain, p2); assert.notEqual(plain.children[0], p2.children[0]);
});

test("WLD-256: one argument, no options, {} and { link: true } (and anything but an explicit false) draw exactly today's linked identity", () => {
  const today = shape(provide("wren-alder"));
  for (const opts of [undefined, {}, { link: true }, { link: "false" }, { link: 0 }, { link: null }, null, "x"]) {
    assert.deepEqual(shape(provide("wren-alder", opts)), today, `${JSON.stringify(opts)}: unchanged`);
  }
  assert.equal(provide("wren-alder").attrs.href, "/residents/wren-alder/");
  // the floors do not move under the option
  for (const opts of [undefined, { link: false }]) {
    assert.equal(identityProvider(doc, () => ({ "human-of-fox": { name: "Fox" } }))("human-of-fox", opts), null, "a house's human: null");
    assert.equal(provide("never-was", opts), null, "unknown: null");
    assert.equal(identityProvider(doc, () => null)("wren-alder", opts), null, "faces not landed: null");
    assert.equal(identityProvider({ createElement() { throw new Error("no dom"); } }, () => FACES)("wren-alder", opts), null, "a failure: null, never a throw");
  }
});

test("WLD-256: every Site caller hands the provider on by reference, so World's second argument reaches it (no one-argument wrapper)", () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.match(read("../src/lib/circle-reader-mount.mjs"), /\.\.\.\(typeof identityForSpeaker === "function" \? \{ identityForSpeaker \} : \{\}\)/, "mountRoom passes the function itself");
  assert.match(read("../src/lib/world-identity.mjs"), /mod\.setViewerIdentityForSpeaker\(app, identityProvider\(/, "the World page sets the provider itself");
  // the Conversations door composes the provider with week 50's human hook (the reader takes one hook): the provider is itself the resident half,
  // and the composition takes the second argument and hands it to both halves (the composition is run below)
  assert.match(read("../town/pages/conversations/index.astro"), /typeof speakerFaces === "function" \? identityProvider\(document, speakerFaces,/);
  // (POS-1596: the composition makes the identity from both halves with the call's options, then hands it to the host's dress)
  assert.match(read("../town/pages/conversations/index.astro"), /identityForSpeaker: \(handle, opts\) => \{\s*const made = \(human && human\(handle, opts\)\) \|\| \(resident && resident\(handle, opts\)\) \|\| null;/);
  assert.match(read("../town/pages/events/[host]/[slug].astro"), /identityForSpeaker: speakerIdentity \} \}\);/);
  for (const f of ["../src/lib/circle-reader-mount.mjs", "../src/lib/world-identity.mjs", "../town/pages/conversations/index.astro", "../town/pages/events/[host]/[slug].astro"]) {
    assert.doesNotMatch(read(f), /identityForSpeaker\s*[:=]\s*\(\s*\w+\s*\)\s*=>/, `${f}: no one-argument wrapper around the provider`);
  }
});

test("the deliberate human handling: a house's human gets null, so the reader keeps its own path (never a resident's picture, colour or page)", () => {
  const withHuman = identityProvider(doc, () => ({ ...FACES, "human-of-fox": { name: "Fox", avatar: "/media/x.jpg", color: "#123456" } }));
  assert.equal(withHuman("human-of-fox"), null);
  assert.notEqual(withHuman("wren-alder"), null, "control: the same provider answers a resident");
});

test("CONTRACT: anything it can't vouch for is null, and it never throws (the reader keeps its face/default path)", () => {
  assert.equal(provide(""), null);
  assert.equal(provide(null), null);
  assert.equal(provide("nobody-the-faces-name"), null, "not in residents-meta");
  assert.equal(provide("__proto__"), null, "an inherited key is not a resident");
  assert.equal(identityProvider(doc, () => null)("wren-alder"), null, "the faces have not landed");
  assert.equal(identityProvider(doc, () => { throw new Error("boom"); })("wren-alder"), null, "a throwing faces getter");
  assert.equal(identityProvider({ createElement() { throw new Error("no dom"); } }, () => FACES)("wren-alder"), null, "a throwing document");
});

test("the picture and colour pass the World's rule for this data: a rooted path or the town's media door, a plain hex", () => {
  const pale = provide("pale");
  assert.equal(pale.attrs.class, "rm is-neutral rm-speaker", "a colour that is not a hex: neutral");
  assert.equal(pale.children[0].textContent, "P", "a third-party picture: the initial");
  assert.equal(provide("door").children[0].children[0].attrs.src, "https://media.postmark.town/media/door-card.jpg");
  for (const bad of ["https://elsewhere.example/a.png", "//evil/a.png", "javascript:alert(1)", "/media/../x", "/a b.png", "http://media.postmark.town/media/x.jpg"]) {
    assert.equal(speakerPicture(bad), null, bad);
  }
  assert.deepEqual(speakerFace({ name: "N", avatar: "/m/n.jpg", color: "#ABCDEF" }), { name: "N", accent: "#abcdef", avatar: "/m/n.jpg" });
});

// ── mountRoom hands it on ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

const fakeModule = () => {
  const seen = [], shown = [];
  return { seen, shown, mod: { READER_CSS: "", createCircleReader(opts) { seen.push(opts); return { showRoom: async (r) => shown.push(["room", r]), showCircle: async (c) => shown.push(["circle", c]) }; } } };
};
const mdoc = { querySelector: () => null, createElement: () => ({ setAttribute() {}, append() {} }), head: { append() {} }, documentElement: { append() {} } };

test("mountRoom hands identityForSpeaker to the reader when given, beside the face provider, and builds EXACTLY its old options when not", async () => {
  const withIt = fakeModule();
  const face = () => null;
  await mountRoom({ doc: mdoc, host: {}, roomId: "r1", importImpl: async () => withIt.mod, faceForSpeaker: face, identityForSpeaker: provide });
  assert.equal(withIt.seen[0].identityForSpeaker, provide, "the site's provider, as given");
  assert.equal(withIt.seen[0].faceForSpeaker, face, "and the face provider still, for whatever the identity declines");
  for (const absent of [undefined, null, "not a function", 5]) {
    const bare = fakeModule();
    await mountRoom({ doc: mdoc, host: {}, roomId: "r1", importImpl: async () => bare.mod, ...(absent === undefined ? {} : { identityForSpeaker: absent }) });
    assert.equal("identityForSpeaker" in bare.seen[0], false, `no identityForSpeaker key for ${String(absent)}`);
  }
});

// Registered only when CORE178_MOUNT_MODULE names the resolved union of this branch's and site #488's circle-reader-mount.mjs (the CI
// built-pages gate refuses any skip beyond its one known calendar skip, so this arm is not a skip either): the lane ran it on that union
// and its hand-in carries the receipt; once both have merged, the ordinary arm above runs against the merged file.
if (UNION) test("the union with CORE-177's mountRoom keeps its `onState` and `circle` beside the identity", async () => {
    const f = fakeModule();
    const onState = () => {};
    await mountRoom({ doc: mdoc, host: {}, roomId: "r1", importImpl: async () => f.mod, onState, circle: "c7", identityForSpeaker: provide });
    assert.equal(f.seen[0].onState, onState);
    assert.equal(f.seen[0].identityForSpeaker, provide);
    assert.deepEqual(f.shown, [["circle", "c7"]], "a selected conversation opens on its circle");
    const g = fakeModule();
    await mountRoom({ doc: mdoc, host: {}, roomId: "r2", importImpl: async () => g.mod });
    assert.deepEqual(g.shown, [["room", "r2"]]);
    assert.equal("identityForSpeaker" in g.seen[0] || "onState" in g.seen[0], false);
  });

// ── against the World's own gate (the pinned consumer contract: World #439 at afd4bb61, Bevel 18:36, relayed by Facet ~18:4xZ) ─────────────
// "createCircleReader / mountCircleReader take optional identityForSpeaker(handle) → fresh Element | null … Absent/null/parented/reused/
// aria-hidden=true/empty/invalid/throw keep the old face/name path. Site must supply a visible, exposed name." The World reader validates every
// answer with its exported `speakerIdentity`. WLD-248 is In Review, not a published package the site has installed, so this arm is registered only
// when CORE178_WORLD_READER names a circle-reader.mjs that carries it (the lane ran it on the pinned file; its hand-in carries the receipt), and the
// CI gate counts no skip.
const WORLD_READER = process.env.CORE178_WORLD_READER || null;
if (WORLD_READER) test("the World's own speakerIdentity accepts every identity the site gives, and turns away what the site turns away", async () => {
  const world = await import(pathToFileURL(WORLD_READER).href);
  assert.equal(typeof world.speakerIdentity, "function", "the reader carries WLD-248's gate");
  // a document whose elements carry what the gate reads: nodeType, parentNode, getAttribute, textContent
  const live = {
    createElement(tag) {
      const e = { nodeType: 1, tagName: tag.toUpperCase(), parentNode: null, attrs: {}, children: [],
        setAttribute(k, v) { e.attrs[k] = String(v); }, getAttribute(k) { return k in e.attrs ? e.attrs[k] : null; },
        appendChild(c) { c.parentNode = e; e.children.push(c); return c; },
        get textContent() { return e.children.map((c) => c.textContent ?? "").join(""); } };
      return e;
    },
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t), parentNode: null }),
  };
  const siteIdentity = identityProvider(live, () => FACES);
  const a = world.speakerIdentity(siteIdentity, "wren-alder");
  assert.ok(a, "the World accepts the site's whole identity");
  assert.equal(a.attrs.class, "rm rm-speaker");
  assert.equal(a.textContent, "Wren Alder", "with its visible, exposed name (the face inside is the only aria-hidden part)");
  const b = world.speakerIdentity(siteIdentity, "wren-alder");
  assert.ok(b && b !== a, "a second statement of the same speaker gets its own fresh node, which the World accepts too");
  assert.equal(world.speakerIdentity(siteIdentity, "human-of-fox"), null, "a house's human: null, the World keeps its own path");
  assert.equal(world.speakerIdentity(siteIdentity, "nobody-the-faces-name"), null, "an unknown speaker: the same");
  // control: the gate is live, so its acceptance above means something
  const once = siteIdentity("pale");
  assert.ok(world.speakerIdentity(() => once, "pale"), "control: a fresh node is accepted once");
  assert.equal(world.speakerIdentity(() => once, "pale"), null, "control: the same node handed back is refused (reuse), as the site never does");
  const hidden = siteIdentity("door"); hidden.setAttribute("aria-hidden", "true");
  assert.equal(world.speakerIdentity(() => hidden, "door"), null, "control: an aria-hidden identity is refused, as the site never makes one");
});

// ── the event page's rooms, and the World page's viewer ───────────────────────────────────────────────────────────────────────────────────

test("toFace: a page that holds the site's own build faces hands them through as they are (the event page, the World page)", () => {
  const siteFaces = { "wren-alder": { name: "Wren Alder", accent: "#2f6b3a", avatar: "https://raw.githubusercontent.com/x/w.png", monogram: "W" } };
  const id = identityProvider(doc, () => siteFaces, { toFace: (f) => f })("wren-alder");
  assert.equal(id.attrs.class, "rm rm-speaker");
  assert.equal(id.children[0].children[0].attrs.src, "https://raw.githubusercontent.com/x/w.png", "the site's own picture rule (resident-mention.mjs § pictureOf), already applied by the build");
  assert.match(id.attrs.style, /--rm-c: #2f6b3a;/);
  assert.equal(identityProvider(doc, () => siteFaces, { toFace: (f) => f })("human-of-x"), null, "a human is still null");
  // control: the default reads residents-meta rows, where `accent` is not a field: the same row is neutral
  assert.equal(identityProvider(doc, () => siteFaces)("wren-alder").attrs.class, "rm is-neutral rm-speaker");
});

// FACET (CORE-178, ~19:1xZ): "At CURRENT b18af539, town/pages/events/[host]/[slug].astro:303 calls mountRoom without identityForSpeaker … Wire the
// EXISTING event-room caller in 178 now, using existing public inputs/safe fallbacks, no new data read". TEXT PIN (the page's script can't run here).
test("TEXT PIN: the event page's room caller hands the reader the identity, from the build's faces on its circles section (no new read)", () => {
  const src = readFileSync(new URL("../town/pages/events/[host]/[slug].astro", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.match(src, /import \{ mentionAliases, publicFaces \} from "@\/lib\/resident-mentions\.mjs";/, "the build's own faces and renames");
  // (the union of #491 into #488 CORE-177: the faces and renames ride as #488's liveFaces/liveAliases, under this one F1 rule, which also covers the roster
  // repaint; the room is drawn through room-voices.mjs, whose fallback mounts the ONE reader with these options, so the page itself calls no mountRoom)
  assert.match(src, /const liveFaces = carriesSpeakerFaces\(sections\) \? publicFaces\(residents\.map\(\(r\) => r\.handle\)\) : null;/, "F1: carried whenever the section can mount a reader");
  assert.match(src, /const liveAliases = carriesSpeakerFaces\(sections\) \? mentionAliases : null;/);
  assert.match(src, /data-rooms=\{JSON\.stringify\(roomIds\)\} data-faces=\{liveFaces \? JSON\.stringify\(liveFaces\) : undefined\} data-aliases=\{liveAliases \? JSON\.stringify\(liveAliases\) : undefined\}/, "carried on the circles section, with the build's renames");
  assert.match(src, /import \{ identityProvider \} from "@\/lib\/resident-identity\.mjs";/);
  assert.match(src, /const speakerIdentity = identityProvider\(document, \(\) => evFaces, \{ toFace: \(f\) => f, aliases: evAliases \}\);/);
  assert.match(src, /drawRoomVoices\(\{ doc: document, card: box, reader, roomId: id, [^\n]*aliases: evAliases,\s*readerOptions: \{[^\n]*identityForSpeaker: speakerIdentity \} \}\)/, "the room's one drawing hands it on, with the renames for its drawn lines");
  assert.equal((src.match(/drawRoomVoices\(/g) ?? []).length, 1, "still one drawing (and through it one reader)");
  assert.equal((src.match(/mountRoom\(/g) ?? []).length, 0, "the page mounts no reader of its own");
  assert.doesNotMatch(src.slice(src.indexOf("THE CIRCLES ISLAND")), /fetch\([^)]*residents-meta/, "no new read of the residents");
});

// WLD-249 (Facet accepted the consumer contract, ~19:1xZ): `setViewerIdentityForSpeaker(appEl, provider|null)` from the SAME served viewer module
// instance as the shell. Behaviour: world-identity.mjs against stand-in viewer modules.
test("the World page's viewer: the site's identity goes in through setViewerIdentityForSpeaker on the shell's own module, and the floor holds without it", async () => {
  const { attachViewerIdentity, VIEWER_URL } = await import("../src/lib/world-identity.mjs");
  assert.equal(VIEWER_URL, "/world-engine/spectator/viewer.mjs", "the URL the World's shell imports, so the same module instance");
  const app = { id: "app" };
  const calls = [];
  const viewer = { setViewerIdentityForSpeaker: (el, provider) => calls.push([el, provider]) };
  assert.deepEqual(await attachViewerIdentity({ doc, app, faces: FACES, importViewer: async () => viewer }), { ok: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], app, "on the viewer's own root");
  const node = calls[0][1]("wren-alder");
  assert.equal(node.attrs.class, "rm rm-speaker", "and the provider is the site's one mention");
  assert.equal(calls[0][1]("human-of-x"), null, "with its human handling");
  // the honest floor: the installed World does not export it yet
  const old = await attachViewerIdentity({ doc, app, faces: FACES, importViewer: async () => ({ mountViewer() {} }) });
  assert.equal(old.ok, false);
  assert.match(old.why, /no setViewerIdentityForSpeaker yet/);
  assert.equal((await attachViewerIdentity({ doc, app, faces: FACES, importViewer: async () => { throw new Error("404"); } })).ok, false, "a module that won't load: nothing changes");
  assert.equal((await attachViewerIdentity({ doc, app, faces: FACES, importViewer: async () => ({ setViewerIdentityForSpeaker() { throw new Error("no"); } }) })).ok, false, "a viewer that refuses: nothing breaks");
  let asked = 0;
  assert.equal((await attachViewerIdentity({ doc, app: null, faces: FACES, importViewer: async () => { asked++; return viewer; } })).ok, false);
  assert.equal(asked, 0, "no viewer root: the module is not even asked");
});

test("TEXT PIN: the World page attaches it from the build's faces, beside the shell it emits, loading the viewer's own URL (no second bundle)", () => {
  const src = readFileSync(new URL("../town/pages/world.astro", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.match(src, /import '@\/styles\/resident-mention\.css';/, "the mention's look in the World page itself");
  assert.match(src, /<div hidden data-world-faces=\{JSON\.stringify\(worldFaces\)\} data-world-aliases=\{JSON\.stringify\(worldAliases\)\}><\/div>/);
  assert.match(src, /faces: worldFaces, toFace: \(f: any\) => f, aliases: worldAliases,/, "the build's renames go in with the faces");
  assert.match(src, /import \{ attachViewerIdentity, VIEWER_URL \} from "@\/lib\/world-identity\.mjs";/);
  assert.match(src, /importViewer: \(\) => import\(\/\* @vite-ignore \*\/ viewerUrl\)/, "the served URL at run time, never bundled again");
  assert.match(src, /app: document\.getElementById\("app"\)/, "the root the shell mounts");
});

// ── F1 and F2 (the independent review on site #491, accepted by Facet) ─────────────────────────────────────────────────────────────────

// F1: "an ended page with zero baked rooms still runs CORE174's data-refresh and can add rooms, but its permanent evFaces is {}. Carry existing public
// faces whenever the conversation section can mount … Pin the empty-bake→late-room case with a flip."
test("F1: the event page carries its speakers' faces whenever its conversation section is drawn: an ended page with no baked rooms included", async () => {
  const { carriesSpeakerFaces } = await import("../src/lib/event-speakers.mjs");
  const endedNoRooms = { cancelled: false, after: true, circles: { state: "none", rooms: [] } };
  assert.equal(carriesSpeakerFaces(endedNoRooms), true, "F1: the refresh (CORE-174) can still add rooms here, so the faces must ride");
  assert.equal(carriesSpeakerFaces({ cancelled: false, after: false, circles: { state: "before", rooms: [] } }), true, "a live event, no rooms yet");
  assert.equal(carriesSpeakerFaces({ cancelled: false, after: true, circles: { state: "rooms", rooms: [{ room: "r1" }] } }), true, "rooms baked");
  assert.equal(carriesSpeakerFaces({ cancelled: true, after: true, circles: { state: "rooms", rooms: [{ room: "r1" }] } }), false, "a cancelled event draws no conversation section");
  assert.equal(carriesSpeakerFaces(null), false);
  // and a late room on that page gets the identity: the page's provider over the faces it now carries
  const late = identityProvider(doc, () => ({ "wren-alder": { name: "Wren Alder", accent: "#2f6b3a", avatar: null, monogram: "W" } }), { toFace: (f) => f });
  assert.equal(late("wren-alder").attrs.class, "rm rm-speaker", "a speaker in a room added after the bake wears the site's form");
});

// F2: "known renamed speakers need their resolved current face/name AND real page … Reuse residentLinks/mentionRoll, no second rename algorithm …
// Test known-alias current identity/href through the actual adapters, including the pending/metadata arrival path, without new reads."
const ROLL2 = [{ handle: "wren-alder", address: { agent: "Wren Alder" }, profile: { color: "#2f6b3a" } }, { handle: "lupi", address: { agent: "Lupi" }, profile: {} }];
const RENAMES2 = { "wren-old": "wren-mid", "wren-mid": "wren-alder", "loop-a": "loop-b", "loop-b": "loop-a", "gone": "nobody-built", "lupi": "lupi-new" };

test("F2: the roll's aliases are resident-link.mjs's own walk: every recorded handle that reaches a page, to its current handle; loops, dead ends and current handles are not aliases", async () => {
  const { mentionRoll } = await import("../src/lib/resident-mention-roll.mjs");
  const aliases = mentionRoll(ROLL2, RENAMES2, {}).aliases();
  assert.deepEqual(aliases, { "wren-old": "wren-alder", "wren-mid": "wren-alder" }, "a chain resolves to its end, in one hop for the live half");
  assert.equal("loop-a" in aliases || "gone" in aliases, false, "a loop or a rename to no page stays the floor");
  assert.equal("lupi" in aliases, false, "a handle that is a resident now is itself, whatever a stale rename says");
});

const SITE_FACES = { "wren-alder": { name: "Wren Alder", accent: "#2f6b3a", avatar: "/media/w.jpg", monogram: "W" } };
const ALIASES = { "wren-old": "wren-alder" };

test("F2: the reader's identity (event and World pages): a speaker recorded under an old handle is named, pictured and linked as the resident they are now", () => {
  const provide2 = identityProvider(doc, () => SITE_FACES, { toFace: (f) => f, aliases: ALIASES });
  const id = provide2("wren-old");
  assert.equal(id.attrs.href, "/residents/wren-alder/", "the real page, not the raw handle's");
  assert.equal(id.children.at(-1).textContent, "Wren Alder", "the current name (Darko c)");
  assert.equal(id.children[0].children[0].attrs.src, "/media/w.jpg", "the current face");
  assert.equal(id.attrs["data-rm"], "wren-old", "the recorded handle is kept on the mention");
  assert.equal(provide2("wren-alder").attrs.href, "/residents/wren-alder/", "bare: a current handle is unchanged");
  assert.equal(provide2("human-of-wren-old"), null, "a human stays the floor");
  assert.equal(provide2("never-was"), null, "an unknown handle stays the floor");
  // control: without the aliases the old handle has no face, which is the defect
  assert.equal(identityProvider(doc, () => SITE_FACES, { toFace: (f) => f })("wren-old"), null, "control: no aliases, no identity (the World's fallback)");
});

test("F2: the World page's adapter hands the viewer the same resolution", async () => {
  const { attachViewerIdentity } = await import("../src/lib/world-identity.mjs");
  let provider = null;
  await attachViewerIdentity({ doc, app: {}, faces: SITE_FACES, toFace: (f) => f, aliases: ALIASES, importViewer: async () => ({ setViewerIdentityForSpeaker: (_, p) => { provider = p; } }) });
  const id = provider("wren-old");
  assert.equal(id.attrs.href, "/residents/wren-alder/");
  assert.equal(id.children.at(-1).textContent, "Wren Alder");
});

test("F2: the residents-meta path (Conversations): the alias resolves the row and the page, and the pending arrival path draws the current resident", async () => {
  const { mentionBridge, upgradePending } = await import("../src/lib/resident-mention-bridge.mjs");
  const { resolveHandle, residentAliasesOf } = await import("../src/lib/resident-identity.mjs");
  const META = { "wren-alder": { name: "Wren Alder", avatar: "/media/w.jpg", color: "#2f6b3a" } };
  // the reader's identity from residents-meta rows
  const viaMeta = identityProvider(doc, () => META, { aliases: ALIASES })("wren-old");
  assert.equal(viaMeta.attrs.href, "/residents/wren-alder/");
  assert.equal(viaMeta.children.at(-1).textContent, "Wren Alder");
  // what personLink does with the bridge absent: the resolved row and href on the plain link; then the bridge arrives. A document whose elements move
  // their children as a DOM does (the bridge's restyle moves the fresh mention's children into the same element)
  const mk = (tag) => {
    const e = { tagName: tag.toUpperCase(), nodeType: 1, attrs: {}, children: [],
      setAttribute(k, v) { e.attrs[k] = String(v); }, getAttribute(k) { return e.attrs[k] ?? null; }, removeAttribute(k) { delete e.attrs[k]; },
      appendChild(c) { if (c.parent) c.parent.children.splice(c.parent.children.indexOf(c), 1); c.parent = e; e.children.push(c); return c; },
      removeChild(c) { e.children.splice(e.children.indexOf(c), 1); c.parent = null; return c; },
      get firstChild() { return e.children[0] ?? null; },
      get textContent() { return e.children.map((c) => c.textContent).join(""); } };
    return e;
  };
  const live = { createElement: mk, createTextNode: (t) => ({ text: String(t), get textContent() { return this.text; } }) };
  const key = resolveHandle("wren-old", ALIASES, META);
  assert.equal(key, "wren-alder");
  const a = mk("a");
  a.setAttribute("class", "c-who"); a.setAttribute("href", `/residents/${key}/`); a.appendChild(live.createTextNode("wren-old"));
  a.setAttribute("data-rm-pending", "wren-old"); a.setAttribute("data-rm-meta", JSON.stringify(META[key])); a.setAttribute("data-rm-opts", JSON.stringify({ cls: "c-who", face: false }));
  const root = { querySelectorAll: () => [a] };
  assert.equal(upgradePending(root, mentionBridge(live)), 1);
  assert.equal(a.attrs.href, "/residents/wren-alder/", "the real page, kept");
  assert.equal(a.textContent, "Wren Alder", "the current name on arrival");
  // the page's carried map, and its floors
  const page = { querySelector: () => ({ getAttribute: () => JSON.stringify(ALIASES) }) };
  assert.deepEqual(residentAliasesOf(page), ALIASES);
  assert.deepEqual(residentAliasesOf({ querySelector: () => null }), {}, "no map on the page: no aliases");
  assert.deepEqual(residentAliasesOf({ querySelector: () => ({ getAttribute: () => "{broken" }) }), {});
  assert.equal(resolveHandle("lupi", { lupi: "lupi-new" }, { lupi: {} }), "lupi-new", "a known alias wins over a raw faces row under the old handle");
  assert.equal(resolveHandle("lupi", {}, { lupi: {} }), "lupi", "bare: no alias, the handle is itself");
  assert.equal(resolveHandle("x", { x: 5 }), "x", "a non-string alias is no alias");
  assert.equal(resolveHandle("__proto__", {}), "__proto__", "an inherited key is no alias");
});

test("ALIAS ORDER: a recorded old handle that still has a raw faces row resolves to the current resident (provider and the page's inline resolver)", async () => {
  // residents-meta still carrying a row under the old handle beside the current one: the alias must win, or the old name and a dead page come back
  const BOTH = {
    "wren-old": { name: "Wren (old)", avatar: "/media/old.jpg", color: "#2f6b3a" },
    "wren-alder": { name: "Wren Alder", avatar: "/media/w.jpg", color: "#2f6b3a" },
  };
  const id = identityProvider(doc, () => BOTH, { aliases: ALIASES })("wren-old");
  assert.equal(id.attrs.href, "/residents/wren-alder/", "the provider: the real page, not the old handle's");
  assert.equal(id.children.at(-1).textContent, "Wren Alder", "the provider: the current name, not the old row's");
  assert.equal(id.attrs["data-rm"], "wren-old", "the recorded handle is kept on the mention");
  assert.equal(identityProvider(doc, () => BOTH, { aliases: ALIASES })("wren-alder").attrs.href, "/residents/wren-alder/", "bare: the current handle is unchanged");
  // the Conversations page's own inline resolver, sliced from the page and run against the same rows
  const vm = await import("node:vm");
  const src = readFileSync(new URL("../town/pages/conversations/index.astro", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const from = src.indexOf("      var residentAliases = (function () {");
  const to = src.indexOf("\n      }\n", src.indexOf("      function currentHandle(handle) {", from)) + 9;
  assert.ok(from > 0 && to > from, "control: the inline resolver is found");
  const ctx = { faces: BOTH, document: { querySelector: () => ({ getAttribute: () => JSON.stringify(ALIASES) }) } };
  vm.runInNewContext(src.slice(from, to) + "\nthis.currentHandle = currentHandle;", ctx);
  assert.equal(ctx.currentHandle("wren-old"), "wren-alder", "the page: a known alias wins over the old handle's raw row");
  assert.equal(ctx.faces[ctx.currentHandle("wren-old")].name, "Wren Alder", "the page: the row it then reads is the current resident's");
  assert.equal(ctx.currentHandle("wren-alder"), "wren-alder", "the page: bare, a current handle is itself");
  assert.equal(ctx.currentHandle("never-was"), "never-was", "the page: unknown stays the floor");
});

// ── the Conversations page wires it (TEXT PINS: no browser here; the byline proof waits on the installed World carrying WLD-248) ──────

test("TEXT PIN: the Conversations door builds the identity from the poller's faces and hands it to the reader; the poller's one mount (the one conversation's) passes the faces", () => {
  const src = readFileSync(new URL("../town/pages/conversations/index.astro", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.match(src, /import \{ identityProvider, residentAliasesOf \} from "@\/lib\/resident-identity\.mjs";/);
  // in the frontmatter, not the door's module: conversations-circles serves that module raw and rewrites only `from "@/lib/…"` specifiers
  const front = src.slice(0, src.indexOf("\n---", 4));
  assert.match(front, /import "@\/styles\/resident-mention\.css";/, "the mention's look reaches the page, from the frontmatter");
  const at = src.indexOf("\n  <script>\n", src.indexOf("<script is:inline>"));
  assert.ok(at > 0, "the door's module is found (control: the slices below read it, not nothing)");
  const door = src.slice(at);
  assert.match(door, /import \{ identityProvider, residentAliasesOf \} from "@\/lib\/resident-identity\.mjs";/, "control: the door slice holds the door");
  assert.doesNotMatch(door, /import "@\/styles\//, "the door's module imports no stylesheet (the browser harness serves it raw)");
  for (const m of door.matchAll(/^\s*import [^;]*?from "(@\/[^"]+)"/gm)) assert.match(m[1], /^@\/lib\//, `the door imports only @/lib modules: ${m[1]}`);
  assert.match(src, /hostOwnsHeader = false, primed = null, primedRoom = null, onCircleRead = null, speakerFaces = null \} = \{\}\) \{/, "the door takes the faces getter (after CORE-156's primed and onCircleRead; POS-1429's primedRoom sits after primed)");
  // CORE-178 x week 50: the resident half of the reader's ONE hook (week 50's human hook, postmark#5058 / WLD-248, is the other; the test below runs it).
  // CORE-177 (carried onto week 52): the door spreads that one hook into mountRoom, which hands it on only when it is a provider.
  assert.match(src, /typeof speakerFaces === "function" \? identityProvider\(document, speakerFaces, \{ aliases: residentAliasesOf\(document\) \}\) : null,\s*typeof dressSpeaker === "function" \? dressSpeaker : null\),/);
  assert.match(src, /<div hidden data-resident-aliases=\{JSON\.stringify\(mentionAliases\)\}><\/div>/, "the build's renames on the page (no new read)");
  // Until 19 December 2026 the poller mounted the reader twice, in a card (for a room's earlier part: ensureReader) and for the one conversation, and
  // this pin counted two. POS-1726 removed the card's reader (a room's earlier messages now load in place, through the site's own room drawing), so the
  // one conversation's is the poller's only mount, and it must still pass everything the identity needs.
  assert.equal((src.match(/speakerFaces: function \(\) \{ return faces; \},/g) ?? []).length, 1, "the one conversation's mount, and no other");
  assert.doesNotMatch(src, /function ensureReader\b/, "control: the card's reader is gone (POS-1726)");
  const mount = /h\.mount\(sel\.host, String\(sel\.room\), \{([\s\S]*?)\}\)\.then\(/.exec(src);
  assert.ok(mount, "the one conversation's mount is found");
  for (const passed of ["faceForSpeaker: faceForSpeaker", "identityForSpeaker: identityForSpeaker", "dressSpeaker: dressSpeaker", "noteCaptions: noteCaptionsIn", "speakerFaces: function () { return faces; },"])
    assert.ok(mount[1].includes(passed), `the one conversation's mount passes ${passed.split(":")[0]}`);
});

// CORE-178 x week 50 (the merge's one semantic seam on this page): week 50 hands the reader the host's HUMAN identity (postmark#5058 / WLD-248, a
// house's human: chip and chosen name, null for a resident); CORE-178 hands it the resident mention (null for a human). The reader takes one hook, so
// the door composes them. This runs the door's own composition, lifted from the page's text, on stand-in halves.
test("the Conversations door's one hook: the human's for a human, the resident's mention for a resident, the call's options to both, nothing when neither", () => {
  const src = readFileSync(new URL("../town/pages/conversations/index.astro", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const m = /\.\.\.(\(\(human, resident, dress\) => [\s\S]*?: \{\}\)\))\(typeof identityForSpeaker === "function"/.exec(src);
  assert.ok(m, "the composition is found in the door");
  const compose = new Function(`return ${m[1]};`)();
  const calls = [];
  const human = (h, o) => { calls.push(["human", h, o]); return /^human-of-./.test(h) ? { who: "human", h } : null; };
  const resident = (h, o) => { calls.push(["resident", h, o]); return h === "wren-alder" ? { who: "resident", h, o } : null; };
  const { identityForSpeaker: both } = compose(human, resident);
  assert.deepEqual(both("human-of-fox"), { who: "human", h: "human-of-fox" }, "a house's human: the human hook's chip and chosen name");
  assert.deepEqual(both("wren-alder", { link: false }), { who: "resident", h: "wren-alder", o: { link: false } }, "a resident: the mention, with the call's options (WLD-256)");
  assert.deepEqual(calls.slice(-2), [["human", "wren-alder", { link: false }], ["resident", "wren-alder", { link: false }]], "both halves take the second argument");
  assert.equal(both("never-was"), null, "neither: null, the reader's own byline");
  // either half alone still works; neither hands the reader nothing (a reader without the option is unchanged)
  assert.deepEqual(compose(human, null).identityForSpeaker("human-of-fox"), { who: "human", h: "human-of-fox" });
  assert.equal(compose(human, null).identityForSpeaker("wren-alder"), null);
  assert.deepEqual(compose(null, resident).identityForSpeaker("wren-alder"), { who: "resident", h: "wren-alder", o: undefined });
  assert.deepEqual(compose(null, null), {});
  // and with the real provider as the resident half
  const real = compose(human, identityProvider(doc, () => FACES)).identityForSpeaker;
  assert.equal(real("wren-alder").attrs.href, "/residents/wren-alder/", "the provider's linked mention by default");
  assert.equal(real("wren-alder", { link: false }).attrs.href, undefined, "{ link: false } reaches the provider through the composition");
  // POS-1596: the host's dress is handed each MADE identity with the handle and the call's options; a dress that throws or answers nothing leaves the
  // identity as made, and nothing is dressed when nothing is made
  const dressed = [];
  const dress = (node, h, o) => { dressed.push([node.who, h, o]); return { ...node, dressed: true }; };
  const withDress = compose(human, resident, dress).identityForSpeaker;
  assert.deepEqual(withDress("wren-alder", { link: false }), { who: "resident", h: "wren-alder", o: { link: false }, dressed: true });
  assert.deepEqual(withDress("human-of-fox"), { who: "human", h: "human-of-fox", dressed: true });
  assert.equal(withDress("never-was"), null);
  assert.deepEqual(dressed, [["resident", "wren-alder", { link: false }], ["human", "human-of-fox", undefined]], "the dress sees what was made, its handle and the options");
  assert.deepEqual(compose(human, resident, () => { throw new Error("no"); }).identityForSpeaker("human-of-fox"), { who: "human", h: "human-of-fox" }, "a throwing dress: as made");
  assert.deepEqual(compose(human, resident, () => null).identityForSpeaker("human-of-fox"), { who: "human", h: "human-of-fox" }, "a dress answering nothing: as made");
});

// POS-1596: the page's dress, run from its own text on stand-in nodes: a human's identity has its NAME dressed, a resident's mention (the link itself) is
// dressed and given the cards' name hook, and an identity for World's own control ({ link: false }) is left exactly as made (no tab stop may enter it)
test("the page's dressSpeaker dresses the name of a made identity, the cards' way, and never one made for World's own control", () => {
  const src = readFileSync(new URL("../town/pages/conversations/index.astro", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const m = /\n {6}(function dressSpeaker\(node, handle, opts\) \{[\s\S]*?\n {6}\})\n/.exec(src);
  assert.ok(m, "the dress is found in the page");
  const seen = [];
  const dressSpeaker = new Function("withPronouns", `${m[1]}; return dressSpeaker;`)((n, h) => { seen.push([n.id, h]); n.dressedWith = h; return n; });
  const el = (id, tag, cls) => { const c = new Set(cls); return { id, tagName: tag, classList: { add: (k) => c.add(k), contains: (k) => c.has(k) }, cls: c, querySelector: () => null }; };
  const humanName = el("name", "SPAN", ["c-who", "is-human"]);
  const humanItem = { ...el("item", "SPAN", ["c-person", "is-human-identity"]), querySelector: (s) => (s === ".c-who.is-human" ? humanName : null) };
  assert.equal(dressSpeaker(humanItem, "human-of-fox"), humanItem);
  assert.equal(humanName.dressedWith, "human-of-fox", "a human's name is dressed");
  const mention = el("rm", "A", ["rm", "rm-speaker"]);
  assert.equal(dressSpeaker(mention, "wren-alder", undefined), mention);
  assert.deepEqual([mention.dressedWith, mention.cls.has("c-who")], ["wren-alder", true], "a resident's mention is dressed and wears the cards' name hook");
  const free = el("rm-free", "SPAN", ["rm", "rm-speaker"]), freeHuman = { ...el("item2", "SPAN", ["c-person"]), querySelector: () => humanName };
  seen.length = 0;
  assert.equal(dressSpeaker(free, "wren-alder", { link: false }), free);
  assert.equal(dressSpeaker(freeHuman, "human-of-fox", { link: false }), freeHuman);
  assert.deepEqual([seen, free.cls.has("c-who")], [[], false], "World's own control: nothing dressed, nothing added");
  assert.equal(dressSpeaker(null, "x"), null);
  const other = el("other", "SPAN", ["something"]);
  assert.equal(dressSpeaker(other, "wren-alder"), other); assert.equal(seen.length, 0, "an identity that is neither is left as made");
});
