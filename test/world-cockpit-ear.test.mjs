// world-cockpit-ear.test.mjs — the cockpit's ear against a fake office and a held stream (POS-1522).
//
//   node --test test/world-cockpit-ear.test.mjs
//
// The ear (src/lib/world-cockpit-ear.mjs) reads GET /world/say/stream with fetch and a streaming body, and when a voice lands in earshot
// asks the conversations door at once: the version, then the list under that version. Everything else is today's poll. Each test below
// hands it a fake office (every request is recorded), a stream whose bytes the test writes, a clock and timers the test moves, and a
// document whose `hidden` the test sets.

import test from "node:test";
import assert from "node:assert/strict";

import {
  ABSENT_RETRY_MS, BACKSTOP_MS, QUIET_MS, REFUSED_RETRY_MS, RETRY_MS, SAY_STREAM_PATH, WANT_MS, cockpitEar, newestVoiceMs, sseFeed,
} from "../src/lib/world-cockpit-ear.mjs";

const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };

/** A clock and timers the test moves by hand. */
function clock(start = 1_000_000) {
  let t = start, seq = 0;
  const timers = new Map();
  return {
    now: () => t,
    setT: (fn, ms) => { const id = ++seq; timers.set(id, { at: t + ms, fn }); return id; },
    clearT: (id) => { timers.delete(id); },
    armed: () => [...timers.values()].map((x) => x.at - t).sort((a, b) => a - b),
    async advance(ms) {
      const end = t + ms;
      for (;;) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        timers.delete(next[0]);
        t = next[1].at;
        next[1].fn();
        await flush();
      }
      t = end;
      await flush();
    },
  };
}

/** A stream body the test writes into; aborting the request rejects the read in flight, as a browser's does. */
function heldStream(signal) {
  const enc = new TextEncoder();
  const queue = [];
  let waiting = null, ended = false, failed = null;
  const settle = () => {
    if (!waiting) return;
    const w = waiting;
    if (failed) { waiting = null; w.reject(failed); }
    else if (queue.length) { waiting = null; w.resolve({ done: false, value: queue.shift() }); }
    else if (ended) { waiting = null; w.resolve({ done: true, value: undefined }); }
  };
  signal?.addEventListener("abort", () => { failed = new Error("aborted"); settle(); });
  return {
    write(text) { queue.push(enc.encode(text)); settle(); },
    end() { ended = true; settle(); },
    fail() { failed = new Error("network"); settle(); },
    aborted: () => Boolean(signal?.aborted),
    body: { getReader: () => ({ read: () => new Promise((resolve, reject) => { waiting = { resolve, reject }; settle(); }) }) },
  };
}

const json = (status, body) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => "application/json" }, json: async () => body });

/** A thread holding voices, as the conversations door answers it. */
const listOf = (...voices) => ({ live: [{ id: "r1", voices: voices.map(([handle, at_ms]) => ({ handle, at_ms, said: "hi", x: 1, y: 2 })) }], fade_minutes: 5 });

/**
 * A fake office. `o.v` is the version it answers (null: a 404, an office without the read); `o.lists[v]` the list under each version;
 * `o.stream` how the stream answers: "open" (a held stream), "absent" (404), "refused" (the JSON bounce), "throw" (network error).
 */
function office() {
  const o = { v: "v1", lists: { v1: listOf(["ann", 100]) }, plainList: listOf(["ann", 100]), stream: "open", calls: [], streams: [] };
  o.fetch = async (url, init = {}) => {
    o.calls.push({ url, headers: init.headers ?? {} });
    const path = url.replace(/^\/api/, "");
    if (path === "/world/conversations/version") return o.v === null ? json(404, { error: "not found" }) : json(200, { v: o.v });
    if (path.startsWith("/world/conversations?closed=40&v=")) return json(200, o.lists[decodeURIComponent(path.split("&v=")[1])] ?? null);
    if (path.startsWith(SAY_STREAM_PATH + "?")) {
      if (o.stream === "throw") throw new Error("network");
      if (o.stream === "absent") return json(404, { error: "not found" });
      if (o.stream === "refused") return json(429, { defect: "the ears are full" });
      const s = heldStream(init.signal);
      o.streams.push(s);
      return { ok: true, status: 200, headers: { get: () => "text/event-stream; charset=utf-8" }, body: s.body };
    }
    throw new Error("unexpected request " + url);
  };
  o.readList = async () => { o.calls.push({ url: "/api/world/conversations", headers: { accept: "application/json" } }); return o.plainList; };
  o.count = (re) => o.calls.filter((c) => re.test(c.url)).length;
  return o;
}

function doc() {
  const fns = new Set();
  return {
    hidden: false,
    addEventListener: (k, fn) => { if (k === "visibilitychange") fns.add(fn); },
    removeEventListener: (k, fn) => { fns.delete(fn); },
    set(hidden) { this.hidden = hidden; for (const fn of fns) fn(); },
    listeners: () => fns.size,
  };
}

/** The ear, watched by a stand-in for the mount's pullVoices: every repaint reads through `read()` and keeps what it was handed. */
async function rig({ office: off = office(), canStream = true } = {}) {
  const c = clock();
  const d = doc();
  const ear = cockpitEar({
    fetch: off.fetch, office: "/api", readList: off.readList, doc: d, canStream,
    stream: () => ({ query: "handle=ann", headers: { authorization: "Bearer k-1" } }),
    setT: c.setT, clearT: c.clearT, now: c.now,
  });
  const painted = [];
  const pull = async () => { painted.push(await ear.read()); };
  const stop = ear.watch(pull);
  await flush();
  return { c, d, off, ear, painted, stop, pull };
}

const frame = (voices, latest) => `event: room\ndata: ${JSON.stringify({ voices: voices.map(([handle, at_ms]) => ({ handle, at_ms, said: "hi", distance: "beside you" })), latest })}\n\n`;

// ── the reader of the stream's bytes ──

test("sseFeed reads events and the beat from text cut anywhere, CRLF or LF", () => {
  const got = [];
  const feed = sseFeed((e) => got.push(e));
  const text = 'event: room\r\ndata: {"voices":[],"latest":5}\r\n\r\n: beat\n\nevent: room\ndata: {"a":\ndata: 1}\n\ndata: not json\n\n';
  for (let i = 0; i < text.length; i += 3) feed(text.slice(i, i + 3));
  assert.deepEqual(got, [
    { event: "room", data: { voices: [], latest: 5 } },
    { comment: "beat" },
    { event: "room", data: { a: 1 } },
    { event: "message", data: null },
  ]);
});

test("newestVoiceMs is the newest voice among the live threads", () => {
  assert.equal(newestVoiceMs(listOf(["a", 5], ["b", 9])), 9);
  assert.equal(newestVoiceMs(null), -Infinity);
});

// ── a stream that opens ──

test("it opens one stream, keyed in the Authorization header only, and asks the version and list keylessly", async () => {
  const { off, c } = await rig();
  const stream = off.calls.filter((x) => x.url.startsWith("/api" + SAY_STREAM_PATH));
  assert.equal(stream.length, 1);
  assert.equal(stream[0].url, `/api${SAY_STREAM_PATH}?handle=ann&since=${c.now()}`, "the reader's handle, and since now");
  assert.equal(stream[0].headers.authorization, "Bearer k-1");
  assert.equal(stream[0].headers.accept, "text/event-stream");
  for (const x of off.calls.filter((x) => !x.url.includes(SAY_STREAM_PATH)))
    assert.equal(x.headers.authorization, undefined, "the version and the list are asked without the key: " + x.url);
  assert.equal(off.count(/\/version$/), 2, "once before opening (does this office have the read?) and once by the opening's ask");
  assert.equal(off.count(/closed=40&v=v1$/), 1, "and the list under that version, once");
});

test("a frame asks at once: the version moved, the list under it is fetched and painted, the wanted voice is found", async () => {
  const { off, painted, ear } = await rig();
  const before = painted.length;
  off.v = "v2"; off.lists.v2 = listOf(["ann", 100], ["bo", 200]);
  off.streams[0].write(frame([["bo", 200]], 200));
  await flush();
  assert.equal(painted.length, before + 1, "one repaint for the frame");
  assert.deepEqual(painted.at(-1), off.lists.v2);
  assert.equal(off.count(/closed=40&v=v2$/), 1);
  assert.equal(ear.state().wanting, false, "the frame's voice is in the list: nothing is wanted any more");
});

test("token unchanged: no list is fetched, and between asks the held list is handed over with no request at all", async () => {
  const { off, pull, painted, c } = await rig();
  const lists = off.count(/closed=40/);
  const versions = off.count(/\/version$/);
  await pull();   // the mount's seven-second tick, inside the backstop: nothing is asked
  assert.equal(off.count(/\/version$/), versions);
  assert.deepEqual(painted.at(-1), off.lists.v1);
  await c.advance(BACKSTOP_MS);
  await pull();   // past the backstop: the version is asked, and it has not moved
  assert.equal(off.count(/\/version$/), versions + 1);
  assert.equal(off.count(/closed=40/), lists, "an unmoved version fetches no list");
  assert.deepEqual(painted.at(-1), off.lists.v1);
});

test("a frame whose voice the list never carries (spoken inside a room) is chased for WANT_MS, then that connection stops chasing", async () => {
  const { off, ear, c } = await rig();
  off.streams[0].write(frame([["cy", 300]], 300));
  await flush();
  assert.equal(ear.state().wanting, true);
  await c.advance(WANT_MS + 4_000);
  assert.equal(ear.state().wanting, false);
  assert.equal(ear.state().deaf, true);
  const asked = off.count(/\/version$/);
  off.streams[0].write(frame([["cy", 400]], 400));
  await flush();
  await c.advance(10_000);
  assert.equal(off.count(/\/version$/), asked, "a deaf connection asks nothing for a frame");
});

test("the beat keeps the stream alive; silence past QUIET_MS takes it down and it retries after the first wait", async () => {
  const { off, ear, c } = await rig();
  await c.advance(QUIET_MS - 5_000);
  off.streams[0].write(": beat\n\n");
  await flush();
  await c.advance(QUIET_MS - 5_000);
  assert.equal(ear.state().live, true, "a beat inside the window keeps it");
  await c.advance(5_000);   // QUIET_MS since the beat, exactly
  assert.equal(ear.state().live, false, "no frame and no beat for QUIET_MS: taken for dead");
  assert.ok(off.streams[0].aborted(), "and the request is aborted, not left open");
  assert.deepEqual(c.armed().slice(0, 1), [RETRY_MS[0]]);
  await c.advance(RETRY_MS[0]);
  assert.equal(off.streams.length, 2, "reopened after the wait");
});

test("an ended or failed stream reconnects with back-off: 2, 5, 15, 30, then 60 s, never without a wait", async () => {
  const { off, c } = await rig();
  const waits = [];
  for (let i = 0; i < 6; i++) {
    off.streams.at(-1)[i % 2 ? "fail" : "end"]();
    await flush();
    const n = off.streams.length;
    waits.push(c.armed().find((ms) => ms >= 2_000));
    await c.advance(waits.at(-1) - 1);
    assert.equal(off.streams.length, n, "nothing reopens before the wait is up");
    await c.advance(1);
    assert.equal(off.streams.length, n + 1);
  }
  assert.deepEqual(waits, [2_000, 5_000, 15_000, 30_000, 60_000, 60_000]);
});

test("refused (the ears are full, a stale key): today's poll, and the stream is asked again in a minute", async () => {
  const off = office();
  off.stream = "refused";
  const { ear, pull, painted, c } = await rig({ office: off });
  assert.equal(ear.state().live, false);
  const plain = off.count(/^\/api\/world\/conversations$/);
  await pull();
  assert.equal(off.count(/^\/api\/world\/conversations$/), plain + 1, "the read is the plain list, exactly as today");
  assert.deepEqual(painted.at(-1), off.plainList);
  assert.deepEqual(c.armed(), [REFUSED_RETRY_MS]);
  off.stream = "open";
  await c.advance(REFUSED_RETRY_MS);
  assert.equal(ear.state().live, true);
});

test("a network error opening the stream: today's poll, and a retry on the back-off ladder", async () => {
  const off = office();
  off.stream = "throw";
  const { ear, c } = await rig({ office: off });
  assert.equal(ear.state().live, false);
  assert.deepEqual(c.armed(), [RETRY_MS[0]]);
});

test("an office with no version read: the stream is never opened, the poll is today's, asked again in five minutes", async () => {
  const off = office();
  off.v = null;
  const { ear, pull, painted, c } = await rig({ office: off });
  assert.equal(off.count(new RegExp(SAY_STREAM_PATH.replace(/\//g, "\\/"))), 0);
  await pull();
  assert.deepEqual(painted.at(-1), off.plainList);
  assert.deepEqual(c.armed(), [ABSENT_RETRY_MS]);
  assert.equal(ear.state().live, false);
});

test("an office with the version read but no stream (404): today's poll, asked again in five minutes", async () => {
  const off = office();
  off.stream = "absent";
  const { ear, c } = await rig({ office: off });
  assert.equal(ear.state().live, false);
  assert.deepEqual(c.armed(), [ABSENT_RETRY_MS]);
});

test("a browser whose fetch has no streaming body never asks the stream, and polls as today", async () => {
  const { off, ear, pull, painted, c } = await rig({ canStream: false });
  assert.equal(off.calls.filter((x) => x.url.includes(SAY_STREAM_PATH)).length, 0);
  await pull();
  assert.deepEqual(painted.at(-1), off.plainList);
  assert.deepEqual(c.armed(), [], "and nothing is armed to try later");
  assert.equal(ear.state().live, false);
});

test("a hidden tab closes the stream and arms nothing; the return opens it once", async () => {
  const { off, d, ear, c } = await rig();
  d.set(true);
  await flush();
  assert.ok(off.streams[0].aborted());
  assert.equal(ear.state().live, false);
  assert.deepEqual(c.armed(), [], "nothing armed in a hidden tab");
  await c.advance(10 * 60_000);
  assert.equal(off.streams.length, 1, "and nothing opens while it stays hidden");
  d.set(false);
  await flush();
  assert.equal(off.streams.length, 2, "one stream on return");
  assert.equal(ear.state().live, true);
});

test("a retry that comes due in a hidden tab opens nothing", async () => {
  const off = office();
  off.stream = "refused";
  const { d, c } = await rig({ office: off });
  off.stream = "open";
  d.hidden = true;   // hidden without the event, as a timer racing the visibility change would find it
  await c.advance(REFUSED_RETRY_MS);
  assert.equal(off.streams.length, 0);
});

test("the mount's teardown stops it: the stream is aborted, nothing is armed, the listener is gone", async () => {
  const { off, d, c, stop } = await rig();
  stop();
  await flush();
  assert.ok(off.streams[0].aborted());
  assert.deepEqual(c.armed(), []);
  assert.equal(d.listeners(), 0);
});

test("acting as someone else reopens the ear once, from now", async () => {
  const { off, ear } = await rig();
  off.streams[0].write(frame([], 555));
  await flush();
  ear.reopen();
  await flush();
  assert.ok(off.streams[0].aborted());
  assert.equal(off.streams.length, 2);
  assert.doesNotMatch(off.calls.filter((x) => x.url.includes(SAY_STREAM_PATH)).at(-1).url, /since=555/, "a new reader starts from now, not the old cursor");
});

test("a reconnect carries the cursor: the next stream's since is the last frame's latest", async () => {
  const { off, c } = await rig();
  off.streams[0].write(frame([], 777));
  await flush();
  off.streams[0].end();
  await flush();
  await c.advance(RETRY_MS[0]);
  assert.match(off.calls.filter((x) => x.url.includes(SAY_STREAM_PATH)).at(-1).url, /since=777$/);
});

test("the plain poll never hands back a list older than one this ear already painted", async () => {
  const { off, ear, pull, painted, d } = await rig();
  off.v = "v2"; off.lists.v2 = listOf(["ann", 100], ["bo", 200]);
  off.streams[0].write(frame([["bo", 200]], 200));
  await flush();
  d.set(true);   // hidden: the stream closes and the read falls to the plain list, which is nginx's older copy
  await flush();
  assert.equal(ear.state().live, false);
  await pull();
  assert.deepEqual(painted.at(-1), off.lists.v2, "bo's line is not taken off the map by a thirty-second-old copy");
  off.plainList = off.lists.v2;
  await pull();
  assert.equal(painted.at(-1), off.plainList, "once the plain copy has caught up, it is the plain copy again");
});

test("talk out of earshot: with the mount's seven-second tick the version is asked every third tick, so it shows no later than before", async () => {
  // Today's poll showed any voice within about 37 s (7 s into nginx's 30 s copy). Out of earshot no frame comes, so this is the only way that
  // talk arrives: asked at 21 s, plus the office's ten-second pace, is about 31 s. A backstop the tick rounds up to 35 s would be about 45.
  const { off, pull, c } = await rig();
  const asks = [];
  for (let tick = 1; tick <= 6; tick++) {
    const before = off.count(/\/version$/);
    await c.advance(7_000);
    await pull();
    if (off.count(/\/version$/) > before) asks.push(tick);
  }
  assert.deepEqual(asks, [3, 6]);
});

// ── the switch: the island builds the ear only when the build sets PUBLIC_COCKPIT_EAR=1 ──
//
// The stream marks the acting resident as listening where they stand (on opening and on every beat), so other people see them at the door and
// among a say's listeners. That is the founder's to rule on, so a merge must not turn it on. This runs the island's own <script> (its imports
// replaced by stand-ins, its import.meta.env by the value under test) and watches every request it makes.

import { readFileSync } from "node:fs";

const islandSrc = readFileSync(new URL("../src/components/WorldCockpit.astro", import.meta.url), "utf8").match(/<script>([\s\S]*?)<\/script>/)[1];

async function bootIsland(earSetting) {
  const asked = [];
  let mounted = null, stop = null;
  const sse = { ok: true, status: 200, headers: { get: () => "text/event-stream" }, body: { getReader: () => ({ read: () => new Promise(() => {}) }) } };
  const fetchStub = async (url, init = {}) => {
    asked.push({ url, headers: init.headers ?? {} });
    if (url === "/api/me") return json(200, { handles: ["ann"] });
    if (url.startsWith("/api" + SAY_STREAM_PATH)) return sse;
    if (url === "/api/world/conversations/version") return json(200, { v: "v1" });
    if (url.startsWith("/api/world/conversations")) return json(200, { live: [] });
    return json(404, {});
  };
  const src = islandSrc.replace(/^\s*import .*$/gm, "")
    .replace(/import\.meta\.env\.PUBLIC_OFFICE_BASE/g, "undefined")
    .replace(/import\.meta\.env\.PUBLIC_COCKPIT_EAR/g, earSetting === undefined ? "undefined" : JSON.stringify(earSetting));
  const document = {
    readyState: "complete", hidden: false, visibilityState: "visible", body: {},
    documentElement: { hasAttribute: () => true },
    querySelector: (sel) => (sel === ".wv #wv-overlay" ? { childNodes: [1], ownerSVGElement: {} } : null),
    addEventListener() {}, removeEventListener() {},
  };
  const mountCockpit = (o) => {
    mounted = o;
    if (o.watchVoices) stop = o.watchVoices(async () => { await o.readVoices(); });
    return { update() {}, destroy() {} };
  };
  new Function("document", "window", "localStorage", "fetch", "console", "mountCockpit", "cockpitShows", "gridFrom", "APEX_PATH", "orientingHandle", "readDoor",
    "KEYS", "tokenIsFresh", "officeBase", "CHANNEL_HEADER", "CHANNEL_WEB", "cockpitEar", src)(
    document, { addEventListener() {} }, { getItem: (k) => (k === "pm_key" ? "k-1" : null) }, fetchStub, { warn() {} }, mountCockpit, () => true, () => null,
    "/world/apex", (me) => me?.handles?.[0] ?? null, async () => ({ standpoint: {} }), { token: "pm.token" }, () => false, () => "/api", "x-pm-channel", "web", cockpitEar);
  await flush();
  if (mounted?.readVoices) await mounted.readVoices();
  await flush();
  return { asked, mounted, stop };
}

for (const setting of [undefined, "", "0", "true"]) {
  test(`the ear is OFF with PUBLIC_COCKPIT_EAR ${setting === undefined ? "unset" : JSON.stringify(setting)}: no stream is opened, and the voices read is today's plain poll`, async () => {
    const { asked, mounted } = await bootIsland(setting);
    assert.ok(mounted, "the cockpit mounted");
    assert.equal(asked.filter((x) => x.url.includes(SAY_STREAM_PATH)).length, 0, "no stream is opened");
    assert.equal(asked.filter((x) => x.url.includes("/version")).length, 0, "and no version is asked");
    assert.equal(mounted.watchVoices, undefined, "the mount is handed no ear");
    assert.equal(asked.filter((x) => x.url === "/api/world/conversations").length, 1, "its voices read is the bare list, exactly as before");
  });
}

test("the ear is ON only with PUBLIC_COCKPIT_EAR=1: one stream, the key on it alone", async () => {
  const { asked, mounted, stop } = await bootIsland("1");
  try {
    assert.equal(typeof mounted.watchVoices, "function");
    const streams = asked.filter((x) => x.url.includes(SAY_STREAM_PATH));
    assert.equal(streams.length, 1);
    assert.match(streams[0].url, /\?handle=ann&since=\d+$/);
    assert.equal(streams[0].headers.authorization, "Bearer k-1");
    for (const x of asked.filter((x) => x.url.includes("/world/conversations"))) assert.equal(x.headers.authorization, undefined, x.url);
  } finally { stop?.(); }
});
