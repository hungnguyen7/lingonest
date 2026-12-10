import { test } from "node:test";
import assert from "node:assert/strict";
import "../lib/diff.js";
import "../lib/inplace.js";

const { inplaceOutcome } = globalThis.LingoInplace;
const base = { original: "Tôi gửi file nhé", current: "Tôi gửi file nhé" };

test("a translation replaces the selection", () => {
  assert.deepEqual(inplaceOutcome({ ...base, mode: "translate", result: "I'll send the file." }),
    { action: "replace", text: "I'll send the file.", message: "Translated" });
});

test("the result is trimmed before replacing", () => {
  assert.equal(inplaceOutcome({ ...base, mode: "translate", result: "  Hi \n" }).text, "Hi");
});

test("a grammar fix reports how many changes it made", () => {
  const o = inplaceOutcome({ mode: "correct", original: "he go home", current: "he go home",
    result: "He goes home." });
  assert.equal(o.action, "replace");
  assert.equal(o.message, "Fixed 3 issues"); // he→He, go→goes, home→home.
});

test("a correct sentence is left alone", () => {
  const o = inplaceOutcome({ mode: "correct", original: "All good.", current: "All good.", result: "All good." });
  assert.deepEqual(o, { action: "none", message: "No issues found" });
});

test("surrounding whitespace in the selection is kept when replacing", () => {
  const o = inplaceOutcome({ mode: "correct", original: " he go ", current: " he go ", result: "He goes." });
  assert.equal(o.text, " He goes. ");
});

test("does not replace if the text changed while waiting", () => {
  const o = inplaceOutcome({ ...base, current: "Tôi gửi file nhé!!", mode: "translate", result: "Hi" });
  assert.deepEqual(o, { action: "conflict", text: "Hi", message: "Text changed, not replaced" });
});

test("does not replace if the selection is gone", () => {
  assert.equal(inplaceOutcome({ ...base, current: null, mode: "translate", result: "Hi" }).action, "conflict");
});

test("an empty result is an error", () => {
  assert.deepEqual(inplaceOutcome({ ...base, mode: "translate", result: "  " }),
    { action: "error", message: "The model returned nothing" });
});
