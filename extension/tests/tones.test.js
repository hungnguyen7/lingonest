import { test } from "node:test";
import assert from "node:assert/strict";
import "../lib/tones.js";

const { TONES, toneLabel } = globalThis.LingoTones;

test("offers the eight preset tones in order", () => {
  assert.deepEqual(TONES.map((t) => t.id),
    ["formal", "casual", "friendly", "polite", "concise", "confident", "simple", "academic"]);
});

test("every tone has a label and a hint", () => {
  for (const t of TONES) assert.ok(t.label && t.hint, t.id);
});

test("toneLabel falls back to the id", () => {
  assert.equal(toneLabel("formal"), "Formal");
  assert.equal(toneLabel("weird"), "weird");
});
