// chrome-launch.test.mjs: POS-1526, the shared Chrome launcher (test/helpers/chrome.mjs) cleans up on every way a launch can fail.
//
// LAW (POS-1526, the ask): "Make the launcher clean up on every exit path … on the timeout, kill the child and close its pipes before
// rejecting." Its falsifier: "a launch that never prints its DevTools url must leave no live child and let the process exit."
//
// Before this, auth-flow-browser's launcher rejected its 20 s timeout and left the detached Chrome and its piped stderr alive, so the test
// process never exited and Site #593's built-pages job hung for about three hours on 10 December (CORE-144 was the same class, fixed for
// conversations-circles only). Each case here runs a launch in a process of its own, against a node stand-in for Chrome, and asserts that
// the process EXITS on its own within a bound: that is the property CI depends on, read directly rather than through a count of handles.
// No Chrome is needed, so this runs everywhere (Linux CI, the Windows box) and never skips.
//
// NOTHING HERE SIGNALS A PID IT DOESN'T HOLD. Whether the stand-in browser is still alive is read by the driver, the stand-in's own parent,
// through the ChildProcess handle it spawned it with (its exit is seen there or it isn't), never by probing a bare pid afterwards: on the
// Windows box a freed pid comes back within seconds, so a probe (or a kill) by pid could reach a stranger. A stand-in left alive by a broken
// launcher ends itself (after 120 s; a grandchild after 60 s). The one process this file ever kills is its own driver, through the handle it
// spawned it with, and only when the driver outlived its bound.

import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const HELPER = pathToFileURL(join(import.meta.dirname, "helpers", "chrome.mjs")).href;

// The stand-in "Chrome": does what its mode says, and never prints a DevTools url unless told to. It ends on its own after 120 s.
//   silent      starts and says nothing;
//   exits       exits at once, code 3;
//   refuses     names a DevTools socket nobody listens on;
//   grandchild  starts a DETACHED grandchild that inherits its stderr and outlives it (as a Chrome helper can outlive Chrome's main
//               process), then says nothing: once the stand-in is killed, only the launcher closing its own end of the pipe lets go.
//   serves      opens a DevTools socket that accepts the launcher (UI-93), so the launch succeeds and the driver closes it;
//   serves-then-exits  the same, and then exits on its own (code 0) shortly after the launcher connects, before the driver closes it.
const STAND_IN = `const mode = process.env.STAND_IN_MODE;
if (mode === "exits") process.exit(3);
if (mode === "serves" || mode === "serves-then-exits") {
  const http = await import("node:http");
  const { createHash } = await import("node:crypto");
  const s = http.createServer();
  s.on("upgrade", (req, sock) => {
    const accept = createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    sock.write("HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nSec-WebSocket-Accept: " + accept + "\\r\\n\\r\\n");
    if (mode === "serves-then-exits") setTimeout(() => process.exit(0), 200);
  });
  s.listen(0, "127.0.0.1", () => process.stderr.write("DevTools listening on ws://127.0.0.1:" + s.address().port + "/devtools/browser/stand-in\\n"));
}
if (mode === "refuses") process.stderr.write("DevTools listening on ws://127.0.0.1:" + process.env.STAND_IN_PORT + "/devtools/browser/stand-in\\n");
if (mode === "grandchild") {
  const { spawn } = await import("node:child_process");
  spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: ["ignore", "ignore", "inherit"], detached: true, windowsHide: true }).unref();
  process.stderr.write("stand-in: helper up\\n");
}
setTimeout(() => process.exit(0), 120_000);
`;

// The driver: one launch; then it reports the launch's rejection and, for every child it spawned, whether it has SEEN that child exit
// through its own handle (waiting up to 10 s for it), and whether the child said its helper was up (read off the same stderr the launcher
// reads). Then it does nothing more: if the launch left a child or a pipe behind, it cannot exit.
// A launch that SUCCEEDS (the "serves" modes, UI-93) is closed, its close awaited; with serves-then-exits, only once the driver has seen
// the stand-in exit through its handle. Every process.kill the launcher makes is recorded (`kills`): whether it named a process group,
// one of the driver's own children, and whether that child was still running by its handle. Only a signal to a child the driver still
// sees running is passed on; any other is recorded and NOT sent, so a launcher that signals an exited browser's group is caught without
// that signal ever reaching a group whose number may by now be someone else's.
const DRIVER = `import cp from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
const children = [], said = new Map(), kills = [];
const real = cp.spawn;
cp.spawn = function (...a) { const c = real.apply(this, a); children.push(c); said.set(c, ""); c.stderr?.on("data", (d) => said.set(c, said.get(c) + d)); return c; };
syncBuiltinESMExports();
const exited = (c) => c.exitCode !== null || c.signalCode !== null;
const realKill = process.kill.bind(process);
process.kill = (pid, signal) => {
  const c = children.find((k) => k.pid === Math.abs(pid));
  const live = !!c && !exited(c);
  kills.push({ group: pid < 0, ours: !!c, live, signal: signal ?? "SIGTERM" });
  return live ? realKill(pid, signal) : true;
};
const { launch } = await import(${JSON.stringify(HELPER)});
let outcome;
try {
  const b = await launch([process.execPath, process.env.STAND_IN_FILE], { startMs: Number(process.env.START_MS) });
  outcome = { launched: true };
  if (process.env.STAND_IN_MODE === "serves-then-exits") {
    const c = children[0];
    outcome.exitedFirst = exited(c) || await new Promise((ok) => { const t = setTimeout(() => ok(false), 10_000); c.once("exit", () => { clearTimeout(t); ok(true); }); });
  }
  await b.close();
}
catch (e) { outcome = { error: e.message }; }
const spawned = await Promise.all(children.map(async (c) => ({ helperUp: said.get(c).includes("stand-in: helper up"), exited: exited(c) || await new Promise((ok) => {
  const t = setTimeout(() => ok(false), 10_000);
  c.once("exit", () => { clearTimeout(t); ok(true); });
}) })));
console.log(JSON.stringify({ ...outcome, spawned, kills }));
`;

const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });

/** Run one launch in its own process against the stand-in in `mode`; resolve with how (and whether) that process ended within `boundMs`. */
async function failedLaunch(mode, { startMs = 20_000, boundMs = 45_000, port = 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "pos1526-launch-"));
  const files = { standIn: join(dir, "stand-in-chrome.mjs"), driver: join(dir, "driver.mjs") };
  writeFileSync(files.standIn, STAND_IN);
  writeFileSync(files.driver, DRIVER);
  const env = { ...process.env, STAND_IN_FILE: files.standIn, STAND_IN_MODE: mode, STAND_IN_PORT: String(port), START_MS: String(startMs) };
  const driver = spawn(process.execPath, [files.driver], { env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let out = "", err = "";
  driver.stdout.on("data", (d) => { out += d; });
  driver.stderr.on("data", (d) => { err += d; });
  const started = Date.now();
  const ended = await new Promise((ok) => {
    const t = setTimeout(() => ok(null), boundMs);
    driver.on("close", (code, signal) => { clearTimeout(t); ok({ code, signal }); });
  });
  const ms = Date.now() - started;
  // The driver outlived its bound: stop it through the handle this test holds (it is this test's own child, not a bare pid).
  if (!ended) { try { driver.kill("SIGKILL"); } catch { /* gone */ } }
  let report = null;
  try { report = JSON.parse(out.trim().split("\n").at(-1)); } catch { /* the driver printed nothing readable */ }
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* left in the temp dir */ }
  return { ended, ms, report, err: err.trim() };
}

function assertCleanFailure(r, error, why) {
  assert.ok(r.report, `${why}: the driver reported nothing (stderr: ${r.err})`);
  assert.equal(r.report.spawned.length, 1, `${why}: the launch spawned one browser`);
  assert.ok(r.ended, `${why}: the process holding the failed launch did NOT exit within the bound (${r.ms} ms); the launch left its browser or its pipe behind (the browser ${r.report.spawned[0].exited ? "had exited" : "was still alive"})`);
  assert.equal(r.ended.code, 0, `${why}: the driver did not exit cleanly (stderr: ${r.err})`);
  assert.equal(r.report.error, error, `${why}: the launch's real error, unchanged`);
  assert.equal(r.report.spawned[0].exited, true, `${why}: the spawned browser is still alive after the failed launch (its parent never saw it exit)`);
}

test("POS-1526: a launch that never prints its DevTools url rejects with that error, leaves no live child, and lets the process exit", async () => {
  const r = await failedLaunch("silent", { startMs: 1_000 });
  assertCleanFailure(r, "no DevTools url within 1 s", "the start timeout");
  // UI-93: the browser still ran, so its whole group was ended, once
  assert.deepEqual(r.report.kills, [{ group: true, ours: true, live: true, signal: "SIGKILL" }], "the start timeout: one kill, of the running browser's group");
});

test("POS-1526: a browser that exits before its DevTools url rejects with its exit code, and the process exits", async () => {
  const r = await failedLaunch("exits");
  assertCleanFailure(r, "the browser exited early (3)", "an early exit");
  // UI-93: a browser that has exited has no group of its own left to end: its number is free, and signalling it could reach a stranger
  assert.deepEqual(r.report.kills, [], "an early exit: the launcher signalled the group of a browser that had already exited");
});

test("POS-1526: a DevTools url whose socket refuses the connection rejects, kills the browser that printed it, and the process exits", async () => {
  const port = await freePort();
  const r = await failedLaunch("refuses", { port });
  assertCleanFailure(r, `the DevTools socket did not open: it refused the connection (ws://127.0.0.1:${port}/devtools/browser/stand-in)`, "a refused socket");
});

// The pipe's own guard: a helper that outlives the browser's main process keeps the inherited stderr pipe open, so killing the browser is not
// enough; the launcher must close its own end too. (The grandchild is not the launcher's to chase; it ends itself after 60 s.)
test("POS-1526: a browser whose helper outlives it, holding the stderr pipe, still fails the launch and lets the process exit", async () => {
  // 5 s, so the stand-in has started its helper before the timeout on a busy machine; the helper outlives the 25 s bound
  const r = await failedLaunch("grandchild", { startMs: 5_000, boundMs: 25_000 });
  assert.equal(r.report?.spawned?.[0]?.helperUp, true, "the control: the stand-in's helper was up, holding the pipe, before the launch failed");
  assertCleanFailure(r, "no DevTools url within 5 s", "a helper holding the pipe");
});

// UI-93: a browser test's own teardown awaits the shared launcher's close (join-layout-browser's private launcher, before, ended the
// browser's process group by number whether or not that browser still ran). These two cases launch successfully and then close.
test("UI-93: closing a launch whose browser still runs ends that browser's group, once, and the process exits", async () => {
  const r = await failedLaunch("serves");
  assert.ok(r.report, `the driver reported nothing (stderr: ${r.err})`);
  assert.equal(r.report.launched, true, `the control: the launch succeeded (${r.report.error ?? ""})`);
  assert.ok(r.ended && r.ended.code === 0, `the process holding the closed launch did not exit cleanly within the bound (${r.ms} ms; stderr: ${r.err})`);
  assert.equal(r.report.spawned[0].exited, true, "the browser is still alive after its close");
  assert.deepEqual(r.report.kills, [{ group: true, ours: true, live: true, signal: "SIGKILL" }], "a close while the browser runs: one kill, of its group");
});

test("UI-93: closing a launch whose browser has already exited signals no process group, and the process exits", async () => {
  const r = await failedLaunch("serves-then-exits");
  assert.ok(r.report, `the driver reported nothing (stderr: ${r.err})`);
  assert.equal(r.report.launched, true, `the control: the launch succeeded (${r.report.error ?? ""})`);
  assert.equal(r.report.exitedFirst, true, "the control: the browser exited on its own before the close, as the driver saw through its handle");
  assert.ok(r.ended && r.ended.code === 0, `the process holding the closed launch did not exit cleanly within the bound (${r.ms} ms; stderr: ${r.err})`);
  assert.deepEqual(r.report.kills, [], "a close after the browser exited signalled a process group by a number that may now be someone else's");
});
