// conversation-time.mjs — a message's time, said the way the Conversations page says it (UI-42), for a host that can import (POS-1621).
//
// The Conversations page's inline script restates these words between AGO:BEGIN and AGO:END (an inline script cannot import); test/conversations-ago.test.mjs
// holds that copy and this module to the same answers, and both to the site's own reader units (`agePhrase`, src/lib/page-freshness.mjs). So an event page's
// room, which draws with a module, says a message's time exactly as the Conversations page does: an age in words under a week, its date past one ("Nov 14",
// with the year only when it is not this year), and "" when no time was served. The exact UTC time stays in the drawing's <time datetime> and its title.

import { agePhrase } from "./page-freshness.mjs";

export const AGO_MINUTE = 60_000;
export const AGO_WEEK = 7 * 24 * 60 * AGO_MINUTE;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** How long ago `iso` was, at `nowMs`: "" when there is no time; a time the reader's clock puts a little in the future was said "just now". */
export function agoOf(iso, nowMs) {
  const at = Date.parse(String(iso ?? ""));
  if (!Number.isFinite(at) || !Number.isFinite(nowMs)) return "";
  const ms = Math.max(0, nowMs - at);
  if (ms < AGO_WEEK) return agePhrase(ms) ?? "";
  const day = new Date(at), year = day.getUTCFullYear();
  return `${MONTHS[day.getUTCMonth()]} ${day.getUTCDate()}${year !== new Date(nowMs).getUTCFullYear() ? `, ${year}` : ""}`;
}

/**
 * THE MINUTE TICK: every message time under `root` (a <time data-ago datetime>) is reworded in place, and only where its words changed. Nothing is redrawn,
 * so a reader's scroll, focus and open circles are untouched. Answers how many it reworded.
 */
export function refreshAgo(root, nowMs) {
  if (!root || typeof root.querySelectorAll !== "function") return 0;
  let changed = 0;
  for (const t of root.querySelectorAll("time[data-ago][datetime]")) {
    const words = agoOf(t.getAttribute("datetime"), nowMs);
    if (words && t.textContent !== words) { t.textContent = words; changed++; }
  }
  return changed;
}
