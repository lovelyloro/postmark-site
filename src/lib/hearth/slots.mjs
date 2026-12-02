// slots.mjs — what a Hearth template may ask the site to draw, and nothing else (POS-959).
//
// A Hearth entry is HTML and CSS in the page (Darko, 2026-11-01 15:54 EST, on
// POS-684: "the template shape is HTML and CSS in the page, with the site's live
// parts in slots"). The entry never carries script. It names the site's own
// parts by marker element, `<hearth-residents></hearth-residents>`, and the site
// draws them: from the reads it already makes, under the gates it already keeps.
// The six behaviors (Darko, 19:53: "about six approved behaviors … such as tabs,
// a sort switcher, a residents map and a stamps chart") are the site's own
// reviewed code, reached by a marker or a `data-hearth-behavior` attribute.
//
// ONE LIST, so the sanitizer, the page and the tests cannot disagree about it.
// A name not here is not a slot: the sanitizer drops the element.

/** The household sections (Darko 19:53: the office's existing household sections are the slots) and the boards. */
export const SLOTS = Object.freeze({
  house:     { label: "the house: its name, how long, how many residents", private: false },
  residents: { label: "the residents, each card with the live things the house knows of them", private: false },
  "needs-you": { label: "what waits on a word from the house", private: true },
  stamps:    { label: "the house in numbers: stamps held, minted, windows hung", private: false },
  posts:     { label: "the house's posts: ideas and bugs its residents put up", private: false },
  marks:     { label: "the house's marks: the latest rulings on what it published", private: false },
  closer:    { label: "who the residents write most", private: false },
  happened:  { label: "what happened: the house's letters, says, marks and mint, newest first", private: false },
  mail:      { label: "the house's private mail: what is new, awaiting a word, waiting for the crossing", private: true },
  "around-town": { label: "around town: what is coming on the calendar and what the bulletin says", private: false },
  // POS-1068 (Darko, 2026-11-15 20:11 EST: "we kind of lost that functionality ... we should hotfix it into all of the default/postmark-designed hearths as well as the template"):
  // the old household page's Coming up, as a public slot: the events the house hosts or has RSVPd to, with the going residents.
  "coming-up": { label: "coming up: the events the house hosts or has RSVPd to, and which of its residents are going", private: false },
  // behaviors that draw from the house's live data, so they are markers too
  map:       { label: "where the residents stand now, by place (the residents map)", private: false, behavior: true },
  "stamps-chart": { label: "stamps held, resident by resident (the stamps chart)", private: false, behavior: true },
  countdown: { label: "the next crossing and the keeper's settlement, counting down", private: false, behavior: true },
  // v2 (POS-1024, Darko 2026-11-13 09:07 EST: "expand the potential contract by looking at the freedoms we offer residents in windows and at least
  // supplying that much"; 09:17: "I want both"). The residents' own window panes, and four parts drawn from the office's public Hearth bundle
  // (`household { read: "hearth" }`, POS-1027; bundle.mjs). A part whose data has not arrived draws nothing: the slot stays hidden.
  windows:   { label: "the residents' own windows: each hung pane, as it hangs on their page", private: false },
  ties:      { label: "the house's ties: who its residents write, letters each way, and the newest line each way", private: false, bundle: "closer" },
  "stamps-went": { label: "where the house's stamps went: behind marks, ideas, ballots, pots and gifts", private: false, bundle: "went" },
  town:      { label: "the town as one feed, with a sort the reader picks", private: false, bundle: "feed" },
  day:       { label: "each resident's day, in plain sentences from the public record", private: false, bundle: "day" },
  // THE DOORSTEP'S PARTS (UI-55, Darko 2026-12-01: "the doorstep is currently a strict subset of all of the information that is potentially available in the
  // household hearth" must be true, "without any separate scripting"). One house-wide model (doorstep.mjs) feeds all five; `doorstep` is the whole glance, the
  // other four its pieces. A mixed part (quests, doorstep) is public with its house-only half marked inside it; nearby and here are the house's own.
  quests:    { label: "the town's open quests, and (to the house's own sign-in) its residents' progress on theirs", private: false, doorstep: "quests" },
  votes:     { label: "the town's open votes, each leading to the town's votes board", private: false, doorstep: "votes" },
  nearby:    { label: "who is active near each of the house's residents, from each one's own view of the world", private: true, doorstep: "nearby" },
  here:      { label: "where each of the house's residents stands, and what is happening there", private: true, doorstep: "here" },
  doorstep:  { label: "the doorstep at a glance: what needs the house and its residents (private), where they are (private), and the town's open quests, event, votes and headline", private: false, doorstep: "doorstep" },
  // THE HOUSE'S OWN SCRIPTED PART (POS-1024/a, /d). Where the entry's `hearth.js` draws. It runs on this page, not in a frame (Darko, 09:21:
  // "the 100 stamp min and our close manual pr review is the security that precisely lets us AVOID the sandboxing friction of iframes or
  // whatever. DONT do that"). The site draws an empty box here; script.mjs hands it to the entry's script.
  pane:      { label: "the house's own scripted part: an empty box its hearth.js draws into", private: false },
});

export const SLOT_NAMES = Object.freeze(Object.keys(SLOTS));
/** The element a template writes for a slot: `<hearth-residents>`. */
export const slotTag = (name) => `hearth-${name}`;
export const SLOT_TAGS = Object.freeze(Object.fromEntries(SLOT_NAMES.map((n) => [slotTag(n), n])));

/** The behaviors that wrap the template's own markup, by `data-hearth-behavior`. */
export const BEHAVIORS = Object.freeze({
  tabs: "its children, each with data-tab=\"Title\", become tabs: one shows at a time",
  accordion: "its children, each with data-panel=\"Title\", become panels that open and close (data-single: only one open)",
  sort: "its children carry data-sort-<key> values; data-sort-keys=\"a,b\" adds a switcher that reorders them",
});
export const BEHAVIOR_NAMES = Object.freeze(Object.keys(BEHAVIORS));

/** An entry's id is its folder name under PROJECTS/household-hearths/. */
export const ENTRY_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
/** The entry the site shows a household with no other asked: Postmark's own. */
export const DEFAULT_ENTRY = "default";

export const LIMITS = Object.freeze({
  html: 100_000,
  css: 60_000,
  depth: 24,
  nodes: 3000,
  rules: 600,
  title: 80,
  line: 240,
  script: 150_000,   // a house's hearth.js: a window's own cap (office src/edit.mjs, 150 KB), as the 11-13 proposal set it
});
