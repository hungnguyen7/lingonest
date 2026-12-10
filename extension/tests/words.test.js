import { test } from "node:test";
import assert from "node:assert/strict";
import "../lib/words.js";

const { lookupWord, extractSentence } = globalThis.LingoWords;

test("a single word is a lookup candidate", () => {
  assert.equal(lookupWord("deprecated"), "deprecated");
});

test("surrounding punctuation and spaces are stripped", () => {
  assert.equal(lookupWord("  “Hello,” "), "Hello");
});

test("short phrases up to three words are candidates", () => {
  assert.equal(lookupWord("look up to"), "look up to");
});

test("Vietnamese words are candidates", () => {
  assert.equal(lookupWord("chạy"), "chạy");
});

test("hyphens and apostrophes inside a word are kept", () => {
  assert.equal(lookupWord("well-known"), "well-known");
  assert.equal(lookupWord("don't"), "don't");
});

test("sentences are not candidates", () => {
  assert.equal(lookupWord("I like it. You too"), null);
  assert.equal(lookupWord("this is four words"), null);
});

test("text without letters is not a candidate", () => {
  assert.equal(lookupWord("1234"), null);
  assert.equal(lookupWord("  "), null);
});

test("extractSentence returns the sentence around the selection", () => {
  const text = "First one. She runs a small company! Last one.";
  const start = text.indexOf("runs");
  assert.equal(extractSentence(text, start, start + 4), "She runs a small company!");
});

test("extractSentence stops at line breaks", () => {
  const text = "Title\nWe had a picnic on the bank of the river\nNext";
  const start = text.indexOf("bank");
  assert.equal(extractSentence(text, start, start + 4), "We had a picnic on the bank of the river");
});

test("extractSentence caps very long sentences around the word", () => {
  const text = "a ".repeat(400) + "WORD" + " b".repeat(400);
  const start = text.indexOf("WORD");
  const s = extractSentence(text, start, start + 4);
  assert.ok(s.length <= 300, String(s.length));
  assert.ok(s.includes("WORD"));
});

test("directionTitle names the translation direction", () => {
  const { directionTitle } = globalThis.LingoWords;
  assert.equal(directionTitle("vi"), "English → Vietnamese");
  assert.equal(directionTitle("en"), "Vietnamese → English");
});

test("directionTitle is null without a target language (rewrite sends only its tone)", () => {
  const { directionTitle } = globalThis.LingoWords;
  assert.equal(directionTitle(undefined), null);
  assert.equal(directionTitle("fr"), null);
});
