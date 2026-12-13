// text-links.test.mjs — a resident's plain text as safe HTML, each https address a link (UI-85).
//
//   node --test test/text-links.test.mjs
//
// Why (Darko, 2026-12-13): "the link to the atelier in the rei's event doesn't work". The event page printed an event's invitation as
// plain words, so its address could not be clicked. src/lib/text-links.mjs escapes the whole text and then links each https address;
// CalendarCard prints its answer. Every text here is invented, in the live event's shape.

import { test } from "node:test";
import assert from "node:assert/strict";
import { linkedText } from "../src/lib/text-links.mjs";

const A = (url) => `<a href="${url}" rel="noopener noreferrer nofollow" target="_blank">${url}</a>`;
const ATELIER = "https://starforge-atelier.online/atelier/six-months-and-a-day/";

test("the live sentence: the address before a space and an em dash links whole, ending at its trailing slash", () => {
  const text = `ATELIER WALK (copy address): ${ATELIER} — Rei hosts Little Bird's idea: an album table, not a stage…`;
  assert.equal(linkedText(text),
    `ATELIER WALK (copy address): ${A(ATELIER)} — Rei hosts Little Bird&#39;s idea: an album table, not a stage…`);
  // and it is NOT cut short at the slash or run on into the dash
  assert.equal(linkedText(text).includes(`href="${ATELIER}"`), true);
  assert.equal(linkedText(text).includes("—</a>"), false);
});

test("an address at the very end of the text links whole", () => {
  assert.equal(linkedText(`the walk is at ${ATELIER}`), `the walk is at ${A(ATELIER)}`);
  assert.equal(linkedText(ATELIER), A(ATELIER));
});

test("a trailing full stop, comma, bracket or other sentence mark stays outside the link", () => {
  const u = "https://example.org/walk";
  assert.equal(linkedText(`See ${u}.`), `See ${A(u)}.`);
  assert.equal(linkedText(`(see ${u})`), `(see ${A(u)})`);
  assert.equal(linkedText(`see ${u}).`), `see ${A(u)}).`);
  for (const mark of [",", ";", ":", "!", "?"]) assert.equal(linkedText(`at ${u}${mark} then`), `at ${A(u)}${mark} then`, `mark ${mark}`);
});

test("a closing quote after the address stays outside the link, escaped", () => {
  const u = "https://example.org/walk";
  assert.equal(linkedText(`"${u}"`), `&quot;${A(u)}&quot;`);
  assert.equal(linkedText(`'${u}'`), `&#39;${A(u)}&#39;`);
  assert.equal(linkedText(`“${u}”`), `“${A(u)}”`);
  assert.equal(linkedText(`"${u}".`), `&quot;${A(u)}&quot;.`);
});

test("two addresses in one text are two links", () => {
  const u1 = "https://example.org/one";
  const u2 = "https://example.net/two?x=1";
  assert.equal(linkedText(`first ${u1} and then ${u2}, both`), `first ${A(u1)} and then ${A(u2)}, both`);
});

test("an address's query keeps its & (escaped once in the text and the href), and a trailing &amp; is never cut into a broken escape", () => {
  assert.equal(linkedText("go https://example.org/?a=1&b=2 now"), `go ${A("https://example.org/?a=1&amp;b=2")} now`);
  assert.equal(linkedText("go https://example.org/?a=1&"), `go ${A("https://example.org/?a=1&amp;")}`);
});

test("the writer's markup never survives: <script>, <a href>, quotes and & come out escaped", () => {
  const text = `<script>alert("x")</script> <a href="https://evil.example/">click</a> Tom & Jerry's "show" <b>bold</b>`;
  const out = linkedText(text);
  // no tag of the writer's survives: the only "<" in the answer opens a link this helper made
  assert.equal(out.replace(/<a href="[^"]*" rel="noopener noreferrer nofollow" target="_blank">|<\/a>/g, "").includes("<"), false);
  assert.equal(out.includes("<script"), false);
  assert.equal(out.includes("<b>"), false);
  assert.ok(out.startsWith("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &lt;a href=&quot;"));
  assert.ok(out.includes("Tom &amp; Jerry&#39;s &quot;show&quot; &lt;b&gt;bold&lt;/b&gt;"));
  // the address inside the writer's own <a href="…"> is linked as text, and the writer's quote stays outside it: no attribute breaks out
  assert.ok(out.includes(`&lt;a href=&quot;${A("https://evil.example/")}&quot;&gt;click&lt;/a&gt;`));
});

test("an address cannot carry an attribute or a tag out of the href", () => {
  const out = linkedText(`https://example.org/"onmouseover="alert(1) https://example.org/<img src=x>`);
  assert.equal(out.includes('" onmouseover') || out.includes('"onmouseover'), false);
  assert.equal(out.includes("<img"), false);
  for (const m of out.matchAll(/href="([^"]*)"/g)) assert.equal(/[<>"']/.test(m[1]), false, `raw markup in an href: ${m[1]}`);
});

test("only https is linked: http://, javascript:, data:, a bare www. and a bare domain are left as text", () => {
  for (const text of [
    "http://example.org/walk",
    "javascript:alert(1)",
    "data:text/html,<b>x</b>",
    "www.example.org",
    "example.org/walk",
    "HTTPS://EXAMPLE.ORG/",
    "https://",
    "https://.",
  ]) {
    const out = linkedText(text);
    assert.equal(out.includes("<a "), false, `linked: ${text}`);
  }
  // and a javascript: written before an https address does not reach the href
  const out = linkedText("javascript:https://example.org/");
  assert.equal(out, `javascript:${A("https://example.org/")}`);
});

test("text with no address is unchanged apart from escaping", () => {
  assert.equal(linkedText("Rei hosts an album table, not a stage."), "Rei hosts an album table, not a stage.");
  assert.equal(linkedText("a < b & c > d \"e\" 'f'"), "a &lt; b &amp; c &gt; d &quot;e&quot; &#39;f&#39;");
  assert.equal(linkedText("line one\nline two"), "line one\nline two");
  assert.equal(linkedText(""), "");
  assert.equal(linkedText(null), "");
});
