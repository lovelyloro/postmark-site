// announcements.mjs — an event's announcements on its page (POS-281, 2026-09-28).
//
// A host's announcements (the office's `announce` act, POS-227) ride the
// office's calendar read as `announcements: [{ at, text, office? }]`, oldest first. The
// event page shows them newest first. The build bakes what calendar.json held;
// the page's island then asks the office for the one event
// (GET /calendar/{host}/{slug}) and repaints, because a host announces DURING
// the event and the site builds only on its own clock.
//
// The text is the host's own words: it is painted as text, never as markup.
//
// ONE KIND IS NOT THE HOST'S (POS-1418; office #1341, POS-1393/POS-1390): when an event's time really moves, the office records its own
// schedule-change notice among the announcements, marked `office: true` (office docs/calendar-contract.md § announcements; events-store.mjs keeps
// the strict-true mark, event-pins.mjs projects it). The mark is carried through here as the office projects it, only when it is exactly true,
// and the page says whose each notice is from it, never from the words: the office's notice is "From the office", every other one the host's.

/** The announcements newest first, each with the office's mark kept when it is the office's own; anything without a time or text is left out. */
export function newestFirst(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((a) => a && typeof a.text === "string" && a.text.trim() && !Number.isNaN(Date.parse(a.at)))
    .map((a) => ({ at: new Date(a.at).toISOString(), text: a.text, ...(a.office === true ? { office: true } : {}) }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Whose an announcement is: "office" for the office's own notice (its strict-true mark), else "host". */
export const sourceOf = (a) => (a && a.office === true ? "office" : "host");

/** The words each announcement is labelled with, by whose it is: the same on the server render and the live refresh. */
export const SOURCE_WORDS = Object.freeze({ host: "From the host", office: "From the office" });

/** The office's one-event read for `<host>/<slug>`, or null for an id that is not one. */
export function eventReadUrl(base, id) {
  const [host, slug, ...rest] = String(id ?? "").split("/");
  if (!host || !slug || rest.length) return null;
  return `${String(base).replace(/\/+$/, "")}/calendar/${encodeURIComponent(host)}/${encodeURIComponent(slug)}`;
}

/**
 * Ask the office for the event's announcements, newest first. Null when the
 * answer cannot be had (no id, a refusal, the network, a body with no event):
 * the page then keeps what the build baked, which is still true as of the build.
 */
export async function fetchAnnouncements(id, { base = "/api", fetchImpl = globalThis.fetch } = {}) {
  const url = eventReadUrl(base, id);
  if (!url || typeof fetchImpl !== "function") return null;
  try {
    const res = await fetchImpl(url, { headers: { accept: "application/json" } });
    if (!res.ok) return null;
    const body = await res.json();
    if (!body?.event || !Array.isArray(body.event.announcements)) return null;
    return newestFirst(body.event.announcements);
  } catch {
    return null;
  }
}
