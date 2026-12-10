// Ported from the former server's test_prompts.py and test_lookup_parse.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMessages, detectLang, resolveTarget, parseLookup, LIMITS, TONE_PROMPTS } from "../lib/prompts.js";

test("detectLang: Vietnamese by diacritics", () => assert.equal(detectLang("Tôi muốn dịch câu này"), "vi"));
test("detectLang: defaults to English", () => assert.equal(detectLang("I want to translate this"), "en"));
test("detectLang: decomposed Vietnamese (NFD) still counts", () =>
  assert.equal(detectLang("Tôi muốn".normalize("NFD")), "vi"));
test("resolveTarget: auto flips vi to en", () => assert.equal(resolveTarget("Xin chào bạn", "auto"), "en"));
test("resolveTarget: auto flips en to vi", () => assert.equal(resolveTarget("Hello friend", "auto"), "vi"));
test("resolveTarget: explicit target is kept", () => assert.equal(resolveTarget("Hello friend", "en"), "en"));

test("translate messages name the target language and carry the text", () => {
  const m = buildMessages("translate", "Hello", { target: "vi" });
  assert.equal(m[0].role, "system");
  assert.match(m[0].content, /Vietnamese/);
  assert.deepEqual(m.at(-1), { role: "user", content: "Hello" });
});

test("correct messages ask to keep the style, with two few-shot examples", () => {
  const m = buildMessages("correct", "he go to school");
  assert.match(m[0].content.toLowerCase(), /grammar/);
  assert.match(m[0].content.toLowerCase(), /style/);
  assert.equal(m.length, 6);
  assert.deepEqual(m[1], { role: "user", content: "she don't know where is the office" });
  assert.deepEqual(m[2], { role: "assistant", content: "She doesn't know where the office is." });
  assert.equal(m.at(-1).content, "he go to school");
});

test("explain messages use the language and include both texts", () => {
  const m = buildMessages("explain", "he go", { target: "vi", corrected: "He goes." });
  assert.match(m[0].content, /Vietnamese/);
  assert.equal(m.at(-1).content, "Original:\nhe go\n\nCorrected:\nHe goes.");
});

test("rewrite messages describe the tone and keep the language", () => {
  const m = buildMessages("rewrite", "pls send file", { tone: "formal" });
  assert.match(m[0].content.toLowerCase(), /formal/);
  assert.match(m[0].content.toLowerCase(), /same language/);
  assert.equal(m.at(-1).content, "pls send file");
});

test("rewrite rejects an unknown tone", () => {
  assert.throws(() => buildMessages("rewrite", "x", { tone: "angry" }), /tone/);
});

test("rewrite with a style uses it instead of the tone", () => {
  const m = buildMessages("rewrite", "pls send file", { tone: "formal", style: "basic words,\nprecise IT terms" });
  assert.ok(m[0].content.includes("basic words,\nprecise IT terms"));
  assert.doesNotMatch(m[0].content.toLowerCase(), /formal/);
  assert.match(m[0].content.toLowerCase(), /same language/);
});

test("lookup messages ask for JSON in the language, with the context", () => {
  const m = buildMessages("lookup", "run", { target: "vi", context: "She runs a small company." });
  assert.match(m[0].content, /JSON/);
  assert.match(m[0].content, /Vietnamese/);
  assert.equal(m.at(-1).content, "Word: run\nContext: She runs a small company.");
});

test("lookup messages without context", () => {
  assert.equal(buildMessages("lookup", "run", { target: "vi" }).at(-1).content, "Word: run");
});

test("lookup context is cut at the limit", () => {
  const m = buildMessages("lookup", "run", { target: "vi", context: "x".repeat(LIMITS.context + 50) });
  assert.equal(m.at(-1).content, "Word: run\nContext: " + "x".repeat(LIMITS.context));
});

test("unknown mode throws", () => assert.throws(() => buildMessages("dance", "x"), /mode/));

test("the eight preset tones are the extension's tones", () => {
  assert.deepEqual(Object.keys(TONE_PROMPTS),
    ["formal", "casual", "friendly", "polite", "concise", "confident", "simple", "academic"]);
});

const GOOD = `{"word": "run", "ipa": "/rʌn/", "in_context": "điều hành",
  "senses": [{"pos": "verb", "meaning": "chạy", "definition": "di chuyển nhanh bằng chân",
              "example": "I run every day.", "example_translation": "Tôi chạy mỗi ngày."}]}`;

test("parseLookup parses valid JSON", () => {
  const d = parseLookup(GOOD);
  assert.equal(d.word, "run");
  assert.equal(d.ipa, "/rʌn/");
  assert.equal(d.in_context, "điều hành");
  assert.equal(d.senses[0].meaning, "chạy");
});

test("parseLookup strips markdown fences and surrounding text", () => {
  assert.equal(parseLookup("Here you go:\n```json\n" + GOOD + "\n```").word, "run");
});

test("parseLookup fills missing fields with empty strings", () => {
  const d = parseLookup('{"word": "cat", "senses": [{"meaning": "con mèo"}]}');
  const s = d.senses[0];
  assert.equal(d.ipa, ""); assert.equal(d.in_context, "");
  assert.equal(s.pos, ""); assert.equal(s.example, ""); assert.equal(s.example_translation, "");
});

test("parseLookup keeps at most three senses and drops empty ones", () => {
  const senses = [0, 1, 2, 3, 4].map((i) => `{"meaning": "m${i}"}`).join(",");
  const d = parseLookup(`{"word": "x", "senses": [{"meaning": ""}, ${senses}]}`);
  assert.deepEqual(d.senses.map((s) => s.meaning), ["m0", "m1", "m2"]);
});

test("parseLookup rejects non-JSON", () => assert.throws(() => parseLookup("I don't know this word")));
test("parseLookup rejects JSON without senses", () => assert.throws(() => parseLookup('{"word": "x", "senses": []}')));
