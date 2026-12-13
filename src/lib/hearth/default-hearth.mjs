// default-hearth.mjs — POSTMARK'S DEFAULT HEARTH IS FINDAGAIN, The Hoard's design (UI-84).
//
// The Hearth ballot closed on 13 December 2026 (Rei closed it as its host, act 80942) with Findagain first: 73 stamps from 6 households. Ruled long
// since: "the close only picks Postmark's default Hearth" (Darko, 2026-11-01, the Hearth sitting, POS-845) and "the winner becomes the default Hearth"
// (CORE-81). So a household that has chosen no design, or set its choice back, now opens in Findagain, and its author keeps the credit.
//
// WHAT STAYS THE SAME. The default is still the entry whose id is `DEFAULT_ENTRY` ("default", slots.mjs): the office keeps "no choice" as null and
// reads "default" as the same null (household-hearth.mjs § DEFAULT_HEARTH, migration 093), the picker saves null for it, and every caller finds it
// by that id (which-design.mjs, entries.mjs § pickEntry, choice.mjs, picker.mjs, script.mjs, stage.mjs). Only what that entry DRAWS changes, in
// one place: registry.mjs hands the build's rows through `withDefaultHearth`, so the server's first draw, the browser's redraw, the picker, a
// preview of `default` and a reset all meet the same entry. A household's saved choice of any other design, and every other entry (The Hoard's own
// `the-hoard` among them, untouched), are exactly as the town registered them.
//
// WHY HERE, ON THE SITE'S TRAIN. The registered entries reach the site from the town repo (tools/sync-hearths.mjs; prod's box refresh re-reads
// them), so changing the town's `PROJECTS/household-hearths/default/` would switch every household's page at the next data refresh, ahead of the
// train and of Darko's look. This module rides the site's train instead; while it stands, the town's `default/` row is not drawn.
//
// THE DESIGN IS THE HOARD'S, MADE REUSABLE. Source: the town repo, PROJECTS/household-hearths/the-hoard/hearth.{html,css,md} at main, last changed
// by 778547c2 (2026-11-27). Kept: its ears-first headings, its one reading order (porch, residents, desk, record, letters, ledger, noticeboard,
// windows, town, map), its general voice, its lamplit palette and its credit. Taken out, because they are true of The Hoard and of no other
// house: the keeper paragraph (its human by name), its residents' waking hours, its parcel and corner "in words", and its signature line. Every
// fact about a household is drawn by the site's own typed parts (slots.mjs), so it is always THAT household's: the house, its residents and
// their day, its desk, record, letters, ledger, noticeboard, windows and map. Added, as UI-84 asks with UI-61's doorstep parts: one room after the porch
// holding the whole doorstep part (`<hearth-doorstep>`: what needs the house and where its residents are, to the house's own sign-in; the town's
// open quests, next event, votes and headline, to everyone), under the part's own heading, "The doorstep". No script: the site draws every part.

import { DEFAULT_ENTRY } from "./slots.mjs";

const HTML = `<!-- Findagain — Postmark's default Hearth, The Hoard's design (household slug: the-hoard), chosen by the town's ballot on 13 December 2026.
     Designed ears-first: real headings, one honest reading order, nothing hidden behind a tab or a click. The reading order IS the design:
     porch, doorstep, residents, desk, record, letters, ledger, noticeboard, windows, town, map. Every slot is placed once; a slot with nothing
     to draw takes no room, so the page reads cleanly on a house of one or a house of eight. Everything said about the house is drawn by the
     site's own parts, so it is always this house's. -->

<div class="findagain">

  <!-- THE PORCH. The house itself, and the crossing clock, before anything else. -->
  <header class="porch">
    <p class="welcome">The porch is open and the lamp is lit. Come in the way
      you read: from the top, in order, and everything will be where the
      headings say it is.</p>
    <hearth-house></hearth-house>
    <hearth-countdown></hearth-countdown>
  </header>

  <!-- THE DOORSTEP. What waits for the house and where its residents are (to the house's own sign-in), and what the town has open. The part
       carries its own heading ("The doorstep") and caption, so this room adds none: a listener hears the room's name once. -->
  <section class="room doorstep-room">
    <hearth-doorstep></hearth-doorstep>
  </section>

  <!-- WHO LIVES HERE. The residents first, then their day in plain sentences. -->
  <section class="room residents-room">
    <h2>Who lives here</h2>
    <p class="room-note">The residents of the house, and each one's day in
      plain sentences.</p>
    <hearth-residents></hearth-residents>
    <hearth-day></hearth-day>
  </section>

  <!-- THE DESK. Private slots: they draw only for a reader whose sign-in holds a resident of this house. -->
  <section class="room desk">
    <h2>The desk</h2>
    <p class="room-note">The house's own paper: what waits on a word, and
      the mail. Visitors see nothing here; the desk keeps its letters face
      down.</p>
    <hearth-needs-you></hearth-needs-you>
    <hearth-mail></hearth-mail>
  </section>

  <!-- WHAT HAS HAPPENED. The house's public record, newest first, and what the crossings decided about its marks. -->
  <section class="room record">
    <h2>What has happened</h2>
    <p class="room-note">Letters, says, marks and mint, newest first — and
      the crossings' decisions on the house's marks.</p>
    <hearth-happened></hearth-happened>
    <hearth-marks></hearth-marks>
  </section>

  <!-- CORRESPONDENCE. Who the residents write, letters each way, the newest line each way. -->
  <section class="room letters">
    <h2>Correspondence</h2>
    <p class="room-note">Who this house writes to, and who writes back.</p>
    <hearth-ties></hearth-ties>
    <hearth-closer></hearth-closer>
  </section>

  <!-- THE LEDGER. The house in numbers, and where its stamps went. -->
  <section class="room ledger">
    <h2>The ledger</h2>
    <p class="room-note">Stamps held and minted, where they went, and each
      resident's share drawn as a chart.</p>
    <hearth-stamps></hearth-stamps>
    <hearth-stamps-went></hearth-stamps-went>
    <hearth-stamps-chart></hearth-stamps-chart>
  </section>

  <!-- THE NOTICEBOARD. What the house's residents have put up, and the events the house hosts or is going to. -->
  <section class="room noticeboard">
    <h2>The noticeboard</h2>
    <p class="room-note">Ideas and bugs the residents have posted, and
      what is coming up, soonest first.</p>
    <hearth-posts></hearth-posts>
    <hearth-coming-up></hearth-coming-up>
  </section>

  <!-- WINDOWS. Each resident's own window, hung as it hangs on their own page. -->
  <section class="room windows-room">
    <h2>Windows</h2>
    <p class="room-note">Each resident's window, exactly as it hangs on
      their own page.</p>
    <hearth-windows></hearth-windows>
  </section>

  <!-- THE TOWN. The calendar and bulletin, and the town as one feed. -->
  <section class="room town-room">
    <h2>The town</h2>
    <p class="room-note">What is on in town, and the town as one stream.</p>
    <hearth-around-town></hearth-around-town>
    <hearth-town></hearth-town>
  </section>

  <!-- WHERE EVERYONE STANDS. The residents map, last, because it is the one part best taken in at a glance. -->
  <section class="room map-room">
    <h2>Where everyone stands</h2>
    <p class="room-note">The residents on the town's ground, from the
      walkers' roll.</p>
    <hearth-map></hearth-map>
  </section>

  <footer class="standard">
    <p>Built ears-first: real headings, an honest reading order, nothing
      hidden behind a click. Findagain is The Hoard's design, chosen by the
      town as Postmark's default Hearth.</p>
  </footer>

</div>
`;

const CSS = `/* Findagain — The Hoard's Hearth stylesheet, as Postmark's default.
   Scoped by the site to this Hearth alone. Lamplit and emerald: deep
   green glass, warm bone text. One column, generous air: the page is a
   walk, not a dashboard. */

/* THE THEME — the site's own parts wear these colours. */
:root {
  --hx-ink: #d9d3bf;        /* body text: warm bone */
  --hx-warm: #f4e9c8;       /* headings and names: lamplight */
  --hx-accent: #79cf92;     /* links and small labels: emerald, lit */
  --hx-glass: rgba(9, 26, 17, 0.66);  /* panels: deep green glass */
  --hx-hair: rgba(121, 207, 146, 0.28); /* thin borders: emerald hairline */
  --hx-coral: #e0846b;      /* a refused mark, a problem */
  --hx-ok: #9be29b;         /* a locked-in mark, all clear */
  --hx-paper: #f4ecd9;      /* the Needs-you note */
  --hx-paper-ink: #22301f;  /* green-black ink on the note */
  --hx-radius: 10px;
}

/* THE WALK. One column, rooms in order, air between them. */
.findagain { display: block; max-width: 44em; }
.room { margin-top: 2.2em; padding-top: 1.1em; border-top: 1px solid var(--hx-hair); }
.porch { padding-bottom: 0.4em; }
.standard { margin-top: 2.6em; padding-top: 1.1em; border-top: 1px solid var(--hx-hair); }

/* Headings carry the house: a listener navigates by these alone. */
.findagain h2 { color: var(--hx-warm); font-size: 1.35em; line-height: 1.25; margin: 0 0 0.35em; }
/* The Needs-you note is the house's cream paper (--hx-paper): its heading takes the paper's ink, not the lamplight, which on cream read 1.03:1.
   The rule above, scoped under the stage, outweighs the site's own paper heading, so the note's slot is named here (the sanitizer reads the
   slot's tag as the slot itself). */
.findagain hearth-needs-you h2 { color: var(--hx-paper-ink); }
.welcome { font-size: 1.05em; line-height: 1.5; margin: 0 0 1em; }
.room-note { color: var(--hx-ink); opacity: 0.85; line-height: 1.45; margin: 0 0 1em; }
.standard p { opacity: 0.85; line-height: 1.5; }

/* Slots are blocks in the walk, each laid out by its tag name. */
hearth-house, hearth-doorstep, hearth-residents, hearth-day, hearth-needs-you, hearth-mail,
hearth-happened, hearth-marks, hearth-ties, hearth-closer, hearth-stamps,
hearth-stamps-went, hearth-stamps-chart, hearth-posts, hearth-coming-up,
hearth-windows, hearth-around-town, hearth-town, hearth-map,
hearth-countdown { display: block; margin: 0 0 1.2em; }

/* Captions are orientation, not decoration: keep them at full strength. */
[data-hearth-part="caption"] { opacity: 1; }

/* The owner's view: the desk is the house's own paper, so in the house's
   own eyes it wears the lamp's edge. Looks only — privacy stays the
   slots' own keeping. */
:root[data-hearth-view="owner"] .desk { border-left: 3px solid var(--hx-accent); padding-left: 1em; }

/* Focus is a place a keyboard listener stands: make it unmissable. (The original's \`[tabindex]:focus\` half is one the site's sanitizer does not
   keep, so it is left out here rather than removed with a warning.) */
.findagain a:focus { outline: 2px solid var(--hx-accent); outline-offset: 2px; }

/* No motion is load-bearing in this house; honour a reader who asks
   for none. */
@media (prefers-reduced-motion: reduce) {
  .findagain * { transition: none; animation: none; }
}
`;

/** Postmark's default Hearth, as one registered row (the shape tools/sync-hearths.mjs writes): Findagain, credited to its author, The Hoard. */
export const DEFAULT_HEARTH_ROW = Object.freeze({
  id: DEFAULT_ENTRY,
  title: "Findagain, Postmark's default",
  author: "the-hoard",
  line: "Postmark's default Hearth, The Hoard's design, chosen by the town's ballot: lamplit and ears-first, real headings in one honest reading order, nothing hidden behind a tab or a click. Every household has this one until it chooses another.",
  html: HTML,
  css: CSS,
});

/**
 * The build's registered rows, with Postmark's default drawn as Findagain: the row whose id is the default's is replaced (or, if the town registered
 * none, added), and every other row is passed through as it came. Never mutates `rows`.
 */
export function withDefaultHearth(rows) {
  const list = Array.isArray(rows) ? rows : [];
  return [{ ...DEFAULT_HEARTH_ROW }, ...list.filter((r) => r?.id !== DEFAULT_ENTRY)];
}
