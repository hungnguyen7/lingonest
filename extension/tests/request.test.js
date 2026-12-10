import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRequest, flipLang } from "../lib/request.js";

test("translate defaults to auto target and no retry", () => {
  assert.deepEqual(buildRequest({ mode: "translate", text: "Hi" }), {
    path: "/v1/translate", body: { text: "Hi", target: "auto", retry: false },
  });
});

test("translate keeps explicit target and retry flag", () => {
  assert.deepEqual(buildRequest({ mode: "translate", text: "Hi", target: "en", retry: true }).body,
    { text: "Hi", target: "en", retry: true });
});

test("correct sends text and retry", () => {
  assert.deepEqual(buildRequest({ mode: "correct", text: "he go" }), {
    path: "/v1/correct", body: { text: "he go", retry: false },
  });
});

test("explain sends original, corrected and language", () => {
  assert.deepEqual(
    buildRequest({ mode: "explain", text: "he go", corrected: "He goes.", lang: "en" }), {
      path: "/v1/explain", body: { text: "he go", corrected: "He goes.", lang: "en" },
    });
});

test("explain defaults to Vietnamese", () => {
  assert.equal(buildRequest({ mode: "explain", text: "a", corrected: "b" }).body.lang, "vi");
});

test("unknown mode throws", () => {
  assert.throws(() => buildRequest({ mode: "summarize", text: "x" }), /mode/);
});

test("flipLang swaps English and Vietnamese", () => {
  assert.equal(flipLang("en"), "vi");
  assert.equal(flipLang("vi"), "en");
});
