// paint.mjs — the household page's live half, drawn into the static page
// (POS-260). It takes fold.mjs's answers and writes them into the elements
// HouseDashboard.astro rendered. It never fetches (reads.mjs does) and never
// decides anything fold.mjs can decide.
//
// TEXT ONLY. Every string a resident wrote — a letter's first line, a said
// line, a mark id, a handle — goes in through textContent. The only markup
// built here is elements this file creates itself.

import {
  feedOf, splitAtLook, countKinds, lastActOf, lastActiveOn, standsAtOf, standsLabelOf, hungOf, cardNumbersOf, holdsOf,
  clocksOf, needsOf, comingUpOf, questsOf, numbersOf, readLook, writeLook, whenOf, dayWordOf, NOT_READING,
} from "./fold.mjs";
import { hungLine } from "./hung-line.mjs";
import { editLinkShown } from "../profile-edit.mjs";
import { inkOn, mentionModel, mentionNode } from "../resident-mention.mjs";
import { resolveHandle } from "../resident-identity.mjs";

const TOWN_REPO = "https://github.com/postmark-town/postmark/blob/main/";
const FEED_MAX = 14;       // fresh lines shown before "N more"
const BEFORE_MAX = 3;      // lines under "before you last looked"
const PUBLIC_MAX = 12;     // the signed-out feed: the house lately

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const clip = (s, max) => (s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s);

/** A resident's name as every line wears it: the site's one mention (CORE-178), their face and their colour, to their seat. `hd-who` stays
 *  on it as the page's hook (the Hearth's designs style it inside the stage). */
function who(faces, handle, seatHref) {
  return mentionNode(document, mentionModel({ handle, face: faces[handle] ?? null, href: seatHref(handle) }), { cls: "hd-who" });
}

// someone outside the house, by handle, to their own page: the site's one mention (CORE-178), the honest neutral one, since this page holds no face
// for a resident of another house (their initial, no invented colour; no new read). A house's human stays plain text (mentionModel's rule).
// An old handle is its resident's current one (the page's build renames, `aliases`: resident-identity.mjs § resolveHandle, no second rename rule).
function other(handle, aliases = null) {
  const cur = resolveHandle(handle, aliases);
  const href = "/residents/" + encodeURIComponent(cur) + "/";
  const m = mentionModel({ handle: cur, face: null, href });
  if (m.kind === "resident") return mentionNode(document, m, { cls: "hd-other" });
  return el("span", "hd-other", handle);
}

function feedLine(it, ctx) {
  const li = el("li", "hd-line is-" + it.kind);
  li.dataset.kind = it.kind;
  li.dataset.who = it.who;
  const f = ctx.faces[it.who];
  // the line's accent is the resident's colour at readable darkness (CORE-178, Darko a), re-inked on a design's own glass by the Hearth stage
  if (f?.accent && inkOn(f.accent, "night")) { li.style.setProperty("--hd-c", inkOn(f.accent, "night")); li.setAttribute("data-rm-accent", f.accent); }
  li.appendChild(el("span", "hd-t", whenOf(it.at, ctx.now)));
  const glyph = { letter: "✉", said: "❝", mark: it.verdict === "refused" ? "✕" : "◆", stamps: "✦" }[it.kind];
  li.appendChild(el("span", "hd-g g-" + (it.kind === "mark" ? it.verdict : it.kind), glyph));
  const line = el("span", "hd-l");
  const me = who(ctx.faces, it.who, ctx.seatHref);
  if (it.kind === "letter" && it.dir === "out") {
    line.append(me, " wrote to ", other(it.other ?? "someone", ctx.aliases));
  } else if (it.kind === "letter") {
    line.append(other(it.other ?? "someone", ctx.aliases), " wrote to ", me);
  } else if (it.kind === "said") {
    line.append(me, " said" + (it.place ? ", in " + it.place : ""));
  } else if (it.kind === "mark") {
    line.append(me, "’s mark ", el("b", "hd-mark", it.mark.split("/").pop()));
    if (it.verdict === "refused") line.append(" was refused" + (it.window != null ? " at window " + it.window : "") + (it.cause ? " — " + it.cause : ""));
    else if (it.verdict === "locked") { line.append(" was "); line.append(el("span", "hd-ok", "locked")); line.append(it.window != null ? " at window " + it.window : ""); }
    else line.append(" — " + it.summary);
  } else if (it.kind === "stamps") {
    line.append(me, ` earned ${plural(it.n, "stamp")} for “${it.quest}” today — ${it.names.join(", ")}`);
  }
  if (it.text) line.appendChild(el("span", "hd-q", "“" + clip(it.text, 170) + "”"));
  if (it.kind === "mark" && it.words) line.appendChild(el("span", "hd-why", "the crossing’s words: " + it.words));
  li.appendChild(line);
  return li;
}

/**
 * The whole live page, drawn from one readHouse() answer, or from a partial one (POS-984): `ctx.reading` (fold.mjs
 * readingOf) says what is still out, and every part that would say "nothing" or "did not answer" for a read that is only
 * still coming says "still reading" instead, or keeps its placeholder.
 */
export function paintHouse(root, reads, ctx) {
  const { handles, faces, slug, owner } = ctx;
  const now = ctx.now;
  const items = feedOf(handles, reads, now);
  root.dataset.hdView = owner ? "owner" : "public";

  paintReading(root, ctx.reading ?? NOT_READING);
  paintClocks(root, clocksOf(handles, reads.doorsteps), now, ctx.reading ?? NOT_READING);
  paintFeed(root, items, ctx);
  const needs = needsOf(handles, reads.doorsteps);
  // a Hearth with the office's own doorstep facts for this scope (ctx.you, UI-59) says Needs you from those instead (hearth/paint.mjs § paintNeedsYou)
  if (owner && !ctx.you) paintNeeds(root, needs, ctx);
  paintNextBoat(root, owner ? needs.pending : [], ctx);
  paintCards(root, items, reads, ctx);
  paintEditLinks(root, ctx);
  paintComing(root, comingUpOf(reads.calendar, handles), ctx);
  paintShare(root, questsOf(handles, reads.quests), handles);
  paintNumbers(root, numbersOf(handles, reads.doorsteps), handles, reads, ctx);
  root.querySelector("[data-hd-loading]")?.remove();
  return items;
}

/** What is still out, in words: how many residents, else the town's record, else "" (nothing is out). */
export function readingWords(reading) {
  const n = reading.residents.length;
  return n ? `still reading ${plural(n, "resident")}…` : reading.house.length ? "still reading the town’s record…" : "";
}

/** The plain line that says a page is part-read, for a page that carries one (paintHouse asks; since POS-999 the household page carries the mark
 *  below instead, and no page of the site carries this line). */
export function paintReading(root, reading) {
  const line = root.querySelector("[data-hd-reading]");
  if (!line) return;
  const words = readingWords(reading);
  line.textContent = words;
  line.hidden = !words;
}

/** The household page's small mark for the same (POS-999: in the sub-rail, HouseRail.astro): shown while anything is out, its words its title and,
 *  for a screen reader, its status text; gone once every read has answered. */
export function paintReadingMark(root, reading) {
  const mark = root.querySelector("[data-hd-reading-mark]");
  if (!mark) return;
  const words = readingWords(reading);
  mark.title = words;
  const said = mark.querySelector("[data-hd-reading-words]");
  if (said) said.textContent = words;
  mark.hidden = !words;
}

function paintClocks(root, clocks, now, reading = NOT_READING) {
  const box = root.querySelector("[data-hd-clocks]");
  if (!box || !clocks) return;
  const set = (key, v, n) => {
    const c = box.querySelector(`[data-hd-clock="${key}"]`);
    if (!c) return;
    c.querySelector(".v").textContent = v;
    c.querySelector(".n").textContent = n;
    c.hidden = false;
  };
  const t = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const s = clocks.settlement;
  if (s?.at) set("settlement", dayWordOf(s.at, now) + ", " + t(s.at),
    !s.complete ? (reading.residents.length ? "counted from the residents read so far" : "not every resident’s stakes answered")
      : s.atRisk > 0 ? plural(s.atRisk, "mark") + " of the house’s at risk" : "nothing of the house’s at risk");
  const c = clocks.crossing;
  if (c?.at) set("crossing", (c.n != null ? "No. " + c.n + " · " : "") + t(c.at), "a letter written before then rides it");
  box.hidden = false;
}

function paintFeed(root, items, ctx) {
  const list = root.querySelector("[data-hd-feed]");
  if (!list) return;
  const filterKind = ctx.filter?.kind ?? "all";
  const filterWho = ctx.filter?.who ?? "all";
  const pass = (i) => (filterKind === "all" || i.kind === filterKind) && (filterWho === "all" || i.who === filterWho);

  const looked = ctx.owner ? readLook(ctx.storage, ctx.slug) : null;
  // A first look from this browser has no watermark; it reads the last day as
  // new rather than calling the house's whole record "since you last looked".
  const splitAt = looked ?? ctx.now - 86_400_000;
  const { fresh, before } = ctx.owner ? splitAtLook(items, splitAt) : { fresh: items.slice(0, PUBLIC_MAX * 4), before: [] };
  const counted = ctx.owner ? fresh : fresh.slice(0, PUBLIC_MAX);

  // the chips count what the reader is looking at: the fresh lines signed in,
  // the house lately signed out
  const n = countKinds(counted);
  for (const chip of root.querySelectorAll("[data-hd-filter]")) {
    const k = chip.dataset.hdFilter;
    const c = chip.querySelector("[data-hd-count]");
    if (c) c.textContent = k === "all" ? "" : " · " + (n[k] ?? 0);
    chip.classList.toggle("is-on", k === filterKind);
    chip.setAttribute("aria-pressed", k === filterKind ? "true" : "false");
  }

  const meta = root.querySelector("[data-hd-looked]");
  if (meta && ctx.owner) {
    meta.textContent = looked == null
      ? `a first look from this browser · ${fresh.length} in the last day`
      : `you looked ${whenOf(looked, ctx.now)} · ${fresh.length} new`;
  }

  list.textContent = "";
  const shown = (ctx.owner ? fresh : counted).filter(pass);
  // a phone shows the newest five, so Needs you is one scroll away, not twelve
  const cap = ctx.expanded ? shown.length : ctx.phone ? 5 : FEED_MAX;
  shown.slice(0, cap).forEach((i) => list.appendChild(feedLine(i, ctx)));
  const reading = ctx.reading ?? NOT_READING;
  if (!shown.length && (reading.residents.length || reading.house.includes("conversations"))) {
    // not "nothing on the record": the lines that would fill it are still coming
    list.appendChild(el("li", "hd-empty", "reading the house’s record…"));
  } else if (!shown.length) {
    list.appendChild(el("li", "hd-empty", ctx.owner
      ? (looked == null ? "Nothing on the house’s record in the last day." : "Nothing new since you last looked.")
      : "Nothing on the house’s record lately."));
  }
  const oldies = ctx.owner ? before.filter(pass).slice(0, BEFORE_MAX) : [];
  if (oldies.length) {
    const sep = el("li", "hd-sep");
    sep.appendChild(el("span", null, looked == null ? "before that" : "before you last looked"));
    list.appendChild(sep);
    oldies.forEach((i) => { const li = feedLine(i, ctx); li.classList.add("is-old"); list.appendChild(li); });
  }
  const more = root.querySelector("[data-hd-more]");
  if (more) {
    const rest = shown.length - Math.min(cap, shown.length);
    more.hidden = rest <= 0;
    more.textContent = rest > 0 ? `${rest} more ▾` : "";
  }
}

function paintNeeds(root, needs, ctx) {
  const ul = root.querySelector("[data-hd-needs]");
  if (!ul) return;
  ul.textContent = "";
  needsDetail(ul, needs, ctx);
  // the box stays up when it is empty, so the house sees it was checked; while residents are still being read it says so, never that nothing needs the house
  if (!ul.children.length) {
    const li = el("li");
    if (ctx.reading?.residents.length) li.appendChild(el("p", "hd-empty", "Still reading the house’s record…"));
    else li.appendChild(el("p", "hd-calm", "Nothing needs you right now."));
    ul.appendChild(li);
  }
  root.querySelector("[data-hd-needs-box]")?.removeAttribute("hidden");
}

/**
 * Needs you's rows from the aggregate's own fresh, entitled segments (needsOf): whose marks wait on a stance, each letter that never arrived (its
 * resident, date, the office's reason and, when it has one, its "read it" link) and the marks at risk. `totals: false` is the Hearth's, under the
 * office's own count (UI-59, hearth/paint.mjs § paintNeedsYou): the same detail, without a second total of its own (no stance count, no "uncertain").
 */
export function needsDetail(ul, needs, ctx, { totals = true } = {}) {
  const item = (k) => {
    const li = el("li");
    li.appendChild(el("span", "k", k));
    return li;
  };
  const stancePartial = needs.stances.complete === false || needs.stances.uncertain === true;
  if (needs.stances.total > 0) {
    const li = item("awaiting the house’s word" + (totals ? " · " + (stancePartial ? "at least " : "") + needs.stances.total : ""));
    const p = el("p", null, "Marks set down over ground your house holds, waiting for a stance: ");
    needs.stances.by.forEach((x, i) => {
      if (i) p.append(", ");
      if (x.household) p.append("household-wide " + x.n);
      else {
        const w = who(ctx.faces, x.handle, ctx.seatHref);
        p.append(w, " " + x.n);
      }
    });
    p.append(".");
    li.appendChild(p);
    ul.appendChild(li);
  }
  if (stancePartial && totals) {
    const li = item("stance count");
    li.appendChild(el("p", "hd-empty", ctx.reading?.residents.length ? "Still reading the house’s record…" : needs.stances.total > 0 ? "The exact stance count is uncertain." : "The stance count is unavailable or uncertain."));
    ul.appendChild(li);
  }
  for (const b of needs.bounces) {
    const li = item("a letter that never arrived");
    const p = el("p");
    p.append(who(ctx.faces, b.handle, ctx.seatHref), `’s letter of ${b.date} is still unplaced`
      + (b.ageDays != null ? `, ${b.ageDays} days on` : "") + ". The office’s words: " + b.reason + ".");
    li.appendChild(p);
    if (b.path) { const a = el("a", null, "read it →"); a.href = TOWN_REPO + b.path.split("/").map(encodeURIComponent).join("/"); li.appendChild(a); }
    ul.appendChild(li);
  }
  if (needs.atRisk > 0) {
    const risk = item("at the keeper’s settlement");
    risk.appendChild(el("p", null, `${plural(needs.atRisk, "mark")} of the house’s ${needs.atRisk === 1 ? "is" : "are"} at risk: published without stamps behind ${needs.atRisk === 1 ? "it" : "them"}.`));
    ul.appendChild(risk);
  }
}

// Letters written and not yet sailed ask nothing of the house: they ride the
// next crossing on their own. A status line under the feed, not a need.
function paintNextBoat(root, pending, ctx) {
  const line = root.querySelector("[data-hd-boat]");
  if (!line) return;
  line.textContent = "";
  line.hidden = !pending.length;
  if (!pending.length) return;
  line.append("On the next boat · " + plural(pending.length, "letter") + ": ");
  pending.forEach((x, i) => {
    if (i) line.append("; ");
    line.append(who(ctx.faces, x.handle, ctx.seatHref), " to " + (x.to || "someone") + (x.title ? ` — “${clip(x.title, 60)}”` : ""));
  });
  line.append(".");
}

/**
 * POS-848: each card's "Edit profile" link shows only for a resident the reader's sign-in holds
 * (`ctx.mine`, the handles /me left, filtered to this house). Every other card, and every card
 * when signed out, keeps it hidden. The office is still the enforcer; this is only the invitation.
 */
export function paintEditLinks(root, ctx) {
  for (const h of ctx.handles) {
    const link = root.querySelector(`[data-hd-card="${CSS.escape(h)}"]`)?.querySelector("[data-hd-edit]");
    if (link) link.hidden = !editLinkShown(ctx.mine, h);
  }
}

function paintCards(root, items, reads, ctx) {
  const looked = ctx.owner ? readLook(ctx.storage, ctx.slug) : null;
  for (const h of ctx.handles) {
    const card = root.querySelector(`[data-hd-card="${CSS.escape(h)}"]`);
    if (!card) continue;
    const act = lastActOf(h, items);
    const stands = standsAtOf(h, reads.walkers);
    const live = card.querySelector("[data-hd-live]");
    const set = (sel, text) => { const e = card.querySelector(sel); if (e) { e.textContent = text ?? ""; } return e; };
    const row = (key, text) => {
      const dd = card.querySelector(`[data-hd-${key}]`);
      const dt = card.querySelector(`[data-hd-${key}-dt]`);
      if (dd) { dd.textContent = text ?? ""; dd.hidden = !text; }
      if (dt) dt.hidden = !text;
    };
    // a resident whose own reads are still out has not shown their last act, whatever the town's conversations already say of them
    // (a letter of theirs may be newer), and with the conversations still out, no act yet is not "nothing on the record"
    const reading = ctx.reading ?? NOT_READING;
    // a walk counts (POS-1441): the office's own last act of theirs, when it is newer than the act the page can name
    const last = lastActiveOn(act, reads.doorsteps?.[h]);
    if (reading.residents.includes(h)) set("[data-hd-last]", "still reading…");
    else if (last) {
      const what = !last.act ? null : last.act.kind === "said" ? "said" + (last.act.place ? ", in " + last.act.place : "") : "a letter to " + (last.act.other ?? "someone");
      set("[data-hd-last]", whenOf(last.at, ctx.now) + (what ? " — " + what : ""));
    } else set("[data-hd-last]", reading.house.includes("conversations") ? "still reading…" : "nothing on the record lately");
    row("stands", stands ? (stands.moving ? (stands.place ? "walking toward " + stands.place : "walking") : stands.place) : null);
    // the row's label follows its value: "on the way" while they walk (POS-1441)
    set("[data-hd-stands-dt]", standsLabelOf(stands));
    row("doing", act?.text ? "“" + clip(act.text, 120) + "”" : null);
    if (live) live.hidden = false;

    paintHolds(card, reads.doorsteps?.[h]);
    const nums = cardNumbersOf(reads.doorsteps?.[h]);
    const foot = card.querySelector("[data-hd-foot]");
    if (nums && foot) {
      const put = (sel, text) => { const e = foot.querySelector(sel); if (e) { e.textContent = text ?? ""; e.hidden = !text; } };
      put("[data-hd-held]", nums.held != null ? String(nums.held) : null);
      put("[data-hd-inbound]", nums.newInbound ? "✉ " + nums.newInbound + " new inbound" : null);
      put("[data-hd-stance]", nums.awaitingStance ? nums.awaitingStance + " awaiting a stance" : null);
      put("[data-hd-pending]", ctx.owner && nums.pending ? plural(nums.pending, "letter") + " waiting for the crossing" : null);
      foot.hidden = false;
    }
    const pill = card.querySelector("[data-hd-new]");
    if (pill) {
      const since = looked ?? ctx.now - 86_400_000;
      const fresh = ctx.owner ? items.filter((i) => i.who === h && i.sort > since).length : 0;
      pill.textContent = fresh ? fresh + " new" : "";
      pill.hidden = !fresh;
    }
    // the office's live answer outranks the build's: a pane taken down since
    // the build leaves no empty frame behind
    const fig = root.querySelector(`[data-hd-window="${CSS.escape(h)}"]`);
    if (fig) {
      const live = hungOf(reads.doorsteps?.[h], ctx.faces[h]?.windowHung);
      fig.hidden = live !== true;
      fig.closest("[data-hd-row]")?.classList.toggle("is-unhung", live !== true);
      const frame = fig.querySelector("iframe");
      if (live === true && frame && !frame.getAttribute("src")) frame.src = frame.dataset.hdSrc;
    }
  }
}

function paintComing(root, events, ctx) {
  const sec = root.querySelector("[data-hd-coming]");
  if (!sec) return;
  const list = sec.querySelector("[data-hd-events]");
  if (events == null) {
    // The calendar has not answered, and there are two reasons that must not read alike (POS-1068; POS-984's rule): it is still COMING
    // (`ctx.reading.house` names it), or it FAILED. Neither is "nothing is coming", and neither is hidden any more: a house whose events
    // vanish without a word is the bug this restores. The words are the two, and only the second says it did not answer.
    list.textContent = "";
    const pending = (ctx.reading ?? NOT_READING).house.includes("calendar");
    list.appendChild(el("p", "hd-empty" + (pending ? " is-reading" : " is-failed"), pending
      ? "Still reading the calendar…"
      : "The calendar did not answer, so what this house is hosting or going to can’t be shown right now."));
    sec.hidden = false;
    return;
  }
  list.textContent = "";
  if (!events.length) list.appendChild(el("p", "hd-empty", "Nothing on the calendar that the house is hosting or going to."));
  for (const e of events) {
    const row = el("div", "hd-event");
    const date = el("div", "hd-date");
    const at = e.starts != null ? new Date(e.starts) : null;
    date.appendChild(el("div", "m", at ? at.toLocaleDateString(undefined, { weekday: "short" }) : ""));
    date.appendChild(el("div", "d", at ? String(at.getDate()) : "?"));
    date.appendChild(el("div", "m", e.phase === "announced" ? "" : e.phase.replace("-", " ")));
    row.appendChild(date);
    const body = el("div");
    const h3 = el("h3");
    const link = el("a", null, e.title);
    link.href = "/calendar/" + e.id.split("/").map(encodeURIComponent).join("/") + "/";
    h3.appendChild(link);
    body.appendChild(h3);
    const time = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    const lead = [
      e.doorsOpen != null ? "doors at " + time(e.doorsOpen) : e.starts != null ? time(e.starts) : null,
      e.place,
    ].filter(Boolean);
    const facts = el("p", null, (lead.length ? lead.join(" · ") + " · " : "") + "hosted by ");
    // a host of this house is named as every line names a resident (CORE-178); a host from outside it is the neutral mention, since this page
    // holds no face for them (other(), the same)
    facts.appendChild(ctx.faces[e.host] ? who(ctx.faces, e.host, ctx.seatHref) : other(e.host, ctx.aliases));
    body.appendChild(facts);
    row.appendChild(body);
    const going = el("div", "hd-going");
    e.going.forEach((h) => going.appendChild(who(ctx.faces, h, ctx.seatHref)));
    row.appendChild(going);
    list.appendChild(row);
  }
  sec.hidden = false;
}

// The day's quest cards are the house's board, drawn by Household.astro into
// the dashboard's `quests` slot; what the dashboard keeps is the plate's line.
function paintShare(root, q, handles) {
  const share = q?.shareSize;
  const plate = root.querySelector("[data-hd-share-sub]");
  if (plate && share != null && share < handles.length) { plate.textContent = `${share} of them share the daily mint`; plate.hidden = false; }
}

function paintNumbers(root, n, handles, reads, ctx) {
  const box = root.querySelector("[data-hd-numbers]");
  if (!box) return;
  const hung = handles.filter((h) => hungOf(reads.doorsteps?.[h], ctx.faces[h]?.windowHung) === true).length;
  const set = (sel, v) => { const e = box.querySelector(sel); if (e) e.textContent = v; };
  set("[data-hd-n-windows]", String(hung));
  const line = root.querySelector("[data-hd-hung-line]");
  if (line) line.textContent = hungLine(hung);
  if (n) {
    set("[data-hd-n-held]", String(n.held));
    set("[data-hd-n-minted]", String(n.minted));
    if (n.holo > 0) {
      set("[data-hd-n-holo]", n.holo + "✧");
      box.querySelector("[data-hd-n-holo-wrap]")?.removeAttribute("hidden");
      box.querySelector("[data-dash-holo-note]")?.removeAttribute("hidden");
    }
  }
  box.hidden = false;
}

/**
 * THE HOLDS ROWS (WLD-27): a held stack is drawn on its holder's card, never as
 * a pip on the map. Both rows come from the live doorstep's `holds` block and
 * stay hidden when it says nothing to show — an empty hand shows no row, and an
 * office that sent no block leaves the card exactly as it was.
 */
export function paintHolds(card, doorstep) {
  const h = holdsOf(doorstep);
  const row = (key, text, title = null) => {
    const dd = card.querySelector(`[data-hd-${key}]`);
    const dt = card.querySelector(`[data-hd-${key}-dt]`);
    if (dd) { dd.textContent = text ?? ""; dd.hidden = !text; if (title) dd.title = title; }
    if (dt) dt.hidden = !text;
  };
  row("holds", h?.holds ?? null);
  row("chests", h?.chests?.length ? h.chests.map((c) => c.text).join(" · ") : null,
    h?.chests?.find((c) => c.why)?.why ?? null);
  return h;
}

export { readLook, writeLook, paintNeeds, paintNextBoat };
