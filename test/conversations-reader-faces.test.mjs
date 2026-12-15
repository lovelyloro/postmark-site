// conversations-reader-faces.test.mjs — the conversations page hands the World's circle reader a speaker-face provider (CORE-128).
//
// Darko, 2026-11-19 15:36 EST: "I think we really need profile pictures next to speakers"; his go on the mock-ups: "facets mockups look really good".
// The reader (postmark-world spectator/circle-reader.mjs) takes an OPTIONAL `faceForSpeaker(handle) -> a fresh decorative DOM node | null` and puts the node
// inline in each statement's byline; this page is its caller. The provider is the page's own faceNode (the guarded public picture, the letter fallback, the
// dashed `human-of-` chip with no photo): these pin what the provider hands over and that the option reaches the reader only when given. The reader's own
// drawing of the node (every depth, opener or reply) is the World's, and is shown by the lane's pictures once the published package carries the hook.
//
// The provider is read OUT OF the page and run over a tiny DOM shim (no browser): the page's own guard, colour, ink and letter code, unchanged.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mountRoom } from "../src/lib/circle-reader-mount.mjs";

const page = readFileSync(new URL("../town/pages/conversations/index.astro", import.meta.url), "utf8");
const MOUNT = readFileSync(new URL("../src/lib/circle-reader-mount.mjs", import.meta.url), "utf8");

// ── the page's provider, run over a DOM shim ──
const slice = (from, to) => { const a = page.indexOf(from); const b = page.indexOf(to, a); assert.ok(a > -1 && b > a, `the page still carries ${from}`); return page.slice(a, b); };
const CODE = [
  slice("      function el(tag, cls, text)", "      function humanOf"),
  slice("      function humanOf", "      // ── faces"),
  slice("      var AVATAR_PATH", "      function threadNode"),
].join("\n");
const makeNode = (tag) => ({ tag, className: "", textContent: "", style: {}, attrs: {}, width: null, height: null, src: null, alt: null, loading: null, setAttribute(k, v) { this.attrs[k] = v; } });
function provider(residents) {
  const doc = { createElement: makeNode };
  return new Function("document", `${CODE}\nfaces = ${JSON.stringify(residents)};\nreturn { faceForSpeaker, setFaces(f) { faces = f; } };`)(doc);
}

const RESIDENTS = {
  pica: { name: "Pica", avatar: "/media/pica-avatar-card.jpg", color: "#2f5aa8" },
  noe: { name: "Noe", avatar: null, color: "#c0703c" },
  bad: { name: "Bad", avatar: "javascript:alert(1)", color: "#00bfff" },
};

test("a resident with a public picture gets the picture: a fresh node per call, so a repeated speaker never takes an earlier statement's face", () => {
  const { faceForSpeaker } = provider(RESIDENTS);
  const a = faceForSpeaker("pica"), b = faceForSpeaker("pica");
  assert.equal(a.tag, "img");
  assert.equal(a.src, "/media/pica-avatar-card.jpg");
  assert.equal(a.alt, "", "decorative");
  assert.match(a.className, /\bc-face\b/);
  assert.notEqual(a, b, "a fresh node every call");
});

test("no picture, or a picture nobody can vouch for, is the letter on the resident's colour; the words are never held back", () => {
  const { faceForSpeaker } = provider(RESIDENTS);
  const noe = faceForSpeaker("noe");
  assert.equal(noe.tag, "span");
  assert.equal(noe.textContent, "N");
  assert.match(noe.className, /\bis-mono\b/);
  assert.equal(noe.style.background, "#c0703c");
  assert.equal(noe.attrs["aria-hidden"], "true", "decorative");
  const bad = faceForSpeaker("bad");
  assert.equal(bad.tag, "span", "a refused address is a letter, never an <img>");
  assert.equal(bad.textContent, "B");
  const unknown = faceForSpeaker("someone-new");
  assert.equal(unknown.textContent, "S", "a handle the residents list does not hold: its first letter");
});

test("the human of a house is the dashed chip with their letter and never a photo, whatever the residents list says", () => {
  const { faceForSpeaker } = provider({ ...RESIDENTS, "human-of-pica": { name: "x", avatar: "/media/should-never-show.jpg", color: "#fff" } });
  const h = faceForSpeaker("human-of-pica");
  assert.equal(h.tag, "span");
  assert.match(h.className, /\bis-human\b/);
  assert.equal(h.textContent, "P");
  assert.equal(h.src, null, "no picture");
  assert.equal(h.attrs["aria-hidden"], "true");
});

test("before the residents list lands the provider still answers (letters); an empty or missing handle is no face, and it never throws", () => {
  const p = provider(null);
  assert.equal(p.faceForSpeaker("pica").textContent, "P");
  for (const none of ["", "   ", null, undefined]) assert.equal(p.faceForSpeaker(none), null);
  assert.doesNotThrow(() => p.faceForSpeaker({ toString() { throw new Error("hostile"); } }));
  assert.equal(p.faceForSpeaker({ toString() { throw new Error("hostile"); } }), null);
});

// ── the option reaches the reader only when given ──
const fakeModule = () => { const seen = []; return { seen, mod: { READER_CSS: "", createCircleReader(opts) { seen.push(opts); return { showRoom: async () => {} }; } } }; };
const doc = { querySelector: () => null, createElement: () => ({ setAttribute() {}, append() {} }), head: { append() {} }, documentElement: { append() {} } };

test("mountRoom hands the provider on when given, and builds the reader with EXACTLY its old options when it is not (the event page, the gallery)", async () => {
  const provide = () => null;
  const withIt = fakeModule();
  await mountRoom({ doc, host: {}, roomId: "r1", importImpl: async () => withIt.mod, faceForSpeaker: provide });
  assert.equal(withIt.seen[0].faceForSpeaker, provide);
  for (const absent of [undefined, null, "not a function", 5]) {
    const bare = fakeModule();
    await mountRoom({ doc, host: {}, roomId: "r1", importImpl: async () => bare.mod, ...(absent === undefined ? {} : { faceForSpeaker: absent }) });
    assert.deepEqual(Object.keys(bare.seen[0]).sort(), ["canReply", "doc", "host", "hrefForCircle", "onNavigate", "onReply", "roomId", "source"], `no faceForSpeaker key for ${String(absent)}`);
  }
});

test("mountRoom hands `hostOwnsHeader` on ONLY when it is strictly true; every other caller (the event page, the gallery) builds the reader with its old options", async () => {
  const owned = fakeModule();
  await mountRoom({ doc, host: {}, roomId: "r1", importImpl: async () => owned.mod, hostOwnsHeader: true });
  assert.equal(owned.seen[0].hostOwnsHeader, true);
  for (const notTrue of [undefined, false, null, "true", 1, {}]) {
    const bare = fakeModule();
    await mountRoom({ doc, host: {}, roomId: "r1", importImpl: async () => bare.mod, ...(notTrue === undefined ? {} : { hostOwnsHeader: notTrue }) });
    assert.equal("hostOwnsHeader" in bare.seen[0], false, `no hostOwnsHeader key for ${JSON.stringify(notTrue)}`);
    assert.deepEqual(Object.keys(bare.seen[0]).sort(), ["canReply", "doc", "host", "hrefForCircle", "onNavigate", "onReply", "roomId", "source"]);
  }
});

// CORE-156: a card no longer mounts the reader to be read (the page draws a room's messages itself, each with the SAME faceNode: conversations-circles
// "B ·" and CORE-128 hold that in a browser); `ensureReader` is now only the long room's fallback mount, and it still hands the reader these options.
test("the page's mount door forwards the provider the same way, and the inline poller gives it on every mount (a card's fallback mount, and the one conversation)", () => {
  // CORE-117 integration: the one mount door also carries the selected view's `circle` and the card's `onNavigate`; the CORE-128 options keep their defaults after them
  // CORE-156: the door also takes the one-conversation view's `primed` answer and `onCircleRead` (one ask for a circle on arrival, none repeated); defaults after the rest.
  // CORE-178: and the poller's faces getter (each RESIDENT speaker's identity, test/resident-identity.test.mjs); postmark#5058 / WLD-248: and the host's
  // human identity hook and its captions. The reader is handed ONE hook: the human's, else the resident's mention (each is null for the other's speakers).
  // POS-1429 added `primedRoom` (a #t… room link's one ask, handed on for the reader's first room read), after `primed`.
  assert.match(page, /async mount\(host, roomId, \{ onState = null, onNavigate = null, circle = null, faceForSpeaker = null, identityForSpeaker = null, dressSpeaker = null, noteCaptions = null, hostOwnsHeader = false, primed = null, primedRoom = null, onCircleRead = null, speakerFaces = null \} = \{\}\)/);
  // CORE-177 (carried onto week 52): the door mounts through the site's ONE reader setup (mountRoom), with its own CORE-156 source, handing on what it was
  // given; mountRoom is where the face provider goes on only when given and the header option only when strictly true (the MOUNT pins below), the same
  // rule for every host. Week 52's ONE identity hook (the composition pinned next) is spread into that same setup only when the host gave either half.
  assert.match(page, /const m = await mountRoom\(\{\s*doc: document, host, roomId, source,[\s\S]*?faceForSpeaker, hostOwnsHeader,[\s\S]*?\.\.\.\(\(human, resident, dress\) => [\s\S]*?: null\),\s*\}\);/,
    "the door hands its source, both options and the one identity hook to the one setup, as given");
  assert.match(MOUNT, /\.\.\.\(hostOwnsHeader === true \? \{ hostOwnsHeader: true \} : \{\}\)/, "the header option goes on only when strictly true");
  assert.match(MOUNT, /\.\.\.\(typeof identityForSpeaker === "function" \? \{ identityForSpeaker \} : \{\}\)/, "the identity goes on only when it is a provider");
  // (POS-1596: the identity made, then handed to the host's dress; resident-identity.test.mjs runs the composition with and without one)
  assert.match(page, /\{ identityForSpeaker: \(handle, opts\) => \{\s*const made = \(human && human\(handle, opts\)\) \|\| \(resident && resident\(handle, opts\)\) \|\| null;/, "one hook: the human's, else the resident's, the per-call options to both");
  assert.match(page, /\(typeof identityForSpeaker === "function" \? identityForSpeaker : null,\s*typeof speakerFaces === "function" \? identityProvider\(document, speakerFaces, \{ aliases: residentAliasesOf\(document\) \}\) : null,\s*typeof dressSpeaker === "function" \? dressSpeaker : null\)/, "each half, and the dress, only when the host gave it");
  assert.match(page, /rec\.ready = h\.mount\(host, String\(t\.id\), \{[\s\S]*?\},\s*faceForSpeaker: faceForSpeaker,\s*speakerFaces: function \(\) \{ return faces; \},[^\n]*\n\s*identityForSpeaker: identityForSpeaker,[^\n]*\n\s*dressSpeaker: dressSpeaker,[^\n]*\n\s*noteCaptions: noteCaptionsIn,\s*hostOwnsHeader: true,/, "ensureReader is a card's one mount, and the page says it owns the header (after the card's own onNavigate)");
  // the ONE conversation (CORE-117) wears the SAME provider, so the lists' and the selected view's bylines have one renderer; it does not claim the room header (its own header is the place and the live chip)
  assert.match(page, /h\.mount\(sel\.host, String\(sel\.room\), \{\s*circle: sel\.cid, faceForSpeaker: faceForSpeaker, identityForSpeaker: identityForSpeaker, dressSpeaker: dressSpeaker, noteCaptions: noteCaptionsIn,\s*speakerFaces: function \(\) \{ return faces; \},[^\n]*\n\s*onState: function \(st\) \{ if \(selected === sel\) \{ sel\.step = st; sel\.card\.classList\.toggle\("is-room-step", st === "room"\); offerSelected\(sel\); \} \},\s*onNavigate: function \(n\) \{ followSelected\(sel, n\); \},\s*primed: primed,\s*primedRoom: sel\.roomAnswer \|\| null,[^\n]*\n\s*onCircleRead: function \(id, first, body\) \{ selectedWasRead\(sel, id, first, body\); \},\s*\}\)/, "the selected view hands on the page's one face provider, follows the reader's own navigation and room step, and hands the reader the one answer the page already asked for (CORE-156; POS-1429's primedRoom after primed)");
  assert.doesNotMatch(page.slice(page.indexOf("function mountSelected"), page.indexOf("function loadSelected")), /hostOwnsHeader/, "and does not pass hostOwnsHeader");
  assert.match(MOUNT, /\.\.\.\(typeof faceForSpeaker === "function" \? \{ faceForSpeaker \} : \{\}\)/);
  // CORE-158 moved that callback into `facesReady` (the POLL-FACES block) and then `.then(facesReady)`; it still asks both lists' readers to redraw
  assert.match(page, /refreshReaders\(liveBox, true\); refreshReaders\(closedBox, true\);\s*\}\s*\}\s*\/\/ POLL-FACES:END[\s\S]*?\.then\(facesReady\)/, "the pictures landing after a reader drew ask it to redraw");
});

test("the face sits in the byline's own flow (about 20px, no gutter), and the human chip keeps the page's dashed style", () => {
  // CORE-177: the faces' rules moved, word for word, to the stylesheet the Conversations page and the event page both import
  const HOST_CSS = readFileSync(new URL("../src/styles/conversation-host.css", import.meta.url), "utf8");
  assert.match(page, /^import "@\/styles\/conversation-host\.css";$/m, "the Conversations page wears it");
  const css = HOST_CSS.match(/\.convo \.cr-head-line > \.c-face \{([^}]*)\}/)?.[1] ?? "";
  assert.match(css, /width: 20px; height: 20px/);
  assert.match(css, /display: inline-grid/);
  assert.ok(!/position:\s*absolute|padding-left|margin-left/.test(css), "no gutter on the statement");
  assert.match(HOST_CSS, /\.convo \.c-face\.is-human \{/);
});
