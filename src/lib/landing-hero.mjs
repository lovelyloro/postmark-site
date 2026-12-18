// landing-hero.mjs — the signed-out landing's top background: the five newest pictured public Sparks, dimmed, in turn (UI-88).
//
// Darko, 13 December: "can we hotfix the landing page to for the top background to cycle through the 5 most recent spark images, dimmed, instead
// of just the postmark default". Wright's answers, as built here:
//
//   WHICH      the Sparks the signed-out /sparks/ gallery shows (sparks.mjs § galleryEntries: the public register's own rows, never an event read's)
//              that have a picture the gallery would draw (calendar.mjs § pictureOf), newest ACCEPTANCE first: the producer's `accepted_window`
//              (the mark's locked window), highest first; within one window the register's own order. A Spark whose window is not served has no
//              known recency and is not counted among the newest. Never slug order, never the authored experience time.
//   NONE       an unread register is UNAVAILABLE, not empty: null, and the hero keeps the Postmark default. Fewer than five: those there are.
//   SIZE       the gallery's own picture URL, as the gallery draws it (Darko, 13 December: "Deferred originals"). The media door mints no copy
//              larger than 256×286 (Office src/media.mjs THUMB_VARIANTS); the uploads the five newest hang today are 1024 to 1600 px wide, one
//              of them 1.5 MB (a measured cost, not a bound on future uploads). No cache, no image service, no guessed resizing URL.
//   WHEN       the default is the hero's own CSS background and stays until a Spark picture has LOADED; a picture that fails is skipped, never
//              faded to. The FIRST picture loads with the page (its frame's <img> carries its src, lazy, so the hero's place in the viewport
//              fetches it and a signed-in reader's undrawn landing does not); the second to fifth are asked for only once the page is usable,
//              one at a time, each while the one before is showing. One usable picture: no timer at all.
//   MOTION     a slow crossfade (the CSS, HERO_FADE_MS) every HERO_HOLD_MS. Reduced motion: one loaded picture, no fade, no timer, followed live
//              when the reader changes the setting with the page open.
//   PANEL      the Pause/Resume and the shown picture's credit are ONE small control panel for the background (Darko, 13 December: "all united
//              under one little control panel for it, for the background, and remove "SPARK""), hidden until a picture is on (`paint`).
//   PAUSE      a small Pause/Resume button, the panel's first cell (Darko: "Small Pause/Resume"): a pause lasts until Resume is pressed, whatever the
//              reader's focus or pointer does, and no late load turns the picture past it. Holding (focus in the credit, the pointer over it) and
//              the pause are three separate conditions; the picture waits while any one holds. The button itself is no part of the credit's
//              hold: pressing Resume (which focuses it) resumes at once, with focus left on it. Under reduced motion there is nothing to pause:
//              the button is not shown, and Resume can never turn a picture the reader's setting keeps still.
//   CREDIT     each picture's credit (its Spark's title, linking to the Spark's page, and its maker as the site's ResidentMention, as the Spark's
//              own page names its maker: no raw household id) is drawn by
//              the build; this module only says which one is on. The default has none.
//
// Pure: no JSON imports. `heroSparks` runs at build (town/pages/index.astro); `heroRotation` is the timing, with its clock, loader and media
// query handed in, so the suite (test/landing-hero.test.mjs) drives it with fakes; `mountHeroSparks` wires it to the page's own elements.

/** How many pictures the hero turns through (Darko: "the 5 most recent"). */
export const HERO_SPARKS = 5;
/** How long each picture stays, fade included (ms): several seconds, a reading pace. */
export const HERO_HOLD_MS = 9000;
/** The crossfade's length (ms); visitor-landing.css § the hero's Sparks carries the same 2.4s. */
export const HERO_FADE_MS = 2400;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * The hero's pictures, newest acceptance first, or null when the public register was not read (keep the default).
 *   gallery    sparks.mjs galleryEntries(...) — `{ registerOk, entries }`, the /sparks/ grid's own rows
 *   pictureOf  calendar.mjs pictureOf — the picture the gallery draws, or null; the hero shows that very URL
 *   hrefOf     sparks.mjs sparkHref — the Spark's own page
 * Each: `{ id, title, by, src, href }`. The five newest SPARKS: two Sparks that hang the same picture are two Sparks, each with its own credit
 * (the gallery's one de-duplication is by id, in galleryEntries; there is no second one by picture).
 */
export function heroSparks(gallery, { pictureOf, hrefOf, n = HERO_SPARKS } = {}) {
  if (!gallery?.registerOk || !Array.isArray(gallery.entries)) return null;
  const rows = [];
  gallery.entries.forEach((e, order) => {
    const s = e?.spark;
    const src = isObj(s) ? pictureOf(s)?.src ?? null : null;
    const win = s?.accepted_window;
    if (!src || typeof win !== "number" || !Number.isFinite(win)) return;
    rows.push({ s, src, win, order });
  });
  rows.sort((a, b) => b.win - a.win || a.order - b.order);
  return rows.slice(0, n).map(({ s, src }) => ({ id: s.id, title: text(s.body), by: text(s.credit?.by), src, href: hrefOf(s.id) }));
}

/**
 * The timing. Nothing happens until `start()`. Then candidates are loaded IN ORDER, one at a time, until one loads: that one is shown (the
 * default stays until then, and for good if none loads). With motion allowed, the next loadable one is fetched while it shows and takes over
 * `holdMs` after it came on; a held hero (the reader's focus or pointer on the credit, or the pause) waits to be let go.
 *   count      how many candidates
 *   load(i)    Promise<boolean>: candidate i loaded (true) or failed (false); WHEN each may be asked for is the loader's (mountHeroSparks)
 *   show(i)    put candidate i on (its frame and its credit), every other off
 *   reduced    a MediaQueryList for (prefers-reduced-motion: reduce): `.matches`, and "change" events
 *   schedule/cancel/now   setTimeout, clearTimeout, Date.now (the suite hands in a fake clock)
 * Returns `{ start, hold, dispose, state }`.
 */
export function heroRotation({ count, load, show, reduced, schedule = setTimeout, cancel = clearTimeout, now = Date.now, holdMs = HERO_HOLD_MS }) {
  const status = Array.from({ length: count }, () => "idle"); // idle | loading | ok | failed
  const loading = new Map();
  let current = -1, shownAt = 0, timer = null, alive = true, started = false, held = false, waiting = -1, epoch = 0;
  const still = () => reduced?.matches === true;

  function ensure(i) {
    if (status[i] === "ok") return Promise.resolve(true);
    if (status[i] === "failed") return Promise.resolve(false);
    if (loading.has(i)) return loading.get(i);
    status[i] = "loading";
    const p = Promise.resolve().then(() => load(i)).then((ok) => ok === true, () => false).then((ok) => {
      loading.delete(i);
      if (status[i] === "loading") status[i] = ok ? "ok" : "failed";
      return ok;
    });
    loading.set(i, p);
    return p;
  }

  function put(i) {
    current = i; shownAt = now(); waiting = -1;
    show(i);
    advance();
  }

  // the next loadable candidate after the one on, fetched one at a time; none but the one on: no timer
  async function advance() {
    const mine = ++epoch;
    if (timer !== null) { cancel(timer); timer = null; }
    if (!alive || still() || current < 0 || count < 2) return;
    for (let k = 1; k < count; k++) {
      const j = (current + k) % count;
      const ok = await ensure(j);
      if (!alive || mine !== epoch || still()) return;
      if (!ok) continue;
      timer = schedule(() => { timer = null; if (!alive || mine !== epoch || still()) return; if (held) waiting = j; else put(j); }, Math.max(0, holdMs - (now() - shownAt)));
      return;
    }
  }

  async function start() {
    if (started || !alive) return;
    started = true;
    for (let i = 0; i < count; i++) {
      const ok = await ensure(i);
      if (!alive) return;
      if (ok) { put(i); return; }
    }
  }

  // the reader changed the setting with the page open: reduced stops on the picture that is on; allowed again resumes from it
  const onChange = () => { if (!alive) return; if (still()) { epoch++; if (timer !== null) { cancel(timer); timer = null; } waiting = -1; } else if (current >= 0) advance(); };
  reduced?.addEventListener?.("change", onChange);

  return {
    start,
    hold(on) {
      held = !!on;
      if (!held && waiting >= 0 && alive && !still()) put(waiting);
    },
    dispose() {
      alive = false; epoch++;
      if (timer !== null) { cancel(timer); timer = null; }
      reduced?.removeEventListener?.("change", onChange);
    },
    state: () => ({ current, status: [...status], timer: timer !== null, held, alive }),
  };
}

/**
 * The page's wiring. `[data-hero-sparks]` holds one `[data-hero-spark]` frame per candidate: the first frame's <img> carries its `src` (lazy,
 * low priority: it loads with the page where the hero is drawn), every other an empty <img data-src> that is given its `src` only once the
 * browser has loaded it. `[data-hero-credits]` holds one `[data-hero-credit]` each, hidden, and the `[data-hero-pause]` button.
 * Returns the rotation (or null when there are no frames); disposed on `pagehide`, restarted on a page restored from the back-forward cache.
 */
export function mountHeroSparks(doc, win) {
  const box = doc.querySelector("[data-hero-sparks]");
  if (!box) return null;
  const frames = [...box.querySelectorAll("[data-hero-spark]")];
  if (!frames.length) return null;
  const credits = [...doc.querySelectorAll("[data-hero-credit]")];
  const creditBox = doc.querySelector("[data-hero-credits]");
  const pauseBtn = doc.querySelector("[data-hero-pause]");
  const reduced = win.matchMedia("(prefers-reduced-motion: reduce)");
  let probes = [], gen = 0;

  // the page is usable: its load event has fired (the later pictures wait for it; the first does not). One promise, one listener, for the page.
  const usable = new Promise((ok) => (doc.readyState === "complete" ? ok() : win.addEventListener("load", () => ok(), { once: true })));
  // the first picture is the markup's own <img src>: it has loaded, or failed, or it will say which
  const first = (img) => new Promise((ok) => {
    if (!img?.getAttribute("src")) return ok(false);
    if (img.complete) return ok(img.naturalWidth > 0);
    img.addEventListener("load", () => ok(img.naturalWidth > 0), { once: true });
    img.addEventListener("error", () => ok(false), { once: true });
  });
  const load = async (i) => {
    const img = frames[i].querySelector("img");
    if (i === 0) return first(img);
    const mine = gen;
    await usable;
    const src = img?.dataset.src;
    if (!src || mine !== gen) return false; // nothing is asked for on behalf of a turn that has ended
    return new Promise((ok) => {
      const probe = new win.Image();
      probes.push(probe);
      probe.decoding = "async";
      probe.onload = () => {
        const done = () => { img.src = src; ok(true); };
        probe.decode ? probe.decode().then(done, () => ok(false)) : done();
      };
      probe.onerror = () => ok(false);
      probe.src = src;
    });
  };

  // a signed-in reader has this landing in the document but not drawn (town/pages/index.astro: html[data-lens] .pm-landing { display: none }):
  // the first frame's lazy picture is never laid out for them and nothing else is asked for; signing in or out on the page stops or begins the turn
  const signedIn = () => doc.documentElement.hasAttribute("data-lens");
  let rot = null, on = -1;
  // THREE separate conditions keep the picture (and its credit): the reader's focus is on the shown credit, their pointer is over it, or they
  // pressed Pause. One going never clears another: a pointer leaving does not turn the picture away from a link that still has focus, focus
  // leaving does not undo a pause, and only Resume ends a pause.
  let focused = false, pointed = false, paused = false;
  const apply = () => rot?.hold(focused || pointed || paused);
  // the panel (the button and the credits, one plate): shown only while a picture is on, so the default has none.
  // The button: shown only while a picture is on, there is another to turn to, and the reader's setting allows motion; its words say what it does
  const paint = () => {
    if (creditBox) creditBox.hidden = !(on >= 0);
    if (!pauseBtn) return;
    pauseBtn.hidden = !(on >= 0 && frames.length > 1 && !reduced.matches);
    pauseBtn.setAttribute("aria-label", paused ? "Resume the Spark pictures" : "Pause the Spark pictures");
    const word = pauseBtn.querySelector("[data-hero-pause-word]");
    if (word) word.textContent = paused ? "Resume" : "Pause";
    const icon = pauseBtn.querySelector("[data-hero-pause-icon]");
    if (icon) icon.textContent = paused ? "▶" : "❚❚";
    pauseBtn.dataset.paused = paused ? "true" : "false";
  };
  const show = (i) => {
    on = i;
    frames.forEach((f, k) => f.classList.toggle("on", k === i));
    credits.forEach((c, k) => { c.hidden = k !== i; });
    box.dataset.on = String(i);
    paint();
  };
  // what a turn would hide is the shown CREDIT (its title link, the maker's mention), so only focus or the pointer there holds the picture. The
  // Pause/Resume button stays put whatever the turn does: its own focus or hover is not a hold, or Resume, which a click or a tap focuses,
  // would be held by itself. Each event says where focus or the pointer now is (focusin/pointerover: its target; focusout/pointerout: where
  // it went), so moving between the credit's links keeps the hold, and moving from a link to the button lets it go.
  const inCredit = (el) => !!el && !!creditBox?.contains(el) && !pauseBtn?.contains(el);
  const onFocusIn = (e) => { focused = inCredit(e.target); apply(); };
  const onFocusOut = (e) => { focused = inCredit(e.relatedTarget); apply(); };
  const onPointerOver = (e) => { pointed = inCredit(e.target); apply(); };
  const onPointerOut = (e) => { pointed = inCredit(e.relatedTarget); apply(); };
  const onPause = () => { paused = !paused; apply(); paint(); };
  const onSetting = () => paint();
  const begin = () => {
    if (rot || signedIn()) return;
    rot = heroRotation({ count: frames.length, load, show, reduced, schedule: win.setTimeout.bind(win), cancel: win.clearTimeout.bind(win) });
    apply();
    reduced.addEventListener?.("change", onSetting);
    rot.start();
  };
  const end = () => {
    gen++;
    rot?.dispose();
    rot = null;
    reduced.removeEventListener?.("change", onSetting);
    for (const p of probes) { p.onload = null; p.onerror = null; }
    probes = [];
  };
  const lens = typeof win.MutationObserver === "function" ? new win.MutationObserver(() => (signedIn() ? end() : begin())) : null;
  const watch = () => lens?.observe(doc.documentElement, { attributes: true, attributeFilter: ["data-lens"] });
  if (creditBox) {
    creditBox.addEventListener("focusin", onFocusIn);
    creditBox.addEventListener("focusout", onFocusOut);
    creditBox.addEventListener("pointerover", onPointerOver);
    creditBox.addEventListener("pointerout", onPointerOut);
  }
  pauseBtn?.addEventListener("click", onPause);
  win.addEventListener("pagehide", () => { end(); lens?.disconnect(); });
  win.addEventListener("pageshow", (e) => { if (e.persisted) { end(); watch(); begin(); } });
  paint();
  watch();
  begin();
  return { get rotation() { return rot; }, get paused() { return paused; }, dispose: () => { end(); lens?.disconnect(); } };
}
