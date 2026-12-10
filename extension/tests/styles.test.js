import { test } from "node:test";
import assert from "node:assert/strict";
import "../lib/tones.js";
import "../lib/styles.js";

const S = globalThis.LingoStyles;

test("validateStyle rejects blank name and blank instruction", () => {
  assert.ok(S.validateStyle({ name: "  ", instruction: "short" }, 0, true));
  assert.ok(S.validateStyle({ name: "IT", instruction: " \n " }, 0, true));
  assert.equal(S.validateStyle({ name: "IT", instruction: "short" }, 0, true), null);
});

test("validateStyle counts code points", () => {
  assert.equal(S.validateStyle({ name: "IT", instruction: "😀".repeat(300) }, 0, true), null);
  assert.ok(S.validateStyle({ name: "IT", instruction: "😀".repeat(301) }, 0, true));
  assert.ok(S.validateStyle({ name: "ệ".repeat(41), instruction: "x" }, 0, true));
  assert.equal(S.validateStyle({ name: "ệ".repeat(40), instruction: "x" }, 0, true), null);
});

test("validateStyle refuses a 21st new style", () => {
  assert.ok(S.validateStyle({ name: "a", instruction: "b" }, 20, true));
  assert.equal(S.validateStyle({ name: "a", instruction: "b" }, 20, false), null);
});

test("fromStorage keeps only style keys, ordered by createdAt", () => {
  const items = {
    "style:b": { id: "b", name: "B", instruction: "y", createdAt: 2 },
    serverUrl: "https://x",
    "style:a": { id: "a", name: "A", instruction: "x", createdAt: 1 },
  };
  assert.deepEqual(S.fromStorage(items).map((s) => s.id), ["a", "b"]);
});

test("newStyle trims fields and gets an id", () => {
  const s = S.newStyle({ name: " IT ", instruction: " use IT terms \n" });
  assert.equal(s.name, "IT");
  assert.equal(s.instruction, "use IT terms");
  assert.ok(s.id && typeof s.createdAt === "number");
});

test("toRequest maps presets, styles and deleted styles", () => {
  const styles = [{ id: "a", name: "IT", instruction: "x" }];
  assert.deepEqual(S.toRequest("polite", styles), { tone: "polite" });
  assert.deepEqual(S.toRequest("style:a", styles), { style: "x", styleName: "IT" });
  assert.deepEqual(S.toRequest("style:gone", styles), { tone: "formal" });
});

test("rewriteLabel prefers the style name", () => {
  assert.equal(S.rewriteLabel({ tone: "formal", styleName: "IT" }), "IT");
  assert.equal(S.rewriteLabel({ tone: "polite" }), "Polite");
});

test("rewriteMenu lists presets, then a separator and the styles", () => {
  const items = S.rewriteMenu([{ id: "a", name: "IT", instruction: "x" }]);
  assert.deepEqual(items.slice(0, 2), [{ id: "rewrite:formal", title: "Formal" }, { id: "rewrite:casual", title: "Casual" }]);
  assert.deepEqual(items.slice(-2), [{ id: "rewrite-sep", type: "separator" }, { id: "rewrite:style:a", title: "IT" }]);
});

test("rewriteMenu has no separator without styles", () => {
  assert.equal(S.rewriteMenu([]).length, 8);
});

test("parseMenuId keeps everything after the first colon", () => {
  assert.deepEqual(S.parseMenuId("rewrite:style:a"), { kind: "rewrite", arg: "style:a" });
  assert.deepEqual(S.parseMenuId("rewrite:formal"), { kind: "rewrite", arg: "formal" });
  assert.deepEqual(S.parseMenuId("translate"), { kind: "translate", arg: undefined });
});
