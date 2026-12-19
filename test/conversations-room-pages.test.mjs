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
import { officeSource, roomUrl } from "../src/lib/circle-reader-mount.mjs";

const ROOM = "t1797000000000-wren";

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
