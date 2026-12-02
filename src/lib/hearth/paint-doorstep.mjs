// paint-doorstep.mjs — the live half of the doorstep's five Hearth parts (UI-55): quests, votes, nearby, here, and the whole doorstep.
//
// ONE MODEL, EVERY PART, EACH IN ITS OWN ROOT. All five read `reads.doorstep` (hearth/doorstep.mjs § doorstepFrom, from the house read the page already
// does), and each part is painted inside its own `[data-hx-dq]` root, so a design that places the whole `doorstep` beside the four small parts draws
// each once, with no hook or id shared and nothing read twice. What needs the house is the office's house-wide Needs-you, once (POS-1311 `you.needs`);
// the unread letters are each held resident's own count, summed once and said over whom.
//
// WHAT IS DRAWN WHEN. Until the house read has answered, a part draws nothing (the Hearth's rule for a part with nothing yet). A house read that did not
// answer is said on the part ("could not be read just now"), never drawn as nothing or a zero. An office that answers without the doorstep (it does not
// serve it yet) leaves every part hidden. A list that answered empty says so in its own words ("No open votes right now"); a field the office did not
// answer says it could not be read.
//
// PRIVATE ROWS ARE THE READER'S OWN SCOPE'S, AND LEAVE NOTHING BEHIND. The house's own half (`data-private`: what needs it, its new letters, quest progress,
// where its residents are and who is near them) is drawn only for an owner, and only while the reader's current held residents are the very ones the read
// was asked under (`ctx.you`, doorstep.mjs § houseYouOf over privateShown; the stage also repaints at once on a sign-in change, stage.mjs § load). Every path that does not draw a private half
// EMPTIES it as well as hiding it, so no earlier reader's names, places or people stay in the page. A partial sign-in sees only the residents it holds.
//
// TEXT ONLY. Every title the town or a resident wrote goes in through textContent, whole; residents are the site's one mention (resident-mention.mjs §
// mentionNode); links are only the ones the model admitted (a site path or https).

import { splitResidents, nearLine, nearPerson, needsWords, unreadWords, eventLink, noticeLink, SHOWN_ROWS } from "./doorstep.mjs";
import { mentionModel, mentionNode } from "../resident-mention.mjs";

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const link = (title, href) => {
  if (!href) return el("span", "hx-dq-title", title);
  const a = el("a", "hx-dq-title", title);
  a.href = href;
  return a;
};
const said = (box, text, cls = "hd-empty") => box.appendChild(el(box.tagName === "UL" ? "li" : "p", cls, text));

/** Every row box in a part, emptied (public and private): nothing a hidden part held stays in the page. */
const ROWS = "[data-hx-dq-rows], [data-hx-ds-rows], [data-hx-dq-quests], [data-hx-dq-votes], [data-hx-dq-progress-rows]";
function emptyAll(part) { for (const b of part.querySelectorAll(ROWS)) b.textContent = ""; }
/** A private half, hidden AND emptied. */
function shut(box) { for (const b of box.matches(ROWS) ? [box] : box.querySelectorAll(ROWS)) b.textContent = ""; box.hidden = true; }

/** A person the line names, as the site names residents: this house's own with their face and page; anyone else as the office carried them. */
function personMention(p, ctx) {
  return mentionNode(document, mentionModel(nearPerson(p, ctx)), { cls: "hx-who" });
}
const houseMention = (h, ctx) => personMention({ handle: h, face: null }, ctx);

// ── the town's half (public) ────────────────────────────────────────────────

function questRows(ul, town) {
  if (!town || town.quests == null) return said(ul, "The quest board could not be read just now.");
  if (!town.quests.length) return said(ul, "No open quests right now.");
  for (const q of town.quests.slice(0, SHOWN_ROWS)) {
    const li = el("li");
    li.append(link(q.title, q.href));
    if (q.reward) li.append(el("span", "hx-dq-sub", ` — ${q.reward}`));
    ul.appendChild(li);
  }
  const more = town.questsTotal - Math.min(town.quests.length, SHOWN_ROWS);
  if (more > 0) said(ul, `and ${plural(more, "more open quest")}`, "hx-dq-more");
}

function voteRows(ul, town) {
  if (!town || town.votes == null) return said(ul, "The town’s votes could not be read just now.");
  if (!town.votes.length) return said(ul, "No open votes right now.");
  for (const v of town.votes.slice(0, SHOWN_ROWS)) ul.appendChild(el("li")).append(link(v.title, v.href));
  const more = town.votesTotal - Math.min(town.votes.length, SHOWN_ROWS);
  if (more > 0) said(ul, `and ${plural(more, "more open vote")}`, "hx-dq-more");
}

/** The doorstep's town lines: open quests (a count and the first), the event on now or next, open votes, the headline. */
function townLines(ul, town, ctx) {
  if (!town) return said(ul, "The town’s facts could not be read just now.");
  const line = (label, ...nodes) => { const li = el("li"); li.append(el("span", "hx-ds-k", label), ...nodes); ul.appendChild(li); };
  if (town.quests == null) line("Quests", el("span", "hd-empty", "could not be read"));
  else if (!town.quests.length) line("Quests", el("span", null, "none open"));
  else {
    const n = Math.max(town.questsTotal, town.quests.length);
    line("Quests", el("span", null, `${plural(n, "open quest")}: `), link(town.quests[0].title, town.quests[0].href), ...(n > 1 ? [el("span", "hx-dq-sub", ", …")] : []));
  }
  if (!town.eventKnown) line("Event", el("span", "hd-empty", "the calendar could not be read"));
  else if (!town.event) line("Event", el("span", null, "nothing on the calendar"));
  else {
    const e = town.event;
    line(e.phase === "now" ? "On now" : "Next", link(e.title, eventLink(e.id, ctx.pages)),
      ...(e.place ? [el("span", "hx-dq-sub", ", at "), link(e.place.name, e.place.href)] : []),
      ...(e.phase === "next" && e.starts ? [el("span", "hx-dq-sub", ` · ${e.starts}`)] : []));
  }
  if (town.votes == null) line("Votes", el("span", "hd-empty", "could not be read"));
  else line("Votes", ...(town.votes.length ? [el("span", null, `${plural(Math.max(town.votesTotal, town.votes.length), "open vote")}: `), link(town.votes[0].title, town.votes[0].href)] : [el("span", null, "none open")]));
  // a bulletin with nothing posted draws no line (the other three say "none"); one that could not be read says so
  if (!town.headlineKnown) line("Bulletin", el("span", "hd-empty", "could not be read"));
  else if (town.headline) line("Bulletin", link(town.headline.title, noticeLink(town.headline.slug, ctx.pages)));
}

// ── the house's half (private) ──────────────────────────────────────────────

/** Rows of residents, the first few shown and the rest behind a disclosure the keyboard opens (a <details>), so fourteen never bury the part. */
function residentRows(box, rows, ctx, draw) {
  const { first, rest } = splitResidents(rows);
  const ul = el("ul", "hx-list hx-dq-rows");
  for (const r of first) ul.appendChild(draw(r));
  box.appendChild(ul);
  if (rest.length) {
    const more = el("details", "hx-dq-all");
    more.appendChild(el("summary", null, plural(rest.length, "more resident")));
    const ul2 = el("ul", "hx-list hx-dq-rows");
    for (const r of rest) ul2.appendChild(draw(r));
    more.appendChild(ul2);
    box.appendChild(more);
  }
}

/** A fact the office could not answer, said as such (never left out, never a zero): `s` is that fact's own state (You's or Here's). */
const stateWords = (s) => (s === "not_ashore" ? "not ashore" : "could not be read just now");

function progressRow(r, ctx) {
  const li = el("li", "hx-dq-row");
  li.append(houseMention(r.handle, ctx));
  if (r.state === "not_ashore") { li.append(el("span", "hd-empty", ` · ${stateWords(r.state)}`)); return li; }
  if (r.progress == null) { li.append(el("span", "hd-empty", " · quest progress could not be read")); return li; }
  if (!r.progress.length) { li.append(el("span", "hx-dq-sub", " · no quests under way")); return li; }
  const q = el("span", "hx-dq-steps");
  r.progress.slice(0, 3).forEach((p, i) => {
    q.append(el("span", null, i ? "; " : " · "), link(p.title, p.href));
    if (p.progress) q.append(el("span", "hx-dq-sub", ` (${p.progress})`));
  });
  if (r.progress.length > 3) q.append(el("span", "hx-dq-sub", `; and ${r.progress.length - 3} more`));
  li.append(q);
  return li;
}

/** Who is near: the people it names, the active ones it counts but does not name ("and 2 more"), and, apart, the quiet ones around. */
function nearbyWords(r, ctx) {
  const out = [];
  if (r.here.state !== "ready") return [el("span", "hd-empty", ` · ${stateWords(r.here.state)}`)];
  if (!r.nearby) return [el("span", "hd-empty", " · who is near could not be read")];
  const { named, all, unnamed, quiet } = nearLine(r.nearby);
  if (!all) {
    out.push(el("span", "hx-dq-sub", quiet ? ` · nobody active near; ${plural(quiet, "resident")} around, quiet` : quiet === 0 ? " · nobody else within reach" : " · nobody active near"));
    return out;
  }
  const who = el("span", "hx-dq-near");
  who.append(el("span", null, ` · ${plural(all, "resident")} active near: `));
  named.forEach((p, i) => { if (i) who.append(", "); who.append(personMention(p, ctx)); });
  if (unnamed > 0) who.append(el("span", "hx-dq-sub", `${named.length ? " and " : ""}${unnamed} more`));
  out.push(who);
  if (quiet) out.push(el("span", "hx-dq-sub", ` · ${plural(quiet, "more resident")} around, quiet`));
  return out;
}

function nearbyRow(r, ctx) {
  const li = el("li", "hx-dq-row");
  li.append(houseMention(r.handle, ctx), ...nearbyWords(r, ctx));
  return li;
}

/** Where they stand: a place, "not at a named place" (the office answered none), or could not be read (it did not answer). */
function placeWords(r) {
  if (r.here.state !== "ready") return [el("span", "hd-empty", ` · ${stateWords(r.here.state)}`)];
  if (!r.hereKnown || !r.placeKnown) return [el("span", "hd-empty", " · where they stand could not be read")];
  const out = [el("span", null, " → "), r.place ? link(r.place.name, r.place.href) : el("span", "hx-dq-sub", "not at a named place")];
  for (const h of r.happening ?? []) out.push(el("span", "hx-dq-sub", ` · ${h.what}${h.place ? `, at ${h.place}` : ""}`));
  return out;
}

function hereRow(r, ctx) {
  const li = el("li", "hx-dq-row");
  li.append(houseMention(r.handle, ctx), ...placeWords(r));
  return li;
}

/**
 * "This sign-in holds 2 of the house's 13 residents ashore": a partial key is told what it sees, never shown the house as if it were all. Counted from the
 * office's answer (its ashore count, `scope.of`, against the held rows ashore), never from the build's roster.
 */
function scopeNote(box, model) {
  if (model.whole) return;
  const of = model.entitled?.of;
  said(box, of == null ? "The office did not say how many of the house’s residents are ashore, so these may not be all of its rows."
    : `This sign-in holds ${model.ashore} of the house’s ${plural(of, "resident")} ashore; the others’ rows are not shown here.`, "hx-dq-scope");
}

/**
 * The doorstep's You lines: what needs the house, ONCE (the office's house-wide Needs-you, POS-1311 `you.needs`), then the unread letters, summed over
 * the residents the office counted, and said over whom: the whole house only when every resident was counted; otherwise the residents it covers.
 * An unread count the office could not give is said as such, never added as a zero. The words are doorstep.mjs's, shared with Needs you and the
 * mail summary (paint.mjs), over the one `houseYouOf` facts the stage hands every painter as `ctx.you`.
 */
function youLines(ul, you) {
  for (const w of [...needsWords(you.needs), unreadWords(you)]) ul.appendChild(el("li", w.cls, w.text));
}

// ── the parts ───────────────────────────────────────────────────────────────

function paintQuests(part, model, mine, ctx) {
  const ul = part.querySelector("[data-hx-dq-quests]");
  ul.textContent = "";
  questRows(ul, model.town);
  const own = part.querySelector("[data-hx-dq-progress]");
  if (!mine || !model.residents.length) { shut(own); return; }
  const rows = own.querySelector("[data-hx-dq-progress-rows]");
  rows.textContent = "";
  residentRows(rows, model.residents, ctx, (r) => progressRow(r, ctx));
  scopeNote(rows, model, ctx);
  own.hidden = false;
}

function paintVotes(part, model) {
  const ul = part.querySelector("[data-hx-dq-votes]");
  ul.textContent = "";
  voteRows(ul, model.town);
}

function paintOwnRows(part, model, mine, ctx, row) {
  if (!mine || !model.residents.length) { shut(part); return false; }
  const box = part.querySelector("[data-hx-dq-rows]");
  box.textContent = "";
  residentRows(box, model.residents, ctx, (r) => row(r, ctx));
  scopeNote(box, model, ctx);
  return true;
}

function paintWhole(part, model, mine, reads, ctx) {
  const you = part.querySelector('[data-hx-ds="you"]'), here = part.querySelector('[data-hx-ds="here"]'), town = part.querySelector('[data-hx-ds="town"]');
  const townList = town.querySelector("[data-hx-ds-rows]");
  townList.textContent = "";
  townLines(townList, model.town, ctx);
  if (!mine || !model.residents.length) { shut(you); shut(here); return; }
  // YOU: what needs the house and its new letters (the Needs you and Mail parts' own facts), then each resident's quest progress
  const yb = you.querySelector("[data-hx-ds-rows]");
  yb.textContent = "";
  const yl = el("ul", "hx-list");
  youLines(yl, ctx.you);
  yb.appendChild(yl);
  const withProgress = model.residents.filter((r) => r.state === "not_ashore" || r.progress == null || r.progress.length);
  if (withProgress.length) residentRows(yb, withProgress, ctx, (r) => progressRow(r, ctx));
  scopeNote(yb, model, ctx);
  you.hidden = false;
  // HERE: each resident → where they stand, what is happening, who is near
  const hb = here.querySelector("[data-hx-ds-rows]");
  hb.textContent = "";
  residentRows(hb, model.residents, ctx, (r) => {
    const li = hereRow(r, ctx);
    if (r.here.state === "ready") li.append(...nearbyWords(r, ctx));
    return li;
  });
  here.hidden = false;
}

/**
 * Paint every doorstep part on the stage from the one model. `ctx.mine` is the reader's held residents of this house now; `ctx.owner` whether the reads
 * on hand are theirs (stage.mjs); `ctx.reading` what is still out.
 */
export function paintDoorstep(root, reads, ctx) {
  const parts = [...root.querySelectorAll("[data-hx-dq]")];
  if (!parts.length) return;
  const model = reads?.doorstep ?? null;
  const reading = (ctx.reading?.residents ?? []).length > 0;
  const mine = ctx.you != null;     // the stage's one houseYouOf answer: an owner, and the read on hand is this scope's own
  for (const part of parts) {
    const kind = part.dataset.hxDq;
    // nothing yet (still reading), or an office that does not serve the doorstep: the part takes no room, says nothing, and holds nothing
    if (!model || reading || (!model.served && !model.failed)) { emptyAll(part); part.hidden = true; continue; }
    if (model.failed) {
      // the house read did not answer: a public part says so; a private one says so only to the house's own reader
      emptyAll(part);
      for (const own of part.querySelectorAll("[data-private]")) own.hidden = true;
      const own = kind === "nearby" || kind === "here";
      if (own && !ctx.owner) { part.hidden = true; continue; }
      let box = part.querySelector(":scope > [data-hx-dq-failed]");
      if (!box) { box = el("p", "hd-empty", "The house’s doorstep could not be read just now."); box.dataset.hxDqFailed = ""; part.append(box); }
      for (const c of part.children) if (c !== box && c.tagName !== "H2" && !c.matches("[data-hearth-part='caption']")) c.hidden = true;
      part.hidden = false;
      continue;
    }
    part.querySelector(":scope > [data-hx-dq-failed]")?.remove();
    for (const c of part.children) if (c.hidden && !c.matches("[data-private]")) c.hidden = false;
    if (kind === "quests") paintQuests(part, model, mine, ctx);
    else if (kind === "votes") paintVotes(part, model);
    else if (kind === "nearby") { if (!paintOwnRows(part, model, mine, ctx, nearbyRow)) continue; }
    else if (kind === "here") { if (!paintOwnRows(part, model, mine, ctx, hereRow)) continue; }
    else if (kind === "doorstep") paintWhole(part, model, mine, reads, ctx);
    part.hidden = false;
  }
}
