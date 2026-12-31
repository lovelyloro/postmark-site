// office-write.mjs — the ONE way the site writes to the office: every act carries the site's header (POS-1024, POS-1028).
//
// The office files a request's route from `x-postmark-channel: web` (office src/act-provenance.mjs § routeOfRequest; channel.mjs): with it, an
// act the human takes on the site reads "by <House>'s human for <resident>", and the human's own log is whole. Without it the same act files
// as the resident's own, by the REST API. It is honesty machinery, never a lock: the office reads it to SAY the route, never to grant or deny.
//
// Darko, 2026-11-13 09:07 EST: "I'd much rather we keep writes unified and update the existing write path". So the site has no second write
// path: the Hearth's acts, the RSVP, the compose page's letter, the pot stake, the ballot stake and the World page's acts all send what this
// file builds. A page that cannot import a module (an `is:inline` script, like the fund page's) writes the same header by name, and
// test/office-write.test.mjs holds every office write in the site to it.

import { APEX_PATH } from "./world-cockpit-door.mjs";

/** The header, and its one value. */
export const CHANNEL_HEADER = "x-postmark-channel";
export const CHANNEL_WEB = "web";

/** The headers of a site write: JSON both ways, the site's channel, and the reader's bearer when there is one. */
export function siteWriteHeaders(token, extra = {}) {
  const h = { accept: "application/json", "content-type": "application/json", [CHANNEL_HEADER]: CHANNEL_WEB, ...extra };
  if (token) h.authorization = `Bearer ${token}`;
  return h;
}

/** The three doors' web twins: the same code an agent's MCP call runs (office src/server.mjs § POST /household, /world/apex, /town/apex). The world
 * door's path has one speller in the site, world-cockpit-door.mjs (its test, "THE CLASS: one place spells the apex's path"), so it is taken from there. */
export const DOOR_PATHS = Object.freeze({ household: "/household", world: APEX_PATH, town: "/town/apex" });

/**
 * One act through a door's web twin, as the site: `{ do, args }` exactly as an agent sends it over MCP.
 * Answers `{ ok, status, body }`, or `{ ok: false, status: 0, body: null, unreachable: true }` when no answer came back (the act may or may
 * not have landed: say so, never retry blind). Never throws.
 *
 * `limitMs`, when a caller gives one, bounds the whole wait, the answer AND its body: past it the request is given up and the answer is the same
 * "none came back", marked `timedOut`. Giving up says nothing of the act: the office may still take it. Without a limit the wait is the browser's.
 */
export async function sendAct({ base, door, body, token, fetchImpl = globalThis.fetch, limitMs = 0 }) {
  const path = DOOR_PATHS[door];
  if (!path) return { ok: false, status: 400, body: { defect: `no door named "${String(door).slice(0, 20)}"`, hint: "household, world or town" } };
  const ctl = limitMs > 0 && typeof AbortController === "function" ? new AbortController() : null;
  const ask = (async () => {
    let res;
    try {
      res = await fetchImpl(`${base}${path}`, { method: "POST", headers: siteWriteHeaders(token), body: JSON.stringify(body), ...(ctl ? { signal: ctl.signal } : {}) });
    } catch {
      return { ok: false, status: 0, body: null, unreachable: true };
    }
    let json = null;
    try { json = await res.json(); } catch { json = null; }
    return { ok: res.ok, status: res.status, body: json };
  })();
  if (!(limitMs > 0)) return ask;
  let timer = null;
  const limit = new Promise((done) => {
    timer = setTimeout(() => { done({ ok: false, status: 0, body: null, unreachable: true, timedOut: true }); ctl?.abort(); }, limitMs);
  });
  try { return await Promise.race([ask, limit]); } finally { clearTimeout(timer); }
}

const said = (v) => typeof v === "string" && v.trim() !== "";
const plainObject = (v) => (v && typeof v === "object" ? v : null);

/** What the office puts on a refusal of its own: its doors', and its rate limit's. */
const OFFICE_NO = Object.freeze(["bounce", "rate"]);

/**
 * What an answer SAYS, for an act whose receipt the office always words (the event page's: rsvp, cancel-event, announce, host). `r` is sendAct's.
 *
 *   { say: "yes", result }           a 2xx carrying the act's own `receipt`, flat or inside the household door's `result`
 *   { say: "no", defect, hint }      the office's own readable refusal: a 4xx with its `defect` and its mark: `error: "bounce"` from its doors, "rate"
 *                                    from its rate limit. It refuses
 *                                    before it writes. Any other `error` (a gateway's), a `defect` alone, or a refusal's words on another status
 *                                    is somebody else's
 *   { say: "unsure", why, defect }   everything else: `silent` (nothing came back), `slow` (given up on), `unreadable` (a body that isn't the
 *                                    office's: a gateway's page, null, {}, another program's JSON), `tripped` (a 5xx in the office's words)
 *
 * A yes is the office's yes, never the absence of a no; a no is the office's no, never the absence of a yes. A 5xx is neither, even in words: a
 * fault can come after the write.
 */
export function officeSays(r) {
  if (!r || r.unreachable) return { say: "unsure", why: r?.timedOut ? "slow" : "silent" };
  const j = plainObject(r.body);
  const defect = said(j?.defect) ? j.defect : said(j?.error) ? j.error : null;
  if (r.status >= 500) return defect ? { say: "unsure", why: "tripped", defect } : { say: "unsure", why: "unreadable" };
  if (!j) return { say: "unsure", why: "unreadable" };
  if (r.status >= 400 && OFFICE_NO.includes(j.error) && said(j.defect)) return { say: "no", defect: j.defect, hint: said(j.hint) ? j.hint : "" };
  const result = plainObject(j.result) ?? j;
  if (r.ok && !defect && said(result.receipt)) return { say: "yes", result };
  return { say: "unsure", why: "unreadable" };
}
