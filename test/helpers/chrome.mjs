// chrome.mjs: the ONE headless-Chrome launcher every browser test file uses (POS-1526). It finds a Chrome, starts it, and speaks to it
// over the DevTools protocol (CDP): `launch(chrome)` resolves to { send, listeners, close }.
//
// WHY ONE LAUNCHER. Each browser test file used to carry its own copy, and most copies rejected a failed start (the 20 s wait for the
// DevTools url, an early exit, a refused socket) without killing the Chrome they had spawned or closing its stderr pipe. The child is
// detached and unref'd, but its piped stderr is a live handle, so the test process never exited and CI's built-pages job sat open for
// hours until someone cancelled it (CORE-144 for conversations-circles; POS-1526 for auth-flow-browser, Site #593 on 10 December).
// Here every exit path of a launch kills the child's process group and closes its pipe before the launch rejects.
//
// `chrome` is a path to the browser, or [program, ...leading args]: the leading args go before Chrome's own, so a test can run a node
// stand-in (`[process.execPath, standIn]`) on any platform. `startMs` is the real 20 s startup limit; the option exists so the tests of
// the failure paths (test/chrome-launch.test.mjs) need not wait it out.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

/** A Chrome or Chromium to drive: CHROME_BIN, one on the PATH, or Playwright's cached Chromium; null when there is none. */
export function findChrome() {
  const named = [process.env.CHROME_BIN, ...["google-chrome-stable", "google-chrome", "chromium", "chromium-browser"].map((n) => {
    const r = spawnSync("sh", ["-c", `command -v ${n}`], { encoding: "utf8" });
    return r.status === 0 ? r.stdout.trim() : null;
  })].filter(Boolean);
  if (named.length) return named[0];
  try {
    const cache = join(homedir(), ".cache", "ms-playwright");
    for (const d of readdirSync(cache).filter((n) => n.startsWith("chromium-")).sort().reverse()) {
      const bin = join(cache, d, "chrome-linux64", "chrome");
      if (existsSync(bin)) return bin;
    }
  } catch { /* none */ }
  return null;
}

const CHROME_ARGS = (profile) => ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-sync", "--disable-extensions", "--hide-scrollbars",
  "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"];

/** How long `close` waits for the killed child to be reaped before it lets go anyway (so the wait itself can never hold the process). */
const REAP_WAIT_MS = 5_000;

/** Each launch's throwaway profile folder in the temp dir starts with this. It carries this process's pid, so a test that counts its own
 *  profiles is never confused by another test file's browser running beside it. */
export const PROFILE_PREFIX = `site-browser-profile-${process.pid}-`;

export async function launch(chrome, { startMs = 20_000 } = {}) {
  const [program, ...leading] = Array.isArray(chrome) ? chrome : [chrome];
  const profile = mkdtempSync(join(tmpdir(), PROFILE_PREFIX));
  // DETACHED, so the whole browser (its renderer, GPU and zygote helpers too) is one process group that a kill ends as one: a helper
  // that outlived the main process would keep the inherited stderr pipe open and hold this test process open for ever.
  const child = spawn(program, [...leading, ...CHROME_ARGS(profile)], { stdio: ["ignore", "ignore", "pipe"], detached: true, windowsHide: true });
  child.unref();
  const closed = new Promise((ok) => child.once("close", ok));
  let ws = null, ready = null, disposed = null;
  // Every way out of a launch comes through here: the timeout, an early exit, a start that failed, a refused socket, and `close`.
  const dispose = () => disposed ??= (async () => {
    clearTimeout(ready);
    try { ws?.close(); } catch { /* gone */ }
    if (child.exitCode === null && child.signalCode === null) {
      try { process.kill(-child.pid, "SIGKILL"); } catch { try { child.kill("SIGKILL"); } catch { /* gone */ } }   // the whole group
    }
    try { child.stderr.destroy(); } catch { /* gone */ }
    // Our own child, killed: wait for its exit to be read. The child is unref'd, so this timer is what keeps the loop turning until the
    // exit arrives (an unref'd wait let the process end with the launch still unsettled); it is bounded, so the wait can't hang either.
    let wait;
    await Promise.race([closed, new Promise((ok) => { wait = setTimeout(ok, REAP_WAIT_MS); })]);
    clearTimeout(wait);
    // Windows holds the profile for a moment after the kill (EPERM, CORE-156): retried, and a leftover temp folder is not a failed test
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 }); } catch { /* left in the temp dir */ }
  })();
  try {
    const wsUrl = await new Promise((ok, no) => {
      let buf = "";
      ready = setTimeout(() => no(new Error(`no DevTools url within ${startMs / 1000} s`)), startMs);
      child.stderr.on("data", (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(ready); ok(m[1]); } });
      child.on("exit", (c) => no(new Error(`the browser exited early (${c})`)));
      child.on("error", (e) => no(new Error(`the browser could not be started: ${e.message}`)));
    });
    ws = new WebSocket(wsUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error(`the DevTools socket did not open: it refused the connection (${wsUrl})`)); });
  } catch (e) {
    await dispose();
    throw e;
  }
  let id = 0;
  const pending = new Map(), listeners = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else listeners.forEach((l) => l(m));
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
    const i = ++id;
    pending.set(i, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)));
    ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
    setTimeout(() => { if (pending.delete(i)) no(new Error(`${method}: no answer in 30 s`)); }, 30_000);
  });
  return { send, listeners, close: dispose };
}
