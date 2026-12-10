import { test } from "node:test";
import assert from "node:assert/strict";
import "../lib/diff.js";

const { diffWords } = globalThis.LingoDiff;

test("identical text is a single equal segment", () => {
  assert.deepEqual(diffWords("He goes home.", "He goes home."), [
    { op: "eq", text: "He goes home." },
  ]);
});

test("a replaced word becomes del then ins", () => {
  assert.deepEqual(diffWords("He go home.", "He goes home."), [
    { op: "eq", text: "He " },
    { op: "del", text: "go" },
    { op: "ins", text: "goes" },
    { op: "eq", text: " home." },
  ]);
});

test("an inserted word is a single ins", () => {
  assert.deepEqual(diffWords("I went store", "I went to store"), [
    { op: "eq", text: "I went " },
    { op: "ins", text: "to " },
    { op: "eq", text: "store" },
  ]);
});

test("joining the segments rebuilds both texts", () => {
  const a = "she don't know where is the office";
  const b = "She doesn't know where the office is.";
  const segs = diffWords(a, b);
  const join = (ops) => segs.filter((s) => ops.includes(s.op)).map((s) => s.text).join("");
  assert.equal(join(["eq", "del"]), a);
  assert.equal(join(["eq", "ins"]), b);
});

const { countChanges } = globalThis.LingoDiff;

test("countChanges is zero for identical text", () => {
  assert.equal(countChanges(diffWords("Hi there.", "Hi there.")), 0);
});

test("countChanges treats an adjacent del+ins as one change", () => {
  assert.equal(countChanges(diffWords("He go home.", "He goes home.")), 1);
});

test("countChanges counts separate edits", () => {
  // he→He, go→goes, school→school.
  assert.equal(countChanges(diffWords("he go to school", "He goes to school.")), 3);
});
