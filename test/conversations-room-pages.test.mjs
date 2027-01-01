// conversations-room-pages.test.mjs — the site's adapter asks a full room's later NAMED pages by the cursor the office served
// (postmark#5395, Current's report: a room of 122 conversations drew 18 named ones and 104 "Another conversation" buttons).
//
//   node --test test/conversations-room-pages.test.mjs
//
// The World's one circle reader asks `source.room(id, after)` with only the `after` a page's `circles.elsewhere_next` served. The site's adapter
// (src/lib/circle-reader-mount.mjs) builds that address: with a cursor, `&after=<id>`; without one, exactly the address it always built; and a
// cursor the office could not have issued is no address at all, so a bad one is never sent. Every id here is invented.
//
// FALSIFIER (run, see the PR): drop `after` from officeSource's `room` and the paged-address cases go red (the office would answer page one
// again, and the reader would fall back to the bare buttons).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { officeSource, roomUrl } from "../src/lib/circle-reader-mount.mjs";

const ROOM = "t1797000000000-bramble-tess";

test("#5395: roomUrl carries a served `after` (digits only), and without one is the address it always was", () => {
  assert.equal(roomUrl("/api", ROOM), `/api/world/conversations?room=${ROOM}`);
  assert.equal(roomUrl("/api", ROOM, 70005), `/api/world/conversations?room=${ROOM}&after=70005`);
  assert.equal(roomUrl("/api/", ROOM, "70010"), `/api/world/conversations?room=${ROOM}&after=70010`);
  for (const none of [undefined, null, ""]) assert.equal(roomUrl("/api", ROOM, none), `/api/world/conversations?room=${ROOM}`, `after=${JSON.stringify(none)} is no after`);
  for (const bad of ["abc", "1.5", "-3", "7&room=x", "1".repeat(19), " 7"]) assert.equal(roomUrl("/api", ROOM, bad), null, `after=${JSON.stringify(bad)} is not a cursor the office issues`);
});

test("#5395: officeSource.room(id, after) asks that page, and a cursor it cannot send is refused before any fetch", async () => {
  const asked = [];
  const body = { find: { circles: {} } };
  const fetchImpl = async (url) => { asked.push(url); return { status: 200, json: async () => body }; };
  const src = officeSource({ base: "/api", fetchImpl });
  assert.deepEqual(await src.room(ROOM), body);
  assert.deepEqual(await src.room(ROOM, 70005), body);
  await assert.rejects(src.room(ROOM, "nope"), /not an address/);
  assert.deepEqual(asked, [`/api/world/conversations?room=${ROOM}`, `/api/world/conversations?room=${ROOM}&after=70005`], "nothing was asked for the bad cursor");
});

// The Conversations page does not hand the reader the adapter's source directly: it wraps it (town/pages/conversations/index.astro, the reader's `source`),
// to spend a room answer it already holds (POS-1429) and to read captions. That wrapper must carry `after` too, or the page asks page one again for every
// "Show more" and the reader falls back to the bare buttons (caught on the BUILT page while making the pictures for #5395). The block is run as written.
const PAGE = readFileSync(new URL("../town/pages/conversations/index.astro", import.meta.url), "utf8");
function pageSource({ primedRoom = null, primedLink = null, roomId = "t1-bramble-tess" } = {}) {
  const m = /\n(\s*)const source = \{\n([\s\S]*?)\n\1\};/.exec(PAGE);
  assert.ok(m, "the Conversations page still builds the reader's source as `const source = { … }`");
  const asked = [];
  const office = { room: async (id, after) => { asked.push(["room", id, after]); return { find: { circles: {}, asked: after ?? null } }; }, circle: async () => ({ find: {} }) };
  // eslint-disable-next-line no-new-func
  const source = new Function("office", "noted", "state", `let unspentRoom = state.primedRoom; let unspentLink = state.primedLink; const roomId = state.roomId; let unspent = null; const circle = null; const onCircleRead = null;\nreturn {\n${m[2]}\n};`)(office, (b) => b, { primedRoom, primedLink, roomId });
  return { source, asked };
}

test("#5395: the Conversations page's own source carries a served `after` to the office, and spends its primed room on the first page only", async () => {
  const primed = { find: { circles: {}, primed: true } };
  const { source, asked } = pageSource({ primedRoom: primed });
  assert.equal(await source.room("t1-bramble-tess", 70018).then((b) => b.find.asked), 70018, "a later page is asked of the office even while the primed first page is unspent");
  assert.equal(await source.room("t1-bramble-tess"), primed, "the first page is the primed answer, spent once");
  await source.room("t1-bramble-tess");
  await source.room("t1-bramble-tess", null);
  assert.deepEqual(asked, [["room", "t1-bramble-tess", 70018], ["room", "t1-bramble-tess", undefined], ["room", "t1-bramble-tess", undefined]]);
});

test("#5395 (on the train, with POS-1429): a room link's primed answer is the first page too — a later page is always asked of the office", async () => {
  const link = { find: { circles: {}, link: true } };
  const { source, asked } = pageSource({ primedLink: link });
  assert.equal(await source.room("t1-bramble-tess", 70018).then((b) => b.find.asked), 70018, "a later page is never answered with the link's first page");
  assert.equal(await source.room("t1-bramble-tess"), link, "the first page is the link's answer, spent once");
  await source.room("t1-bramble-tess");
  assert.deepEqual(asked, [["room", "t1-bramble-tess", 70018], ["room", "t1-bramble-tess", undefined]]);
});
