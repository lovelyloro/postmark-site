// lib-serve.mjs — which /src/lib/ module a browser harness may serve: the conversations harnesses' one rule.
//
// The conversations harnesses (test/conversations-circles.test.mjs, test/conversations-room-link.test.mjs) serve the page's own module script
// the site's src/lib modules as they are, and the browser follows their imports. Until this helper they served only a FLAT /src/lib/<name>.mjs,
// so a module the page reached through a nested path (src/lib/household-dashboard/reads.mjs, reached by speaking-as.mjs > human-profile.mjs once
// week 50 took main's POS-1437) answered 404, the page's module never ran, and every reader test timed out. The built site bundles these
// imports, so the page was right and the harness was wrong.
//
// The rule: any /src/lib/**/<name>.mjs whose every segment is a plain name (letters, digits, `.`, `_`, `-`; never `.` or `..`), which resolves
// to a file inside src/lib, and whose REAL path (links followed) is inside src/lib's real path. Nothing outside src/lib is ever served, through a
// `..` or through a junction or symlink that points out.
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { posix, resolve, sep } from "node:path";

const PREFIX = "/src/lib/";
const SEGMENT = /^[A-Za-z0-9._-]+$/;

/** The file a harness serves for a request path (already URL-decoded), or null. */
export function libFile(root, urlPath) {
  if (typeof urlPath !== "string" || !urlPath.startsWith(PREFIX) || !urlPath.endsWith(".mjs")) return null;
  const segs = urlPath.slice(PREFIX.length).split("/");
  if (segs.some((s) => !SEGMENT.test(s) || s === "." || s === "..")) return null;
  const lib = resolve(root, "src", "lib");
  const file = resolve(lib, ...segs);
  if (!file.startsWith(lib + sep)) return null;
  if (!existsSync(file) || !statSync(file).isFile()) return null;
  // a link inside src/lib that points out: its target is judged, not its name
  return realpathSync(file).startsWith(realpathSync(lib) + sep) ? file : null;
}

// THE SCAN is es-module-lexer's, the parser Vite and Astro themselves use to find a module's imports: it tracks strings, template literals,
// regular expressions and both kinds of comment in one pass, so an import is never hidden by a comment or a string and never invented from one.
// It is ASTRO'S dependency, not this repo's (astro's own package.json lists "es-module-lexer" under "dependencies"; this repo's package.json and
// lockfile do not name it). So it is resolved FROM ASTRO'S FOLDER, as astro itself resolves it: wherever npm installs it for astro (hoisted or
// nested under astro), this finds the same copy, and a re-install cannot make it a hoisting accident. If astro ever stops depending on it, the
// require below throws by name and every test that walks the graph fails loudly; nothing skips.
const fromHere = createRequire(import.meta.url);
const fromAstro = createRequire(fromHere.resolve("astro/package.json"));
const lexer = fromAstro("es-module-lexer");
await lexer.init;

/**
 * The module specifiers a browser would load from this source: static imports, re-exports (`export … from`), bare `import "x"`, and dynamic
 * `import("x")` with a literal. A dynamic import of a computed value and `import.meta` carry no specifier and are left out.
 */
export function importSpecifiers(source) {
  const [imports] = lexer.parse(source);
  return imports.filter((i) => i.d !== -2 && typeof i.n === "string").map((i) => i.n);
}

/**
 * Walk the modules a browser loads from `entries` (URL paths under /src/lib/), resolving each import as the browser does against the
 * importing module's URL. Returns the paths served, the paths the harness would refuse (404), and the specifiers a browser cannot resolve
 * without an import map (bare names, `@/…`).
 */
export function moduleGraph(root, entries) {
  const seen = new Map();
  const unresolved = [];
  const queue = [...entries];
  while (queue.length) {
    const url = queue.shift();
    if (seen.has(url)) continue;
    const file = libFile(root, url);
    seen.set(url, file);
    if (!file) continue;
    for (const spec of importSpecifiers(readFileSync(file, "utf8"))) {
      if (spec.startsWith("./") || spec.startsWith("../")) queue.push(posix.normalize(posix.join(posix.dirname(url), spec)));
      else if (spec.startsWith("/")) queue.push(spec);
      else unresolved.push(`${url} imports ${spec}`);
    }
  }
  const served = [], refused = [];
  for (const [url, file] of seen) (file ? served : refused).push(url);
  return { served, refused, unresolved };
}
