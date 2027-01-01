// sentinel-alert.test.mjs - the header's alert glyph is held to its own law.
//
//   node --test test/sentinel-alert.test.mjs
//
// THE LAW: the glyph appears when, and only when, the town's own watchman says
// something is bad; and a missing watchman is silence, never an alarm and never
// a throw. The founder asked for the glyph on 2026-09-17 after postmark.town
// served a 134-resident town for five minutes behind a fourteen-green board.
//
// The three falsifiers the brief named are the first three tests. The fixture
// board is the SHAPE THE BOX ACTUALLY PUBLISHES, copied from
// /srv/postmark-sentinel/status.json at 2026-09-17T08:30:35Z - `schema`,
// `generated_at`, `status`, `summary`, `headline`, `alerting`, `counts`,
// `probes[{key,label,kind,verdict,reason}]`, `published_at` - not a shape
// invented here. An invented shape is how a stub passes while prod fails.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { alertFromBoard, GENERIC_ROW, parseBoard, plainRow, REBAKE_LINE, SENTINEL_BAD, SETTLEMENT_LATE_LINE, SETTLEMENT_MAYBE_LATE_LINE } from "../src/lib/sentinel-alert.mjs";

const LAYOUT = new URL("../src/layouts/PostmarkLayout.astro", import.meta.url);

/** The live board, trimmed to four probes, verdicts as served. */
const liveBoard = (probes) => ({
  schema: 1,
  generated_at: "2026-09-17T08:30:35.044Z",
  status: "OK",
  summary: "14 green. 1 parked (see the board).",
  headline: "OK \u00b7 14 green. 1 parked (see the board). (2026-09-17T08:30:35.044Z)",
  alerting: { channel: "discord", configured: true, notes: [] },
  counts: { OK: 14, DOWN: 0, STALE: 0, INFO: 1, UNKNOWN: 0 },
  probes,
  published_at: "/srv/postmark-sentinel/status.json",
});

const OK_PROBES = [
  { key: "site_home", label: "postmark.town", kind: "up", verdict: "OK", reason: "HTTP 200", url: "https://postmark.town/" },
  { key: "dev_site", label: "dev.postmark.town", kind: "up", verdict: "INFO", reason: "302 to the Cloudflare Access login \u2014 its healthy shape, gated as designed", url: "https://dev.postmark.town/" },
  { key: "workflow_read", label: "the site's workflow conclusions", kind: "workflow", verdict: "UNKNOWN", reason: "GitHub did not answer: socket hang up" },
  { key: "usdc_watch", label: "the usdc-watch timer", kind: "watcher", verdict: "OK", reason: "ticked 0 min ago" },
];

test("ONE DOWN PROBE: the glyph shows, and the popover carries the board's headline and that probe's own words", () => {
  const board = liveBoard([
    ...OK_PROBES,
    {
      key: "site_refresh",
      label: "the box's site refresh",
      kind: "refresh",
      verdict: "DOWN",
      reason: "the last refresh failed: fetch-town.mjs tripped",
      detail: "SNAPSHOT SHORT \u2014 residents.json keeps 134 rows; the checkout has 182 households; 48 doors are missing",
    },
  ]);
  board.status = "DOWN";
  board.headline = "DOWN \u00b7 1 down, 0 stale, 13 green. 1 parked (see the board). (2026-09-17T08:30:35.044Z)";

  const view = alertFromBoard(board);
  assert.equal(view.show, true, "a DOWN probe must raise the glyph");
  assert.equal(view.status, "DOWN");
  assert.equal(view.headline, "One thing isn't working as it should.", "the headline is plain and counts the rows; the sentinel's own is not printed (CORE-41)");
  assert.ok(!/green|DOWN|see the board|2026-/.test(view.headline), "no operator count, verdict word or timestamp in the headline");
  assert.equal(view.rows.length, 1, "only the bad probe is listed \u2014 the popover is not the whole board");
  assert.equal(view.rows[0].label, "the site's rebuild");
  assert.match(view.rows[0].detail, /48 households' pages are missing from the site\./, "the refresh's useful count survives, in resident words (not 'doors', not the checkout's file names)");
  assert.ok(!/fetch-town|residents\.json|checkout|SNAPSHOT/.test(`${view.rows[0].detail} ${view.rows[0].reason}`), "and none of the operator prose");
  assert.equal(view.rebake, REBAKE_LINE);
  assert.match(view.rebake, /rebake at :10 and :40/);
});

test("A STALE PROBE counts as bad too \u2014 the set is the sentinel's, copied not widened", () => {
  const view = alertFromBoard(liveBoard([
    ...OK_PROBES,
    { key: "stripe_watch", label: "the stripe-watch timer", kind: "watcher", verdict: "STALE", reason: "last wrote its state 91 min ago against a 15-min cadence" },
  ]));
  assert.equal(view.show, true);
  assert.deepEqual([...SENTINEL_BAD].sort(), ["DOWN", "STALE"],
    "site-sentinel.mjs declares BAD = new Set([\"DOWN\", \"STALE\"]) and there is no FAILED verdict; if that file grows a third, add it HERE and the glyph keeps agreeing with Discord");
});

test("AN ALL-GREEN BOARD renders nothing \u2014 INFO and UNKNOWN are not outages", () => {
  const view = alertFromBoard(liveBoard(OK_PROBES));
  assert.equal(view.show, false, "the board that was live at 08:30Z must raise nothing");
  assert.deepEqual(view.rows, []);
  // and the reason it must not: the sentinel's own alert machine does not page
  // on either verdict, so a glyph that did would disagree with Discord.
  assert.ok(OK_PROBES.some((p) => p.verdict === "INFO"), "the fixture HAS an INFO probe, or this proves nothing");
  assert.ok(OK_PROBES.some((p) => p.verdict === "UNKNOWN"), "and an UNKNOWN one");
});

test("A SECOND MACHINE'S TROUBLE never lights the glyph: the town doesn't run on it (POS-2183); beside a real fault only the fault is told", () => {
  const second = (verdict) => ({ key: "second_machine", label: "a second machine", kind: "machine", verdict, reason: "a second machine: it hasn't answered for 6 minutes" });
  for (const verdict of ["DOWN", "STALE"]) assert.equal(alertFromBoard({ status: "DOWN", probes: [second(verdict)] }).show, false, verdict);
  const both = alertFromBoard({ status: "DOWN", probes: [second("DOWN"), { key: "site_home", label: "x", kind: "up", verdict: "DOWN", reason: "x" }] });
  assert.deepEqual([both.show, both.headline, both.rows.map((r) => r.key)], [true, "One thing isn't working as it should.", ["site_home"]]);
});

test("A 404 / NO BOARD / A BROKEN BOARD all render nothing, and none of them throws", () => {
  for (const raw of [null, undefined, "", "   ", "not json at all", "[1,2,3]", "null", "42", '"a string"']) {
    const parsed = parseBoard(raw);
    const view = alertFromBoard(parsed);
    assert.equal(view.show, false, `must stay silent for: ${JSON.stringify(raw)}`);
  }
  // a well-formed board with no probes array at all - an older or truncated write
  assert.equal(alertFromBoard(parseBoard(JSON.stringify({ schema: 1, status: "OK" }))).show, false);
  assert.equal(alertFromBoard(parseBoard(JSON.stringify({ probes: "soon" }))).show, false);
  // and junk INSIDE the probes array does not take the glyph down with it
  const mixed = alertFromBoard(liveBoard([null, 7, "x", { verdict: "DOWN", key: "site_home", reason: "HTTP 503" }]));
  assert.equal(mixed.show, true);
  assert.equal(mixed.rows.length, 1);
  assert.equal(mixed.rows[0].label, "the town's front page", "a probe renders its resident label, never 'undefined' and never the board's own words");
  assert.equal(mixed.rows[0].detail.includes("503"), false, "and not the operator reason");
});

test("`since` is shown when the board carries it and omitted when it does not", () => {
  const withSince = alertFromBoard(
    liveBoard([{ key: "site_home", label: "postmark.town", verdict: "DOWN", reason: "HTTP 503", since: "2026-09-17T06:30:35.044Z" }]),
    { nowMs: Date.parse("2026-09-17T08:30:35.044Z") },
  );
  assert.equal(withSince.rows[0].age, "2 h", "two hours of outage reads as two hours");
  const without = alertFromBoard(liveBoard([{ key: "site_home", label: "postmark.town", verdict: "DOWN", reason: "HTTP 503" }]));
  assert.equal(without.rows[0].age, null,
    "TODAY'S BOARD CARRIES NO `since` \u2014 the sentinel keeps a probe's onset in its own state file, not on the published board. The popover must omit the age rather than invent one; most reasons say it in prose (\"ticked 8 min ago\").");
});

// ---------------------------------------------------------------------------
// EVERY ROW IS IN RESIDENT WORDS (CORE-41; Wright, 2026-11-12: "every resident-facing reason in that popover plain words, with no
// private repo or section named"). Each probe key and kind the sentinel publishes (postmark-office tools/site-sentinel.mjs), with an
// operator reason that names a private repo, a section, a path, a command and a timestamp, must come out with none of them.
// ---------------------------------------------------------------------------

const OPERATOR = "(postmark-telemetry SHIPPING.md § 9) /srv/postmark-site-refresh git pull --rebase fetch-town.mjs 2026-11-12T18:00:00Z journalctl -u postmark-site-refresh";
const BAD_KEYS = [
  ["site_home", "up"], ["site_daily", "up"], ["site_world", "up"], ["site_bulletin", "up"], ["office_api", "up"], ["dev_site", "up"],
  ["site_crossing", "fresh"], ["site_build_problems", "fresh"], ["site_code", "fresh"], ["site_town_data", "fresh"], ["office_as_of", "fresh"], ["site_daily_content", "fresh"],
  ["usdc_watch", "watcher"], ["stripe_watch", "watcher"], ["site_refresh", "refresh"], ["town_clone", "clone"], ["disk_root", "disk"], ["meeps", "meeps"],
  ["settlement", "settlement"], ["law_pen", "law_pen"], ["workflow_deploy", "workflow"], ["linear_handler_postmark_office", "workflow"], ["linear_handler_postmark_telemetry", "workflow"],
  ["constructor", "constructor"], ["__proto__", "__proto__"], ["toString", "hasOwnProperty"], ["valueOf", "toString"], ["hasOwnProperty", "refresh"], [undefined, "__proto__"], ["some_new_probe", "some_new_kind"], [undefined, undefined],
];
const OPERATOR_WORDS = /SHIPPING|postmark-telemetry|§|\/srv|git |fetch-town|journalctl|2026-|\.mjs|\.json|timer|sentinel|probe|cadence|mtime|workflow "|crossing \d|checkout|linear|handler|undefined|\[object|looked at|waiting on a fix|working on|fixing/i;

test("EVERY BAD ROW, for every probe key and kind, is in resident words: no operator reason, repo, section, path, command or timestamp escapes", () => {
  for (const verdict of ["DOWN", "STALE"]) {
    for (const [key, kind] of BAD_KEYS) {
      const board = lateBoard("OK", { extra: [{ key, kind, label: `the operator's label for ${key}`, verdict, reason: OPERATOR, detail: OPERATOR }] });
      const view = alertFromBoard(board, { nowMs: NOW });
      assert.equal(view.show, true, `${key}/${kind}/${verdict}: the glyph shows (classification unchanged)`);
      const said = [view.headline, ...view.rows.flatMap((r) => [r.label, r.detail, r.reason])].join(" | ");
      assert.ok(!OPERATOR_WORDS.test(said) && !said.includes("operator's label"), `${key}/${kind}/${verdict}: nothing operator escapes (${said})`);
      assert.ok(view.rows[0].detail && view.rows[0].detail.length > 10, `${key}/${kind}/${verdict}: it says something`);
    }
  }
  // an unknown probe says the generic line and prints nothing of the board's
  const odd = alertFromBoard(lateBoard("OK", { extra: [{ key: "some_new_probe", kind: "some_new_kind", verdict: "DOWN", reason: OPERATOR }] }), { nowMs: NOW });
  assert.equal(odd.rows[0].detail, GENERIC_ROW.detail);
});

test("THE WORDS SAY ONLY WHAT EACH PROBE ESTABLISHES: shared kinds, DOWN versus STALE, no cause, no 'someone is on it' (CORE-41 review)", () => {
  const row = (extra) => alertFromBoard(lateBoard("OK", { extra: [extra] }), { nowMs: NOW }).rows[0];
  // kind "workflow" is shared: the site's Deploy workflow says the site's update; the Linear handler's per-repo rows are operator tooling and say nothing about the site
  assert.match(row({ key: "workflow_deploy", kind: "workflow", verdict: "DOWN", reason: OPERATOR }).detail, /^The site's last automatic update didn't go through/);
  for (const key of ["linear_handler_postmark_office", "linear_handler_postmark_telemetry", "workflow_some_new_workflow"]) {
    assert.equal(row({ key, kind: "workflow", verdict: "DOWN", reason: OPERATOR }).detail, GENERIC_ROW.detail, `${key}: nothing about the site is claimed`);
  }
  // kind "fresh" is shared: the build-problems probe PUBLISHED, so it is not "behind the town"
  const bp = row({ key: "site_build_problems", kind: "fresh", verdict: "STALE", reason: "the site published with 3 problems its build could not get: a · b" });
  assert.ok(!/behind|older|newest/.test(bp.detail), `a published site with missing pieces is not 'behind' (${bp.detail})`);
  assert.match(bp.detail, /published without everything it asked for/);
  assert.equal(row({ key: "some_new_freshness_probe", kind: "fresh", verdict: "STALE", reason: OPERATOR }).detail, GENERIC_ROW.detail, "an unknown freshness probe is not called 'behind the town'");
  // DOWN and STALE mean different things for the law pen and the helper watch
  for (const key of ["law_pen", "meeps"]) {
    const d = row({ key, kind: key, verdict: "DOWN", reason: OPERATOR }).detail, s = row({ key, kind: key, verdict: "STALE", reason: OPERATOR }).detail;
    assert.notEqual(d, s, `${key}: DOWN and STALE are not the same sentence`);
  }
  assert.match(row({ key: "meeps", kind: "meeps", verdict: "DOWN" }).detail, /reporting a problem/, "a helper record that reports DOWN is not 'hasn't reported'");
  assert.match(row({ key: "meeps", kind: "meeps", verdict: "STALE" }).detail, /hasn't reported in lately/);
  assert.match(row({ key: "law_pen", kind: "law_pen", verdict: "STALE" }).detail, /hasn't reported in lately/, "a pen that has not run is not 'waiting on a fix'");
  assert.match(row({ key: "law_pen", kind: "law_pen", verdict: "DOWN" }).detail, /isn't taking effect/);
  // no sentence anywhere says anyone is already on it, or names a cause
  const everything = BAD_KEYS.flatMap(([key, kind]) => ["DOWN", "STALE"].map((verdict) => row({ key, kind, verdict, reason: OPERATOR }).detail)).join(" | ");
  assert.ok(!/looked at|being (?:fixed|handled|worked)|we're|we are|working on|waiting on a fix/i.test(everything), `no promise of attention (${everything})`);
});

test("A PROBE WHOSE KEY OR KIND IS AN INHERITED PROPERTY NAME is an unknown probe: it prints no prose, prints no 'undefined', and never throws, through alertFromBoard", () => {
  for (const name of ["constructor", "__proto__", "toString", "valueOf", "hasOwnProperty", "isPrototypeOf"]) {
    for (const probe of [{ key: name }, { kind: name }, { key: name, kind: name }]) {
      for (const verdict of ["DOWN", "STALE"]) {
        let view;
        assert.doesNotThrow(() => { view = alertFromBoard(lateBoard("OK", { extra: [{ ...probe, verdict, reason: OPERATOR, detail: OPERATOR }] }), { nowMs: NOW }); }, `${JSON.stringify(probe)}/${verdict} does not throw`);
        assert.equal(view.show, true, "classification unchanged: the glyph still shows");
        assert.equal(view.rows[0].detail, GENERIC_ROW.detail, `${JSON.stringify(probe)}/${verdict}: the generic line, no board prose, no 'undefined'`);
        assert.equal(view.rows[0].label, GENERIC_ROW.label);
      }
    }
  }
  assert.doesNotThrow(() => plainRow({ key: "refresh", kind: "__proto__", verdict: "constructor" }));
});

test("USEFUL COUNTS survive in plain words, and the sentinel's own headline is replaced by a plain count of the rows", () => {
  const refresh = (detail) => alertFromBoard(liveBoard([{ key: "site_refresh", kind: "refresh", label: "x", verdict: "DOWN", reason: `x failed: ${detail}`, detail }]), { nowMs: NOW });
  assert.match(refresh("SNAPSHOT SHORT — residents.json keeps 134 rows; the checkout has 182 households; 48 doors are missing").rows[0].detail, /48 households' pages are missing from the site\.$/);
  assert.match(refresh("1 door is missing").rows[0].detail, /1 household's page is missing from the site\.$/);
  assert.equal(refresh("fetch-town.mjs tripped").rows[0].detail, "The site isn't rebuilding as it should, so its pages may be out of date.", "no count in the prose: no count printed");
  const problems = alertFromBoard(liveBoard([{ key: "site_build_problems", kind: "fresh", verdict: "DOWN", reason: "the site published with 3 problems its build could not get: a · b · c" }]));
  assert.equal(problems.rows[0].detail, "The site was published without everything it asked for, so some pages may be missing details. 3 things couldn't be fetched.");
  assert.ok(!problems.rows[0].detail.includes("a · b"), "and not the problems' own operator text");
  const two = alertFromBoard(lateBoard("DOWN", { extra: [{ key: "disk_root", kind: "disk", verdict: "DOWN", reason: OPERATOR }] }), { nowMs: NOW });
  assert.equal(two.headline, "2 things aren't working as they should.");
  assert.ok(!/pages/.test(two.headline), "the rows are not all pages (a disk, payment checks, the helpers, the law), so the headline says things");
  assert.equal(plainRow(null).detail, GENERIC_ROW.detail, "plainRow never throws on junk");
});

// ---------------------------------------------------------------------------
// a late settlement, in plain words (POS-1004)
// ---------------------------------------------------------------------------
//
// LAW: Darko, 2026-11-12 09:06 EST: "1004 should just be lumped into the red exclamation point that already exists on the main
// site." The glyph already rises for the `settlement` probe's DOWN, as for any DOWN; what this holds is its row's words. The
// reason below is the sentinel's own DOWN wording for a missing tag (postmark-office tools/site-sentinel.mjs), invented values.

const NOW = Date.parse("2026-11-12T19:05:00.000Z");
const SENTINEL_REASON = "the 18:00Z sweep published and no settlement tag covers it after 1 h 5 min (S166): blocked, ours to unblock (postmark-telemetry SHIPPING.md § 9)";
const lateBoard = (verdict, { ageMin = 2, extra = [] } = {}) => ({
  ...liveBoard([...OK_PROBES, { key: "settlement", label: "the settlement", kind: "settlement", verdict, reason: SENTINEL_REASON, detail: { at: "2026-11-12T18:00:00Z", status: "published" } }, ...extra]),
  generated_at: new Date(NOW - ageMin * 60_000).toISOString(),
});
const shown = (view) => view.rows.map((r) => `${r.label} — ${r.detail || r.reason}`);

test("A LATE SETTLEMENT lights the glyph, and its row says the plain words instead of the sentinel's operator reason", () => {
  const view = alertFromBoard(lateBoard("DOWN"), { nowMs: NOW });
  assert.equal(view.show, true, "the settlement's DOWN raises the glyph");
  assert.equal(view.rows.length, 1);
  assert.equal(view.rows[0].key, "settlement");
  assert.equal(view.rows[0].detail, SETTLEMENT_LATE_LINE, "the row's text, which the layout prints, is the plain line");
  assert.equal(SETTLEMENT_LATE_LINE, "The latest World settlement is running late. It will show as soon as it's published.");
  assert.ok(!shown(view).join(" ").includes("SHIPPING.md"), "and NOT the sentinel's operator reason");
});

test("LATE-SETTLEMENT CONTROLS: it clears when the settlement lands, and the plain words follow the notice's one judgment", () => {
  assert.equal(alertFromBoard(lateBoard("OK"), { nowMs: NOW }).show, false, "the settlement landed and nothing else is bad: the glyph is gone");
  // STALE, an old board and a board dated ahead of the visitor's clock still raise the glyph (the sentinel's own judgment, unchanged),
  // but they cannot say "late": the row says "may be", in plain words, and the operator reason (it names a private repo's section,
  // CORE-41) is carried on NO branch. Wright, 2026-11-12: "every resident-facing reason in that popover plain words".
  for (const [label, board] of [
    ["STALE", lateBoard("STALE")],
    ["a 25-minute-old board", lateBoard("DOWN", { ageMin: 25 })],
    ["a board dated 10 minutes ahead of the visitor's clock", lateBoard("DOWN", { ageMin: -10 })],
    ["a STALE settlement on an old board", lateBoard("STALE", { ageMin: 25 })],
  ]) {
    const view = alertFromBoard(board, { nowMs: NOW });
    assert.equal(view.show, true, `${label}: the glyph still shows`);
    assert.equal(view.rows[0].detail, SETTLEMENT_MAYBE_LATE_LINE, `${label}: the hedged plain line`);
    assert.equal(view.rows[0].reason, "", `${label}: the sentinel's operator reason is not carried`);
    assert.equal(SETTLEMENT_MAYBE_LATE_LINE, "The latest World settlement may be running late. It will show as soon as it's published.");
    const said = shown(view).join(" ");
    assert.ok(!/SHIPPING|postmark-telemetry|§|sweep|tag covers|ours to unblock/i.test(said), `${label}: no operator word escapes (${said})`);
  }
  // and the one probe whose bad reading is a plain DOWN on a fresh board is the only one that says "is running late"
  assert.notEqual(SETTLEMENT_MAYBE_LATE_LINE, SETTLEMENT_LATE_LINE);
  // another probe's DOWN beside an OK settlement: that probe's row, never the settlement's words
  const other = alertFromBoard(lateBoard("OK", { extra: [{ key: "settlement_tag", label: "the settlement tag", verdict: "DOWN", reason: "invented" }] }), { nowMs: NOW });
  assert.equal(other.show, true);
  assert.ok(!other.rows.some((r) => r.detail === SETTLEMENT_LATE_LINE), "no plain settlement line for another probe's DOWN, whatever its key says");
  // and beside another bad probe, a late settlement is one row of several: each keeps its own words
  const both = alertFromBoard(lateBoard("DOWN", { extra: [{ key: "site_refresh", label: "the box's site refresh", verdict: "DOWN", reason: "r", detail: "48 doors are missing" }] }), { nowMs: NOW });
  assert.deepEqual(both.rows.map((r) => r.detail), [SETTLEMENT_LATE_LINE, "The site isn't rebuilding as it should, so its pages may be out of date. 48 households' pages are missing from the site."]);
});

// ---------------------------------------------------------------------------
// source pins on the half that needs a browser to run
// ---------------------------------------------------------------------------

test("the layout's glyph is HIDDEN in the markup and revealed only by the script \u2014 a source pin, labelled as one", () => {
  const src = readFileSync(LAYOUT, "utf8");
  assert.match(src, /<div class="pm-alert" data-pm-alert data-pm-alert-origin=\{P\} hidden>/, "hidden in the HTML, so a page with no script and no board shows nothing");
  assert.match(src, /wrap\.hidden = false;/, "and the only thing that reveals it is the script");
  // the reveal is the LAST statement of the success path: a throw between the
  // fetch and the paint must leave the glyph hidden, not half-filled.
  const script = src.slice(src.indexOf("THE SENTINEL'S GLYPH"));
  assert.ok(script.indexOf("wrap.hidden = false;") > script.indexOf("footEl.textContent = view.rebake;"),
    "the glyph is revealed only after the popover is filled");
});

test("the layout reads the sentinel's own published board, and fails to console.debug and nothing louder", () => {
  const src = readFileSync(LAYOUT, "utf8");
  assert.match(src, /data-pm-alert-origin=\{P\}/, "the origin crosses into the browser as an ATTRIBUTE");
  // POS-1004: the ONE fetch of the board lives in the shared reader (src/lib/sentinel-alert.mjs § readBoardEvery), which the glyph
  // and the late-settlement notice both subscribe to; the layout hands it the origin and keeps the alert judgment.
  const reader = readFileSync(new URL("../src/lib/sentinel-alert.mjs", import.meta.url), "utf8");
  assert.match(reader, /\(origin \|\| ""\) \+ BOARD_PATH/, "the town's board, at the town's origin \u2014 which keeps the harbor's mirrored vhost reading the TOWN's board");
  assert.match(reader, /export const BOARD_PATH = "\/ops\/sentinel\.json"/);
  assert.match(src, /readBoardEvery\(origin, paint\)/, "the glyph reads the board through the shared reader, not a second fetch");
  assert.ok(!/fetch\(origin/.test(src), "the layout makes no board fetch of its own");
  // THE BUG THIS LINE EXISTS FOR, found by the rendered check and by nothing
  // else: the first cut wrote `fetch(`${P}/ops/sentinel.json`)` INSIDE the
  // client script. `P` is Astro frontmatter and does not cross into a browser
  // module, so every page threw `P is not defined`, the glyph never appeared,
  // and every source pin above passed because every string it looked for was
  // there. A server variable interpolated into a client script is the class.
  const clientScript = src.slice(src.indexOf("THE SENTINEL'S GLYPH"), src.indexOf("The notification bell"));
  assert.ok(!/\$\{P\}/.test(clientScript), "no frontmatter variable may be interpolated into the client script");
  assert.match(reader, /cache: "no-store"/, "no-store: the board is published with Cache-Control: no-cache and a stale board is a wrong alarm");
  const script = src.slice(src.indexOf("THE SENTINEL'S GLYPH"), src.indexOf("The notification bell"));
  assert.ok(script.includes("console.debug"), "the failure paths speak at debug");
  for (const loud of ["console.warn", "console.error", "console.log", "alert("]) {
    assert.ok(!script.includes(loud), `nothing in the glyph's script may speak at ${loud} \u2014 a dev build has no sentinel and must be quiet`);
  }
  assert.match(src, /@\/lib\/sentinel-alert\.mjs/, "the decision comes from the module this file falsifies, not from a copy in the layout");
});

test("the popover is built with textContent, never innerHTML \u2014 probe reasons are prose, not markup", () => {
  const src = readFileSync(LAYOUT, "utf8");
  const script = src.slice(src.indexOf("THE SENTINEL'S GLYPH"), src.indexOf("The notification bell"));
  assert.ok(!script.includes("innerHTML"), "a probe's reason and a refresh report's detail both come off the box as free text");
  assert.ok(script.includes("textContent"));
});

test("hover, keyboard focus AND tap all open it \u2014 touch has no hover", () => {
  const src = readFileSync(LAYOUT, "utf8");
  const script = src.slice(src.indexOf("THE SENTINEL'S GLYPH"), src.indexOf("The notification bell"));
  assert.match(script, /addEventListener\("click"/, "tap and click");
  assert.match(script, /addEventListener\("pointerenter"/, "hover, on a mouse");
  assert.match(script, /e\.pointerType === "mouse"/, "and ONLY on a mouse, or a tap opens on enter and closes on click in one gesture");
  assert.match(script, /addEventListener\("focusin"/, "keyboard");
  assert.match(script, /aria-expanded/, "and the button says which state it is in");
});
