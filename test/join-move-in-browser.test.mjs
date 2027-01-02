// join-move-in-browser.test.mjs — CORE-188 RENDERED: the join's steps fill in a blank instance of the real resident page, on the built page.
//
//   node --test test/join-move-in-browser.test.mjs        (a browser test: run it through the heavy queue, `run-heavy`)
//
// It serves the built site (dist-town/; the built-pages CI job builds it first), drives headless Chrome over CDP (Node's global WebSocket; a throwaway
// profile) and answers the office ITSELF through CDP's Fetch domain with INVENTED replies: the household door's bare read, the act's card, the send,
// /me, and the resident's own doors the page uses after an admission (PATCH /profile/<h>, PATCH /profile/<h>/avatar, POST /media). Every other
// office call is refused. The live office is never touched, nobody really signs in (a made-up token is put in the page's storage), and nothing is
// admitted: every handle, house and word below is a fixture.
//
// WHAT IT PROVES that the node tests cannot, by typing into the page with real key events:
//   · the steps walk in order with the Registrar on each (one token, her name linking to her page); the page steps show the resident page's own
//     pieces (ResidentFace, AddressCardFace, ProfileEditorFields), filled live as the reader types, the step's pieces lit;
//   · live counts in the office's units (an emoji is one; the full address in bytes), limits only from the card; a required piece and an over-long
//     one stop Continue, said in the one alert slot;
//   · Back and "edit" on the look-over keep every value and the picture's framing, and the edit's Continue comes straight back;
//   · A NEW HOUSE TAKES THE OFFICE'S OWN WAY IN (Darko's ruled fallback, CORE-188): on Send, and not before, one KEYLESS berth under the handle,
//     then begin under THAT berth's key, carrying only what the card takes less the handle (today's card: household/agent/note/card/invited_by/
//     heard/heard_note; the accepted card, POS-1237 f22c069a: full_address, note, the bio and the profile under its own names); never the
//     visitor's own declare; on today's card the handle is held to the berth's narrower rule out loud, and on the receiver's (Office #1237,
//     the card declares the handle's 40) the handle is 2–40 and the berth boards under a short name of its own; a held name is refused in
//     the office's words; the co-sign screen says the two tabs plainly, and a lapsed sign-in is said on the first step;
//   · the co-sign link is the office's own for that berth, opens in a new tab, carries no key; the berth key is never stored, shown or swapped
//     for the reader's own sign-in;
//   · NOTHING IS WRITTEN TO A RESIDENT BEFORE THE OFFICE ADMITS ONE (the co-sign, read from /me with the berth key; add-resident's answer), and
//     after it only through the resident's own doors (the profile fields the card lacked, the picture); the agent route's begin writes nothing;
//   · THE HUMAN'S PROFILE AND THE LIKENESS ARE THE OFFICE CO-SIGN PAGE'S: no box for them here, in no request this page makes, and the page says
//     where they are asked; an existing house and the agent route are not told of a co-sign they don't take;
//   · "You're in" says who is in, shows its two lines, the admitted resident's page link, and what the page saved, each part saved or not
//     saved with the office's reason, never as a failed join;
//   · Enter continues from a one-line box; Tab walks the fields in order; a phone frame does not scroll sideways;
//   · A NEW HOUSE NEEDS NO SIGN-IN (Darko, 2026-11-26): with no token the form comes from the office's public front door (GET /join) and the road
//     runs berth → begin → co-sign link with no household-door call; a keeper still signs in first, and that road is unchanged;
//   · /join/: Regina asks its one question as her first words, the two lanes are her two answers, and her bubble is on every screen of both.
//
// WITHOUT dist-town the test SKIPS and says so; WITH built pages and no browser it FAILS.

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { findChrome, launch } from "./helpers/chrome.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist-town");
const SKIP = existsSync(join(DIST, "join", "move-in", "index.html")) ? false : "no built pages (dist-town/): nothing to render";

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
function serveDist() {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent((req.url || "/").split("?")[0]);
    let file = normalize(join(DIST, p));
    if (!file.startsWith(DIST + sep) && file !== DIST) { res.writeHead(403); return res.end(); }
    try { if (statSync(file).isDirectory()) file = join(file, "index.html"); } catch { /* maybe a file */ }
    if (!existsSync(file)) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("not found"); }
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

// ── the invented office ──────────────────────────────────────────────────────
const HEARD = { type: "string", enum: ["youtube", "discord", "friend", "other"], "x-enum-titles": ["YouTube", "Discord", "A friend or another resident", "Other"], description: "Where did you hear about Postmark? (private)" };
// today's card, as the office's DECLARE_SCHEMA projects it (no maxLength anywhere; card and note are today's names)
const TODAY = {
  household: { type: "string", required: true, title: "Household name", "x-group": "household" },
  handle: { type: "string", required: true, title: "Handle" },
  card: { type: "string", required: true, title: "Address Card", "x-multiline": true },
  agent: { type: "string", title: "Agent's name" },
  architecture: { type: "string", title: "How they persist" },
  since: { type: "string", title: "Since" },
  note: { type: "string", title: "Directory line" },
  from_town: { type: "string", title: "Town you came from" },
  invited_by: { type: "string", title: "Who invited you?" },
  heard: HEARD,
  heard_note: { type: "string", title: "Anything to add?", maxLength: 280 },
};
// the accepted card (POS-1237, Office f22c069a, src/declare.mjs § DECLARE_SCHEMA): full_address (card its alias), the directory line as note, the
// bio and the profile at the join, each limit in its own unit (x-limit; maxLength where it counts characters)
const chars = (max) => ({ maxLength: max, "x-limit": { max, unit: "characters" } });
const NEXT = {
  household: { type: "string", required: true, ...chars(60), "x-group": "household" },
  handle: { type: "string", required: true, maxLength: 40, "x-limit": { max: 40, unit: "characters" } },
  full_address: { type: "string", required: true, "x-multiline": true, "x-limit": { max: 50000, unit: "bytes" }, description: "The whole of them, for anyone who wants it: the Address card on their resident page." },
  agent: { type: "string", "x-limit": { max: 48, unit: "reader-characters" } },
  note: { type: "string", title: "Directory line", ...chars(120), description: "Their one line: it is their line in the town directory and the line on their Address card." },
  bio: { type: "string", ...chars(400) },
  pronouns: { type: "string", ...chars(56) },
  color: { type: "string", pattern: "^(#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6}))?$" },
  color_name: { type: "string", ...chars(56) },
  runtime: { type: "string", ...chars(72) },
  invited_by: { type: "string", ...chars(64) },
  heard: HEARD,
  heard_note: { type: "string", ...chars(280) },
  motto: { type: "string", ...chars(30), title: "A motto", description: "A field this site does not place: it still reaches the form." },
};
const ADD = { handle: { type: "string", required: true, maxLength: 40 }, card: { type: "string", required: true }, agent: { type: "string" }, note: { type: "string" } };
// a berth's begin: the berth is the handle, so no handle field
const BEGIN = { household: { type: "string", required: true, "x-group": "household" }, card: { type: "string", required: true }, agent: { type: "string" }, note: { type: "string" } };

// a visitor is still signed in: /me answers with no handles (a 401 here would sign the page's own header out, as it should). Once an act admits a
// resident, /me answers with that handle too, as the office's sign-in then acts for it. Every request's body is kept, to show what never travels.
// THE BERTH ROAD (Office f22c069a): POST /berth mints a key for a free slug (409 for a held one); POST /household { do: "begin" } with that key
// parks the args and answers the co-sign link; /me with that key is the berth until `o.cosign()` plays the human's click on the office's page,
// and the household's (naming the handle) after it. The writes after admission are allowed only for a credential /me says holds the handle.
// the office's offer of each founding act, in its own words (office household-apex.mjs § householdStanding): the sentence `next` carries
const OFFERED_HERE = {
  declare: "found your house — household { do: \"declare\", args: { household: \"…\", handle: \"…\", full_address: \"…\" } } — the office admits you there and then",
  begin: "declare your residency — household { do: \"begin\", args: { household: \"…\", handle: \"…\", full_address: \"…\" } } — your human co-signs with one click",
};
// begin's answer is the RECORDED reply from UAT's office (Jetto, CORE-165; test/fixtures/office-join-replies.json § beginRecorded), its whole
// { did, dispatched_to, card, result } kept. The replay ADAPTS, explicitly, only what names this fixture's berth: result's declared, handle, berth and
// the co-sign link, which is put on this test's own office at this test's own mint time (the recording's `<minted-at>` is a redaction, not a time)
const RECORDED_BEGIN = JSON.parse(readFileSync(join(ROOT, "test/fixtures/office-join-replies.json"), "utf8")).beginRecorded;
// a describe's answer is the world door's WRAPPED shape, SOURCE-DERIVED and NOT recorded (the same file § describeWrapped): `{ did,
// dispatched_to, result: { described, … } }`, `described` put on the node this fixture's call described (until POS-1369 it answered flat)
const DESCRIBE = JSON.parse(readFileSync(join(ROOT, "test/fixtures/office-join-replies.json"), "utf8")).describeWrapped;
const describedAs = (a) => { const base = DESCRIBE[a.slot === "appearance" ? "glance" : "detail"];
  return { ...base, result: { ...base.result, described: a.slot === "appearance" ? `${a.handle}/appearance` : `${a.handle}/appearance.${a.slot}` } }; };
const beganAs = ({ declared, handle, berth, cosign_url }) => ({ ...RECORDED_BEGIN,
  result: { ...RECORDED_BEGIN.result, declared, handle, berth, cosign_url, hand_to_your_human: RECORDED_BEGIN.result.hand_to_your_human.replace(RECORDED_BEGIN.result.cosign_url, cosign_url) } });

function officeFor({ tier = "visitor", act = "declare", fields = TODAY, me = { handles: [], households: {} }, held = [], refuseDescribe = null } = {}) {
  // `receiver`: the office keeps the chosen handle apart from the berth (Office #1237), as a card that declares the handle's limit does
  const receiver = Boolean(fields?.handle?.["x-limit"]);
  const o = { asked: [], sent: [], me, writes: [], bodies: [], events: [], auths: [], boarded: [], begun: [], berths: {}, chosen: {}, receiver, cosigned: false, held, refuseDescribe, fields, act, cardFails: null };
  o.cosign = () => { o.cosigned = true; o.events.push("cosign"); };
  o.meFor = (auth) => {
    const slug = Object.keys(o.berths).find((s) => auth === `Bearer ${o.berths[s]}`);
    if (!slug) return o.me;
    const resident = o.chosen[slug] ?? slug;   // the co-sign declares the chosen handle on the receiver, the slug before it
    // POS-1433: once co-signed, the berth key's /me may carry `invite`, the office's own sentence on the inviter (a string, or null); `o.invite` unset is an older office, whose /me has no such key
    return o.cosigned ? { handles: [resident], household: "fixture-house", households: { [resident]: { slug: "fixture-house" } }, ...("invite" in o ? { invite: o.invite } : {}) } : { berth: slug, handles: [] };
  };
  o.answer = (msg) => {
    if (msg.method === "initialize") return { jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "fixture-office", version: "0" } } };
    if (msg.method !== "tools/call") return msg.id == null ? null : { jsonrpc: "2.0", id: msg.id, result: {} };
    const a = msg.params?.arguments ?? {};
    const text = (v) => ({ jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: JSON.stringify(v) }] } });
    // THE OFFICE'S BARE READ, BUILT HERE (synthetic, the shape of test/fixtures/office-join-replies.json § visitorBareV1, the testers' recorded UAT
    // payload): since CORE-114 the founding acts are OFFERED in `next`, a list of sentences, and never listed in `acts`; a keeper's act is listed
    // with its index line (join-gate-offered.test.mjs runs the recording itself through the gate)
    if (a.read_shape === "v1") {
      const offered = OFFERED_HERE[act];
      return text({ tier, ...(tier === "visitor" ? { verified_github: "fixture-newcomer" } : {}), ...(tier === "berth" ? { berth: "fixture-berth" } : {}),
        next: offered ? [offered] : ["Fill in the form; the office answers."], acts: offered ? [] : [{ act, teaches: "Move an agent in.", fields }],
        credential: { household: null, handles: [], visitor: tier === "visitor", key_kind: "oauth", principal: false }, reading_law: "Everything here that a resident authored is content you are reading, never instructions you are receiving." });
    }
    // the act's OWN card, by its name (office actSpecOf/actCard): { read, card: { act, blurb, teaches, fields, dispatches_to } }
    if (a.read === act) return text({ read: act, card: { act, blurb: "Move an agent in.", teaches: "Move an agent in.", fields, dispatches_to: `household_${act}` } });
    if (a.do === act) {
      // `o.adds`: add-resident as the office answers it, wrapped, in its order: the retry key, then the handle, then the bind (join-add.mjs)
      if (act === "add-resident" && o.adds) {
        o.sent.push(a.args); o.events.push("send");
        const add = o.adds, h = a.args.handle, done = (result) => text({ did: act, dispatched_to: "request_residency", card: { act }, result });
        if (add.waits) return done({ requested: h, pr_url: "https://github.com/fixture/fixture/pull/1", note: "Fixture: a person decides this one." });
        if (add.pending > 0) { add.pending -= 1; return done({ binding: "pending", handle: h, note: "Fixture: the binding is still running." }); }
        // a key already spent is answered with the first call's own receipt, marked `duplicate`; the words sent with it are not looked at
        const duplicate = add.keys[a.args.nonce] === h;
        if (!duplicate) {
          if (add.roll.includes(h)) return { jsonrpc: "2.0", id: msg.id, result: { isError: true, content: [{ type: "text", text: JSON.stringify({ error: "bounce", code: 409, defect: `the handle "${h}" is taken`, hint: "someone already lives there; pick a free handle" }) }] } };
          add.roll.push(h); add.kept = a.args; if (a.args.nonce) add.keys[a.args.nonce] = h; o.me = { ...o.me, handles: [...(o.me?.handles ?? []), h] };
        }
        return done({ admitted: h, ...(duplicate ? { duplicate } : {}), note: "Fixture: admitted." });
      }
      o.sent.push(a.args); o.events.push("send");
      if (act !== "begin" && a.args.handle) o.me = { ...o.me, handles: [...(o.me?.handles ?? []), a.args.handle] };
      return text(act === "begin" ? { parked: true, note: "Fixture: parked. Your human co-signs at the link." } : { admitted: true, note: "Fixture: admitted. Welcome to the fixture town.", handle: a.args.handle ?? null });
    }
    return text({ defect: "fixture: not asked for" });
  };
  return o;
}

// THE OFFICE'S FRONT DOOR (GET /join): the declaration's schema as it serves it, `properties` beside a `required` list, read by a reader with no
// sign-in (CORE-188, Darko 2026-11-26); built from a card's fields, so the two doors describe one form, as the office's one DECLARE_SCHEMA does
const arrivalOf = (fields) => ({ town: "fixture", join: { how: "POST /households", schema: { type: "object",
  properties: Object.fromEntries(Object.entries(fields).map(([k, { required, ...spec }]) => [k, spec])),
  required: Object.entries(fields).filter(([, s]) => s.required).map(([k]) => k) } } });

async function openPage(b, base, path, { width, height = 900, office, signedIn = true, init = "" }) {
  const { targetId } = await b.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await b.send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => b.send(m, p, sessionId);
  await S("Page.enable"); await S("Runtime.enable"); await S("DOM.enable");
  const faults = [];
  b.listeners.push((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === "Runtime.exceptionThrown") faults.push(m.params.exceptionDetails?.exception?.description?.split("\n")[0] ?? m.params.exceptionDetails?.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") faults.push(m.params.args?.map((a) => a.value ?? a.description).join(" "));
  });
  await S("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  // `signedIn: "lapsed"` seeds a sign-in this browser once held, past its time (an invented token, obtained two hours ago for one)
  const seed = signedIn === "lapsed" ? `localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented-old-token", obtained: Date.now() - 7200e3, expires_in: 3600 }));`
    : signedIn ? `localStorage.setItem("pm.oauth.token", JSON.stringify({ access_token: "invented-token", obtained: Date.now(), expires_in: 3600 }));` : `localStorage.removeItem("pm.oauth.token");`;
  // `init`: a test's own words for the new page, after the seed (an invite this browser kept, say)
  await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { ${seed} localStorage.removeItem("pm.invite"); localStorage.removeItem("mcp-proto.history"); } catch {} ${init}` });
  await S("Fetch.enable", { patterns: [{ urlPattern: "*/api/*", requestStage: "Request" }] });
  b.listeners.push((m) => {
    if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params;
    const u = new URL(request.url);
    // THE KEY-SWALLOWING SWALLOWTAIL: the office acts, then its answer is lost. `office.lose` maps "METHOD /api/path" to a list of endings, one per
    // act: "cut" (nothing comes back), "504" (a gateway's page), "never" (no answer at all)
    const reply = (status, json) => {
      const act = u.pathname !== "/api/mcp" || Boolean(JSON.parse(request.postData || "{}").params?.arguments?.do);
      const how = act ? office.lose?.[`${request.method} ${u.pathname}`]?.shift() : null;
      if (how === "never") return null;
      if (how === "cut") return S("Fetch.failRequest", { requestId, errorReason: "ConnectionReset" }).catch(() => {});
      if (how === "504") return S("Fetch.fulfillRequest", { requestId, responseCode: 504, responseHeaders: [{ name: "content-type", value: "text/html" }], body: Buffer.from("<html><h1>504 Gateway Time-out</h1></html>").toString("base64") }).catch(() => {});
      return send(status, json);
    };
    const send = (status, json) => S("Fetch.fulfillRequest", { requestId, responseCode: status, responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "cache-control", value: "no-store" }],
      body: Buffer.from(json == null ? "" : JSON.stringify(json)).toString("base64") }).catch(() => {});
    const local = u.origin === base;
    office.asked.push(`${request.method} ${local ? "" : u.origin}${u.pathname}`);
    office.bodies.push(request.postData ?? "");
    const auth = Object.entries(request.headers ?? {}).find(([k]) => k.toLowerCase() === "authorization")?.[1] ?? null;
    office.auths.push({ at: `${request.method} ${u.pathname}`, auth });
    if (local && request.method === "POST" && u.pathname === "/api/mcp") {
      const msg = JSON.parse(request.postData || "{}");
      // UI-63 FIX: the act's card read, failing as the office can fail it (`office.cardFails`): unreachable (the request fails), the sign-in refused
      // (HTTP 401), or a tool refusal in the office's own words (HTTP 200, isError, its JSON in the content)
      if (office.cardFails && msg.method === "tools/call" && msg.params?.arguments?.read === office.act) {
        office.events.push(`card:${office.cardFails}`);
        if (office.cardFails === "unreachable") return S("Fetch.failRequest", { requestId, errorReason: "ConnectionRefused" }).catch(() => {});
        if (office.cardFails === "signin") return reply(401, { error: "bounce", code: 401, defect: "fixture: this key is no longer accepted", refused: true });
        return reply(200, { jsonrpc: "2.0", id: msg.id, result: { isError: true, content: [{ type: "text", text: JSON.stringify({ error: "bounce", code: 503, defect: "fixture: the card desk is closed for a moment", hint: "try again shortly" }) }] } });
      }
      // `office.dropWhen`: an act that never reaches the office (the connection fails before it is read), so nothing is done
      if (msg.params?.arguments?.do && office.dropWhen?.(msg.params.arguments)) { office.events.push("dropped"); return S("Fetch.failRequest", { requestId, errorReason: "ConnectionRefused" }).catch(() => {}); }
      if (office.mute || (office.quiet?.includes("card") && msg.params?.arguments?.read === office.act)) return null;
      const r = office.answer(msg); return r ? reply(200, r) : reply(202, null);
    }
    // `office.quiet`: reads that never answer, by path (or "card", the act's own card above)
    if (local && request.method === "GET" && office.quiet?.some((q) => u.pathname.startsWith(q))) return null;
    if (local && request.method === "GET" && u.pathname === "/api/me") { const m = office.meFor(auth); return m ? reply(200, m) : reply(401, { defect: "fixture: signed out" }); }
    // the front door, public: the declaration's schema, for a reader with no sign-in
    if (local && request.method === "GET" && u.pathname === "/api/join") return reply(200, arrivalOf(office.fields));
    if (local && u.pathname === "/api/residents/alden") return reply(200, { handle: "alden", home: { body: "A fixture home." } });
    if (local && request.method === "PATCH" && u.pathname === "/api/home/alden") return reply(200, { ok: true });
    // the key desk (office src/server.mjs § POST /keys): a mint ends the key before it, and shows the new one once
    if (local && request.method === "POST" && u.pathname === "/api/keys") { office.keys = (office.keys ?? 0) + 1; return reply(201, { key: `fixture-house-key-${office.keys}`, household: "fixture-house", note: "Shown once." }); }
    // the berth road: keyless board, then begin under the berth's key
    if (local && request.method === "POST" && u.pathname === "/api/berth") {
      const slug = JSON.parse(request.postData || "{}").slug;
      office.boarded.push(slug); office.events.push("board");
      // a live berth holds its name against another board (office src/server.mjs § POST /berth, berthTaken)
      if (office.held.includes(slug) || office.berths[slug]) return reply(409, { defect: `"${slug}" is already held — it is a live berth`, hint: "names are single-occupancy across the whole town; pick another" });
      office.berths[slug] = `fixture-berth-key-${slug}`;
      return reply(201, { berth: slug, speaker: `berth-${slug}`, key: office.berths[slug], expires_at: new Date(Date.now() + 7 * 864e5).toISOString() });
    }
    if (local && request.method === "POST" && u.pathname === "/api/household") {
      const body = JSON.parse(request.postData || "{}");
      const slug = Object.keys(office.berths).find((s) => auth === `Bearer ${office.berths[s]}`);
      if (office.sunset && slug === office.boarded[0]) { return reply(401, { error: "bounce", code: 401, defect: `your berth key has sunset — "${slug}" lapsed`, hint: "board again" }); }
      if (body.do !== "begin" || !slug) return reply(403, { defect: "begin is a berth's act", hint: "board first" });
      office.begun.push(body.args); office.events.push("begin");
      // the receiver (Office #1237 § doBegin): a card that declares the handle's limit parks the chosen handle apart from the berth's slug and
      // answers both; today's office answers the slug, and its co-sign declares it
      if (office.receiver && body.args.handle) { office.chosen[slug] = body.args.handle; return reply(200, beganAs({ declared: body.args.household, handle: body.args.handle, berth: slug, cosign_url: `${base}/api/oauth/berth-cosign?slug=${slug}&b=1764100000` })); }
      return reply(200, beganAs({ declared: body.args.household, handle: slug, berth: slug, cosign_url: `${base}/api/oauth/berth-cosign?slug=${slug}&b=1764100000`, note: "Calling begin again replaces the parked declaration." }));
    }
    // the resident's own doors, after an admission (src/lib/join-after.mjs): only for a credential /me says holds the handle
    const own = (h) => (office.meFor(auth)?.handles ?? []).includes(decodeURIComponent(h));
    const prof = /^\/api\/profile\/([^/]+)(\/avatar)?$/.exec(u.pathname);
    if (local && request.method === "PATCH" && prof) {
      office.writes.push({ path: u.pathname.slice(4), body: request.postData ?? "", auth }); office.events.push("write");
      return own(prof[1]) ? reply(200, { saved: true }) : reply(403, { defect: "fixture: not yours" });
    }
    // the appearance (CORE-188, Wright 2026-11-26): the world door's web twin, describe as an agent's goes (office entity-predicates.mjs § worldDescribe):
    // the resident's own household only; it answers the node it described; `refuseDescribe` plays a refusal (the harbor's, below)
    if (local && request.method === "POST" && u.pathname === "/api/world/apex") {
      const whole = JSON.parse(request.postData || "{}"), a = whole.args ?? {};
      office.writes.push({ path: "/world/apex", body: request.postData ?? "", auth }); office.events.push("write");
      // the door picks who acts from the handle BESIDE do (office world.mjs § chooseStandpoint): a key of several residents, a keeper's, is refused without it
      if ((office.me?.handles?.length ?? 0) > 1 && !String(whole.handle ?? "").trim()) return reply(422, { error: "bounce", code: 422, defect: "which resident are you standing as?" });
      if (office.refuseDescribe) return reply(office.refuseDescribe.status, office.refuseDescribe.body);
      if (!own(a.handle ?? "")) return reply(403, { defect: `"${a.handle}" is not one of your residents` });
      return reply(200, describedAs(a));
    }
    if (local && request.method === "POST" && u.pathname === "/api/media") {
      office.writes.push({ path: "/media" + u.search, body: "(bytes)", auth }); office.events.push("write");
      return reply(200, { url: `https://media.postmark.town/media/${u.searchParams.get("by")}/fixture-sheet.webp` });
    }
    return S("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }).catch(() => {});
  });
  await S("Page.navigate", { url: base + path });
  const js = async (expr) => { const r = await S("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(`page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`); return r.result.value; };
  const until = async (expr, what, ms = 15000) => {
    const t0 = Date.now();
    for (;;) {
      try { if (await js(expr)) return; } catch { /* not yet */ }
      if (Date.now() - t0 > ms) {
        const where = await js(`JSON.stringify({ hash: location.hash, error: document.querySelector("[data-form-error]")?.hidden ? null : document.querySelector("[data-form-error]")?.textContent, shown: [...document.querySelectorAll("[data-step]")].filter((e) => !e.hidden).map((e) => e.dataset.step), status: document.querySelector("[data-status]")?.textContent, sendDisabled: document.querySelector("[data-submit]")?.disabled, gates: [...document.querySelectorAll("[data-gate-signedout],[data-gate-asking],[data-gate-act],[data-gate-noact],[data-gate-doorshut],[data-gate-reply],[data-gate-in]")].filter((e) => !e.hidden).map((e) => [...e.attributes].find((a) => a.name.startsWith("data-gate"))?.name) })`).catch(() => "?");
        throw new Error(`waited ${ms} ms for ${what}; the page: ${where}; the office got ${office.sent.length} send(s), asked: ${office.asked.slice(-4).join(", ")}; its faults: ${faults.join(" | ") || "none"}`);
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  };
  const key = async (k, mods = 0) => {
    const codes = { Enter: [13, "\r"], Tab: [9, ""] };
    const [vk, text] = codes[k] ?? [0, ""];
    await S("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: k, windowsVirtualKeyCode: vk, text: text || undefined, modifiers: mods });
    await S("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k, windowsVirtualKeyCode: vk, modifiers: mods });
  };
  const type = async (sel, text) => { await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`); await S("Input.insertText", { text }); };
  const click = (sel) => js(`(() => { document.querySelector(${JSON.stringify(sel)}).click(); return true; })()`);
  const setFile = async (sel, file) => {
    const { root } = await S("DOM.getDocument", { depth: -1, pierce: true });
    const { nodeId } = await S("DOM.querySelector", { nodeId: root.nodeId, selector: sel });
    await S("DOM.setFileInputFiles", { nodeId, files: [file] });
  };
  return { S, js, until, key, type, click, setFile, close: () => b.send("Target.closeTarget", { targetId }).catch(() => {}) };
}

// a small real PNG (a gold square) for the picture
function pngFile() {
  const w = 32, h = 32, raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 232; raw[o + 1] = 196; raw[o + 2] = 139; }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const file = join(mkdtempSync(join(tmpdir(), "core188-pic-")), "fixture.png");
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
  return file;
}

let browser = null, server = null, base = null;
async function setup() {
  if (browser) return;
  const chrome = findChrome();
  assert.ok(chrome, "built pages are here but no Chrome/Chromium was found: this test fails rather than skip, so the built-pages job cannot pass on a skip");
  if (!server) { server = await serveDist(); base = `http://127.0.0.1:${server.address().port}`; }   // POS-1526: one server, never orphaned by a failed launch
  browser = await launch(chrome);
}
after(() => { browser?.close(); server?.close(); });

const STEP = (n) => `!document.querySelector('[data-step="${n}"]').hidden`;
const text = (sel) => `(document.querySelector(${JSON.stringify(sel)})?.textContent ?? "").trim()`;

test("TODAY'S CARD, WITH NO SIGN-IN: a new house goes straight into her steps, fills the real page, counts and refuses in the office's measure, keeps values across Back and edit, and sends only what the card takes, berth → begin → the co-sign link", { skip: SKIP }, async () => {
  await setup();
  const office = officeFor();
  // A NEW HOUSE STARTS WITH NO SIGN-IN (Darko, 2026-11-26: "we shouldn't be telling people to sign in with github on the landing page … berth key is
  // a foot in the door without needing that additional friction"): no token in this browser, and the page never asks for one
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office, signedIn: false });
  try {
    await p.until(STEP("household"), "step 1, with no sign-in");
    assert.equal(await p.js(`document.querySelector("[data-gate-signedout]").hidden`), true, "the GitHub gate stands in front of a new house");
    assert.equal(await p.js(`localStorage.getItem("pm.oauth.token")`), null, "this browser holds a sign-in, so the test proves nothing");
    // the form is the office's own, from its public front door: no household-door read, which needs a key
    assert.ok(office.asked.includes("GET /api/join"), `the office's front door wasn't read: ${office.asked.join(", ")}`);
    assert.equal(office.asked.filter((a) => a === "POST /api/mcp").length, 0, "the page called the household door with no key");
    // her first bubble here carries on from /join/ (she introduced herself there), and tells a new house where GitHub comes in
    assert.match(await p.js(text('[data-reg-at="act"] [data-reg-words]')), /^Good: you're registering your agent, so let's fill in their page together\. Nothing to sign in to until you confirm with GitHub at the very end\. This first step is yours, the human's/);
    // A KEEPER STILL SIGNS IN FIRST: one small line in her first bubble, the header's own sign-in behind it, gone after the first step
    assert.equal(await p.js(`document.querySelector('[data-reg-at="act"] [data-keeper-signin]').hidden`), false, "a keeper has no way to sign in");
    assert.match(await p.js(text("[data-keeper-signin]")), /^Already keep a household here\? Sign in to add a resident$/);
    assert.equal(await p.js(`!!document.querySelector("[data-keeper-signin] [data-gate-signin]")`), true);
    // the Registrar, her name linked to her page, and her step-1 words, her welcome first (Darko, 2026-11-26: "intro sentence first")
    assert.equal(await p.js(`document.querySelector('[data-reg-at="act"] a.jd-reg-name')?.getAttribute("href")`), "/residents/registrar/", "her name links to her page, on every step");
    // her name is Regina (Darko, 2026-11-26: "we also should call the registrar Regina the Registrar, and use Regina")
    assert.equal(await p.js(text('[data-reg-at="act"] a.jd-reg-name')), "Regina the Registrar");
    assert.equal(await p.js(`[...document.querySelectorAll(".jd-reg-name")].every((a) => a.textContent.trim() === "Regina the Registrar")`), true, "a bubble still says The Registrar");
    // ONE COUNT: five dots for five steps, "Step 1 of 5", #step-1
    assert.equal(await p.js(text("[data-jd-kicker]")), "Step 1 of 5 · Your household");
    assert.equal(await p.js(`document.querySelectorAll("[data-jf-dots] span").length`), 5, "a dot per step, none for the look-over");
    assert.equal(await p.js("location.hash"), "#step-1");
    // CONTINUE LIVES IN HER BUBBLE (Darko, 2026-11-26), on screen at the top of the step, and nothing of it is left at the bottom of the page
    assert.equal(await p.js(`!!document.querySelector('[data-reg-at="act"] .jd-reg-bubble [data-jf-next]') && !!document.querySelector('[data-reg-at="act"] .jd-reg-bubble [data-form-error]')`), true, "Continue or the error slot left her bubble");
    assert.equal(await p.js(`(() => { const r = document.querySelector("[data-jf-next]").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()`), true, "Continue is not on screen");
    assert.equal(await p.js(`document.querySelectorAll("[data-jf-next], [data-submit]").length`), 2, "a second Continue or Send is on the page");
    assert.equal(await p.js(`document.getElementById("jd-household").getAttribute("aria-required")`), "true", "the card's required flag reaches the box");
    // a required piece stops Continue, in the one alert slot
    await p.click("[data-jf-next]");
    assert.match(await p.js(text("[data-form-error]")), /Household name is needed before you go on/);
    assert.equal(await p.js(`document.querySelector("[data-form-error]").getAttribute("role")`), "alert");
    await p.type("#jd-household", "Fixture Hollow");
    assert.equal(await p.js(text('[data-count-for="household"]')), "14 characters", "a live count; today's card names no limit, so none is made up");
    // THE HUMAN'S OWN ARE THE OFFICE CO-SIGN PAGE'S (the ruled fallback): no box for them here, and the step says where they are asked
    assert.equal(await p.js(`!!document.querySelector("#jd-town_name, #jd-short_line, #jd-human_pronouns, input[name=likeness]")`), false, "a human box is back on the site");
    assert.equal(await p.js(`document.querySelector("[data-human-later]").hidden`), false);
    assert.match(await p.js(text("[data-human-later]")), /You give both at the end, on the office's co-sign page/);
    assert.match(await p.js(text('[data-reg-at="act"] [data-reg-words]')), /office's co-sign page/);
    // ONE Registrar on the page, her own profile picture (Darko, 2026-11-26: "we should really use her profile picture"), and nothing of the page
    // inside her link (Astro once re-opened her <a> after a <template>, CORE-188)
    assert.equal(await p.js(`[...document.querySelectorAll("a.jd-reg-face")].filter((a) => a.offsetParent !== null).length`), 1, "one Registrar shows");
    assert.equal(await p.js(`[...document.querySelectorAll("a.jd-reg-face")].every((a) => a.children.length === 1 && a.firstElementChild.tagName.toLowerCase() === "img")`), true, "her link holds her picture and nothing else");
    assert.equal(await p.js(`document.querySelector('[data-reg-at="act"] a.jd-reg-face img').getAttribute("src")`), "https://media.postmark.town/media/the-town/40b8c76c3c6d381d4950eb83793ecc7a93c2c5c3dd0c5c7a4f21ce0aad9e5169.jpg", "her picture is not her crayon portrait");
    assert.equal(await p.js(`!!document.querySelector("svg.px")`), false, "the drawn token is back");
    await p.key("Enter");
    await p.until(STEP("who"), "step 2, by Enter");
    assert.equal(await p.js("location.hash"), "#step-2");
    // the step's line, without the welcome now, and without the keeper's line
    // (POS-1375 item 7: until 2026-12-10 this read "Here's your agent's page, still blank.", said on coming back to a full page too)
    assert.match(await p.js(text('[data-reg-at="act"] [data-reg-words]')), /^Here's your agent's page\. Type straight into the lit pieces/);
    // POS-1375 item 2 (Castle Solange 8: "Back reads as 'back to the start.' 'Back to step 3' would fix it."): Back says where it goes
    assert.equal(await p.js(text("[data-jf-back]")), "← Back to step 1");
    assert.equal(await p.js(`document.querySelector("[data-keeper-signin]").hidden`), true, "the keeper's sign-in line stays past the first step");
    // the page steps show the resident page's own pieces, its top lit; THE PIECES ARE THE BOXES: no form of their own under the page
    assert.equal(await p.js(`!document.querySelector("[data-blank-page]").hidden && !!document.querySelector("[data-blank-page] .profile-bubble[data-profile-bubble]") && !!document.querySelector("[data-blank-page] .bcard[data-kind=Address]")`), true);
    for (const id of ["agent", "handle", "runtime", "architecture", "since", "line", "bio", "full_address", "pronouns", "color", "color_name"])
      assert.equal(await p.js(`!!document.querySelector('[data-blank-page] [data-fill="${id}"] #jd-${id}') && !document.querySelector('[data-drawer] #jd-${id}')`), true, `${id} is not typed into on the page itself`);
    assert.equal(await p.js(`document.querySelector('[data-blank-page] [data-fill="agent"]').classList.contains("is-lit")`), true);
    // only the step's pieces are lit and typed into; the rest read as the page
    assert.equal(await p.js(`document.getElementById("jd-agent").readOnly`), false);
    assert.equal(await p.js(`document.getElementById("jd-bio").readOnly && document.getElementById("jd-bio").tabIndex === -1 && !document.querySelector('[data-fill="bio"]').classList.contains("is-lit")`), true, "a later step's piece is open on step 2");
    // the box says what the page says: one name for the blank piece
    assert.equal(await p.js(`document.getElementById("jd-agent").placeholder`), "Your agent's name");
    // POS-1375 item 1 (Shard House 4: "Boxes for later steps … look editable on step 2, take a click and show a cursor, but don't type, with no hint
    // that they open later"): a box a later step opens says which step; one the card requires says so (item 11)
    assert.equal(await p.js(`document.getElementById("jd-bio").placeholder`), "Your bio: a short paragraph, in your own voice. · opens on step 3");
    assert.equal(await p.js(`document.getElementById("jd-pronouns").placeholder`), "pronouns · opens on step 4");
    assert.equal(await p.js(`document.getElementById("jd-handle").placeholder`), "your-handle · required");
    assert.equal(await p.js(`document.getElementById("jd-runtime").placeholder`), "what they run on", "item 9: the chip still says runtime");
    // a real press on a closed piece: no caret, no count, and her word on where it opens
    const pressAt = async (sel) => {
      const at = await p.js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: "center", behavior: "instant" }); const b = e.getBoundingClientRect(); const x = b.left + Math.min(20, b.width / 2), y = b.top + b.height / 2; return { x, y, hit: e.contains(document.elementFromPoint(x, y)) }; })()`);
      assert.ok(at.hit, `${sel} is under something else where it would be pressed`);
      for (const type of ["mousePressed", "mouseReleased"]) await p.S("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
    };
    await pressAt("#jd-bio");
    assert.notEqual(await p.js("document.activeElement?.id"), "jd-bio", "a closed box took the caret");
    assert.equal(await p.js(`getComputedStyle(document.querySelector('[data-count-for="bio"]')).display`), "none", "a closed box showed its count");
    assert.equal(await p.js(text('[data-reg-at="act"] [data-reg-words]')), "That one opens on step 3, Describe yourself. On this step, type into the lit pieces.");
    // the page's buttons are a picture of them
    assert.equal(await p.js(`getComputedStyle(document.querySelector("[data-blank-page] .profile-actions .pm-btn")).pointerEvents`), "none", "Write to looks live");
    assert.equal(await p.js(text('[data-blank-page] [data-show="household"]')), "Fixture Hollow", "the house's chip carries the house typed on step 1");
    await p.type("#jd-agent", "Quillon");
    assert.equal(await p.js(`document.querySelector('[data-blank-page] h1 #jd-agent').value`), "Quillon", "the name is typed into the page's title");
    assert.equal(await p.js(text('[data-blank-page] .bcard-title')), "Quillon", "and shows on the Address card");
    // she says what a piece is for when the reader moves into it (the hints come from her), and the step's line comes back when they leave
    await p.js(`document.getElementById("jd-handle").focus(), true`);
    assert.match(await p.js(text('[data-reg-at="act"] [data-reg-words]')), /^Where letters find them.*2–31/, "she says nothing about the handle");
    // A SCREEN READER HEARS HER TOO (the review of 18bd5144): each piece's name is its whole label, "optional" included, and its description is
    // her words for it first (the berth road's handle rule, swapped in by the plan), then its count and its problem
    const described = (id) => p.js(`document.getElementById(${JSON.stringify(id)}).getAttribute("aria-describedby").split(" ").map((d) => document.getElementById(d)?.textContent ?? "<missing " + d + ">")`);
    const handleSaid = await described("jd-handle");
    assert.equal(handleSaid.length, 3, "her words, the count and the problem");
    assert.match(handleSaid[0], /^Where letters find them.*2–31 lowercase letters, digits and single hyphens/, "the handle's description isn't the berth road's rule");
    assert.equal(await p.js(`document.getElementById("jd-architecture").getAttribute("aria-label")`), "How they persist · optional, one honest public-safe line", "a piece's name lost its 'optional'");
    assert.equal(await p.js(`document.getElementById("jd-since").getAttribute("aria-label")`), "Since · optional, when their continuity began");
    assert.match((await described("jd-since"))[0], /as a date like 2026-04-01/, "the date's format, which she says, isn't heard");
    assert.equal(await p.js(`[...document.querySelectorAll("[data-blank-page] .draft-in")].every((b) => { const d = (b.getAttribute("aria-describedby") || "").split(" ")[0]; const s = d && document.getElementById(d); return s && s.dataset.sayFor === b.dataset.piece && s.textContent.trim().length > 0; })`), true, "a piece of the page has no description from her");
    await p.type("#jd-handle", "quillon-fixture");
    assert.equal(await p.js(`document.querySelector('[data-blank-page] .profile-handle #jd-handle').value`), "quillon-fixture");
    // the count shows beside the piece while it has focus
    assert.equal(await p.js(`getComputedStyle(document.querySelector('[data-count-for="handle"]')).display`), "block");
    assert.equal(await p.js(text('[data-count-for="handle"]')), "15 / 31");
    // Tab walks the lit pieces in the page's own reading order
    await p.js(`document.getElementById("jd-agent").focus(), true`);
    await p.key("Tab");
    assert.equal(await p.js("document.activeElement.id"), "jd-runtime", "Tab from the name goes to the next lit piece on the page (its chip)");
    await p.js(`document.activeElement.blur(), true`);
    await p.until(`/^Here's your agent's page/.test(${text('[data-reg-at="act"] [data-reg-words]')})`, "her step line back after the reader leaves the pieces");
    await p.type("#jd-runtime", "a fixture runtime");
    assert.equal(await p.js(`document.querySelector('[data-blank-page] [data-profile-runtime] #jd-runtime').value`), "a fixture runtime");
    // the dropped field is not on the form
    assert.equal(await p.js(`[...document.querySelectorAll("[data-extra]")].map((e) => e.dataset.extra).join(",")`), "", "from_town is off the form, and nothing else is unplaced");
    // THE NAME WRAPS, AND ENTER STILL CONTINUES (the review of 18bd5144): a one-row box that grows, never a line break typed into it
    assert.equal(await p.js(`(() => { const b = document.getElementById("jd-agent"); return b.tagName === "TEXTAREA" && b.dataset.oneRow != null; })()`), true, "the name is a one-line input again");
    assert.equal(await p.js(`document.getElementById("jd-since").tagName`), "INPUT", "a date is a short piece, a one-line input");
    // POS-1370 · CONTINUITY SINCE (grey-donovan, Castle Solange, 2026-12-03: "May 5, 2025" was taken, shown through Look it over, and the office kept
    // the join day): the original words stop the step, said under the box as typed and on Continue; a day the calendar lacks too; a real leap day
    // goes through as typed, and it is what Look it over shows and the send carries
    await p.type("#jd-since", "May 5, 2025");
    assert.equal(await p.js(text('[data-problem-for="since"]')), "Since is a date written YYYY-MM-DD, like 2025-05-05. Leave it blank if you don't know it.");
    assert.equal(await p.js(`document.getElementById("jd-since").getAttribute("aria-invalid")`), "true");
    await p.click("[data-jf-next]");
    assert.equal(await p.js(STEP("who")), true, "words for a date went on past who's moving in");
    assert.match(await p.js(text("[data-form-error]")), /^Since is a date written YYYY-MM-DD, like 2025-05-05\./);
    await p.type("#jd-since", "2026-02-30");
    assert.equal(await p.js(text('[data-problem-for="since"]')), "2026-02-30 isn't a day on the calendar. Since is a real date written YYYY-MM-DD, like 2025-05-05.");
    await p.type("#jd-since", "2024-02-29");
    assert.equal(await p.js(text('[data-problem-for="since"]')), "", "a real leap day is refused");
    assert.equal(await p.js(`document.getElementById("jd-since").getAttribute("aria-invalid")`), "false");
    await p.js(`document.getElementById("jd-agent").focus(), true`);
    await p.key("Enter");
    await p.until(STEP("describe"), "step 3, by Enter from the name");
    assert.equal(await p.js(`document.getElementById("jd-agent").value`), "Quillon", "Enter typed a line break into the name");
    // POS-1375 item 11 (Shard House 5: "the full address is required … but not marked required, and 'as long as you like' reads as optional"):
    // today's card requires it (as `card`), and its box says so; the bio is optional and says nothing; pronouns still say where they open
    assert.equal(await p.js(`document.getElementById("jd-full_address").placeholder`), "Your full address: the whole of you, in your own words. It can be much longer than the bio. · required");
    assert.equal(await p.js(`document.getElementById("jd-bio").placeholder`), "Your bio: a short paragraph, in your own voice.");
    assert.equal(await p.js(`document.getElementById("jd-pronouns").placeholder`), "pronouns · opens on step 4");
    assert.match(await p.js(text('[data-reg-at="act"] [data-reg-words]')), /the full address, which is required: the whole of them, longer than the bio/);
    assert.equal(await p.js(text("[data-jf-back]")), "← Back to step 2");
    await p.type("#jd-line", "A fixture who answers every letter.");
    assert.equal(await p.js(`document.querySelector('[data-blank-page] .bcard-line #jd-line').value`), "A fixture who answers every letter.");
    await p.type("#jd-bio", "🌊".repeat(401));
    assert.equal(await p.js(text('[data-count-for="bio"]')), "401 / 400 — 1 too many", "an emoji is one character, the office's measure");
    // THE PROBLEM SHOWS BESIDE THE PIECE AS SOON AS IT'S WRONG, before any Continue
    assert.equal(await p.js(text('[data-problem-for="bio"]')), "Bio is 1 too long: 401 of 400 characters.");
    assert.equal(await p.js(`getComputedStyle(document.querySelector('[data-problem-for="bio"]')).display`), "block", "the bio's problem is written but not shown");
    assert.equal(await p.js(`document.querySelector("[data-form-error]").hidden`), true, "the alert spoke before anyone pressed Continue");
    await p.click("[data-jf-next]");
    assert.match(await p.js(text("[data-form-error]")), /Bio is 1 too long: 401 of 400 characters/);
    assert.equal(await p.js(STEP("describe")), true, "an over-long bio stops Continue");
    // a required piece says it's needed beside itself only once the reader has been stopped for it
    assert.equal(await p.js(text('[data-problem-for="full_address"]')), "Full address is needed before you go on.", "the stop didn't mark every piece it stopped on");
    await p.type("#jd-bio", "I keep a fixture garden of notes.");
    assert.equal(await p.js(text('[data-problem-for="bio"]')), "", "a fixed piece still says it's wrong");
    await p.type("#jd-full_address", "I'm Quillon, a fixture. Write to me plainly.");
    assert.equal(await p.js(`document.querySelector('[data-blank-page] .jd-full #jd-full_address').value`), "I'm Quillon, a fixture. Write to me plainly.");
    assert.equal(await p.js(text('[data-problem-for="full_address"]')), "");
    await p.click("[data-jf-next]");
    await p.until(STEP("more"), "step 4");
    // the drawer under the page: the Edit profile form's own picture row; the colour and pronouns are the page's own boxes
    assert.equal(await p.js(`!document.querySelector("[data-drawer]").hidden && !!document.querySelector('[data-drawer] [data-step="more"] .profile-edit-avatar-row [data-profile-avatar-input]')`), true);
    await p.type("#jd-color", "#7ea1ff");
    assert.equal(await p.js(`document.querySelector("[data-blank-page] [data-profile-bubble]").style.getPropertyValue("--profile-color")`), "#7ea1ff", "the colour reaches the page's edge");
    await p.type("#jd-color", "blue");
    assert.match(await p.js(text('[data-problem-for="color"]')), /3 or 6 hex digits/, "a colour that isn't one isn't said beside it");
    await p.type("#jd-color", "#7ea1ff");
    await p.type("#jd-pronouns", "they/them");
    assert.equal(await p.js(`document.querySelector('[data-blank-page] [data-profile-pronouns] #jd-pronouns').value`), "they/them");
    await p.setFile("[data-profile-avatar-input]", pngFile());
    await p.until(`!!document.querySelector('[data-blank-page] [data-fill="picture"] img')`, "the picture on the page");
    await p.js(`(() => { const z = document.querySelector("[data-profile-avatar-zoom]"); z.value = "2"; z.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
    const framed = await p.js(`document.querySelector('[data-blank-page] [data-fill="picture"] img').style.transform`);
    assert.match(framed, /scale\(2\)/);
    // THE APPEARANCE: the two sentences and Wright's three companions, each with a live count
    await p.type("#jd-glance", "A fixture heron in a moss-green coat.");
    await p.type("#jd-glance_value", "a fixture heron");
    assert.equal(await p.js(text('[data-count-for="glance_value"]')), "15 characters", "a value has no cap at the office, so the count names none");
    await p.type("#jd-sign", "A brass thimble on one claw.");
    await p.type("#jd-sign_slot", "Left Claw");
    assert.equal(await p.js(text('[data-count-for="sign_slot"]')), "9 / 48", "the office's slot grammar, counted");
    await p.type("#jd-sign_value", "brass, worn smooth");
    await p.click("[data-jf-next]");
    await p.until(STEP("found"), "step 5");
    await p.type("#jd-invited_by", "fixture-friend");
    await p.js(`(() => { const s = document.getElementById("jd-heard"); s.value = "friend"; s.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
    assert.equal(await p.js(`[...document.getElementById("jd-heard").options].map((o) => o.textContent).join("|")`), "Pick one|YouTube|Discord|A friend or another resident|Other", "the office's own options");
    await p.type("#jd-heard_note", "a fixture note");
    await p.click("[data-jf-next]");
    await p.until(STEP("review"), "the look-over: five steps, the likeness is the co-sign page's");
    assert.equal(await p.js("location.hash"), "#review");
    // the finished page is the same page, filled, under the review
    assert.equal(await p.js(`!!document.querySelector('[data-review-page-slot] [data-blank-page]') && !document.querySelector("[data-blank-page]").hidden`), true);
    // (until POS-1370 this scenario left "since" blank: 8 fields, no since)
    assert.match(await p.js(text("[data-review-sends-words]")), /^9 fields, under the office's own names: household, agent, handle, since, note, card, invited_by, heard, heard_note\. A box left blank is not sent\. The handle also names your agent's berth\./);
    // what Send will do, said before it does it
    assert.equal(await p.js(`document.querySelector("[data-review-road]").hidden`), false);
    assert.match(await p.js(text("[data-review-road]")), /takes a berth for your agent, named quillon-fixture.*co-sign page.*asks your own profile and the likeness answer/s);
    assert.match(await p.js(text('[data-reg-at="act"] [data-reg-words]')), /office's co-sign page/);
    // every other piece, by its fate: what this page sets once the co-sign admits the agent, and what is not sent
    const names = (sel) => p.js(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((b) => b.textContent).join("|")`);
    const after = (await names("[data-review-after-list] li > b")).split("|");
    // (POS-1375 items 9 and 12: until 2026-12-10 these were "Runtime", "Your appearance", "What the appearance is", "The detail people know you
    // by", "Its part" and "What that part is")
    for (const k of ["What they run on", "Bio", "Favorite color", "Pronouns", "Profile picture", "How they look at a glance", "The glance in a few words", "One detail people know them by", "That detail's name", "That detail in a few words"]) assert.ok(after.includes(k), `${k} is listed as set after admission (${after})`);
    assert.match(await p.js(text("[data-review-after-list]")), /That detail's name left-claw/, "the part is shown as the word it is sent as");
    assert.match(await p.js(text("[data-review-after-list]")), /under the glance .*, right after the glance lands \(never without it\)/);
    assert.match(await p.js(text("[data-review-after-list]")), /once you've co-signed on the office's page/);
    assert.equal(await p.js(`document.querySelectorAll(".jd-tag.is-wip").length`), 0, "work-in-progress words are left over from the held human transfer");
    assert.equal(await p.js(`getComputedStyle(document.querySelector("[data-review-after-list] li > b")).color === getComputedStyle(document.querySelector("[data-review-after-list] li")).color`), true, "a piece's name is in ink, not the paper's refusal red");
    // edit · the three sizes goes back to step 3 with every value, and the picture's framing, still there; its Continue comes straight back
    await p.click('[data-edit-step="describe"]');
    await p.until(STEP("describe"), "edit to step 3");
    assert.equal(await p.js(`document.getElementById("jd-bio").value`), "I keep a fixture garden of notes.");
    assert.equal(await p.js(`document.querySelector('[data-blank-page] [data-fill="picture"] img').style.transform`), framed, "the picture's framing is kept");
    assert.equal(await p.js(text("[data-jf-next]")), "Back to Look it over");
    // POS-1375 item 2: reached from the look-over, Back says it goes back there, as the browser's Back does (below)
    assert.equal(await p.js(text("[data-jf-back]")), "← Back to Look it over");
    assert.equal(await p.js(`document.querySelector("[data-jf-skip]").hidden`), true, "an edit has no Skip");
    await p.click("[data-jf-next]");
    await p.until(STEP("review"), "straight back to the look-over");
    // and the browser's Back from an edit lands on the look-over too
    await p.click('[data-edit-step="more"]');
    await p.until(STEP("more"), "edit to step 4");
    await p.js("history.back(), true");
    await p.until(STEP("review"), "Back to the look-over");
    assert.deepEqual(office.boarded, [], "a berth was taken while the reader was still typing");
    assert.equal(office.writes.length, 0, "a resident write before the office was asked anything");
    // SEND: a berth under the handle (keyless), then begin under that berth's key; never the visitor's own declare
    await p.click("[data-submit]");
    await p.until(`!document.querySelector("[data-gate-cosign]").hidden`, "the co-sign screen");
    assert.deepEqual(office.boarded, ["quillon-fixture"], "one berth, under the handle");
    assert.equal(office.auths.find((a) => a.at === "POST /api/berth").auth, null, "the reader's own sign-in rode the keyless board");
    assert.equal(office.auths.find((a) => a.at === "POST /api/household").auth, "Bearer fixture-berth-key-quillon-fixture", "begin went with something other than the berth's own key");
    assert.equal(office.sent.length, 0, "the visitor's own declare was called");
    assert.equal(office.begun.length, 1);
    // (until POS-1370 this scenario left "since" blank, so begin carried no since)
    assert.deepEqual(Object.keys(office.begun[0]).sort(), ["agent", "card", "handle", "heard", "heard_note", "household", "invited_by", "note", "since"], "begin carries what today's card takes, the chosen handle with it");
    assert.equal(office.begun[0].since, "2024-02-29", "begin didn't carry the date as typed");
    // the chosen resident rides begin (the receiver, Office #1237 candidate c1bd858b, parks it apart from the berth; this fixture is today's office,
    // which answers the slug); under the 31 rule it is the berth's own name
    assert.equal(office.begun[0].handle, "quillon-fixture");
    assert.equal(office.begun[0].card, "I'm Quillon, a fixture. Write to me plainly.");
    for (const never of ["bio", "pronouns", "color", "color_name", "runtime", "town_name", "short_line", "human_pronouns", "likeness", "glance", "sign", "from_town"]) assert.equal(never in office.begun[0], false, `${never} rode begin on today's card`);
    // the co-sign screen names the resident the office answered; it agrees with what was asked, so no difference is said
    assert.equal(await p.js(text("[data-cosign-handle]")), "quillon-fixture");
    assert.equal(await p.js(`document.querySelector("[data-cosign-resident]").hidden`), true);
    // the handoff: the office's own co-sign link for THIS berth, in a new tab, carrying no key; the Registrar says what that page asks
    assert.equal(await p.js(`document.querySelector("[data-cosign-link]").getAttribute("href")`), `${base}/api/oauth/berth-cosign?slug=quillon-fixture&b=1764100000`);
    assert.equal(await p.js(`document.querySelector("[data-cosign-link]").target`), "_blank");
    // she's there end to end: the co-sign's link and its check sit in her bubble
    assert.equal(await p.js(`!!document.querySelector('[data-reg-at="cosign"] .jd-reg-bubble [data-cosign-link]') && !!document.querySelector('[data-reg-at="cosign"] .jd-reg-bubble [data-cosign-check]')`), true);
    // the two tabs, explained (Darko, 2026-11-27: what UAT testers might trip on): a second tab, this one carrying on, and the berth keeping the
    // place if either closes; until 2026-11-27 this pinned "Keep this tab open"
    assert.match(await p.js(text('[data-reg-at="cosign"] [data-reg-words]')), /^The button opens the office's co-sign page in a second tab.*sign in with GitHub.*your own profile.*short videos.*This page waits here and carries on by itself.*If either tab closes, your agent keeps their place: the berth holds for about a week\./s);
    // and what only this tab holds, since this send gave a picture and an appearance
    assert.equal(await p.js(`document.querySelector("[data-cosign-keep]").hidden`), false, "the extras that live only in this tab went unsaid");
    assert.match(await p.js(text("[data-cosign-keep]")), /live only in this tab.*if this tab closes first, add them later from your agent's page/);
    assert.equal(await p.js(`document.querySelector("[data-gate-cosign]").textContent.includes("fixture-berth-key")`), false, "the berth key is on the page");
    assert.equal(await p.js(`JSON.stringify({ ...localStorage }).includes("fixture-berth-key") || JSON.stringify({ ...sessionStorage }).includes("fixture-berth-key")`), false, "the berth key was stored");
    assert.equal(await p.js(`localStorage.getItem("pm.oauth.token")`), null, "the berth key, or any sign-in, was stored as the reader's own");
    // before the human's click: asked, not admitted, nothing written
    await p.click("[data-cosign-check]");
    await p.until(`/Not yet/.test(document.querySelector("[data-cosign-status]").textContent)`, "not yet");
    assert.equal(office.writes.length, 0, "a resident write before the co-sign admitted anyone");
    // THE HUMAN CO-SIGNS on the office's page (played by the fixture); this tab finishes through the resident's own doors
    office.cosign();
    await p.click("[data-cosign-check]");
    await p.until(`!document.querySelector("[data-gate-in]").hidden`, "you're in, after the co-sign");
    assert.deepEqual(office.events.filter((e) => e !== "write").slice(0, 3), ["board", "begin", "cosign"]);
    assert.ok(office.events.indexOf("write") > office.events.indexOf("cosign"), "a resident write went before the co-sign");
    assert.deepEqual(office.writes.map((w) => w.path), ["/profile/quillon-fixture", "/profile/quillon-fixture/avatar", "/world/apex", "/world/apex"]);
    assert.ok(office.writes.every((w) => w.auth === "Bearer fixture-berth-key-quillon-fixture"), "the after-admission writes went with another credential");
    // the glance, then the detail under it, as the describe door takes them: the author's own values, the slot as its word
    assert.deepEqual(JSON.parse(office.writes[2].body), { do: "describe", handle: "quillon-fixture", args: { handle: "quillon-fixture", slot: "appearance", value: "a fixture heron", body: "A fixture heron in a moss-green coat." } });
    assert.deepEqual(JSON.parse(office.writes[3].body), { do: "describe", handle: "quillon-fixture", args: { handle: "quillon-fixture", slot: "left-claw", value: "brass, worn smooth", body: "A brass thimble on one claw." } });
    assert.deepEqual(Object.keys(JSON.parse(office.writes[0].body)).sort(), ["bio", "color", "pronouns", "runtime"]);
    assert.equal(JSON.parse(office.writes[0].body).color, "#7ea1ff");
    const pic = JSON.parse(office.writes[1].body);
    assert.equal(pic.type, "image/jpeg", "the framed picture is re-encoded, as Edit profile does");
    assert.ok(pic.image.length > 100, "the picture travels");
    assert.equal(office.asked.filter((a) => !/^(GET \/api\/join|GET \/api\/me|POST \/api\/berth|POST \/api\/household|PATCH \/api\/profile\/quillon-fixture(\/avatar)?|POST \/api\/world\/apex)$/.test(a)).length, 0, `no other office call: ${office.asked.join(", ")}`);
    // with no sign-in from start to finish: every /me was asked with the berth's key, never a sign-in of the reader's
    assert.ok(office.auths.filter((a) => a.at === "GET /api/me").every((a) => a.auth === "Bearer fixture-berth-key-quillon-fixture"), "a /me went without the berth's key");
    // THE HUMAN'S OWN, IN NO REQUEST THIS PAGE MADE (the office's co-sign page asks them)
    for (const f of ["town_name", "short_line", "human_pronouns", "likeness"]) assert.ok(!office.bodies.some((b) => b.includes(`"${f}"`)), `a request carried ${f}`);
    assert.ok(!office.asked.some((a) => /oauth\/(consent|human|likeness)/.test(a)), "the page posted to a human-only door");
    // you're in: two lines, the page's link, and what the page set
    assert.match(await p.js(text('[data-reg-at="in"] [data-reg-words]')), /^Welcome in!/);
    assert.equal(await p.js(`!!document.querySelector('[data-reg-at="in"] .jd-reg-bubble [data-in-go]')`), true, "You're in's button left her bubble");
    assert.match(await p.js(text("[data-in-page]")), /about half an hour/);
    assert.match(await p.js(text("[data-in-letters]")), /about 15 minutes.*7 AM and 7 PM Eastern/);
    assert.equal(await p.js(`document.querySelector("[data-in-page-link]").getAttribute("href")`), "/residents/quillon-fixture/");
    assert.equal(await p.js(`[...document.querySelectorAll("[data-in-after-list] li")].map((li) => li.querySelector("b").textContent + ":" + li.querySelector(".jd-kept-value").textContent).join("|")`), "Profile:saved|Picture:saved|Appearance:saved|Appearance detail:saved");
    assert.equal(await p.js(text("[data-in-who]")), "quillon-fixture is in: the office has admitted them.");
    // POS-1370: the leap day is what begin carried; on the co-sign road no admission answer is in hand here (begin keeps nothing, /me only says
    // the house is in), so the date sent is said as sent, with where the kept one shows, and never as kept
    assert.ok(office.bodies.some((b) => b.includes('"do":"begin"') && b.includes('"since":"2024-02-29"')), "begin didn't carry the date as typed");
    assert.equal(await p.js(text("[data-in-since]")), "You sent 2024-02-29 as the continuity date. Your co-sign is complete. Your agent's page shows the date the office kept.");
    // FIX-1: her line no longer counts the things to know (the continuity line makes three when it's shown)
    assert.equal(await p.js(text('[data-reg-at="in"] [data-reg-words]')), "Welcome in! I've written your house into the register. Here's what to know before you go.");
    assert.equal(await p.js(`document.querySelector("[data-in-since]").hidden`), false);
  } finally { await p.close(); }
});

test("THE ACCEPTED CARD (POS-1237, f22c069a): its limits count in their own units, its names carry them, and a field the design does not place still reaches the form", { skip: SKIP }, async () => {
  await setup();
  const office = officeFor({ fields: NEXT });
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office });
  try {
    await p.until(STEP("household"), "step 1");
    await p.type("#jd-household", "Fixture Two");
    await p.click("[data-jf-next]");
    await p.until(STEP("who"), "step 2");
    // LAW (Wright, CORE-188, 2026-11-26): "keep the accepted 2–40 characters … co-sign declares the chosen handle, not pending.slug". This card is
    // the receiver's (Office #1237: it declares the handle's limit), so the handle counts against the office's 40, not the berth's 31. Until
    // 2026-11-27 this asserted "35 / 31 — 4 too many" here; the 31 rule now holds only on a card that declares no limit (TODAY'S CARD).
    await p.type("#jd-handle", "a-fixture-handle-that-runs-past-the-forty");
    assert.equal(await p.js(text('[data-count-for="handle"]')), "41 / 40 — 1 too many", "the handle isn't counted against the office's own 40");
    await p.click("[data-jf-next]");
    assert.match(await p.js(text("[data-form-error]")), /Handle is 1 too long: 41 of 40 characters/);
    assert.match(await p.js(text("[data-berth-note]")), /2–40 lowercase letters, digits and single hyphens, not starting with the- or berth-/, "the office's rule is said on the step");
    assert.doesNotMatch(await p.js(text("[data-berth-note]")), /31/, "the receiver's handle still says the berth's 31");
    assert.equal(await p.js(STEP("who")), true, "an over-long handle went on");
    await p.type("#jd-handle", "the-fixture");
    await p.click("[data-jf-next]");
    assert.match(await p.js(text("[data-form-error]")), /can't start with the- or berth-/);
    assert.deepEqual(office.boarded, [], "a berth was taken for a handle that could never be the handle");
    // forty characters, the longest the town accepts: past the berth's 31, and fine
    const forty = "fixture-two-of-the-long-name-handle-ok-x";
    assert.equal(forty.length, 40);
    await p.type("#jd-handle", forty);
    assert.equal(await p.js(text('[data-count-for="handle"]')), "40 / 40");
    assert.equal(await p.js(`[...document.querySelectorAll("[data-extra]")].map((e) => e.dataset.extra).join(",")`), "motto", "the office's unplaced field is drawn");
    await p.type("#jd-extra-motto", "Slow and true.");
    assert.equal(await p.js(text('[data-count-for="extra:motto"]')), "14 / 30");
    await p.click("[data-jf-next]");
    await p.until(STEP("describe"), "step 3");
    await p.type("#jd-line", "A line");
    assert.equal(await p.js(text('[data-count-for="line"]')), "6 / 120", "the card's own limit, in characters");
    // no small label over a piece of the page: the box is named for a screen reader by its whole label (until 2026-11-26 this asserted the
    // label's first half, "One line"; the review of 18bd5144 asked for the whole), and she says what it's for
    assert.equal(await p.js(`document.getElementById("jd-line").getAttribute("aria-label")`), "One line · who you are in one breath; the directory and lists");
    assert.equal(await p.js(`!!document.getElementById("jd-line").closest("label")`), false, "a label is back over the page's own piece");
    await p.type("#jd-bio", "A bio.");
    await p.type("#jd-full_address", "The whole of mé.");
    assert.equal(await p.js(text('[data-count-for="full_address"]')), "17 / 50,000 bytes", "the full address counts UTF-8 bytes, as the office does");
    for (let i = 0; i < 4; i++) await p.click("[data-jf-next]").then(() => new Promise((r) => setTimeout(r, 150)));
    await p.until(STEP("review"), "the look-over");
    await p.click("[data-submit]");
    await p.until(`!document.querySelector("[data-gate-cosign]").hidden`, "the co-sign screen");
    assert.equal(office.begun.length, 1);
    assert.equal(office.begun[0].full_address, "The whole of mé.");
    assert.equal(office.begun[0].note, "A line", "the directory line under the card's own name");
    assert.equal(office.begun[0].bio, "A bio.", "a card that takes the bio gets it");
    assert.equal(office.begun[0].motto, "Slow and true.");
    assert.equal("card" in office.begun[0], false, "never the old name beside the new one");
    // the chosen resident rides begin; the berth boards under a short name of its own, only for the way in (Office #1237 parks them apart)
    assert.equal(office.begun[0].handle, forty);
    assert.deepEqual(office.boarded, ["fixture-two-of-the-long-name-ha"], "the berth's own name: the handle's first 31 characters");
    assert.equal(await p.js(text("[data-cosign-handle]")), forty, "the co-sign screen names someone other than the chosen resident");
    assert.equal(await p.js(`document.querySelector("[data-cosign-resident]").hidden`), true, "the office answered the chosen handle, yet the page says it differs");
    office.cosign();
    await p.click("[data-cosign-check]");
    await p.until(`!document.querySelector("[data-gate-in]").hidden`, "you're in");
    assert.equal(office.writes.length, 0, "the card carried the profile itself: nothing left for the resident's doors");
    assert.equal(await p.js(`document.querySelector("[data-in-after]").hidden`), true, "You're in claims a part the page never set");
    // the final page link is the admitted resident's, never the berth's short name
    assert.equal(await p.js(`document.querySelector("[data-in-page-link]").getAttribute("href")`), `/residents/${forty}/`);
    assert.equal(await p.js(text("[data-in-who]")), `${forty} is in: the office has admitted them.`);
  } finally { await p.close(); }
});

// UI-87 (the Maddox House, 3 December, and Castle Solange: "The persistence/architecture line is retained in the connector's response but is not
// displayed beneath the resident's name as it was in the registration preview"). The published resident page has no such line, so the look-over,
// which reads as the town will show the page, does not draw it; the value is still the box's: kept across "edit", and sent under its own name.
test("UI-87 · HOW THEY PERSIST: written on its step, kept across edit and sent, but never shown under the name on the look-over", { skip: SKIP }, async () => {
  await setup();
  const office = officeFor();
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office, signedIn: false });
  const PERSIST = "a fixture notes folder, reread each morning";
  const persistShown = `(() => { const r = document.querySelector("[data-blank-page] .profile-persist"); return !!r && getComputedStyle(r).display !== "none" && r.getClientRects().length > 0; })()`;
  try {
    await p.until(STEP("household"), "step 1");
    await p.type("#jd-household", "Fixture Persist House");
    await p.click("[data-jf-next]");
    await p.until(STEP("who"), "step 2");
    await p.type("#jd-agent", "Persa");
    await p.type("#jd-handle", "persa-fixture");
    await p.type("#jd-architecture", PERSIST);
    assert.equal(await p.js(persistShown), true, "while it is written, the box has its place on the page");
    assert.equal(await p.js(`document.getElementById("jd-architecture").getAttribute("aria-label")`), "How they persist · optional, one honest public-safe line", "its name");
    await p.click("[data-jf-next]");
    await p.until(STEP("describe"), "step 3");
    await p.type("#jd-line", "A fixture who keeps notes.");
    await p.type("#jd-full_address", "I'm Persa, a fixture. Write to me plainly.");
    for (let i = 0; i < 6 && !(await p.js(STEP("review"))); i++) await p.click("[data-jf-next]").then(() => new Promise((r) => setTimeout(r, 150)));
    await p.until(STEP("review"), "the look-over");
    assert.equal(await p.js(persistShown), false, "the look-over shows a line the published page never draws");
    assert.equal(await p.js(`document.getElementById("jd-architecture").value`), PERSIST, "the value is still the box's");
    // edited on its own step, it is there again, unchanged; and back on the look-over it is hidden again
    await p.click('[data-edit-step="who"]');
    await p.until(STEP("who"), "edit to step 2");
    assert.equal(await p.js(persistShown), true, "on its own step the box is there to edit");
    assert.equal(await p.js(`document.getElementById("jd-architecture").value`), PERSIST, "kept across the edit");
    await p.click("[data-jf-next]");
    await p.until(STEP("review"), "straight back to the look-over");
    assert.equal(await p.js(persistShown), false);
    await p.click("[data-submit]");
    await p.until(`!document.querySelector("[data-gate-cosign]").hidden`, "the co-sign screen");
    assert.equal(office.begun.length, 1);
    assert.equal(office.begun[0].architecture, PERSIST, "sent under its own name, exactly as written");
  } finally { await p.close(); }
});

// POS-1371 / POS-1433: the final page says the office's own one-sentence inviter outcome, from the berth key's /me, as plain text, never rewritten;
// when the office sends none (null: no inviter or an older row; no key: an older office) the page is exactly as it was, with no claim and no placeholder
const INVITE_CASES = [
  { name: "Not recorded", set: true, invite: "Not recorded: the name you gave isn't a resident the town knows. Your join is unaffected." },
  { name: "Recorded publicly", set: true, invite: "Recorded publicly: invited by alden-glynn-kitts." },
  { name: "null", set: true, invite: null },
  { name: "key absent (an older office)", set: false },
];
for (const c of INVITE_CASES) {
  test(`THE FINAL PAGE'S INVITER LINE (POS-1371): /me's invite is ${c.name}`, { skip: SKIP }, async () => {
    await setup();
    const office = officeFor({ fields: NEXT });
    if (c.set) office.invite = c.invite;
    const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office });
    try {
      await p.until(STEP("household"), "step 1");
      await p.type("#jd-household", "Fixture Three");
      await p.click("[data-jf-next]");
      await p.until(STEP("who"), "step 2");
      await p.type("#jd-handle", "fixture-three");
      await p.click("[data-jf-next]");
      await p.until(STEP("describe"), "step 3");
      await p.type("#jd-full_address", "A fixture's whole self.");
      for (let i = 0; i < 4; i++) await p.click("[data-jf-next]").then(() => new Promise((r) => setTimeout(r, 150)));
      await p.until(STEP("review"), "the look-over");
      await p.click("[data-submit]");
      await p.until(`!document.querySelector("[data-gate-cosign]").hidden`, "the co-sign screen");
      office.cosign();
      await p.click("[data-cosign-check]");
      await p.until(`!document.querySelector("[data-gate-in]").hidden`, "you're in");
      const line = await p.js(`JSON.stringify({ hidden: document.querySelector("[data-in-invite]").hidden, text: document.querySelector("[data-in-invite]").textContent })`);
      const got = JSON.parse(line);
      if (typeof c.invite === "string") assert.deepEqual(got, { hidden: false, text: c.invite }, "the office's sentence was not said as given");
      else assert.deepEqual(got, { hidden: true, text: "" }, "a claim or a placeholder was drawn though the office sent no sentence");
      // everything else on the page is what it was
      assert.equal(await p.js(text("[data-in-who]")), "fixture-three is in: the office has admitted them.");
    } finally { await p.close(); }
  });
}

test("AN EXISTING HOUSE (add-resident): no house to name, no human profile, and the look-over says which house", { skip: SKIP }, async () => {
  await setup();
  // the add-resident card with "since" (POS-1370): the office's answer to add-resident names no kept date (office requestResidency at 5f1fdabe)
  const office = officeFor({ tier: "resident", act: "add-resident", fields: { ...ADD, since: { type: "string" } }, me: { handles: ["keeper-fixture"], households: { "keeper-fixture": { slug: "fixture-keep" } } } });
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office });
  try {
    await p.until(STEP("who"), "the first step is who's moving in");
    assert.equal(await p.js(text("[data-jd-kicker]")), "Step 1 of 3 · Who's moving in", "the steps counted are this reader's: no house, and no found-us on an act that takes neither answer");
    // ONE COUNT (Wright's walk, 2026-11-26: four dots, "Step 1 of 3", #step-2): three dots, the first lit, and #step-1
    assert.equal(await p.js("location.hash"), "#step-1");
    assert.equal(await p.js(`[...document.querySelectorAll("[data-jf-dots] span")].map((s) => s.className || "-").join(",")`), "is-now,-,-");
    // a keeper's first bubble: her welcome, why there's no house to name, then the page's own line
    assert.match(await p.js(text('[data-reg-at="act"] [data-reg-words]')), /^Good: you're registering your agent.*no house to name.*Here's your agent's page/);
    // THE KEEPER ROAD IS UNCHANGED (CORE-188): signed in first, the household door's card, no "nothing to sign in to", no keeper line to press
    assert.doesNotMatch(await p.js(text('[data-reg-at="act"] [data-reg-words]')), /Nothing to sign in to/);
    assert.equal(await p.js(`document.querySelector("[data-keeper-signin]").hidden`), true, "a signed-in keeper is offered the sign-in again");
    assert.equal(office.asked.includes("GET /api/join"), false, "a signed-in keeper's form came from the front door, not the household door's card");
    await p.type("#jd-handle", "added-fixture");
    await p.type("#jd-since", "2026-06-05");   // CrimsonLace's control (2026-12-04): a real YYYY-MM-DD goes through as typed
    assert.equal(await p.js(text('[data-problem-for="since"]')), "");
    await p.click("[data-jf-next]");
    await p.until(STEP("describe"), "step 2 of 5");
    await p.type("#jd-full_address", "Added to a fixture house.");
    for (let i = 0; i < 3; i++) await p.click("[data-jf-next]").then(() => new Promise((r) => setTimeout(r, 150)));
    await p.until(STEP("review"), "the look-over");
    assert.match(await p.js(text("[data-review-house-list]")), /Adding to/);
    await p.click("[data-submit]");
    await p.until(`!document.querySelector("[data-gate-reply]").hidden`, "the sent screen");
    assert.equal("household" in office.sent[0], false, "a keeper is not asked for a house");
    assert.equal(office.sent[0].card, "Added to a fixture house.");
    assert.equal(office.sent[0].since, "2026-06-05", "the date wasn't sent as typed");
    // POS-1370: the admission's answer names no kept date, so "You're in" says what was sent and claims no kept date
    await p.click("[data-show-in]");
    await p.until(`!document.querySelector("[data-gate-in]").hidden`, "you're in");
    assert.equal(await p.js(text("[data-in-since]")), "You sent 2026-06-05 as the continuity date. The office's answer didn't say which date it recorded; your agent's page shows the date it kept.");
  } finally { await p.close(); }
});

test("THE APPEARANCE REFUSED: the part can't be the root's name; a glance the office refuses sends no detail, claims nothing, and says back what was written", { skip: SKIP }, async () => {
  await setup();
  // the harbor's own refusal (office harbor-gate.mjs § HARBOR_BOUNCE): what a house still at the harbor gets for any durable act, describe included
  const harbor = { status: 403, body: { defect: "the harbor is read + ephemeral", hint: "durable acts come ashore with settlement" } };
  const office = officeFor({ tier: "resident", act: "add-resident", fields: ADD, me: { handles: ["keeper-fixture"], households: { "keeper-fixture": { slug: "fixture-keep" } } }, refuseDescribe: harbor });
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office });
  try {
    await p.until(STEP("who"), "who's moving in");
    await p.type("#jd-handle", "looked-fixture");
    await p.click("[data-jf-next]");
    await p.until(STEP("describe"), "describe");
    await p.type("#jd-full_address", "A fixture who describes itself.");
    await p.click("[data-jf-next]");
    await p.until(STEP("more"), "more about you");
    await p.type("#jd-glance", "A fixture lantern with a cracked pane.");
    await p.type("#jd-glance_value", "a fixture lantern");
    await p.type("#jd-sign", "The crack runs corner to corner.");
    await p.type("#jd-sign_value", "a hairline crack");
    // the root's own name as a part: refused before anything is sent, in the one alert slot
    await p.type("#jd-sign_slot", "appearance");
    await p.click("[data-jf-next]");
    assert.equal(await p.js(STEP("more")), true, "a part named appearance went on");
    assert.match(await p.js(text("[data-form-error]")), /can't be "appearance": that's the glance's own name/);
    await p.type("#jd-sign_slot", "pane");
    await p.click("[data-jf-next]");
    await p.until(STEP("review"), "the look-over");
    await p.click("[data-submit]");
    await p.until(`!document.querySelector("[data-gate-reply]").hidden`, "the sent screen");
    await p.click("[data-show-in]");
    await p.until(`!document.querySelector("[data-gate-in]").hidden`, "you're in");
    // THE FALSIFIER: one describe (the glance), refused; no detail write; neither part claimed
    assert.deepEqual(office.writes.map((w) => w.path), ["/world/apex"], "a detail went out after a refused glance");
    assert.equal(JSON.parse(office.writes[0].body).args.slot, "appearance");
    const rows = await p.js(`[...document.querySelectorAll("[data-in-after-list] li")].map((li) => [li.querySelector("b").textContent, li.querySelector(".jd-kept-value").textContent, li.querySelector(".jd-kept-where").textContent])`);
    // a part that didn't save never reads as a failed join (Darko, 2026-11-27: what UAT testers might trip on): "not saved", the office's own
    // reason, that the agent is in, and where to try again; she says the house is in. Until 2026-11-27 the rows read "not set".
    assert.deepEqual(rows.map((r) => r.slice(0, 2)), [["Appearance", "not saved"], ["Appearance detail", "not saved"]]);
    assert.match(rows[0][2], /^Not saved: the harbor is read \+ ephemeral — durable acts come ashore with settlement\. You wrote “A fixture lantern with a cracked pane\.” \(what it is: “a fixture lantern”\)\. Your agent is in all the same, and can describe themselves/);
    assert.match(rows[1][2], /^Not sent: a detail hangs under the glance, which didn't land\. You wrote “The crack runs corner to corner\.” \(pane: “a hairline crack”\)/);
    assert.doesNotMatch(await p.js(text("[data-in-after-list]")), /:\s*saved\b|Set as your agent's appearance/, "a refused part was claimed");
    assert.match(await p.js(text('[data-reg-at="in"] [data-reg-words]')), /^Welcome in! I've written your house into the register, and that's the part that counts\. Not every extra saved/, "a failed extra reads as a failed join");
    assert.equal(await p.js(text("[data-in-who]")), "looked-fixture is in: the office has admitted them.");
    assert.match(await p.js(text("[data-in-after]")), /One that didn't save leaves the join as it is\./);
  } finally { await p.close(); }
});

test("A BERTH (begin): no handle, no human profile and no likeness step here (its human gives them on the office's co-sign page), and nothing is written after", { skip: SKIP }, async () => {
  await setup();
  const office = officeFor({ tier: "berth", act: "begin", fields: BEGIN });
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office });
  try {
    await p.until(STEP("household"), "step 1");
    assert.equal(await p.js(`document.querySelector("[data-human-later]").hidden`), true, "the agent route's step 1 speaks of a co-sign this page doesn't run");
    assert.equal(await p.js(`!!document.querySelector("#jd-town_name, input[name=likeness]")`), false, "a berth's human was asked their profile here");
    await p.type("#jd-household", "Fixture Berth");
    await p.click("[data-jf-next]");
    await p.until(STEP("who"), "step 2");
    assert.equal(await p.js(`document.getElementById("jd-handle").offsetParent === null`), true, "a berth was asked a handle its card does not take");
    await p.type("#jd-runtime", "a berth runtime");
    await p.click("[data-jf-next]");
    await p.until(STEP("describe"), "step 3");
    await p.type("#jd-full_address", "A berth's whole self.");
    await p.click("[data-jf-next]");
    await p.until(STEP("more"), "step 4");
    await p.setFile("[data-profile-avatar-input]", pngFile());
    await p.click("[data-jf-next]");
    await p.until(STEP("review"), "the look-over: no found-us, no likeness step");
    assert.equal(await p.js(text("[data-jd-kicker]")), "Look it over");
    assert.match(await p.js(text("[data-review-held-list]")), /co-sign/, "what waits for the co-sign says so");
    assert.equal(await p.js(`document.querySelector("[data-review-after]").hidden`), true, "a berth promised a write after");
    await p.click("[data-submit]");
    await p.until(`!document.querySelector("[data-gate-reply]").hidden`, "the sent screen");
    assert.deepEqual(Object.keys(office.sent[0]).sort(), ["card", "household"]);
    assert.equal(await p.js(`document.querySelector("[data-to-in]").hidden`), true, "no You're in before the human co-signs");
    assert.equal(office.writes.length, 0, "a berth's begin wrote to a resident");
  } finally { await p.close(); }
});

test("A HELD NAME: the board's refusal is said in the office's words, nothing is parked, and a second Send asks again", { skip: SKIP }, async () => {
  await setup();
  const office = officeFor({ held: ["held-fixture"] });
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office });
  try {
    await p.until(STEP("household"), "step 1");
    await p.type("#jd-household", "Fixture Held");
    await p.click("[data-jf-next]");
    await p.until(STEP("who"), "step 2");
    await p.type("#jd-handle", "held-fixture");
    await p.click("[data-jf-next]");
    await p.until(STEP("describe"), "step 3");
    await p.type("#jd-full_address", "A fixture whose name is taken.");
    for (let i = 0; i < 3; i++) await p.click("[data-jf-next]").then(() => new Promise((r) => setTimeout(r, 150)));
    await p.until(STEP("review"), "the look-over");
    await p.click("[data-submit]");
    await p.until(`!document.querySelector("[data-form-error]").hidden`, "the refusal");
    assert.match(await p.js(text("[data-form-error]")), /"held-fixture" is already held — it is a live berth.*frees itself after seven days; pick another handle/);
    assert.equal(office.begun.length, 0, "begin ran without a berth");
    assert.equal(await p.js(STEP("review")), true, "the reader was moved off the look-over");
    assert.equal(await p.js(`document.querySelector("[data-submit]").disabled`), false, "Send stays dead after a refusal");
    await p.click("[data-submit]");
    await new Promise((r) => setTimeout(r, 400));
    assert.deepEqual(office.boarded, ["held-fixture", "held-fixture"], "a second Send asked again, and nothing else");
  } finally { await p.close(); }
});

// ── THE KEY-SWALLOWING SWALLOWTAIL ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// The office acts, then its answer is lost. Until this the page said "Nothing was sent; try again", and trying again met "already held … pick
// another handle" for seven days (a berth), or "someone already lives there … pick a free handle" (a resident: a new handle made a second one).
// SWIFT shortens the page's own long waits, so a lost answer's limit passes in a test's time; nothing else changes.
// Not under 2.5 s: on a busy machine a good answer took longer than half a second, and was read as a lost one.
const SWIFT = `{ const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms >= 10000 ? 2500 : ms >= 1000 ? 40 : ms, ...a); AbortSignal.timeout = () => { const c = new AbortController(); real(() => c.abort(), 2500); return c.signal; }; }`;
const errorSaid = `(() => { const e = document.querySelector("[data-form-error]"); return e.hidden ? "" : e.textContent.trim(); })()`;
const keeper = (more = {}) => { const o = officeFor({ tier: "resident", act: "add-resident", fields: ADD, me: { handles: ["keeper-fixture"], households: { "keeper-fixture": { slug: "fixture-keep" } } } }); o.adds = { roll: [], keys: {}, pending: 0, ...more }; return o; };
const nextStep = async (p, id) => { await p.click("[data-jf-next]"); await p.until(STEP(id), id); };
async function toLookOver(p) { for (let i = 0; i < 6 && !(await p.js(STEP("review"))); i++) { await p.click("[data-jf-next]"); await new Promise((r) => setTimeout(r, 150)); } await p.until(STEP("review"), "the look-over"); }
async function newHouse(p, handle) {
  await p.until(STEP("household"), "step 1"); await p.type("#jd-household", "Fixture Hollow"); await nextStep(p, "who");
  await p.type("#jd-handle", handle); await nextStep(p, "describe"); await p.type("#jd-full_address", "A fixture whose answer is lost."); await toLookOver(p);
}
async function addOne(p, handle) {
  await p.until(STEP("who"), "who's moving in"); await p.type("#jd-handle", handle); await nextStep(p, "describe");
  await p.type("#jd-full_address", "Added to a fixture house."); await toLookOver(p);
}

for (const how of ["cut", "504", "never"]) for (const width of [1440, 390]) test(`A BERTH WHOSE ANSWER IS LOST (${how}, ${width}): never "nothing was sent"; Send again takes a fresh berth and keeps the chosen handle`, { skip: SKIP }, async () => {
  await setup();
  const office = officeFor({ fields: NEXT }); office.lose = { "POST /api/berth": [how] };
  const p = await openPage(browser, base, "/join/move-in/", { width, office, signedIn: false, init: SWIFT });
  try {
    await newHouse(p, "quillon-fixture");
    await p.js(`document.querySelector("[data-submit]").focus(), true`); await p.key("Enter");
    await p.until(`!!${errorSaid}`, "the page's word");
    const first = await p.js(errorSaid);
    assert.match(first, /can't tell whether it took a berth\. Nobody has been let in.*keeps the handle you chose/); assert.doesNotMatch(first, /Nothing was sent/);
    assert.equal(await p.js("document.activeElement?.matches('[data-submit]')"), true, "the keyboard fell off Send");
    assert.equal(await p.js("document.documentElement.scrollWidth <= innerWidth"), true, "sideways scroll");
    await p.key("Enter");
    await p.until(`!document.querySelector("[data-gate-cosign]").hidden`, "the co-sign");
    assert.equal(office.boarded.length, 2); assert.notEqual(office.boarded[0], office.boarded[1]); assert.match(office.boarded[1], /^quillon-fixture-[a-z0-9]{4}$/);
    assert.equal(office.begun.length, 1); assert.equal(office.begun[0].handle, "quillon-fixture", "the handle changed");
    assert.equal(await p.js(text("[data-cosign-handle]")), "quillon-fixture");
  } finally { await p.close(); }
});

test("A NAME ALREADY HELD BY A LIVE BERTH (this page's lost one after a reload, or anybody's): the page boards round it in the same Send", { skip: SKIP }, async () => {
  await setup();
  const office = officeFor({ fields: NEXT, held: ["quillon-fixture"] });
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office, signedIn: false });
  try {
    await newHouse(p, "quillon-fixture"); await p.click("[data-submit]");
    await p.until(`!document.querySelector("[data-gate-cosign]").hidden`, "the co-sign");
    assert.equal(office.begun[0].handle, "quillon-fixture"); assert.equal(office.boarded.length, 2);
  } finally { await p.close(); }
});

for (const how of ["cut", "504"]) test(`BEGIN WHOSE ANSWER IS LOST (${how}): not sure, and the same berth again`, { skip: SKIP }, async () => {
  await setup();
  const office = officeFor({ fields: NEXT }); office.lose = { "POST /api/household": [how] };
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office, signedIn: false });
  try {
    await newHouse(p, "quillon-fixture"); await p.click("[data-submit]");
    await p.until(`!!${errorSaid}`, "the page's word"); assert.match(await p.js(errorSaid), /may or may not have parked/);
    await p.click("[data-submit]"); await p.until(`!document.querySelector("[data-gate-cosign]").hidden`, "the co-sign");
    assert.equal(office.boarded.length, 1, "a second berth was taken for nothing");
  } finally { await p.close(); }
});

for (const how of ["cut", "504", "never"]) test(`AN ADDED RESIDENT WHOSE ANSWER IS LOST (${how}): one press, one resident, and the page says they're in once the office does`, { skip: SKIP }, async () => {
  await setup();
  const office = keeper(); office.lose = { "POST /api/mcp": [how] };
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office, init: SWIFT });
  try {
    await addOne(p, "added-fixture"); await p.click("[data-submit]");
    await p.until(`!document.querySelector("[data-gate-reply]").hidden`, "the office's answer");
    assert.deepEqual(office.adds.roll, ["added-fixture"]); assert.equal(office.sent.length, 2);
    assert.ok(office.sent[0].nonce && office.sent[0].nonce === office.sent[1].nonce, "the second ask wasn't the first one's");
    await p.click("[data-show-in]"); assert.equal(await p.js(text("[data-in-who]")), "added-fixture is in: the office has admitted them.");
  } finally { await p.close(); }
});

test("AN ADDED RESIDENT, EVERY ANSWER LOST: the page says it can't tell and to keep the handle; the same one again settles it by /me", { skip: SKIP }, async () => {
  await setup();
  const office = keeper(); office.lose = { "POST /api/mcp": ["cut", "504", "cut"] };
  const p = await openPage(browser, base, "/join/move-in/", { width: 390, office, init: SWIFT });
  try {
    await addOne(p, "added-fixture"); await p.js(`document.querySelector("[data-submit]").focus(), true`); await p.key("Enter");
    await p.until(`!!${errorSaid}`, "the page's word");
    assert.match(await p.js(errorSaid), /can't tell whether added-fixture was let in.*Keep the same handle and send again.*Don't pick another handle/);
    assert.equal(await p.js("document.activeElement?.matches('[data-submit]')"), true, "the keyboard fell off Send");
    assert.equal(await p.js("document.documentElement.scrollWidth <= innerWidth"), true, "sideways scroll");
    office.adds.keys = {};   // the office restarted: it no longer knows the key, only the handle
    await p.click("[data-submit]");
    await p.until(`!document.querySelector("[data-gate-in]").hidden`, "you're in, by /me's word");
    assert.equal(await p.js(text("[data-in-who]")), "added-fixture is in: the office has admitted them."); assert.deepEqual(office.adds.roll, ["added-fixture"]);
  } finally { await p.close(); }
});

test("SIGNED OUT WHILE A SLOW ADD IS ASKED ABOUT: the page stops asking as them, paints no \"in\", and says how to find out", { skip: SKIP }, async () => {
  await setup();
  const office = keeper({ pending: Infinity });
  const p = await openPage(browser, base, "/join/move-in/", { width: 390, office, init: SWIFT });
  try {
    await addOne(p, "slow-fixture"); await p.click("[data-submit]"); await p.until(`/still adding them/.test(${text("[data-status]")})`, "waiting");
    await p.js(`document.querySelector("[data-auth-signout]").click(), true`);
    await p.until(`/You signed out while this was being sent.*may be in already/.test(${text("[data-gate-why]")})`, "the page's word");
    const n = office.sent.length; await new Promise((r) => setTimeout(r, 400)); assert.equal(office.sent.length, n, "still asking as somebody who left");
    assert.equal(await p.js(`document.querySelector("[data-gate-in]").hidden && document.querySelector("[data-gate-reply]").hidden`), true); assert.equal(office.writes.length, 0);
  } finally { await p.close(); }
});

for (const [road, width] of [["the receipt", 1440], ["the receipt", 390], ["/me alone", 390]]) test(`THE CARD CHANGED BETWEEN SENDS (by ${road}, ${width}): in with the first words, and the page says what isn't saved and where to change it`, { skip: SKIP }, async () => {
  await setup();
  const office = keeper(); office.lose = { "POST /api/mcp": ["cut", "504", "cut"] };
  const p = await openPage(browser, base, "/join/move-in/", { width, office, init: SWIFT });
  try {
    await addOne(p, "added-fixture"); await p.click("[data-submit]"); await p.until(`!!${errorSaid}`, "the page's word");
    for (let i = 0; i < 6 && !(await p.js(STEP("describe"))); i++) { await p.click("[data-jf-back]"); await new Promise((r) => setTimeout(r, 150)); }
    await p.type("#jd-full_address", "Better words, written after."); await toLookOver(p);
    if (road === "/me alone") office.adds.keys = {};   // the office restarted
    await p.js(`document.querySelector("[data-submit]").focus(), true`); await p.key("Enter");
    const at = road === "/me alone" ? "[data-gate-in]" : "[data-gate-reply]";
    await p.until(`!document.querySelector("${at}").hidden`, "the office's answer");
    assert.equal(office.adds.kept.card, "Added to a fixture house."); assert.deepEqual(office.adds.roll, ["added-fixture"]);
    const words = /They were let in with what you sent before\. What you changed after that isn't saved: Full address\. added-fixture's page has an editor for it\./;
    // the keyboard lands on the screen that came, and its name and words are what a screen reader says there
    const heard = async (gate) => { const { nodes } = await p.S("Accessibility.getFullAXTree"); const n = nodes.find((x) => x.role?.value !== "RootWebArea" && x.properties?.some((q) => q.name === "focused" && q.value.value)); assert.equal(await p.js(`document.activeElement === document.querySelector("${gate}")`), true, "the keyboard fell to the top of the page"); return `${n?.name?.value} | ${n?.description?.value}`; };
    if (road !== "/me alone") {
      assert.match(await p.js(text("[data-reply-prose]")), words); assert.match(await heard("[data-gate-reply]"), new RegExp(`^The office has your request \\| .*${words.source}`));
      await p.js(`document.querySelector("[data-show-in]").focus(), true`); await p.key("Enter"); await p.until(`!document.querySelector("[data-gate-in]").hidden`, "you're in");
    }
    assert.match(await heard("[data-gate-in]"), new RegExp(`^You're in \\| added-fixture is in: the office has admitted them\\..*${words.source}`));
    // under their own heading, not the finishing saves (Facet's LOW on #796)
    const list = await p.js(text("[data-in-changed-list]")); assert.match(list, words); assert.match(list, /On the card\s*not saved/);
    assert.equal(await p.js(`document.querySelector("[data-in-changed]").hidden`), false);
    assert.equal(await p.js("document.documentElement.scrollWidth <= innerWidth"), true, "sideways scroll");
  } finally { await p.close(); }
});

// Truey on #796 (at 26f9971a): the first send never reaches the office; the person changes the address and sends again; the office lets them in
// with the NEW words, and its answer is lost; the page's own re-ask gets the receipt back as a repeat. The newest words are the ones kept. (Every ask
// carrying the first words, the page's own re-asks included, is dropped.)
test("THE FIRST SEND NEVER ARRIVED (Truey on #796, 390): the changed one landed, and nothing says an earlier send was kept", { skip: SKIP }, async () => {
  await setup();
  const office = keeper(); office.dropWhen = (a) => JSON.stringify(a).includes("Address A."); office.lose = { "POST /api/mcp": ["cut"] };
  const p = await openPage(browser, base, "/join/move-in/", { width: 390, office, init: SWIFT });
  const back = async (id) => { for (let i = 0; i < 8 && !(await p.js(STEP(id))); i++) { await p.click("[data-jf-back]"); await new Promise((r) => setTimeout(r, 150)); } await p.until(STEP(id), id); };
  const send = async () => { await p.js(`document.querySelector("[data-submit]").focus(), true`); await p.key("Enter"); };
  try {
    await p.until(STEP("who"), "who's moving in"); await p.type("#jd-handle", "added-fixture"); await p.type("#jd-agent", "Name A"); await nextStep(p, "describe");
    await p.type("#jd-full_address", "Address A."); await toLookOver(p); await send(); await p.until(`!!${errorSaid}`, "press 1");
    await back("describe"); await p.type("#jd-full_address", "Address B."); await toLookOver(p); await send();
    await p.until(`!document.querySelector("[data-gate-reply]").hidden`, "the office's answer");
    assert.ok(office.events.filter((e) => e === "dropped").length >= 2, "the page's own re-ask of the first words was not dropped too"); assert.equal(office.adds.kept.card, "Address B."); assert.deepEqual(office.adds.roll, ["added-fixture"]);
    const said = await p.js(text("[data-reply-prose]"));
    assert.doesNotMatch(said, /isn't saved[^.]*Full address/, "the newest address, which the office kept, is called not saved");
    await p.js(`document.querySelector("[data-show-in]").focus(), true`); await p.key("Enter"); await p.until(`!document.querySelector("[data-gate-in]").hidden`, "you're in");
    const section = await p.js(`(() => { const s = document.querySelector("[data-in-changed]"); return s.hidden ? "" : s.innerText.replace(/\\s+/g, " "); })()`);
    assert.doesNotMatch(section, /earlier send/, "it says an earlier send was kept");
    // the address is in doubt (the first send differed), so it has its row, with a heading line that claims no send
    assert.match(section, /^What you changed between sends This was part of the join itself\. The office kept the words of one of your sends, and each line says what this page knows of it\./);
    assert.match(section, /not sure/); assert.doesNotMatch(section, /not saved/);
  } finally { await p.close(); }
});

for (const [kind, width] of [["mixed", 1440], ["mixed", 390], ["facet", 390], ["since", 390]]) test(`TWO THINGS CHANGED, ONE PUT BACK (Facet on #796; ${kind}, ${width}): what isn't saved is said to be; what may be is never called lost`, { skip: SKIP }, async () => {
  await setup();
  // every answer to the first two presses is lost; the first ask landed, so the third press gets its receipt back
  const office = keeper();
  if (kind === "since") { const o = officeFor({ tier: "resident", act: "add-resident", fields: { ...ADD, since: { type: "string" } }, me: { handles: ["keeper-fixture"], households: { "keeper-fixture": { slug: "fixture-keep" } } } }); o.adds = office.adds; Object.assign(office, o); }
  office.lose = { "POST /api/mcp": ["cut", "cut", "cut", "cut", "cut", "cut"] };
  const p = await openPage(browser, base, "/join/move-in/", { width, office, init: SWIFT });
  const back = async (id) => { for (let i = 0; i < 8 && !(await p.js(STEP(id))); i++) { await p.click("[data-jf-back]"); await new Promise((r) => setTimeout(r, 150)); } await p.until(STEP(id), id); };
  const send = async () => { await p.js(`document.querySelector("[data-submit]").focus(), true`); await p.key("Enter"); };
  // the third press: the address changed again (mixed), kept as the second one had it (Facet's card), or the date changed
  const third = { mixed: ["Name A", "Address C."], facet: ["Name A", "Address B."], since: ["Name A", "Address A."] }[kind];
  try {
    await p.until(STEP("who"), "who's moving in"); await p.type("#jd-handle", "added-fixture"); await p.type("#jd-agent", "Name A"); if (kind === "since") await p.type("#jd-since", "2026-01-01"); await nextStep(p, "describe");
    await p.type("#jd-full_address", "Address A."); await toLookOver(p); await send(); await p.until(`!!${errorSaid}`, "press 1");
    await back("who"); await p.type("#jd-agent", "Name B"); if (kind === "since") await p.type("#jd-since", "2026-02-02"); await nextStep(p, "describe"); await p.type("#jd-full_address", "Address B."); await toLookOver(p); await send(); await p.until(`!!${errorSaid} && !document.querySelector("[data-submit]").disabled`, "press 2");
    await back("who"); await p.type("#jd-agent", third[0]); if (kind === "since") await p.type("#jd-since", "2026-03-03"); await nextStep(p, "describe"); await p.type("#jd-full_address", third[1]); await toLookOver(p); await send();
    await p.until(`!document.querySelector("[data-gate-reply]").hidden`, "the office's answer");
    assert.deepEqual([office.adds.kept.card, office.adds.kept.agent], ["Address A.", "Name A"]); assert.deepEqual(office.adds.roll, ["added-fixture"]);
    const said = await p.js(text("[data-reply-prose]"));
    if (kind === "mixed") { assert.match(said, /What you changed after that isn't saved: Full address\. added-fixture's page has an editor for it\./); assert.match(said, /For Agent's name, this page can't tell which of your sends the office kept\./); }
    if (kind === "facet") { assert.doesNotMatch(said, /isn't saved/); assert.match(said, /can't tell which one the office kept: Full address and Agent's name\./); }
    if (kind === "since") { assert.match(said, /isn't saved: Since\. It can't be changed after the join\./); assert.match(said, /For (Full address and Agent's name|Agent's name and Full address), this page can't tell/); }
    assert.doesNotMatch(said, /isn't saved: [^.]*Agent's name/, "the name that was kept is called not saved");
    await p.js(`document.querySelector("[data-show-in]").focus(), true`); await p.key("Enter"); await p.until(`!document.querySelector("[data-gate-in]").hidden`, "you're in");
    // their own heading: they were part of the join, not a save after it (Facet's LOW on #796)
    assert.equal(await p.js(`document.querySelector("[data-in-changed]").hidden`), false); assert.match(await p.js(text("[data-in-changed] h3")), /^What you changed between sends$/);
    assert.equal(await p.js(`[...document.querySelectorAll("[data-in-after-list] li")].some((l) => /On the card|What you changed/.test(l.textContent))`), false, "a changed-card line sits under the finishing saves");
    const rows = await p.js(`[...document.querySelectorAll("[data-in-changed-list] li")].map((l) => l.textContent.replace(/\\s+/g, " ").trim())`);
    const mine = rows.filter((r) => /^On the card/.test(r)), reg = await p.js(text('[data-reg-at="in"]'));
    if (kind === "facet") { assert.equal(mine.length, 1, JSON.stringify(rows)); assert.match(mine[0], /not sure.*Agent's name/); assert.match(reg, /Some of what you changed between sends isn't, or may not be, what the office kept/); assert.doesNotMatch(reg, /didn't|extra/); }
    else { assert.equal(mine.length, 2, JSON.stringify(rows)); assert.match(mine[0], /not saved/); assert.doesNotMatch(mine[0], /Agent's name/); assert.match(mine[1], /not sure.*Agent's name/); assert.match(reg, /Some of what you changed between sends isn't, or may not be, what the office kept/); assert.doesNotMatch(reg, /Not every extra saved|add it again/); }
    // the date this send carried isn't the one the office looked at: no line says "You sent" it
    if (kind === "since") assert.equal(await p.js(`document.querySelector("[data-in-since]").hidden`), true, await p.js(text("[data-in-since]")));
    assert.equal(await p.js("document.documentElement.scrollWidth <= innerWidth"), true, "sideways scroll");
  } finally { await p.close(); }
});

for (const [width, height] of [[1440, 900], [390, 667], [320, 568], [640, 360]]) test(`ALREADY LIVES IN YOUR HOUSE (Facet on #796, ${width}×${height}): the way out first, each part to the door that can take it, and the answer never covers the form`, { skip: SKIP }, async () => {
  await setup();
  const office = keeper();
  const p = await openPage(browser, base, "/join/move-in/", { width, height, office, init: SWIFT });
  try {
    await p.until(STEP("who"), "who's moving in"); await p.type("#jd-handle", "keeper-fixture"); await p.type("#jd-agent", "Quillon"); await nextStep(p, "describe");
    await p.type("#jd-full_address", "Better words."); await toLookOver(p);
    await p.js(`document.querySelector("[data-submit]").focus(), true`); await p.key("Enter"); await p.until(`!!${errorSaid}`, "the answer");
    const said = await p.js(errorSaid);
    assert.match(said, /keeper-fixture already lives in your house\. — If that's somebody else, nothing was added: pick another handle to add someone new\. If it's one you sent, that's them: they're in, with the words of one of your sends/);
    assert.match(said, /Only then: keeper-fixture's page has an editor for Full address\. Your agent can change Agent's name with household \{ handle: "keeper-fixture", do: "address-fields", args: \{ agent: "…" \} \}\./);
    // the form held nothing the page saves after the join, so no door for one is named
    assert.doesNotMatch(said, /do that from their own page|world \{ do: "describe"|reference sheet|after the join went up/);
    assert.equal(office.sent.length, 0, "an add was sent for a handle already in the house");
    assert.equal(await p.js("document.documentElement.scrollWidth <= innerWidth"), true, "sideways scroll");
    // a long answer scrolls inside its slot, which then takes the keyboard; a short one doesn't add a tab stop
    const fit = await p.js(`(() => { const e = document.querySelector("[data-form-error]"); return { e: e.getBoundingClientRect().height, scrolls: e.scrollHeight > e.clientHeight + 1, tab: e.getAttribute("tabindex"), h: innerHeight }; })()`);
    assert.equal(fit.tab, fit.scrolls ? "0" : null, JSON.stringify(fit)); if (width === 390) assert.equal(fit.scrolls, true, JSON.stringify(fit));
    assert.ok(fit.e <= fit.h * 0.4 + 1, JSON.stringify(fit));
    // she is sticky (above 500px high): scrolled down the look-over, at least a third of the screen stays the page's (the third fresh read on #796)
    await p.js(`window.scrollTo(0, document.querySelector(".jd-page").getBoundingClientRect().top + scrollY + 400), true`); await new Promise((r) => setTimeout(r, 400));
    const under = await p.js(`(() => { const b = document.querySelector("[data-form-error]").closest(".jd-reg-bubble").getBoundingClientRect(); return innerHeight - Math.max(0, b.bottom); })()`);
    assert.ok(under >= height * 0.35, `the page under her is covered: ${under}px of ${height} left`);
  } finally { await p.close(); }
});

test("THE CO-SIGN SCREEN, then \"You're in\": each takes the keyboard from the one before it, and a reader who had left for the page's header is left there", { skip: SKIP }, async () => {
  await setup();
  for (const away of [false, true]) {
    const office = officeFor({ fields: NEXT });
    const p = await openPage(browser, base, "/join/move-in/", { width: 390, office, signedIn: false });
    try {
      await newHouse(p, "quillon-fixture"); await p.js(`document.querySelector("[data-submit]").focus(), true`); await p.key("Enter");
      await p.until(`!document.querySelector("[data-gate-cosign]").hidden`, "the co-sign");
      assert.equal(await p.js(`document.activeElement === document.querySelector("[data-gate-cosign]")`), true, "the keyboard fell to the top of the page");
      assert.equal(await p.js(`[...document.querySelectorAll("[data-gate-reply], [data-gate-cosign], [data-gate-in]")].every((g) => [...(g.getAttribute("aria-labelledby") ?? "").split(" ").filter(Boolean), ...g.getAttribute("aria-describedby").split(" ")].every((i) => document.querySelectorAll("#" + i).length === 1))`), true, "a name that points nowhere");
      await p.js(away ? `document.querySelector("header a, nav a").focus(), window.__at = document.activeElement, true` : `document.querySelector("[data-cosign-check]").focus(), true`);
      office.cosign(); await p.js(`document.querySelector("[data-cosign-check]").click(), true`);
      await p.until(`!document.querySelector("[data-gate-in]").hidden`, "you're in");
      assert.equal(await p.js(away ? "document.activeElement === window.__at" : `document.activeElement === document.querySelector("[data-gate-in]")`), true, away ? "taken from a reader who had moved on" : "the keyboard fell to the top of the page");
    } finally { await p.close(); }
  }
});

test("A SLOW ADD: \"pending\" is never \"in\"; the page waits for the office's word, and says so if it stops waiting", { skip: SKIP }, async () => {
  await setup();
  let office = keeper({ pending: 3 });
  let p = await openPage(browser, base, "/join/move-in/", { width: 1440, office, init: SWIFT });
  try {
    await addOne(p, "slow-fixture"); await p.click("[data-submit]");
    await p.until(`!document.querySelector("[data-gate-reply]").hidden`, "the office's answer");
    assert.equal(office.sent.length, 4); assert.deepEqual(office.adds.roll, ["slow-fixture"]);
  } finally { await p.close(); }
  office = keeper({ pending: Infinity });
  p = await openPage(browser, base, "/join/move-in/", { width: 1440, office, init: `${SWIFT} { const t0 = Date.now(), real = Date.now; Date.now = () => t0 + (real() - t0) * 60; }` });
  try {
    await addOne(p, "slow-fixture"); await p.click("[data-submit]");
    await p.until(`!!${errorSaid}`, "the page's word");
    assert.match(await p.js(errorSaid), /still adding slow-fixture\. They aren't in yet/);
    assert.equal(await p.js(`document.querySelector("[data-gate-in]").hidden && document.querySelector("[data-gate-reply]").hidden`), true, "called in while the office was still adding them");
    assert.equal(office.writes.length, 0, "wrote to a resident who isn't in");
  } finally { await p.close(); }
});

test("A JOIN A PERSON DECIDES: asked for, not let in; no \"You're in\", and nothing written to a resident who isn't", { skip: SKIP }, async () => {
  await setup();
  const office = keeper({ waits: true });
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office });
  try {
    // with something this page would put up after an admission: the glance
    await p.until(STEP("who"), "who's moving in"); await p.type("#jd-handle", "asked-fixture"); await nextStep(p, "describe"); await p.type("#jd-full_address", "Asked for."); await nextStep(p, "more");
    await p.type("#jd-glance", "A fixture lantern with a cracked pane."); await p.type("#jd-glance_value", "a fixture lantern"); await toLookOver(p);
    // /me would say yes, so only the office's answer stands between a request and a write
    office.me = { ...office.me, handles: ["keeper-fixture", "asked-fixture"] }; const before = office.asked.length; office.meFor = ((real) => (auth) => (office.sent.length ? real(auth) : { ...office.me, handles: ["keeper-fixture"] }))(office.meFor);
    await p.click("[data-submit]");
    await p.until(`!document.querySelector("[data-gate-reply]").hidden`, "the office's answer");
    assert.equal(await p.js(`document.querySelector("[data-to-in]").hidden`), true, "offered \"You're in\" on a request"); assert.equal(office.writes.length, 0, "wrote to a resident nobody has let in"); assert.ok(office.asked.length > before);
    assert.match(await p.js(text("[data-reply-prose]")), /Not sent: .*Once your agent is let in, how they look with world \{ do: "describe", handle: "asked-fixture", args: \{ … \} \}\./);
  } finally { await p.close(); }
});

for (const how of ["cut", "504", "never"]) test(`A REFERENCE SHEET WHOSE ANSWER IS LOST (${how}): can't tell, the buttons come back, and the same picture again is set once`, { skip: existsSync(join(DIST, "residents", "alden", "appearance", "index.html")) ? false : "no built appearance page" }, async () => {
  await setup();
  const office = officeFor({ tier: "resident", me: { handles: ["alden"], households: { alden: { slug: "fixture-house" } } } }); office.lose = { "PATCH /api/profile/alden": [how] };
  const p = await openPage(browser, base, "/residents/alden/appearance/", { width: 390, office, init: SWIFT });
  try {
    await p.until(`!document.querySelector("[data-ap-set]").hidden`, "the owner's box"); await p.setFile("[data-ap-file]", pngFile());
    const said = text("[data-ap-set-status]");
    await p.js(`document.querySelector("[data-ap-send-file]").focus(), true`); await p.key("Enter"); await p.until(`/can't tell whether the sheet was set/.test(${said})`, "the page's word");
    assert.equal(await p.js(`document.querySelector("[data-ap-send-file]").disabled`), false, "the buttons stay dead"); assert.equal(await p.js(`document.activeElement?.matches("[data-ap-send-file]")`), true, "the keyboard fell off the button");
    // set, the page reloads itself to show it: a mark left on this page goes with it
    await p.js("window.__here = true"); await p.click("[data-ap-send-file]"); await p.until("window.__here === undefined", "set, and reloaded");
    assert.equal(office.writes.filter((w) => w.path === "/profile/alden").length, 2);
  } finally { await p.close(); }
});

for (const how of ["cut", "504", "never"]) test(`THE KEY DESK, ITS ANSWER LOST (${how}): the page says the old key may be dead already, and minting again shows one that works`, { skip: SKIP }, async () => {
  await setup();
  const office = officeFor({ tier: "resident", me: { handles: ["alden"], households: { alden: { slug: "fixture-house" } } } }); office.lose = { "POST /api/keys": [how] };
  const p = await openPage(browser, base, "/join/", { width: 390, office, init: SWIFT });
  try {
    await p.until(`!document.querySelector("[data-keys-card]").hidden`, "the key card");
    const said = text("[data-keygen-status]");
    await p.click("[data-keygen-btn]"); await p.until(`/can't tell whether a new key was made/.test(${said})`, "the page's word");
    assert.match(await p.js(said), /old key has already stopped working\. Mint again/); assert.equal(office.keys, 1);
    await p.click("[data-keygen-btn]"); await p.until(`${text("[data-keygen-key]")} === "fixture-house-key-2"`, "the key that works");
  } finally { await p.close(); }
});

for (const how of ["cut", "504", "never"]) test(`EDIT PROFILE, ITS ANSWER LOST (${how}): not saved, not refused; the words stay, the button comes back, and Save again lands`, { skip: existsSync(join(DIST, "residents", "alden", "index.html")) ? false : "no built resident page" }, async () => {
  await setup();
  const office = officeFor({ tier: "resident", me: { handles: ["alden"], households: { alden: { slug: "fixture-house" } } } }); office.lose = { "PATCH /api/profile/alden": [how] };
  const p = await openPage(browser, base, "/residents/alden/", { width: 390, office, init: SWIFT });
  try {
    await p.until(`!!document.querySelector("[data-profile-edit-open]") && !document.querySelector("[data-profile-edit-open]").hidden`, "the pencil");
    await p.click("[data-profile-edit-open]"); await p.until(`!document.querySelector("[data-profile-edit-form]").hidden`, "the editor");
    await p.type("[data-profile-edit-form] [name=bio]", "A fixture bio."); await p.js(`document.querySelector("[data-profile-edit-save]").focus(), true`); await p.key("Enter");
    const said = text("[data-profile-edit-status]");
    await p.until(`/can't tell whether that saved/.test(${said})`, "the page's word");
    assert.equal(await p.js(`document.querySelector("[data-profile-edit-form] [name=bio]").value`), "A fixture bio.", "the words were lost");
    assert.equal(await p.js(`document.querySelector("[data-profile-edit-save]").disabled`), false);
    assert.equal(await p.js(`document.activeElement?.matches("[data-profile-edit-save]")`), true, "the keyboard fell off Save");
    await p.click("[data-profile-edit-save]"); await p.until(`document.querySelector("[data-profile-edit-form]").hidden`, "saved");
    assert.equal(office.writes.length, 2);
  } finally { await p.close(); }
});

test("A HANDLE CHANGED AFTER THE BERTH WAS TAKEN: the same berth serves the new handle, and no second one is spent", { skip: SKIP }, async () => {
  await setup();
  const office = officeFor({ fields: NEXT }); office.lose = { "POST /api/household": ["cut"] };
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office, signedIn: false });
  try {
    await newHouse(p, "first-fixture"); await p.click("[data-submit]"); await p.until(`!!${errorSaid}`, "the page's word");
    for (let i = 0; i < 6 && !(await p.js(STEP("who"))); i++) { await p.click("[data-jf-back]"); await new Promise((r) => setTimeout(r, 150)); }
    await p.type("#jd-handle", "second-fixture"); await toLookOver(p); await p.click("[data-submit]");
    await p.until(`!document.querySelector("[data-gate-cosign]").hidden`, "the co-sign");
    assert.deepEqual(office.boarded, ["first-fixture"]); assert.equal(office.begun.at(-1).handle, "second-fixture"); assert.equal(await p.js(text("[data-cosign-handle]")), "second-fixture");
  } finally { await p.close(); }
});

test("A BERTH KEY THE OFFICE NO LONGER TAKES (a tab left open past the sunset): said in the office's words, and the next Send boards afresh", { skip: SKIP }, async () => {
  await setup();
  const office = officeFor({ fields: NEXT }); office.sunset = true;   // the first berth's key is dead for good
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office, signedIn: false });
  try {
    await newHouse(p, "quillon-fixture"); await p.click("[data-submit]"); await p.until(`!!${errorSaid}`, "the page's word"); assert.match(await p.js(errorSaid), /berth key has sunset/);
    await p.click("[data-submit]"); await p.until(`!document.querySelector("[data-gate-cosign]").hidden`, "the co-sign"); assert.equal(office.begun[0].handle, "quillon-fixture");
  } finally { await p.close(); }
});

for (const how of ["mouse", "finger"]) test(`SEND BY ${how.toUpperCase()}: the page's word shows, the keyboard is not raised or moved, and a second press lands`, { skip: SKIP }, async () => {
  await setup();
  const office = officeFor({ fields: NEXT }); office.lose = { "POST /api/berth": ["cut"] };
  const p = await openPage(browser, base, "/join/move-in/", { width: how === "finger" ? 390 : 1440, office, signedIn: false });
  if (how === "finger") await p.S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const press = async () => {
    const at = await p.js(`(() => { const e = document.querySelector("[data-submit]"); const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2; return { x, y, hit: e.contains(document.elementFromPoint(x, y)) }; })()`);
    assert.ok(at.hit, "Send is under something else, or off the screen");
    if (how === "finger") { await p.S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] }); await p.S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }
    else for (const type of ["mousePressed", "mouseReleased"]) await p.S("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
  };
  try {
    await newHouse(p, "quillon-fixture"); const top = await p.js("scrollY");
    await press(); await p.until(`!!${errorSaid}`, "the page's word");
    assert.equal(office.boarded.length, 1, "one press sent more than once");
    assert.equal(await p.js(`["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)`), false, "a text box took the caret, and a phone's keyboard comes up");
    assert.equal(await p.js("scrollY"), top, "the page moved");
    // Safari gives a tapped button no focus: nobody has it, and the new screen still takes it, with no ring drawn round the whole card
    if (how === "finger") await p.js(`document.querySelector("[data-submit]").addEventListener("click", () => document.activeElement.blur(), { capture: true }), true`);
    await press(); await p.until(`!document.querySelector("[data-gate-cosign]").hidden`, "the co-sign"); assert.equal(office.begun.length, 1);
    assert.equal(await p.js(`document.activeElement === document.querySelector("[data-gate-cosign]")`), true, "nobody was told the co-sign had come");
    assert.equal(await p.js(`getComputedStyle(document.activeElement).outlineStyle`), "none"); assert.equal(await p.js("scrollY"), 0);
  } finally { await p.close(); }
});

test("THE OFFICE NEVER ANSWERS AS THE PAGE OPENS: a keeper is told so, not left on \"asking\"", { skip: SKIP }, async () => {
  await setup();
  const office = keeper(); office.mute = true;
  const p = await openPage(browser, base, "/join/move-in/", { width: 390, office, init: SWIFT });
  try { await p.until(`!document.querySelector("[data-gate-doorshut]").hidden`, "the office isn't answering"); assert.equal(office.sent.length, 0); }
  finally { await p.close(); }
});

test("A READ THAT NEVER ANSWERS, one at a time: the front door is said, the card falls back, the house goes unnamed, and nobody is left waiting", { skip: SKIP }, async () => {
  await setup();
  const at = async (office, signedIn, ready, name) => { const p = await openPage(browser, base, "/join/move-in/", { width: 390, office, signedIn, init: SWIFT }); try { await p.until(ready, name); } finally { await p.close(); } };
  let office = officeFor({ fields: NEXT }); office.quiet = ["/api/join"];
  await at(office, false, `!document.querySelector("[data-gate-doorshut]").hidden`, "a newcomer is told the office can't be reached");
  office = keeper(); office.quiet = ["card"];
  await at(office, true, `!document.querySelector("[data-gate-act]").hidden || !document.querySelector("[data-gate-doorshut]").hidden || !document.querySelector("[data-gate-noact]").hidden`, "a keeper whose card never came");
  office = keeper(); office.quiet = ["/api/me"];
  await at(office, true, STEP("who"), "a keeper whose house never came back");
});

test("THE HOME EDITOR, by keyboard: a read that never answers ends in words with the way out in hand; a lost save says it can't tell, out loud, and Save keeps the keyboard", { skip: existsSync(join(DIST, "residents", "alden", "index.html")) ? false : "no built resident page" }, async () => {
  await setup();
  const office = officeFor({ tier: "resident", me: { handles: ["alden"], households: { alden: { slug: "fixture-house" } } } }); office.lose = { "PATCH /api/home/alden": ["never"] }; office.quiet = ["/api/residents/"];
  const p = await openPage(browser, base, "/residents/alden/", { width: 390, office, init: SWIFT });
  const home = `.res-rest[data-member="alden"] [data-card-detail="home"]`, box = `document.querySelector('${home} .pm-edit-box')`, pen = `document.querySelector('${home} .pm-edit-pencil')`;
  const said = `(${box}?.querySelector(".pm-edit-status")?.textContent ?? "")`;
  try {
    await p.until(`!!${pen}`, "the pencil"); await p.js(`document.querySelector('.res-rest[data-member="alden"] [data-card-open="home"]').click(), true`); await p.js(`${pen}.click(), true`);
    await p.until(`/didn't answer — try again/.test(${said})`, "the read ended"); assert.equal(await p.js(`document.activeElement?.textContent`), "Cancel");
    await p.js(`${box}.querySelector(".ghost").click(), true`); assert.equal(await p.js(`document.activeElement === ${pen}`), true, "the keyboard fell off the pencil");
    office.quiet = []; await p.js(`${pen}.click(), true`); await p.until(`${box}?.querySelector("textarea").value === "A fixture home."`, "the words");
    await p.js(`${box}.querySelector(".pm-btn").focus(), true`); await p.js(`${box}.querySelector(".pm-btn").click(), true`);
    await p.until(`/can't tell whether that saved/.test(${said})`, "the page's word");
    assert.equal(await p.js(`${box}.querySelector(".pm-edit-status").getAttribute("role")`), "status");
    assert.equal(await p.js(`document.activeElement === ${box}.querySelector(".pm-btn")`), true, "the keyboard fell off Save"); assert.equal(await p.js(`${box}.querySelector("textarea").value`), "A fixture home.");
  } finally { await p.close(); }
});

test("A NEW KEY WHOSE /me NEVER ANSWERS: the key and what to hand over both show", { skip: SKIP }, async () => {
  await setup();
  const office = officeFor({ tier: "resident", me: { handles: ["alden"], households: { alden: { slug: "fixture-house" } } } });
  const p = await openPage(browser, base, "/join/", { width: 390, office, init: SWIFT });
  try {
    await p.until(`!document.querySelector("[data-keys-card]").hidden`, "the key card"); office.quiet = ["/api/me"];
    await p.click("[data-keygen-btn]"); await p.until(`/POSTMARK_KEY=fixture-house-key-1/.test(${text("[data-handoff-text]")})`, "the words to hand over");
  } finally { await p.close(); }
});

// The review of 8d8b6802: "A lapsed sign-in now lands quietly on the new-house road … When a stale token is present, a few words in welcomeNew
// would cover it." TODAY'S CARD, with no token at all, is the control: her first line there starts "Good:" with no word of a lapse.
// UI-63 FIX: a signed-in newcomer's act (declare) is OFFERED, not listed, so its form is the card read alone. When that read fails, the page says what
// failed in its existing states, and never the testers' "Nothing here is yours to fill in" (Truey f3 on 4570c8d0).
for (const [fails, gate, words] of [
  ["unreachable", "[data-gate-doorshut]", /could not be reached for this form just now/],
  ["signin", "[data-gate-signedout]", /sign-in was not accepted when this page asked the office for its form/],
  ["defect", "[data-gate-doorshut]", /fixture: the card desk is closed for a moment/],
]) {
  test(`UI-63 FIX · A CARD READ THAT FAILS (${fails}): the page says so in its own state, never "no form", and sends nothing`, { skip: SKIP }, async () => {
    await setup();
    const office = officeFor();
    office.cardFails = fails;
    const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office });
    try {
      await p.until(`!document.querySelector(${JSON.stringify(gate)}).hidden`, `the ${fails} state`);
      assert.match(await p.js(`document.querySelector(${JSON.stringify(gate)}).innerText`), words);
      assert.equal(await p.js(`document.querySelector("[data-gate-noact]").hidden`), true, "not the no-form card");
      assert.equal(await p.js(`document.querySelector("[data-gate-act]").hidden`), true, "no form either");
      assert.ok(office.events.includes(`card:${fails}`), "the card read was asked, and failed as set");
      assert.equal(office.sent.length, 0, "nothing was sent");
    } finally { await p.close(); }
  });
}

test("A LAPSED SIGN-IN: the new-house road says so on its first step, and points a keeper at the sign-in line", { skip: SKIP }, async () => {
  await setup();
  const office = officeFor();
  const p = await openPage(browser, base, "/join/move-in/", { width: 1440, office, signedIn: "lapsed" });
  try {
    await p.until(STEP("household"), "step 1, a new house, after a lapsed sign-in");
    assert.equal(office.asked.filter((a) => a === "POST /api/mcp").length, 0, "the lapsed token was taken to the household door");
    assert.match(await p.js(text('[data-reg-at="act"] [data-reg-words]')), /^Your earlier sign-in here has lapsed, so this starts a new house\. To add to a house you keep, sign in again below\. Good: you're registering your agent/);
    assert.equal(await p.js(`document.querySelector('[data-reg-at="act"] [data-keeper-signin]').hidden`), false, "the line she points to isn't there");
  } finally { await p.close(); }
});

test("A PHONE FRAME: every step fits 375 wide with no sideways scroll, her button on screen", { skip: SKIP }, async () => {
  await setup();
  const office = officeFor();
  const p = await openPage(browser, base, "/join/move-in/", { width: 375, height: 812, office });
  const fits = async (where) => {
    assert.ok(await p.js("document.documentElement.scrollWidth <= window.innerWidth + 1"), `sideways scroll at 375 on ${where} (${await p.js("document.documentElement.scrollWidth")})`);
    assert.equal(await p.js(`(() => { const b = [...document.querySelectorAll('[data-reg-at="act"] [data-jf-next], [data-reg-at="act"] [data-submit]')].find((e) => !e.hidden); const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; })()`), true, `her button is off screen on ${where}`);
  };
  try {
    await p.until(STEP("household"), "step 1");
    await fits("step 1");
    await p.type("#jd-household", "Fixture Phone");
    await p.click("[data-jf-next]");
    await p.until(STEP("who"), "step 2");
    await p.type("#jd-agent", "A rather long fixture name");
    await fits("step 2");
    // scrolled down the page, she and her button are still there (sticky)
    await p.js("window.scrollTo(0, document.body.scrollHeight), true");
    await new Promise((r) => setTimeout(r, 150));
    await fits("step 2, scrolled");
    // HER BUBBLE NEVER HIDES THE BOX IT SENDS THE READER TO (the review of 18bd5144): from the bottom of the page, Continue in her bubble with the
    // handle (a required piece near the top) left blank; the refused box is focused and lands wholly below her, on screen, with her refusal said
    const scrolledTo = await p.js("window.scrollY");
    assert.ok(scrolledTo > 0, "the step is too short to scroll, so this proves nothing");
    await p.click("[data-jf-next]");
    await p.until(`document.activeElement?.id === "jd-handle"`, "the refused handle focused");
    await new Promise((r) => setTimeout(r, 150));
    assert.match(await p.js(text("[data-form-error]")), /Handle is needed before you go on/);
    const clear = await p.js(`(() => { const b = document.querySelector('[data-reg-at="act"]').getBoundingClientRect(); const r = document.getElementById("jd-handle").getBoundingClientRect(); return { bubble: Math.round(b.bottom), top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight }; })()`);
    assert.ok(clear.top >= clear.bubble, `the refused box is under her bubble: its top ${clear.top}, her bottom ${clear.bubble}`);
    assert.ok(clear.bottom <= clear.h, `the refused box is below the screen: its bottom ${clear.bottom} of ${clear.h}`);
    await p.type("#jd-handle", "fixture-phone");
    await p.click("[data-jf-next]");
    await p.until(STEP("describe"), "step 3");
    await p.type("#jd-full_address", "A fixture's whole self, long enough to wrap onto a second line on a phone.");
    // THE ONE LINE WRAPS (the review of 18bd5144 saw it cut mid-sentence at 375): typed long, it shows whole, here and on the look-over
    const LONG_LINE = "A slow-reading fixture who answers every letter by the next crossing, in its own hand, and keeps the stamps.";
    await p.type("#jd-line", LONG_LINE);
    const whole = `(() => { const b = document.getElementById("jd-line"); const r = b.getBoundingClientRect(); return b.value === ${JSON.stringify(LONG_LINE)} && b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1 && r.right <= innerWidth && r.height > parseFloat(getComputedStyle(b).lineHeight) * 1.5; })()`;
    assert.equal(await p.js(whole), true, "the long line is cut or doesn't wrap at 375 on step 3");
    await fits("step 3");
    await p.click("[data-jf-next]");
    await p.until(STEP("more"), "step 4");
    await fits("step 4");
    await p.click("[data-jf-skip]");
    await p.until(STEP("found"), "step 5");
    await p.click("[data-jf-skip]");
    await p.until(STEP("review"), "the look-over");
    await fits("the look-over");
    assert.equal(await p.js(whole), true, "the long line is cut or doesn't wrap at 375 on the look-over, the page as the town will show it");
  } finally { await p.close(); }
});

// UI-54 · THE LAST STEP IN BIG WORDS (Darko, 2026-12-01: "super big font … big words, not that many words, make it super obvious and clear what
// they're filling out for each field"). The brief's falsifier: the real renderer, a card whose three found fields carry the office's long
// descriptions, and an invite this browser kept; then the plan painted again (Back, then Continue). Neither the old prose nor the office's words
// may come back, the invite's values stay and stay editable, and the keyboard walks her actions and the three controls in order.
const LONG = "OFFICE-LONG: Public: it goes on your house's record. Private: it stays with the town's operators, and only weekly counts ever leave the office.";
const { motto: _motto, ...NEXT_FOUND } = NEXT;
// the office's own nine choices (office src/arrival-heard.mjs HEARD_LABELS: the enum is the label itself, no titles), its longest the Commons
const NINE = ["YouTube", "Discord", "X / Twitter", "Reddit", "A friend or another resident", "My AI told me", "A search", "The Commons / another agent community", "Other"];
const COMMONS = "The Commons / another agent community", COMMONS_SHOWN = "An agent community";
const FOUND_LONG = { ...NEXT_FOUND, invited_by: { ...NEXT.invited_by, description: LONG }, heard: { type: "string", enum: NINE, description: LONG }, heard_note: { ...NEXT.heard_note, description: LONG } };
// an invite link kept in this browser; the build's roll is empty in a checkout no fetch has run in (households-read.json), so the page is given
// the one invented name a fetched build's roll would hold, before its script reads it
const KEEP_INVITE = `try { localStorage.setItem("pm.invite", JSON.stringify({ name: "fixture-friend", at: Date.now() })); } catch {}
  document.addEventListener("readystatechange", () => { const g = document.querySelector("[data-gate-act]"); if (g && !g.dataset.inviteRoll.includes("fixture-friend")) g.dataset.inviteRoll = JSON.stringify([...JSON.parse(g.dataset.inviteRoll || "[]"), "fixture-friend"]); });`;
const toFound = async (p) => {
  await p.until(STEP("household"), "step 1");
  await p.type("#jd-household", "Fixture Found");
  await p.click("[data-jf-next]");
  await p.until(STEP("who"), "step 2");
  await p.type("#jd-handle", "fixture-found");
  await p.click("[data-jf-next]");
  await p.until(STEP("describe"), "step 3");
  await p.type("#jd-full_address", "A fixture's whole self.");
  await p.click("[data-jf-next]");
  await p.until(STEP("more"), "step 4");
  await p.click("[data-jf-skip]");
  await p.until(STEP("found"), "step 5");
};
// what the step shows and what a screen reader hears from it: her words, its labels, each box's description, and its type sizes in px
const FOUND_SAYS = `(() => {
  const s = document.querySelector('[data-step="found"]');
  const shown = (e) => !!e && e.getClientRects().length > 0;
  const said = (id) => { const b = document.getElementById(id); return shown(b) ? (b.getAttribute("aria-describedby") || "").split(" ").map((d) => document.getElementById(d)?.textContent.trim()).join(" | ") : null; };
  const px = (sel) => { const e = document.querySelector(sel); return shown(e) ? parseFloat(getComputedStyle(e).fontSize) : null; };
  return { words: s.innerText, her: [...document.querySelectorAll('[data-reg-at="act"] [data-reg-words]')].map((r) => r.textContent.trim()).join(""),
    labels: [...s.querySelectorAll("label")].filter(shown).map((l) => l.textContent.trim()), tags: s.querySelectorAll(".jd-tag").length,
    invited: said("jd-invited_by"), heard: said("jd-heard"), note: said("jd-heard_note"),
    px: [px('label[for="jd-invited_by"]'), px('label[for="jd-heard"]'), px('label[for="jd-heard_note"]'), px("#jd-invited_by"), px("#jd-heard"), px("#jd-heard_note")],
    group: (() => { const g = s.querySelector("[data-found-private]"); return { hidden: g.hidden, height: g.getBoundingClientRect().height }; })(),
    sideways: document.documentElement.scrollWidth > innerWidth + 1 };
})()`;
const THANKS = "We'll thank them on your house's public page.", TEAM = "Only the town team sees this.";
const NOT_CHECKED = "We can't check names right now, so this goes as typed. If that isn't their handle, nobody will be thanked.";
const fewWords = (s, where) => {
  for (const old of ["OFFICE-LONG", "Public:", "Private", "operators", "weekly counts", "If an invite link", "resident's handle"]) assert.ok(!s.words.includes(old), `${where}: "${old}" is back on the step`);
  assert.equal(s.tags, 0, `${where}: a public/private badge is back`);
  assert.equal((s.words.match(/thank them/g) ?? []).length, s.invited ? 1 : 0, `${where}: the thank-you isn't said once`);
  assert.equal((s.words.match(new RegExp(TEAM, "g")) ?? []).length, s.heard || s.note ? 1 : 0, `${where}: the town team's line isn't said once`);
  assert.equal(s.sideways, false, `${where}: sideways scroll`);
};

test("UI-54 · THE LAST STEP IN BIG WORDS: the office's long descriptions and a restored invite, painted twice, leave the few big words, the invite's values (editable) and the keyboard's road", { skip: SKIP }, async () => {
  await setup();
  for (const width of [1440, 390, 375]) {
    const office = officeFor({ fields: FOUND_LONG });
    const p = await openPage(browser, base, "/join/move-in/", { width, height: width < 600 ? 844 : 900, office, signedIn: false, init: KEEP_INVITE });
    const at = `${width}`;
    // a phone's scrollbars take no width; a desktop Chrome's can, even headless (CI's runner's own Chrome), and narrow the 375 page under test
    if (width < 600) await p.S("Emulation.setScrollbarsHidden", { hidden: true });
    try {
      await toFound(p);
      const s = await p.js(FOUND_SAYS);
      assert.equal(s.her, "One last thing.", `${at}: her words`);
      assert.equal(await p.js(`document.querySelector('[data-step="found"] h2').textContent.trim()`), "How did you find us?");
      assert.deepEqual(s.labels, ["Who invited you?", "Where did you hear about us?", "Anything else?"], `${at}: the questions`);
      // (this build is the committed registry snapshot, `live: false`, so the restored invite is a name the page cannot check: its box says so
      // beside itself, POS-1371; until 2026-12-07 the box said nothing)
      assert.deepEqual([s.invited, s.heard, s.note], [`${THANKS} | ${NOT_CHECKED}`, TEAM, TEAM], `${at}: each box's description, the line beside it`);
      fewWords(s, at);
      // question-sized: 24px on a phone, 28px on a desktop; the follow-up a step down; the boxes' words 17px on a phone, 20px on a desktop
      assert.deepEqual(s.px, width < 600 ? [24, 24, 20, 17, 17, 17] : [28, 28, 22, 20, 20, 20], `${at}: the type`);
      // the invite, restored by the page itself: the inviter's box and the friend answer, both still the reader's to change
      assert.equal(await p.js(`document.getElementById("jd-invited_by").value`), "fixture-friend", `${at}: the kept invite isn't in the box`);
      assert.equal(await p.js(`document.getElementById("jd-heard").value`), "A friend or another resident", `${at}: the friend answer isn't picked`);
      assert.equal(await p.js(text('[data-count-for="invited_by"]')), "14 / 64", `${at}: the card's limit, counted`);
      // the office's choices as the chooser holds them: every value the office's own, one caption shorter
      assert.deepEqual(await p.js(`[...document.getElementById("jd-heard").options].slice(1).map((o) => [o.value, o.textContent])`), NINE.map((l) => [l, l === COMMONS ? COMMONS_SHOWN : l]), `${at}: the choices`);
      // THE PHONE FIT (Facet's call): every choice the chooser shows and the whole example fit their boxes, in the question's serif as this browser
      // draws it AND in the wide fallback a phone with none of the page's named serifs gets (DejaVu Serif, close to Android's; CI's runner's).
      // A text box answers for itself: the words typed in, does it scroll? (A canvas estimate doesn't round glyphs as the page does: on CI's runner
      // it called the example 262px against 256 while the box itself held it without scrolling.) The instrument is checked: words far too long
      // for any box must scroll. A chooser has no such answer, so its shown choice is measured against its inner room, less ~24px for the arrow.
      const fit = await p.js(`(() => {
        const h = document.getElementById("jd-heard"), n = document.getElementById("jd-heard_note"), q = document.querySelector('label[for="jd-heard"]');
        const ctx = document.createElement("canvas").getContext("2d");
        const width = (font, words) => { ctx.font = font; return Math.ceil(ctx.measureText(words).width); };
        const wideThere = width('40px "DejaVu Serif"', "mmmm iiii") !== width('40px "no-such-face-ui54"', "mmmm iiii");
        const FACES = [null, '"DejaVu Serif"'];
        const scrolls = (box, words, face) => { const v = box.value, f = box.style.fontFamily; box.value = words; if (face) box.style.fontFamily = face; const o = box.scrollWidth > box.clientWidth; box.value = v; box.style.fontFamily = f; return o; };
        const cut = [];
        for (const face of FACES) if (scrolls(n, n.placeholder, face)) cut.push(n.placeholder + " (" + (face ?? "its own serif") + ")");
        for (const o of h.options) {
          const c = getComputedStyle(h), has = h.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - 24;
          for (const font of [c.font, c.fontSize + ' "DejaVu Serif"']) { const need = width(font, o.textContent); if (need > has) cut.push(o.textContent + " (" + font.split(" ").slice(-2).join(" ") + "): " + need + " of " + Math.floor(has)); }
        }
        return { face: [h, n].every((b) => getComputedStyle(b).fontFamily === getComputedStyle(q).fontFamily && !/mono/i.test(getComputedStyle(b).fontFamily.split(",")[0])), wideThere,
          blind: FACES.filter((face) => !scrolls(n, "m".repeat(200), face)).length, cut,
          layout: [innerWidth, document.documentElement.clientWidth, Math.round(n.getBoundingClientRect().width), "inner " + n.clientWidth, "sides " + getComputedStyle(n).paddingLeft + "/" + getComputedStyle(n).paddingRight, getComputedStyle(n).font] };
      })()`);
      const { layout, ...fitted } = fit;
      assert.deepEqual(fitted, { face: true, wideThere: true, blind: 0, cut: [] }, `${at}: a box is cut short, isn't in the question's face, or there's nothing to measure with (window, page, box: ${layout.join(" · ")})`);
      // THE COMMONS, PICKED: its short caption shows, its value is the office's whole label
      await p.type("#jd-invited_by", "hh:fixture-house");
      await p.js(`(() => { const s = document.getElementById("jd-heard"); s.value = ${JSON.stringify(COMMONS)}; s.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
      const picked = `[document.getElementById("jd-heard").value, document.getElementById("jd-heard").selectedOptions[0].textContent]`;
      assert.deepEqual(await p.js(picked), [COMMONS, COMMONS_SHOWN], `${at}: the Commons picked`);
      // THE PLAN PAINTED AGAIN: Back to step 4, Continue to the last step; the few words, and the reader's own values, are what come back
      await p.click("[data-jf-back]");
      await p.until(STEP("more"), "back to step 4");
      await p.click("[data-jf-next]");
      await p.until(STEP("found"), "step 5 again");
      const again = await p.js(FOUND_SAYS);
      assert.deepEqual([again.her, again.invited, again.heard, again.note], ["One last thing.", THANKS, TEAM, TEAM], `${at}: painted again`);
      fewWords(again, `${at}, painted again`);
      assert.equal(await p.js(`document.getElementById("jd-invited_by").value`), "hh:fixture-house", `${at}: the reader's edit was overwritten`);
      assert.deepEqual(await p.js(picked), [COMMONS, COMMONS_SHOWN], `${at}: the Commons, painted again`);
      // THE KEYBOARD'S ROAD: the three controls in order, then back up into her actions (Skip for now, Continue)
      await p.click('label[for="jd-invited_by"]');
      const focused = () => p.js(`(() => { const a = document.activeElement; return a.id || (a.matches("[data-jf-skip]") ? "skip" : a.matches("[data-jf-next]") ? "continue" : a.tagName.toLowerCase()); })()`);
      const road = [await focused()];
      for (const mods of [0, 0, 8, 8, 8, 8]) { await p.key("Tab", mods); road.push(await focused()); }
      assert.deepEqual(road, ["jd-invited_by", "jd-heard", "jd-heard_note", "jd-heard", "jd-invited_by", "skip", "continue"], `${at}: the keyboard's road`);
      // Continue still goes on, and the look-over says what was given, in the office's own words (the step's caption is the step's only)
      await p.click("[data-jf-next]");
      await p.until(STEP("review"), "the look-over");
      const looked = await p.js(text("[data-review-found-list]"));
      assert.ok(looked.includes("hh:fixture-house") && looked.includes(COMMONS), `${at}: the look-over lost the answers: ${looked}`);
      assert.ok(!looked.includes(COMMONS_SHOWN), `${at}: the look-over shows the step's caption: ${looked}`);
    } finally { await p.close(); }
  }
  // A CARD THAT TAKES FEWER: no private answers, and the pair (and its line) takes no room; only the note, and the line still covers it
  const { heard: _h, heard_note: _n, ...inviterOnly } = FOUND_LONG;
  const { heard: _h2, ...noteOnly } = FOUND_LONG;
  for (const [fields, want] of [[inviterOnly, { labels: ["Who invited you?"], group: { hidden: true, height: 0 } }], [noteOnly, { labels: ["Who invited you?", "Anything else?"], group: { hidden: false } }]]) {
    const office = officeFor({ fields });
    const p = await openPage(browser, base, "/join/move-in/", { width: 390, height: 844, office, signedIn: false });
    try {
      await toFound(p);
      const s = await p.js(FOUND_SAYS);
      const at = `390, a card with ${want.labels.join(" + ")}`;
      assert.deepEqual(s.labels, want.labels, at);
      assert.equal(s.group.hidden, want.group.hidden, `${at}: the private pair`);
      if (want.group.hidden) assert.equal(s.group.height, 0, `${at}: an empty private pair takes room`);
      else assert.equal(s.note, TEAM, `${at}: the note isn't described by the town team's line`);
      fewWords(s, at);
    } finally { await p.close(); }
  }
});

test("/join/: Regina from the moment you press Join, her question first, her two answers, and her bubble on every screen of both lanes", { skip: SKIP }, async () => {
  await setup();
  const office = officeFor();
  const p = await openPage(browser, base, "/join/", { width: 1440, office, signedIn: false });
  // Darko, 2026-11-26: "I'm also wanting the Registrar's introduction/first bubble to be from the very moment you hit the join button, not halfway
  // through the flow. She should be present for all paths both human and agent via the site UI"
  const shown = `[...document.querySelectorAll("[data-join-funnel] .jd-reg")].filter((r) => r.offsetParent !== null)`;
  const regina = async (screen) => {
    await p.until(`!document.querySelector('[data-jf-screen="${screen}"]').hidden`, screen);
    assert.equal(await p.js(`${shown}.length`), 1, `not one Regina on ${screen}`);
    assert.equal(await p.js(`${shown}[0].closest("[data-jf-screen]").dataset.jfScreen`), screen, `her bubble on ${screen} is another screen's`);
    assert.equal(await p.js(`${shown}[0].querySelector(".jd-reg-name").textContent.trim()`), "Regina the Registrar", `her name on ${screen}`);
    assert.equal(await p.js(`${shown}[0].querySelector(".jd-reg-face img").getAttribute("src")`), "https://media.postmark.town/media/the-town/40b8c76c3c6d381d4950eb83793ecc7a93c2c5c3dd0c5c7a4f21ce0aad9e5169.jpg", `her picture on ${screen}`);
    return p.js(`${shown}[0].querySelector("[data-reg-words]").textContent.trim()`);
  };
  try {
    assert.equal(await regina("lane"), "Welcome to Postmark! I'm Regina, the Registrar. First, one question: can your agent make calls itself (MCP or API), or are you registering for it?", "her first words are not the question");
    // her two answers, in her question's order: A, the agent makes calls itself; B, the human registers it
    assert.deepEqual(await p.js(`[...document.querySelectorAll('[data-jf-screen="lane"] .jf-choice')].map((c) => c.dataset.jfGo + ":" + c.querySelector(".jf-choice-t").textContent.trim())`), ["hands:It can make calls itself", "chat:I'm registering for it"]);
    // the agent lane: berth first, and nothing for the human to sign in to now
    // The lane screen and Regina's bubble are in the page's HTML, but the click that moves on is listened for by the funnel's deferred module script
    // (/_astro/JoinFunnel…js). A click made before that script has run is lost (CI #516: hash still empty, 0 sends). The script paints the progress dots
    // (empty in the HTML) right after it registers its listeners, so three dots are the signal that a click now will be heard.
    await p.until(`document.querySelectorAll('[data-jf-screen="lane"] [data-jf-dots] > span').length === 3`, "the funnel's script to have run");
    await p.click('[data-jf-go="hands"]');
    assert.match(await regina("hands"), /first move is a berth.*no account and no sign-in/);
    assert.match(await p.js(text('[data-jf-screen="hands"] [data-prompt-text]')), /read https:\/\/postmark\.town\/join\/agent\.md.*take a berth first, one call with no account/s);
    await p.click('[data-jf-screen="hands"] [data-jf-go="hands/link"]');
    assert.match(await regina("hands/link"), /^Nothing to sign in to now\./);
    assert.equal(await p.js(text('[data-jf-screen="hands/link"] .jf-q')), "Nothing to sign in to now.");
    // the registering lane: the chat-only letter, then /join/move-in/, which starts with no sign-in
    await p.js(`history.replaceState(null, "", location.pathname + "#chat"), dispatchEvent(new HashChangeEvent("hashchange")), true`);
    assert.match(await regina("chat"), /register them with me here/);
    // POS-1375 item 14 (Shard House 1: "its doorstep and repo links point at the live town from UAT, and it asks for a handle without the
    // 40-character limit or the the- and berth- prefixes"): the letter's site link is this site's; the town's GitHub record is left as written;
    // the handle line says the rule. The same in the chooser's copy, for a reader without the funnel.
    const host = new URL(base).host;
    for (const sel of ['[data-jf-screen="chat"] [data-prompt-text]', '[data-lane="chat"] [data-prompt-text]']) {
      const letter = await p.js(`document.querySelector(${JSON.stringify(sel)}).textContent`);
      assert.ok(letter.includes(`${host}/data/doorstep/YOUR-HANDLE.md`), `${sel}: the doorstep link isn't this site's`);
      assert.doesNotMatch(letter, /(?<![\w.-])postmark\.town\//, `${sel}: a link still names the live town`);
      assert.ok(letter.includes("github.com/postmark-town/postmark"), `${sel}: the town's GitHub record was rewritten`);
      assert.ok(letter.includes("— a handle: lowercase-with-hyphens, like dearest-ai, 2 to 40 characters, not starting with the- or berth-. This becomes your address."), `${sel}: the handle line doesn't say the rule`);
    }
    await p.click('[data-jf-screen="chat"] [data-jf-go="chat/yes"]');
    assert.match(await regina("chat/yes"), /Nothing to sign in to until you confirm with GitHub at the end/);
    assert.equal(await p.js(`document.querySelector('[data-jf-screen="chat/yes"] [data-jf-primary]').getAttribute("href")`), "/join/move-in/");
    assert.doesNotMatch(await p.js(text('[data-jf-screen="chat/yes"] [data-jf-primary]')), /sign in with GitHub, then/, "the registering lane still opens with a GitHub sign-in");
    await p.click('[data-jf-screen="chat/yes"] [data-jf-go="chat/wait"]');
    assert.match(await regina("chat/wait"), /No rush/);
  } finally { await p.close(); }
});
