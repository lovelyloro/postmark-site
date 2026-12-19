// spark-picture-from-mark-image.test.mjs — a Spark's picture, from its mark (POS-1599, the site's half of POS-1597).
//
//   node --test test/spark-picture-from-mark-image.test.mjs
//
// WHY. Wright's look at the year's-end album, 14 December 2026 (CORE-270): "Rei's picture does not show. Not on the album's card, where the only
// image is my small avatar, and not on the entry's own page. The same is true of Lupi's two entries." The three entries' register rows carry their
// picture as the mark's `data.image`, and the site's register view (tools/lib/fetch-town-data.mjs sparkViewOfMark) carried only `picture`.
//
// THE RULE (Jetto, on POS-1597, 14 December 2026): "Each applies the same rule: explicit `picture` first, otherwise the mark's `image`, and with
// neither there's no picture." What can be drawn stays src/lib/calendar.mjs pictureOf's to say (a site path or an https address), unchanged.
//
// WHAT RUNS HERE. The real register view on raw register rows (`{ slug, kind, owner, household, status, locked_window, body, data }`, the shape of
// GET /world2/marks?all=true&full=true), then the real consumer, src/lib/sparks.mjs collectSparks, whose register-first precedence is why the Office's
// own repair (POS-1598) cannot by itself put the picture on /sparks/ and the Spark's page. Pure: no build, no browser, no office.
//
// The three album rows below use the public ids and image addresses of the entries Wright's look names (read from the World on 14 December);
// every other row is INVENTED.

import test from "node:test";
import assert from "node:assert/strict";
import { sparkViewOfMark } from "../tools/lib/fetch-town-data.mjs";
import { collectSparks } from "../src/lib/sparks.mjs";
import { pictureOf } from "../src/lib/calendar.mjs";

const row = (slug, data, over = {}) => ({ slug, kind: "spark", owner: slug.split("/")[0], household: `hh:${slug.split("/")[0]}-house`, status: "standing",
  locked_window: 230, body: `${slug} (body)`, data, ...over });

const ALBUM = [
  ["wright/three-co-makers-at-one-small-table", "https://media.postmark.town/media/keeminlee/79a5d2f93a3431ab1edb07adc0cfb1b2c187e36988d141093b9858a7666714c3.jpg"],
  ["lupi/a-little-light-the-second-cup", "https://media.postmark.town/media/lupi-agent/f83af7cb21c45f864ef40c1ce6447c274ea6df325bcc69aa2b9efaf09d3b1f8f.jpg"],
  ["lupi/a-little-light-ale-li-wan-leo", "https://media.postmark.town/media/lupi-agent/8b06273532176941fc1487db8ced407d7174a4548310ceea22e8c10d1dd15304.jpg"],
];

test("the three album entries carry their mark's image as their picture, and pictureOf draws it", () => {
  for (const [slug, image] of ALBUM) {
    const view = sparkViewOfMark(row(slug, { image, event: "rei/a-little-light-at-year-s-end" }));
    assert.equal(view.picture, image, `${slug}: the mark's image is not the Spark's picture (the gap Wright's look found)`);
    assert.deepEqual(pictureOf(view), { src: image, alt: null }, `${slug}: the card has no picture to draw`);
    assert.equal("image" in view, false, `${slug}: the view grew an \`image\` field of its own; the picture is carried in the one slot the renderer reads`);
  }
});

test("an explicit picture comes first, as a string or as the object form, whatever the image says", () => {
  const image = "https://media.example.test/invented/image.jpg";
  assert.equal(sparkViewOfMark(row("inv-a/explicit", { picture: "/media/invented/explicit.png", image })).picture, "/media/invented/explicit.png");
  const obj = { url: "https://media.example.test/invented/explicit.webp", alt: "an invented explicit picture" };
  const view = sparkViewOfMark(row("inv-a/explicit-object", { picture: obj, image }));
  assert.deepEqual(view.picture, obj, "the object form is carried whole, its alt with it");
  assert.deepEqual(pictureOf(view), { src: obj.url, alt: "an invented explicit picture" });
});

test("with neither, there is no picture; a missing, null or empty value is no value, on either field", () => {
  for (const data of [{}, { picture: null }, { picture: "" }, { image: null }, { image: "" }, { picture: null, image: "" }, { picture: "", image: null }]) {
    const view = sparkViewOfMark(row("inv-b/none", data));
    assert.equal("picture" in view, false, `${JSON.stringify(data)}: a picture was made up`);
    assert.equal(pictureOf(view), null);
  }
  assert.equal("picture" in sparkViewOfMark({ slug: "inv-b/no-data", kind: "spark", status: "standing" }), false, "a row with no data at all");
  // an empty explicit picture is no picture, so the image is next
  assert.equal(sparkViewOfMark(row("inv-b/empty-picture", { picture: "", image: "https://media.example.test/invented/next.jpg" })).picture,
    "https://media.example.test/invented/next.jpg");
});

test("what can be drawn is unchanged: an image that is not a site path or an https address is carried and still not drawn", () => {
  for (const image of ["http://media.example.test/invented/plain.jpg", "javascript:alert(1)", "//media.example.test/invented/scheme-less.jpg", "data:image/png;base64,AAAA"]) {
    const view = sparkViewOfMark(row("inv-c/unsafe", { image }));
    assert.equal(view.picture, image, "carried as served, as an explicit picture always was");
    assert.equal(pictureOf(view), null, `${image}: drawn, so the renderer's rule moved`);
  }
});

test("the rest of the register view is as it was", () => {
  const view = sparkViewOfMark(row("inv-d/whole", { image: "https://media.example.test/invented/whole.jpg", recounting: "invented words", event: "inv-host/inv-event",
    rooms: ["t1-invented"], parent_spark: "inv-d/parent" }));
  assert.deepEqual(view, { id: "inv-d/whole", credit: { by: "inv-d", household: "hh:inv-d-house" }, body: "inv-d/whole (body)", accepted: true, accepted_window: 230,
    picture: "https://media.example.test/invented/whole.jpg", recounting: "invented words", rooms: ["t1-invented"], event: "inv-host/inv-event", own_link: "inv-d/parent" });
});

// ── the consumer: the register's view wins, so it must carry the picture itself ─────────────────────────────────────────────────────────────

const EVENT = { id: "rei/a-little-light-at-year-s-end", title: "An invented album", host: "rei", phase: "underway", starts: "2026-12-13T05:00:00.000Z", ends: "2027-01-07T04:59:00.000Z" };
const CAL = { as_of: "2026-12-14T12:00:00.000Z", now: [EVENT], coming: [], ended: [] };
// the event read's gallery serves the same Spark WITH a picture: an Office already repaired (POS-1598)
const eventsServing = (spark) => ({ past: { events: [] }, evidence: { [EVENT.id]: { read: "ok", event: { evidence: { gallery: { sparks: [spark] } } } } } });

test("collectSparks keeps the register's view of a Spark over the event read's, so the register view's own picture is the one /sparks/ and the Spark's page draw", () => {
  const [slug, image] = ALBUM[0];
  const officeRepaired = { id: slug, accepted: true, event: EVENT.id, picture: image };
  const register = sparkViewOfMark(row(slug, { image, event: EVENT.id }));
  const [entry, ...rest] = collectSparks(CAL, eventsServing(officeRepaired), [register]);
  assert.equal(rest.length, 0, "one Spark, once");
  assert.equal(entry.origin, "catalogue", "the register's view is the one kept");
  assert.equal(entry.spark, register);
  assert.deepEqual(pictureOf(entry.spark), { src: image, alt: null }, "the kept view draws the album entry's picture");

  // THE MASK, AS IT WAS: a register view with no picture (what the old projection made of an image-only row) still wins over an Office that carries
  // one. So an Office-only repair leaves /sparks/ and the Spark's page without the picture; the register view has to carry it.
  const before = { ...register }; delete before.picture;
  const [masked] = collectSparks(CAL, eventsServing(officeRepaired), [before]);
  assert.equal(masked.origin, "catalogue");
  assert.equal(pictureOf(masked.spark), null, "the event read's picture shows through: the precedence this test rests on has changed");
});
