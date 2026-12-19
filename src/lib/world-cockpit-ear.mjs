// world-cockpit-ear.mjs — the cockpit hears its room through the stream the office already serves (POS-1522).
//
// WHAT THIS REPLACES. The cockpit drew the town's talk by asking GET /world/conversations every seven seconds. nginx keeps that answer for
// thirty seconds for everyone, so a voice spoken beside the reader reached their map about 37 seconds late. The office has known the instant a
// voice lands all along: GET /world/say/stream (office src/say-push.mjs) is a keyed Server-Sent-Events stream of one reader's earshot, an
// `event: room` frame per voice and a `: beat` comment every 15 seconds. This file reads it.
//
// A FRAME IS A SIGNAL HERE, NOT THE PAINT, and that is the stream's shape rather than a choice. A frame's voices carry who spoke, what they
// said and when (`handle`, `said`, `at_ms`), with the distance in words; they do NOT carry where the speaker stood (`x`, `y`), and the cockpit
// draws every line at the point it was spoken from. A frame is also one reader's earshot, and the cockpit shows the whole town's talk. So a
// frame cannot repaint the map. What it can do is say "a voice just landed where you stand", and the cockpit then asks the conversations door
// for the list at once. Asked plainly, that list would be nginx's thirty-second copy, so it is asked the way the conversations page asks it:
// GET /world/conversations/version first ({ v }, a few bytes, never cached), then the list with `v` in its query, which is a cache entry of
// its own (and the same entry the conversations page fills, so the two share one office answer).
//
// THE PACE THE OFFICE KEEPS. `v` moves at most once in ten seconds, so a voice that lands a few seconds after another is not in any list yet.
// A frame therefore leaves the ear WANTING its voices (each by `handle` and `at_ms`): it asks again every CHASE_MS until the list it holds
// carries them, and gives up WANT_MS after the last one it found. When it gives up having found none, that connection stops chasing: a reader
// inside a room hears voices the keyless list never carries (hearing stops at a room's walls, and so does the public record), and asking
// after each of them would be work for nothing. The office ends a stream when its reader changes rooms, so the next connection starts afresh.
//
// WHAT THE STREAM DOES NOT COVER KEEPS A POLL, SLOWER. Talk out of the reader's earshot never comes down the stream, so while it is open the
// version is still asked every BACKSTOP_MS (20 s, which the mount's seven-second tick makes every third tick, 21 s): with the office's
// ten-second pace that talk shows within about 31 seconds, never later than the 37 it took before, for a third of the requests, and the list
// itself is fetched only when it changed. (At 30 s the tick made it 35, and with the pace about 45: later than before, for that talk.) The mount's own seven-second tick is unchanged and now mostly asks nothing: it is handed
// the list already held, which is what lets the bubbles fade on the door's clock with no request.
//
// EVERY OTHER CASE IS TODAY'S POLL, EXACTLY: `read()` hands the mount `readList()`, the plain GET the island always made, whenever no stream is
// open. That is: an office with no version read or no stream (a 404; asked again in five minutes), a stream the office refuses (it holds at
// most 4 ears a handle and 2,000 in all; a stale key; asked again in a minute), a browser whose fetch has no streaming body (never
// asked), a tab that is hidden (the stream is closed, and reopened with one ask on return), and the wait between two tries after an error
// (2, 5, 15, 30, then 60 seconds).
//
// IT MUST NEVER: hold a stream open in a hidden tab (an open stream is an ear the office counts and looks at every 15 seconds); open one
// against an office that has no version read (the stream alone cannot beat the cache, so the ear would be held for nothing); reconnect without
// a wait; put the key anywhere but the Authorization header of the stream request (the version and the list are keyless, and are asked
// keylessly); or paint from a frame's own words (they carry no place, and a room's speech is not the public page's).
//
// `fetch`, the timers, the clock and the document are INJECTED: test/world-cockpit-ear.test.mjs hands in a fake office and a held stream.

/** The stream's door. The office answers it only with a Bearer key, which is why this is `fetch` and never an EventSource. */
export const SAY_STREAM_PATH = "/world/say/stream";
/** While a stream is open, how often the version is asked anyway, for talk the stream does not carry (out of earshot). */
export const BACKSTOP_MS = 20_000;
/** How long a frame's voice is looked for in the list, and how often. The office's version moves at most once in ten seconds. */
export const WANT_MS = 20_000;
export const CHASE_MS = 3_500;
/** No frame and no beat for this long (the office beats every 15 s) and the stream is taken for dead. */
export const QUIET_MS = 40_000;
/** The waits between tries after an error or an ended stream; a stream that stayed up STEADY_MS starts the ladder again. */
export const RETRY_MS = Object.freeze([2_000, 5_000, 15_000, 30_000, 60_000]);
export const STEADY_MS = 20_000;
/** Refused (the ears are full, the key is stale): ask again in a minute. Absent (an older office): in five. */
export const REFUSED_RETRY_MS = 60_000;
export const ABSENT_RETRY_MS = 5 * 60_000;

/**
 * PURE: a Server-Sent-Events reader. Hand it the text as it arrives, in pieces cut anywhere; it calls `onEvent` with
 * `{ event, data }` for each event (data parsed as JSON, null when it is not JSON) and `{ comment }` for each comment line (the beat).
 */
export function sseFeed(onEvent) {
  let buf = "", event = "message", data = [];
  return (text) => {
    buf += text;
    for (;;) {
      const nl = buf.indexOf("\n");
      if (nl === -1) return;
      const line = buf.slice(0, nl).replace(/\r$/, "");
      buf = buf.slice(nl + 1);
      if (line === "") {
        if (data.length) { let d = null; try { d = JSON.parse(data.join("\n")); } catch { d = null; } onEvent({ event, data: d }); }
        event = "message"; data = [];
      } else if (line.startsWith(":")) onEvent({ comment: line.slice(1).trim() });
      else if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
  };
}

/** PURE: a voice as both doors name it, a frame's and the list's alike: who spoke and the instant, which the office keeps one per handle. */
const voiceKey = (v) => `${v.handle} ${v.at_ms}`;

/** PURE: the instant (ms) of the newest voice a conversations answer carries in its live threads, or -Infinity. */
export function newestVoiceMs(body) {
  let newest = -Infinity;
  for (const t of Array.isArray(body?.live) ? body.live : [])
    for (const v of Array.isArray(t?.voices) ? t.voices : []) if (Number.isFinite(v?.at_ms) && v.at_ms > newest) newest = v.at_ms;
  return newest;
}

/**
 * The cockpit's ear. `o`:
 *   fetch, office     the page's fetch and its office base ("/api")
 *   readList()        today's plain read of the conversations list (the island's own), answering the body or null
 *   stream()          whom to listen as: `{ query, headers }` (the stream's query and its Authorization header), or null when there is nobody
 *   doc               the document (its `hidden`, and `visibilitychange`)
 *   setT, clearT, now, Abort   the timers, the clock and AbortController (tests hand in their own)
 * Answers `{ read, watch, reopen, state }`: `read()` is what the mount's voices poll calls; `watch(pull)` starts listening and hands back
 * the stop (the mount's teardown calls it), `pull` being the mount's own repaint; `reopen()` is for when the reader acts as someone else.
 */
export function cockpitEar(o) {
  const setT = o.setT ?? ((fn, ms) => setTimeout(fn, ms));
  const clearT = o.clearT ?? ((t) => clearTimeout(t));
  const now = o.now ?? (() => Date.now());
  const Abort = o.Abort ?? globalThis.AbortController;
  const hidden = () => Boolean(o.doc?.hidden);
  // a fetch with no streaming body cannot read a stream at all: such a browser is never sent to the stream's door, and keeps today's poll
  const canStream = o.canStream ?? (typeof Response === "function" && "body" in Response.prototype && typeof TextDecoder === "function");
  const LIST = o.office + "/world/conversations";

  let pull = null;            // the mount's repaint, while the mount stands
  let gen = 0;                // moved by every open and every close: what an older connection finds out late is dropped
  let conn = null;            // the connection being opened or read: its AbortController
  let live = false;           // a stream is open: the reads below are the watched ones
  let openedAt = 0, fails = 0;
  let timer = null, quiet = null, chase = null;
  let hasVersion = false;     // this office has answered the version read
  let unsupported = !canStream; // this browser's fetch has no streaming body
  let cursor = null;          // the newest frame's `latest`: the next connection's `since`
  let held = null, heldV = null, askedAt = -Infinity;
  let want = null;            // { keys, until }: voices a frame named that the held list does not carry yet, and when to stop looking
  let chasing = false, deaf = false, asking = null;

  const off = (t) => { if (t !== null) clearT(t); return null; };

  function askVersion() {
    return o.fetch(LIST + "/version", { headers: { accept: "application/json" } }).then((r) => {
      if (!r.ok) return r.status === 404 ? { none: true } : null;
      return r.json().then((d) => (d && typeof d.v === "string" && d.v ? { v: d.v } : { none: true }), () => ({ none: true }));
    }, () => null);
  }
  // the same request, byte for byte, as the conversations page's versioned list: one cache entry at the front door for both
  const askList = (v) => o.fetch(LIST + "?closed=40&v=" + encodeURIComponent(v), { headers: { accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);

  // Today's poll. One guard on it: the plain list is nginx's copy and can be up to thirty seconds older than a list this ear fetched under a
  // version a moment ago, so until the plain one has caught up the held one is handed over, and a line already on the map is not taken off it.
  async function plain() {
    const body = await o.readList();
    if (!held) return body;
    if (body && newestVoiceMs(body) < newestVoiceMs(held)) return held;
    if (body) held = heldV = null;
    return body;
  }

  function read() {
    if (!live) return plain();
    const t = now();
    if (held && !(want && t < want.until) && t - askedAt < BACKSTOP_MS) return Promise.resolve(held);   // nothing is asked: the list held is repainted
    if (asking) return asking;
    askedAt = t;
    asking = (async () => {
      const ans = await askVersion();
      if (ans?.none) { hasVersion = false; shut(); retry(ABSENT_RETRY_MS); return plain(); }   // the office no longer has the read: back to today's poll
      if (ans && !(held && ans.v === heldV)) {
        const body = await askList(ans.v);
        if (body) { held = body; heldV = ans.v; }
      }
      if (want && held) {
        // which wanted voices the list now carries: all of them ends the wanting, one of them shows the list can carry them (keep looking)
        const has = new Set();
        for (const th of Array.isArray(held.live) ? held.live : []) for (const v of Array.isArray(th?.voices) ? th.voices : []) has.add(voiceKey(v));
        const missing = want.keys.filter((k) => !has.has(k));
        if (!missing.length) want = null;
        else if (missing.length < want.keys.length) want = { keys: missing, until: now() + WANT_MS };
      }
      return held ?? plain();
    })().finally(() => { asking = null; });
    return asking;
  }

  // One repaint now, and another every CHASE_MS while a frame's voice is still wanted. One at a time.
  function chaseNow() {
    if (chasing || !pull) return;
    chasing = true;
    Promise.resolve().then(() => pull()).catch(() => {}).then(() => {
      chasing = false;
      if (!want || !live) return;
      if (now() >= want.until) { want = null; deaf = true; return; }
      chase = off(chase);
      chase = setT(() => { chase = null; chaseNow(); }, CHASE_MS);
    });
  }

  function onFrame(d) {
    if (!d || typeof d !== "object") return;
    if (Number.isFinite(d.latest)) cursor = d.latest;
    const keys = (Array.isArray(d.voices) ? d.voices : []).filter((v) => typeof v?.handle === "string" && Number.isFinite(v.at_ms)).map(voiceKey);
    if (deaf || !keys.length) return;
    // the deadline is the first unfound voice's, and only finding one moves it (read, above): a room that keeps talking cannot keep the chase alive
    want = { keys: [...(want?.keys ?? []), ...keys].slice(-40), until: want?.until ?? now() + WANT_MS };
    if (chase === null) chaseNow();
  }

  /** Close whatever is open or opening, and arm nothing. */
  function shut() {
    gen += 1;
    timer = off(timer); quiet = off(quiet); chase = off(chase);
    if (conn) { try { conn.abort(); } catch { /* gone */ } }
    conn = null; live = false; want = null; deaf = false;
  }
  function retry(ms) { timer = off(timer); if (pull && !unsupported) timer = setT(() => { timer = null; open(); }, ms); }
  /** A connection ended, failed or went quiet: wait, then try again. The wait grows unless the stream had stayed up. */
  function down() {
    const steady = live && now() - openedAt >= STEADY_MS;
    shut();
    fails = steady ? 1 : fails + 1;
    retry(RETRY_MS[Math.min(fails, RETRY_MS.length) - 1]);
  }

  async function open() {
    if (!pull || hidden() || conn || unsupported) return;
    const mine = ++gen;
    const who = o.stream();
    if (!who) { retry(REFUSED_RETRY_MS); return; }
    const ctl = Abort ? new Abort() : { abort() {}, signal: undefined };
    conn = ctl;
    if (!hasVersion) {
      // an office with no version read is not listened to at all: the stream alone cannot beat the front door's copy of the list
      const ans = await askVersion();
      if (mine !== gen) return;
      if (!ans) { down(); return; }
      if (ans.none) { shut(); retry(ABSENT_RETRY_MS); return; }
      hasVersion = true;
    }
    let res = null;
    try {
      res = await o.fetch(o.office + SAY_STREAM_PATH + "?" + who.query + "&since=" + Math.floor(cursor ?? now()),
        { headers: { accept: "text/event-stream", ...who.headers }, signal: ctl.signal });
    } catch { if (mine === gen) down(); return; }
    if (mine !== gen) { try { ctl.abort(); } catch { /* gone */ } return; }
    // a refusal is the office's ordinary JSON bounce, written before any event (the ears are full, the key is stale, nobody to stand as)
    if (!res.ok || !/^text\/event-stream/i.test(String(res.headers?.get?.("content-type") ?? ""))) {
      shut();
      retry(res.status === 404 ? ABSENT_RETRY_MS : REFUSED_RETRY_MS);
      return;
    }
    const reader = res.body?.getReader?.();
    if (!reader) { unsupported = true; shut(); return; }
    live = true; openedAt = now(); askedAt = -Infinity;
    const heard = () => { quiet = off(quiet); quiet = setT(() => { quiet = null; if (mine === gen) down(); }, QUIET_MS); };
    heard();
    chaseNow();   // one ask on opening: whatever landed while no stream was open
    const feed = sseFeed((ev) => { if (mine !== gen) return; heard(); if (ev.event === "room") onFrame(ev.data); });
    const text = new TextDecoder();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (mine !== gen) return;
        if (done) break;
        feed(text.decode(value, { stream: true }));
      }
    } catch { /* an error and an end are met the same way */ }
    if (mine === gen) down();
  }

  const onVisibility = () => { if (hidden()) shut(); else if (pull && !live && !conn) { timer = off(timer); open(); } };

  return {
    read,
    watch(fn) {
      pull = fn;
      o.doc?.addEventListener?.("visibilitychange", onVisibility);
      open();
      return () => { pull = null; o.doc?.removeEventListener?.("visibilitychange", onVisibility); shut(); };
    },
    /** The reader acts as someone else: the ear moves with them. */
    reopen() { if (!pull) return; shut(); fails = 0; cursor = null; open(); },
    state: () => ({ live, fails, armed: timer !== null, wanting: want !== null, deaf, held: heldV }),
  };
}
