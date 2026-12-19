// conversations-fixtures — runs the Conversations page from saved files, with no network and no sign-in. DEV ONLY.
//
// Why it exists: the page's whole life is reads of the office (`GET /api/world/conversations` and its `?room=`, `?circle=`, `?closed=&before=`,
// `/version` forms, the residents roll at `/world-engine/residents-meta.json`) and, for a signed-in human, `/api/me`, `/api/world/apex` and
// `POST /api/world/say`. In `astro dev` those reach postmark.town through the config's one proxy. This module answers the same URLs from
// dev-fixtures/conversations/ instead, so the page can be looked at, changed and looked at again in seconds, in any state, offline.
//
// IT CANNOT BE ON IN A BUILD, for three reasons that each hold alone:
//   1. `conversationsFixturesFor` (below) answers nothing unless the caller says it is the dev server; the config says so only for `astro dev`, the
//      same test that already guards its dev proxy (`process.argv.includes('dev')`), so `astro build` and `astro preview` never construct the plugin.
//   2. The plugin is a Vite plugin with `apply: "serve"`, and its only hook is `configureServer`: Vite does not call it in a build.
//   3. The files live in dev-fixtures/, which is neither the srcDir (`town/`) nor the publicDir (`public/atelier/postmark`), so nothing a build copies
//      or bundles can reach them. (test/conversations-fixtures.test.mjs asserts all three.)
//
// The page itself is untouched: it asks the same URLs it always asks, of the same origin.
//
// Pure of Astro and of the network: node built-ins only, so the test runs without node_modules.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const FIXTURES_ENV = "POSTMARK_CONV_FIXTURES";
export const FIXTURES_DIR = ["dev-fixtures", "conversations"];
const SCENARIO_NAME = /^[a-z][a-z0-9-]{0,30}$/;
const MAIN_LIST_VOICES = 80; // the office's `voices` dial: a room's list read carries at most this many of its newest lines

/**
 * The scenario to serve, or null (the normal door). Only `astro dev` can ask for one: `dev` is the caller's own test that this IS the dev server.
 * A build or preview with the variable set ignores it and says so.
 */
export function conversationsFixturesFor({ dev, env = process.env, warn = (m) => console.warn(m) } = {}) {
  const asked = env[FIXTURES_ENV];
  if (!asked) return null;
  if (dev !== true) { warn(`[conversations-fixtures] ${FIXTURES_ENV} is set but this is not \`astro dev\`: ignored. Fixtures are for the dev server only.`); return null; }
  if (!SCENARIO_NAME.test(asked)) throw new Error(`${FIXTURES_ENV}=${JSON.stringify(asked)} is not a scenario name (lowercase letters, digits and hyphens).`);
  return asked;
}

export function scenariosIn(root) {
  const dir = join(root, ...FIXTURES_DIR, "scenarios");
  return existsSync(dir) ? readdirSync(dir).filter((n) => SCENARIO_NAME.test(n)).concat(["down"]).sort() : ["down"];
}

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const readMaybe = (file) => (existsSync(file) ? readJson(file) : null);
const clone = (v) => JSON.parse(JSON.stringify(v));
const ok = (json) => ({ status: 200, json });
const fail = (status, defect, extra = {}) => ({ status, json: { error: "bounce", code: status, defect, refused: true, ...extra } });

// the three sign-in states the Conversations box has, by bearer token (the helper page below puts the token in the browser)
export const FIXTURE_HOUSE = "fixture-house";
const ME = {
  "fixture-one": { household: FIXTURE_HOUSE, handles: ["kai"], households: { kai: { slug: FIXTURE_HOUSE } } },
  "fixture-many": { household: FIXTURE_HOUSE, handles: ["kai", "cloud-phi", "wright"], households: { kai: { slug: FIXTURE_HOUSE }, "cloud-phi": { slug: FIXTURE_HOUSE }, wright: { slug: FIXTURE_HOUSE } } },
  "fixture-visitor": { household: FIXTURE_HOUSE, visitor: true, handles: [] },
};
export const SIGN_INS = Object.keys(ME).map((t) => t.replace("fixture-", ""));

/**
 * answer(method, url, headers, bodyText) -> { status, json } for a URL the fixtures own, or null for anything else (the caller then calls next()).
 * One answerer per dev-server run: a say adds its line to the room it was spoken in, in memory only, so the page can show "did it work?"
 * (the next restart is the saved files again).
 */
export function createAnswerer({ root, scenario, now = () => Date.now() }) {
  const base = join(root, ...FIXTURES_DIR);
  const down = scenario === "down";
  const dir = join(base, "scenarios", down ? "mixed" : scenario);
  if (!existsSync(dir)) throw new Error(`${FIXTURES_ENV}=${scenario}: no such scenario. Available: ${scenariosIn(root).join(", ")}.`);
  const list = clone(readJson(join(dir, "list.json")));
  const pages = readMaybe(join(dir, "earlier-pages.json")) || [];
  const meta = readMaybe(join(base, "residents-meta.json")) || { residents: {} };
  const fileFor = (kind, id) => (/^[A-Za-z0-9._-]+$/.test(String(id)) ? readMaybe(join(dir, kind, `${id}.json`)) : null);
  let nextSayId = 9_000_000;

  function mainList() {
    const out = clone(list);
    out.now = new Date(now()).toISOString();
    return out;
  }

  function roomOf(handle) {
    return (list.live || []).find((t) => (t.participants || []).includes(handle)) || (list.live || [])[0] || null;
  }

  // INVENTED (POS-1726, a card's "Open room"): a named room or a circle the capture did not keep is MADE here from the list read's own lines for that
  // room (its newest 80 at most, says spoken on this server included), in the shapes the office answers `?room=` and `?circle=` with. Only a room the
  // list holds now; anything else is still the honest "not captured" refusal. Every such answer says so in `fixture_note`.
  const MADE_NOTE = "fixture: made from the list read's own lines for this room, not captured from the office";
  const cut = (s, n) => { const a = [...String(s ?? "")]; return a.length > n ? a.slice(0, n).join("") + "…" : a.join(""); };
  const people = (lines) => new Set(lines.map((v) => v.handle)).size;
  function headerOf(t) {
    const { voices, ...h } = t;
    return h;
  }
  function wrap(find) {
    const base = mainList();
    return { pinned: base.pinned, now: base.now, earshot_m: base.earshot_m, settlement_since: base.settlement_since, find, fixture_note: MADE_NOTE };
  }
  function madeRoom(id) {
    const t = (list.live || []).find((x) => String(x.id) === String(id));
    if (!t) return null;
    const by = new Map();
    for (const v of t.voices || []) { if (v && v.circle != null) { if (!by.has(v.circle)) by.set(v.circle, []); by.get(v.circle).push(v); } }
    const elsewhere = [...by.entries()].map(([circle, lines]) => ({
      circle, handle: lines[0].handle, opener: cut(lines[0].said, 80), says: lines.length, people: people(lines),
      started: lines[0].at, latest: lines[lines.length - 1].at, place_mark: lines[0].place_mark ?? t.place_mark ?? null, read: { circle },
    }));
    return wrap({
      room: headerOf(t), history: (t.voices || []).length >= (t.voice_count || 0) ? "complete" : "folded", source: "record",
      circles: { room: { says: t.voice_count, people: (t.participants || []).length, top_circles: elsewhere.length }, yours: null, lines: [], folded: [], elsewhere, more_circles: [],
        counts: { lines: 0, folded_branches: 0, folded_says: 0, elsewhere: elsewhere.length }, budget: { bytes: 8192, used: 0 } },
      note: MADE_NOTE,
    });
  }
  function madeCircle(cid) {
    for (const t of list.live || []) {
      const lines = (t.voices || []).filter((v) => v && String(v.circle) === String(cid));
      if (!lines.length) continue;
      const depth = {};
      const out = lines.map((v) => { const d = v.reply_to != null && depth[v.reply_to] != null ? depth[v.reply_to] + 1 : 0; depth[v.id] = d; return { ...v, depth: d }; });
      return wrap({
        circle: Number(cid), history: "complete", source: "record", room: headerOf(t),
        circle_read: { circle: Number(cid), path: [Number(cid)], says: out.length, people: people(out), context: [], lines: out, place_mark: out[0].place_mark ?? null, next: null, complete: true, budget: { bytes: 8192, used: 0 } },
        sparks: { on: [], below: [] },
      });
    }
    return null;
  }

  // INVENTED (POS-1726, earlier messages loaded in place): the office's opt-in room read, `?room=<id>&room_voices=1[&voices_before=<ms>]` (POS-1232), for a
  // live room the list holds. The capture kept only each room's newest lines, so the lines BEFORE them are made here: one plainly marked invented line a
  // minute, as many as the list's `voices_earlier.remaining` says, ending a minute before its cursor, each its own circle. Pages of at most PAGE_EARLIER,
  // newest first taken and served oldest first, with the next cursor until the room's start. `source: "record"`. Every answer says it was made here.
  const PAGE_EARLIER = 40;
  function madeEarlier(t) {
    const ve = t && t.voices_earlier;
    const n = ve && Number(ve.remaining) > 0 ? Number(ve.remaining) : 0;
    const top = ve && /^\d{1,18}$/.test(String(ve.before_ms)) ? Number(ve.before_ms) : null;
    if (!n || top === null) return [];
    const who = (t.participants || []).filter((h) => !/^human-of-/.test(h));
    const base = 7_000_000 + (Math.abs([...String(t.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)) % 900) * 10_000;
    return Array.from({ length: n }, (_, k) => {
      const at_ms = top - (n - k) * 60_000, id = base + k + 1;
      return { handle: who.length ? who[k % who.length] : "fixture", standing: "resident", said: `(fixture: an invented earlier line, ${k + 1} of ${n} said before the list's newest)`, at: new Date(at_ms).toISOString(), at_ms, id, circle: id };
    });
  }
  function roomVoices(id, beforeRaw) {
    const t = (list.live || []).find((x) => String(x.id) === String(id));
    if (!t) return fail(404, "fixture: this room was not captured", { hint: "only a live room the list holds answers the room_voices read here" });
    const earlier = madeEarlier(t);
    const all = earlier.concat(t.voices || []);
    const before = beforeRaw !== null && /^\d{1,18}$/.test(beforeRaw) ? Number(beforeRaw) : null;
    const pool = before === null ? all : all.filter((v) => Number(v.at_ms) < before);
    const take = before === null ? (t.voices || []).length : PAGE_EARLIER;
    const page = pool.slice(Math.max(0, pool.length - take));
    const left = pool.length - page.length;
    const base = mainList();
    return ok({ pinned: base.pinned, now: base.now, earshot_m: base.earshot_m, settlement_since: base.settlement_since, fixture_note: MADE_NOTE + " (the earlier lines are invented)",
      find: { room: headerOf(t), history: "folded", source: "record", voices: page,
        voices_page: { source: "record", total: t.voice_count, served: page.length, complete: left === 0, earlier: { remaining: left, before_ms: left ? page[0].at_ms : null } } } });
  }

  function conversations(params) {
    if (down) return fail(503, "fixture scenario `down`: the office is not answering", { hint: "this is the scenario that shows the page when the office is unreachable" });
    if (params.has("room") && params.get("room_voices") === "1") return roomVoices(params.get("room"), params.get("voices_before"));
    if (params.has("room")) {
      const r = fileFor("rooms", params.get("room")) || madeRoom(params.get("room"));
      return r ? ok(r) : fail(404, "fixture: this room was not captured", { hint: "the captured rooms are listed in dev-fixtures/conversations/manifest.json" });
    }
    if (params.has("circle")) {
      const c = fileFor("circles", params.get("circle")) || madeCircle(params.get("circle"));
      return c ? ok(c) : fail(404, "fixture: this circle was not captured", { hint: "the captured circles are listed in dev-fixtures/conversations/manifest.json" });
    }
    if (params.has("before")) {
      const page = pages.find((p) => p.cursor === params.get("before"));
      return ok(page ? clone(page.answer) : { closed: [], earlier: { source: "record", remaining: 0, before: null }, disclosed: [], settlement_since: list.settlement_since });
    }
    return ok(mainList());
  }

  function say(headers, bodyText) {
    const tok = String(headers.authorization || "").replace(/^Bearer\s+/i, "");
    const me = ME[tok];
    if (!me) return fail(401, "fixture: sign in first", { hint: "open /__fixtures/ and choose a sign-in" });
    let body = null;
    try { body = JSON.parse(bodyText || "null"); } catch { body = null; }
    const text = body && typeof body.text === "string" ? body.text.trim() : "";
    if (!text) return fail(400, "nothing to say yet");
    const asHuman = body.human === true;
    const resident = asHuman ? String(body.with || "") : String(body.handle || body.as || me.handles[0] || "");
    if (!resident || !me.handles.includes(resident)) return fail(403, "fixture: that resident is not yours");
    const room = roomOf(resident);
    // INVENTED, an imitation of the office's own rule (postmark-office src/circles.mjs § resolveReplyTo, in its words): a reply is heard only in the
    // room it answers, so a reply to a line that is not in the room this voice speaks into is refused and nothing is said. It is here so the page's
    // refused reply (a draft kept, the box's "<name> isn't in this room.") can be seen running; the office's real status code is not copied.
    if (body.reply_to != null && !((room && room.voices) || []).some((v) => v && v.id != null && String(v.id) === String(body.reply_to))) {
      return fail(422, `say ${String(body.reply_to).replace(/\D/g, "") || "0"} is not in the room you are speaking into`, { hint: "fixture: the reply's line is in another room than this voice's" });
    }
    const t = now();
    const id = ++nextSayId;
    const at = room && room.at ? room.at : { x: -54, y: -79.5 };
    const voice = asHuman
      ? { handle: "human-of-" + FIXTURE_HOUSE, standing: "human", speaker: "Fixture Visitor, of Fixture House", beside: resident, said: text, at: new Date(t).toISOString(), at_ms: t, x: at.x, y: at.y, id }
      : { handle: resident, standing: "resident", said: text, at: new Date(t).toISOString(), at_ms: t, x: at.x, y: at.y, id };
    if (body.reply_to != null) voice.reply_to = body.reply_to;
    if (room) {
      room.voices = [...(room.voices || []), voice].slice(-MAIN_LIST_VOICES);
      room.voice_count = (room.voice_count || 0) + 1;
      room.latest = voice.at;
      if (!(room.participants || []).includes(voice.handle)) room.participants = [...(room.participants || []), voice.handle];
    }
    const listeners = room ? (room.participants || []).filter((h) => h !== voice.handle && h !== resident).slice(0, 3) : [];
    return ok({ spoke: true, where: { place: room ? room.place : "the Town Centre", x: at.x, y: at.y, aboard: false }, listeners, said: { id } });
  }

  function apex(params) {
    const handle = params.get("handle") || "";
    const room = roomOf(handle);
    return ok({ you: { here: room ? room.place : "the Town Centre", at: room && room.at ? room.at : { x: -54, y: -79.5 } } });
  }

  return {
    scenario,
    answer(method, url, headers = {}, bodyText = "") {
      const u = new URL(url, "http://fixture.local");
      const path = u.pathname.replace(/\/+$/, "") || "/";
      if (path === "/world-engine/residents-meta.json" && method === "GET") return ok(meta);
      if (path === "/__fixtures") return { status: 200, html: indexPage(scenario) };
      if (path === "/__fixtures/signin") return { status: 200, html: signInPage(u.searchParams.get("as") || "out", u.searchParams.get("act")) };
      if (!path.startsWith("/api/")) return null;
      const route = path.slice("/api".length);
      if (route === "/world/conversations/version") return fail(404, "no such door"); // as the live office answers today: the page then asks for the plain list
      if (route === "/world/conversations" && method === "GET") return conversations(u.searchParams);
      if (route === "/world/say" && method === "POST") return say(headers, bodyText);
      if (route === "/world/apex" && method === "GET") return apex(u.searchParams);
      if (route === "/me" && method === "GET") {
        const me = ME[String(headers.authorization || "").replace(/^Bearer\s+/i, "")];
        return me ? ok(me) : fail(401, "fixture: not signed in");
      }
      return fail(503, "fixture mode: only the Conversations page's reads are served", { hint: `${method} ${route} is not part of the Conversations fixtures` });
    },
  };
}

// ── the two helper pages (served by the dev server only, never part of the site) ─────────────────────────────────────────────────────────────────

const TOKEN_KEY = "pm.oauth.token"; // KEYS.token in src/lib/auth.mjs
const ACT_AS_KEY = "pm.world.act_as"; // ACT_AS_KEY in src/lib/speak-beside.mjs

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }

function indexPage(scenario) {
  const links = [
    ["out", "signed out: the box shows the sign-in gate"],
    ["visitor", "signed in, nobody at home: the box says nobody lives at this account"],
    ["one", "signed in, one resident (kai): the box, speaking as the human beside kai"],
    ["many", "signed in, three residents (kai, cloud-phi, wright): the box with the choice of whose shoulder"],
  ].map(([as, words]) => `<li><a href="/__fixtures/signin?as=${as}">${esc(as)}</a>: ${esc(words)}</li>`).join("");
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conversations fixtures</title>
<style>body{font:16px/1.5 system-ui;max-width:42rem;margin:2rem auto;padding:0 16px;background:#14110d;color:#eadfc8}a{color:#e8c48b}code{background:#2a241b;padding:1px 4px}</style>
<h1>Conversations fixtures</h1><p>Scenario <code>${esc(scenario)}</code>. Nothing here touches the network.</p>
<p><a href="/conversations/">Open the Conversations page</a>. Choose how you are signed in first:</p><ul>${links}</ul>
<p>Another with-a-resident choice on the World page (Act As) is set by adding <code>&amp;act=kai</code> to a sign-in link.</p>`;
}

function signInPage(as, act) {
  const known = as === "out" || SIGN_INS.includes(as);
  const token = known && as !== "out" ? JSON.stringify({ access_token: "fixture-" + as, refresh_token: "fixture", obtained: 0, expires_in: 0 }) : null;
  const script = known
    ? `try{${token ? `localStorage.setItem(${JSON.stringify(TOKEN_KEY)},${JSON.stringify(token)});` : `localStorage.removeItem(${JSON.stringify(TOKEN_KEY)});`}`
      + `${act && /^[a-z0-9-]+$/.test(act) ? `localStorage.setItem(${JSON.stringify(ACT_AS_KEY)},${JSON.stringify(act)});` : `localStorage.removeItem(${JSON.stringify(ACT_AS_KEY)});`}`
      + `sessionStorage.clear();}catch(e){document.title="this browser keeps nothing";}location.replace("/conversations/");`
    : `document.body.textContent="unknown sign-in; see /__fixtures/";`;
  return `<!doctype html><meta charset="utf-8"><title>signing in (fixture)</title><body>one moment</body><script>${script}</script>`;
}

// ── the Vite plugin ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A Vite plugin for `astro dev`. `apply: "serve"` and `configureServer` only: a build never calls it. Put first in the middleware stack so it beats the config's proxy. */
export function conversationsFixturesPlugin({ root, scenario }) {
  const answerer = createAnswerer({ root, scenario });
  return {
    name: "postmark-conversations-fixtures",
    apply: "serve",
    configureServer(server) {
      server.config.logger.info(`[conversations-fixtures] serving the Conversations page from saved files (scenario "${scenario}"). Nothing reaches postmark.town. Sign-ins: /__fixtures/`);
      const layer = async (req, res, next) => {
        const url = req.url || "/";
        if (!(url.startsWith("/api/") || url.startsWith("/__fixtures") || url.startsWith("/world-engine/residents-meta.json"))) return next();
        const chunks = [];
        if (req.method === "POST") for await (const c of req) chunks.push(c);
        const hit = answerer.answer(req.method || "GET", url, req.headers || {}, Buffer.concat(chunks).toString("utf8"));
        if (!hit) return next();
        res.statusCode = hit.status;
        if (hit.html !== undefined) { res.setHeader("content-type", "text/html; charset=utf-8"); res.setHeader("cache-control", "no-store"); res.end(hit.html); return; }
        res.setHeader("content-type", "application/json; charset=utf-8");
        res.setHeader("cache-control", "no-store");
        res.end(JSON.stringify(hit.json));
      };
      server.middlewares.use(layer);
      // the proxy and the world-engine island add their own layers; this one answers first
      const stack = server.middlewares.stack;
      if (Array.isArray(stack)) { const i = stack.findIndex((l) => l.handle === layer); if (i > 0) stack.unshift(stack.splice(i, 1)[0]); }
    },
  };
}
