// Automatic checks for eval outputs. Each returns human-readable failures.
import { LANGUAGES, detectLang, parseLookup, resolveTarget } from "../../extension/lib/prompts.js";

const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/;
export const hasCjk = (text) => CJK.test(text);
const norm = (s) => s.split(/\s+/).filter(Boolean).join(" ");
const quoted = (items) => items.map((i) => `"${i}"`).join(", ");

export function expectedLang(c) {
  if (c.expect && "lang" in c.expect) return c.expect.lang;
  if (c.mode === "translate") return resolveTarget(c.text, c.target || "auto");
  if (c.mode === "rewrite") return detectLang(c.text);
  return null;
}

export function checkOutput(c, output) {
  const out = output.trim();
  if (!out) return ["empty output"];
  const expect = c.expect || {};
  const failures = [];

  if (c.mode === "lookup") {
    let entry;
    try { entry = parseLookup(out); } catch { return ["invalid lookup JSON"]; }
    const want = expect.in_context_any;
    if (want && !want.some((w) => entry.in_context.toLowerCase().includes(w.toLowerCase()))) {
      failures.push(`in_context has none of ${quoted(want)}`);
    }
    return failures;
  }

  if (hasCjk(out)) failures.push("contains Chinese characters");
  const lang = expectedLang(c);
  if (lang && detectLang(out) !== lang) failures.push(`expected ${LANGUAGES[lang]} output`);

  const low = out.toLowerCase();
  for (const w of expect.contains || []) if (!low.includes(w.toLowerCase())) failures.push(`missing "${w}"`);
  const anyOf = expect.contains_any;
  if (anyOf && !anyOf.some((w) => low.includes(w.toLowerCase()))) failures.push(`none of ${quoted(anyOf)}`);
  for (const w of expect.not_contains || []) if (low.includes(w.toLowerCase())) failures.push(`should not contain "${w}"`);
  if (expect.unchanged && norm(out) !== norm(c.text)) failures.push("should be unchanged");
  if ("max_ratio" in expect) {
    const ratio = out.length / Math.max(1, c.text.trim().length);
    if (ratio > expect.max_ratio) {
      failures.push(`too long: ${Math.round(ratio * 100)}% of input (max ${Math.round(expect.max_ratio * 100)}%)`);
    }
  }
  return failures;
}
