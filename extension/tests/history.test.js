import { test } from "node:test";
import assert from "node:assert/strict";
import { addEntry } from "../lib/history.js";
import * as HistoryMod from "../lib/history.js";

const entry = (text, extra = {}) => ({ mode: "translate", text, result: "r", target: "vi", at: 1, ...extra });

test("new entries go first", () => {
  const list = addEntry([entry("old")], entry("new"));
  assert.deepEqual(list.map((e) => e.text), ["new", "old"]);
});

test("does not mutate the original list", () => {
  const list = [entry("a")];
  addEntry(list, entry("b"));
  assert.equal(list.length, 1);
});

test("a repeated request replaces the older copy", () => {
  const list = addEntry([entry("a", { result: "old" }), entry("b")], entry("a", { result: "new" }));
  assert.deepEqual(list.map((e) => [e.text, e.result]), [["a", "new"], ["b", "r"]]);
});

test("same text in another mode or target is kept", () => {
  const list = addEntry([entry("a"), entry("a", { target: "en" })], entry("a", { mode: "correct", target: undefined }));
  assert.equal(list.length, 3);
});

test("keeps at most max entries", () => {
  let list = [];
  for (let i = 0; i < 5; i++) list = addEntry(list, entry(String(i)), 3);
  assert.deepEqual(list.map((e) => e.text), ["4", "3", "2"]);
});

test("the same text rewritten in another tone is kept", () => {
  const rw = (tone) => ({ mode: "rewrite", text: "a", result: "r", tone, at: 1 });
  assert.equal(addEntry([rw("formal")], rw("casual")).length, 2);
  assert.equal(addEntry([rw("formal")], rw("formal")).length, 1);
});

test("rewrites with different styles are separate entries", () => {
  const a = { mode: "rewrite", text: "x", tone: "formal", style: "IT", at: 1 };
  const b = { mode: "rewrite", text: "x", tone: "formal", style: "short", at: 2 };
  assert.equal(addEntry([a], b).length, 2);
});

test("historyEntry keeps the style of a rewrite", () => {
  const { historyEntry } = HistoryMod;
  const e = historyEntry({ mode: "rewrite", text: "x", tone: "style:a", style: "IT terms", styleName: "IT" }, " y ", undefined, 5);
  assert.deepEqual(e, { mode: "rewrite", text: "x", result: "y", target: undefined, tone: "style:a",
    style: "IT terms", styleName: "IT", at: 5 });
});

test("historyEntry defaults a rewrite to Formal and drops tone for other modes", () => {
  const { historyEntry } = HistoryMod;
  assert.equal(historyEntry({ mode: "rewrite", text: "x" }, "y", undefined, 1).tone, "formal");
  const t = historyEntry({ mode: "translate", text: "x", tone: "formal" }, "y", "vi", 1);
  assert.equal(t.tone, undefined);
  assert.equal(t.target, "vi");
});
