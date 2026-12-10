import { test } from "node:test";
import assert from "node:assert/strict";
import { createSSEParser } from "../lib/sse.js";

test("parses data events split across chunks", () => {
  const got = [];
  const feed = createSSEParser((e) => got.push(e));
  feed('data: {"type":"delta","te');
  feed('xt":"Hi"}\n\ndata: {"type":"done"}\n\n');
  assert.deepEqual(got, [{ type: "delta", text: "Hi" }, { type: "done" }]);
});

test("handles CRLF line endings", () => {
  const got = [];
  const feed = createSSEParser((e) => got.push(e));
  feed('data: {"type":"done"}\r\n\r\n');
  assert.deepEqual(got, [{ type: "done" }]);
});
