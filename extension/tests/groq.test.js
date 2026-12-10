import { test } from "node:test";
import assert from "node:assert/strict";
import { GROQ_BASE, MODEL, chatBody, groqError, checkKey, createChatStreamParser } from "../lib/groq.js";

test("Groq endpoint and model", () => {
  assert.equal(GROQ_BASE, "https://api.groq.com/openai/v1");
  assert.equal(MODEL, "openai/gpt-oss-120b");
});

test("chatBody streams by default and asks for JSON only when told to", () => {
  const msgs = [{ role: "user", content: "hi" }];
  assert.deepEqual(chatBody(msgs, { temperature: 0.2 }),
    { model: MODEL, messages: msgs, temperature: 0.2, stream: true });
  assert.deepEqual(chatBody(msgs, { temperature: 0.2, json: true, stream: false }),
    { model: MODEL, messages: msgs, temperature: 0.2, stream: false, response_format: { type: "json_object" } });
});

test("groqError: a rejected key needs setup", () => {
  for (const s of [401, 403]) {
    const e = groqError(s);
    assert.equal(e.needsSetup, true);
    assert.match(e.message, /Groq rejected your API key/);
  }
});

test("groqError: rate limit and outages do not need setup", () => {
  assert.match(groqError(429).message, /limit/i);
  assert.equal(groqError(429).needsSetup, false);
  assert.match(groqError(503).message, /HTTP 503/);
  assert.equal(groqError(503).needsSetup, false);
});

test("checkKey: true on 200, false on 401/403, throws otherwise", async () => {
  const seen = [];
  const fake = (status) => async (url, init) => { seen.push([url, init.headers.Authorization]); return { status }; };
  assert.equal(await checkKey("gsk_x", fake(200)), true);
  assert.deepEqual(seen[0], [`${GROQ_BASE}/models`, "Bearer gsk_x"]);
  assert.equal(await checkKey("gsk_x", fake(401)), false);
  assert.equal(await checkKey("gsk_x", fake(403)), false);
  await assert.rejects(checkKey("gsk_x", fake(500)), /HTTP 500/);
});

test("stream parser: deltas in order, across split chunks, until [DONE]", () => {
  const out = [];
  let done = 0;
  const feed = createChatStreamParser((t) => out.push(t), () => done++);
  const ev = (content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
  const all = ev("Xin") + ev(" chào") + `data: ${JSON.stringify({ choices: [{ delta: {} }] })}\n\n` + ev("!") + "data: [DONE]\n\n";
  feed(all.slice(0, 17)); feed(all.slice(17, 60)); feed(all.slice(60));
  assert.deepEqual(out, ["Xin", " chào", "!"]);
  assert.equal(done, 1);
});

test("stream parser: CRLF line ends and keep-alive comments", () => {
  const out = [];
  const feed = createChatStreamParser((t) => out.push(t));
  feed(": ping\r\n\r\ndata: {\"choices\":[{\"delta\":{\"content\":\"ok\"}}]}\r\n\r\n");
  assert.deepEqual(out, ["ok"]);
});

test("stream parser: an error object becomes an exception", () => {
  const feed = createChatStreamParser(() => {});
  assert.throws(() => feed('data: {"error":{"message":"boom"}}\n\n'), /boom/);
});
