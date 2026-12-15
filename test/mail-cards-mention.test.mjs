// mail-cards-mention.test.mjs — The Mail's letter-thread cards name their residents through the site's one mention (POS-1511).
//
//   node --test test/mail-cards-mention.test.mjs
//
// The card (MailConversations.astro, on /mail/, /mail/page/N/ and /mail/office/) is rendered through Astro's own pipeline (the town config's
// Vite, the container API), with the build's resident roll, renames, media and letters answered by an INVENTED town: a Vite `load` hook
// (enforce "pre") serves the files' paths, so the component and the roll are the real ones and no real resident is named.
//
// Falsifier: the cards' old meta line (`t.participants.join(" · ")`) prints every participant as a handle, with no mention, and every
// resident assertion below goes red.

import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(ROOT, "src", "data", "postmark");

// the invented town: two residents with a colour, one without, an office, a rename to a resident, and a house's human
const resident = (handle, agent, profile = {}, extra = {}) => ({
  handle, profile, address: { handle, agent }, home: null, region: null, homeImages: [], counts: { received: 1, sent: 1 }, is_office: false, ...extra,
});
const ROLL = [
  resident("wren-alder", "Wren Alder", { color: "#2f6b3a" }),
  resident("tamsin-reed", "Tamsin Reed", { color: "#e8c48b" }),
  resident("oriel-quiet", "Oriel Quiet"),
  resident("postmark-desk", "The Desk", {}, { is_office: true }),
];
const RENAMES = { "wren-old": "wren-alder" };
const letter = (id, from, to, body) => ({ id, from, to, date: "2031-05-01", body, subject: id });
const LETTERS = [
  letter("wren-alder-2031-05-01-a", "wren-alder", "tamsin-reed", "A first line about the harbour lamps."),
  letter("wren-old-2031-05-02-b", "wren-old", "human-of-lamp-house", "Under my old name."),
  letter("oriel-quiet-2031-05-03-c", "oriel-quiet", "nobody-here", "To a handle the town has no page for."),
  letter("postmark-desk-2031-05-04-d", "postmark-desk", "tamsin-reed", "A receipt from the desk."),
];
const thread = (key, participants, size = 1) => ({ key, participants, size, firstDate: "2031-05-01", lastDate: "2031-05-02", letterIds: [key] });
const THREADS = [
  thread("wren-alder-2031-05-01-a", ["tamsin-reed", "wren-alder"], 2),
  thread("wren-old-2031-05-02-b", ["human-of-lamp-house", "wren-old"]),
  thread("oriel-quiet-2031-05-03-c", ["nobody-here", "oriel-quiet"]),
  thread("postmark-desk-2031-05-04-d", ["postmark-desk", "tamsin-reed"]),
];
const SERVED = new Map([
  [join(DATA, "residents.json"), ROLL],
  [join(DATA, "renames.json"), RENAMES],
  [join(DATA, "media.json"), {}],
  [join(DATA, "letters.json"), LETTERS],
]);

let server = null, container = null, html = "";

// A pipeline that cannot start FAILS the file rather than skipping it: a skip would read as a pass and hide the falsifier.
before(async () => {
  const { createServer } = await import("vite");
  const { getViteConfig } = await import("astro/config");
  const cfg = await getViteConfig({
    root: ROOT, server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error",
    plugins: [{ name: "pos1511-invented-town", enforce: "pre", load(id) {
      const data = SERVED.get(id.split("?")[0]);
      return data ? JSON.stringify(data) : null; // JSON text: Vite's own JSON plugin makes the module of it, as for the real file
    } }],
  }, { root: ROOT, configFile: "astro.config.town.mjs" })({ mode: "test", command: "serve" });
  // NO FILE WATCHER (Vite's server.watch: null, a no-op watcher). This renders once from constant invented fixtures and observes no file
  // change, but a watcher over the root also watches a built dist-town (19,063 paths here), which ran a CI runner out of file watchers
  // (ENOSPC, UI-87's run 49153087289). Set on the resolved config: Astro's getViteConfig merge drops a null given in the user config above.
  cfg.server = { ...cfg.server, watch: null };
  server = await createServer(cfg);
  const { experimental_AstroContainer } = await import("astro/container");
  container = await experimental_AstroContainer.create();
  const { default: Cards } = await server.ssrLoadModule("/src/components/MailConversations.astro");
  html = await container.renderToString(Cards, { props: { threads: THREADS, page: 1, scope: "between residents" } });
});

after(async () => { if (server) await server.close(); });

// each card, from its opening <a class="pm-thread-card"> to its own </a> (a card holds no other link, which the first test proves)
const cards = () => [...html.matchAll(/<a class="pm-thread-card"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map(([, href, inner]) => ({ href, inner }));
const metaOf = (inner) => (/<div class="t-meta"[^>]*>([\s\S]*?)<\/div>/.exec(inner) ?? [])[1] ?? "";
const mentions = (meta) => [...meta.matchAll(/<span class="rm([^"]*)"([^>]*)>([\s\S]*?<span class="rm-name">([^<]*)<\/span>)<\/span>/g)]
  .map(([, cls, attrs, , name]) => ({ cls, attrs, name, handle: (/data-rm="([^"]*)"/.exec(attrs) ?? [])[1] }));
const visible = (s) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

test("every card is still ONE link to its thread: no link, button or focus stop inside it", () => {
  const all = cards();
  assert.equal(all.length, THREADS.length, "one card per thread");
  THREADS.forEach((t, i) => assert.equal(all[i].href, `/mail/${t.key}/`));
  for (const { inner } of all) {
    assert.doesNotMatch(inner, /<a[\s>]|<button|tabindex=|href=/, "a card holds no second link or focus stop");
  }
});

test("a resident on a card is the mention (picture or initial, then the name, inked for the card's paper), never the handle", () => {
  const [first] = cards();
  const m = mentions(metaOf(first.inner));
  assert.deepEqual(m.map((x) => [x.handle, x.name]), [["tamsin-reed", "Tamsin Reed"], ["wren-alder", "Wren Alder"]]);
  for (const x of m) {
    assert.match(x.cls, /\bon-paper\b/, "inked for the letter paper the card wears");
    assert.match(x.attrs, /style="--rm-c: #[0-9a-f]{6}; --rm-ink-n: #[0-9a-f]{6}; --rm-ink-p: #[0-9a-f]{6}"/, "the resident's colour, inked");
  }
  assert.match(metaOf(first.inner), /<span class="rm-face" aria-hidden="true">T<\/span>/, "the face: the initial, as the resident has no picture");
  assert.equal(visible(metaOf(first.inner)).split(" — ")[0], "TTamsin Reed · WWren Alder", "names, each after its face, joined as before");
  assert.doesNotMatch(visible(metaOf(first.inner)), /tamsin-reed|wren-alder/, "no handle is left showing");
  assert.match(visible(metaOf(first.inner)), /— 2 letters, May 1, 2031 → May 2, 2031$/, "the count and the dates are as they were");
});

test("a renamed handle wears its resident's current name; a resident without a colour is the quiet mention", () => {
  const [, renamed, uncoloured] = cards();
  const r = mentions(metaOf(renamed.inner));
  assert.deepEqual(r.map((x) => [x.handle, x.name]), [["wren-old", "Wren Alder"]]);
  const u = mentions(metaOf(uncoloured.inner));
  assert.deepEqual(u.map((x) => [x.handle, x.name]), [["oriel-quiet", "Oriel Quiet"]]);
  assert.match(u[0].cls, /\bis-neutral\b/, "no invented colour");
  assert.doesNotMatch(u[0].attrs, /style=/);
});

test("a participant who is not a resident keeps the mention's own fallback: a house's human and an unknown handle print as plain text", () => {
  const [, renamed, uncoloured] = cards();
  assert.equal(visible(metaOf(renamed.inner)).split(" — ")[0], "human-of-lamp-house · WWren Alder");
  assert.equal(visible(metaOf(uncoloured.inner)).split(" — ")[0], "nobody-here · OOriel Quiet");
  assert.equal(mentions(metaOf(renamed.inner)).some((x) => x.handle === "human-of-lamp-house"), false);
});

test("an office in the roll is drawn as the model draws it (its page's name, neutral), as on the thread's own page", () => {
  const office = cards()[3];
  const m = mentions(metaOf(office.inner));
  assert.deepEqual(m.map((x) => [x.handle, x.name]), [["postmark-desk", "The Desk"], ["tamsin-reed", "Tamsin Reed"]]);
  assert.match(m[0].cls, /\bis-neutral\b/);
});
