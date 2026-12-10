// Ported from the former server's test_eval.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkOutput, hasCjk } from "../checks.mjs";
import { renderMarkdown } from "../report.mjs";
import { runCase, loadCases } from "../run.mjs";

test("hasCjk detects Chinese characters", () => {
  assert.ok(hasCjk("Xin chào 你好"));
  assert.ok(!hasCjk("Xin chào bạn"));
});

test("translate checks the target language by default", () => {
  const c = { mode: "translate", text: "Hello", target: "auto" };
  assert.deepEqual(checkOutput(c, "Xin chào bạn"), []);
  assert.deepEqual(checkOutput(c, "Hello there"), ["expected Vietnamese output"]);
});

test("flags Chinese characters", () => {
  assert.ok(checkOutput({ mode: "translate", text: "Hello", target: "vi" }, "Xin chào 你好").includes("contains Chinese characters"));
});

test("flags empty output", () => assert.deepEqual(checkOutput({ mode: "correct", text: "x" }, "  "), ["empty output"]));

test("contains and not_contains ignore case", () => {
  const c = { mode: "correct", text: "he go", expect: { contains: ["He goes"], not_contains: ["went"] } };
  assert.deepEqual(checkOutput(c, "he goes."), []);
  assert.deepEqual(checkOutput(c, "He went."), ['missing "He goes"', 'should not contain "went"']);
});

test("contains_any", () => {
  const c = { mode: "translate", text: "deadline", target: "vi", expect: { contains_any: ["hạn chót", "thời hạn"] } };
  assert.deepEqual(checkOutput(c, "Thời hạn là thứ Sáu"), []);
  assert.deepEqual(checkOutput(c, "Ngày cuối"), ['none of "hạn chót", "thời hạn"']);
});

test("unchanged ignores whitespace only", () => {
  const c = { mode: "correct", text: "This is fine.", expect: { unchanged: true } };
  assert.deepEqual(checkOutput(c, " This is fine.\n"), []);
  assert.deepEqual(checkOutput(c, "This is fine!"), ["should be unchanged"]);
});

test("max_ratio limits length", () => {
  const c = { mode: "rewrite", tone: "concise", text: "x".repeat(100), expect: { max_ratio: 0.8 } };
  assert.deepEqual(checkOutput(c, "y".repeat(80)), []);
  assert.deepEqual(checkOutput(c, "y".repeat(90)), ["too long: 90% of input (max 80%)"]);
});

test("rewrite keeps the input language", () => {
  assert.deepEqual(checkOutput({ mode: "rewrite", tone: "formal", text: "pls send file" }, "Vui lòng gửi tệp"), ["expected English output"]);
});

test("lookup needs a valid entry", () => {
  assert.deepEqual(checkOutput({ mode: "lookup", text: "run" }, "nope"), ["invalid lookup JSON"]);
});

test("lookup checks the meaning in context", () => {
  const c = { mode: "lookup", text: "run", context: "She runs a company.", expect: { in_context_any: ["điều hành", "quản lý"] } };
  assert.deepEqual(checkOutput(c, '{"word":"run","in_context":"điều hành","senses":[{"meaning":"chạy"}]}'), []);
  assert.deepEqual(checkOutput(c, '{"word":"run","in_context":"chạy bộ","senses":[{"meaning":"chạy"}]}'),
    ['in_context has none of "điều hành", "quản lý"']);
});

function fakeLLM(chunks) {
  const calls = [];
  return { calls, async *stream(messages, opts) { calls.push([messages, opts]); yield* chunks; } };
}

test("runCase records output, timing and failures", async () => {
  const llm = fakeLLM(["Xin ", "chào"]);
  const rec = await runCase(llm, { id: "t1", mode: "translate", text: "Hello", target: "auto" });
  assert.equal(rec.output, "Xin chào");
  assert.deepEqual(rec.failures, []);
  assert.ok(rec.total_s >= rec.first_token_s && rec.first_token_s >= 0);
  assert.match(llm.calls[0][0][0].content, /Vietnamese/);
});

test("runCase asks for JSON for lookups", async () => {
  const llm = fakeLLM(['{"word":"run","senses":[{"meaning":"chạy"}]}']);
  const rec = await runCase(llm, { id: "l1", mode: "lookup", text: "run" });
  assert.equal(llm.calls[0][1].json, true);
  assert.deepEqual(rec.failures, []);
});

test("runCase records errors and keeps going", async () => {
  const broken = { async *stream() { throw new Error("boom"); } };
  assert.deepEqual((await runCase(broken, { id: "x", mode: "correct", text: "a" })).failures, ["error: boom"]);
});

test("runCase passes the style to the prompt", async () => {
  const llm = fakeLLM(["ok"]);
  await runCase(llm, { id: "s", mode: "rewrite", style: "use IT terms", text: "x" });
  assert.match(llm.calls[0][0][0].content, /use IT terms/);
});

test("report has a summary per model and a section per case", () => {
  const md = renderMarkdown([
    { model: "m1", case: { id: "c1", mode: "correct", text: "he go" }, output: "He goes.", failures: [], first_token_s: 0.1, total_s: 0.5 },
    { model: "m2", case: { id: "c1", mode: "correct", text: "he go" }, output: "He went.", failures: ['missing "goes"'], first_token_s: 0.2, total_s: 1.0 },
  ]);
  assert.ok(md.includes("| m1 | 1/1 (100%) |"));
  assert.ok(md.includes("| m2 | 0/1 (0%) |"));
  assert.ok(md.includes("### c1"));
  assert.ok(md.includes("He went."));
  assert.ok(md.includes('missing "goes"'));
});

test("report shows a case's style", () => {
  const rec = { case: { id: "s", mode: "rewrite", style: "use IT terms", text: "x" }, model: "m", output: "y", failures: [], first_token_s: 0.1, total_s: 0.2 };
  assert.ok(renderMarkdown([rec], { date: "d", cases: 1 }).includes("### s · rewrite · use IT terms"));
});

test("the case file loads, skipping comments, filtered by mode", () => {
  const all = loadCases(new URL("../cases.jsonl", import.meta.url));
  assert.ok(all.length > 20);
  const only = loadCases(new URL("../cases.jsonl", import.meta.url), new Set(["lookup"]));
  assert.ok(only.length > 0 && only.every((c) => c.mode === "lookup"));
});
