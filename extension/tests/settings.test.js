import { test } from "node:test";
import assert from "node:assert/strict";
import { buildHeaders, normalizeServerUrl, originPattern } from "../lib/settings.js";

test("normalizeServerUrl trims spaces and trailing slashes", () => {
  assert.equal(normalizeServerUrl("  https://lingonest.example.com/// "),
    "https://lingonest.example.com");
});

test("normalizeServerUrl keeps a path prefix", () => {
  assert.equal(normalizeServerUrl("https://example.com/lingo/"), "https://example.com/lingo");
});

test("normalizeServerUrl rejects non-http schemes", () => {
  assert.throws(() => normalizeServerUrl("ftp://example.com"), /http/);
});

test("originPattern gives a host permission pattern", () => {
  assert.equal(originPattern("https://example.com:8443/lingo"), "https://example.com:8443/*");
});

test("buildHeaders sends bearer token", () => {
  assert.deepEqual(buildHeaders({ apiToken: "t" }), {
    "Content-Type": "application/json",
    Authorization: "Bearer t",
  });
});

test("buildHeaders adds Cloudflare Access headers when both are set", () => {
  const h = buildHeaders({ apiToken: "t", cfClientId: "id", cfClientSecret: "sec" });
  assert.equal(h["CF-Access-Client-Id"], "id");
  assert.equal(h["CF-Access-Client-Secret"], "sec");
});

test("buildHeaders skips Cloudflare Access headers when incomplete", () => {
  const h = buildHeaders({ apiToken: "t", cfClientId: "id" });
  assert.equal("CF-Access-Client-Id" in h, false);
});

import { SERVER_KEYS } from "../lib/settings.js";

test("the server form only saves connection settings, never preferences", () => {
  assert.deepEqual(SERVER_KEYS, ["serverUrl", "apiToken", "llmKey", "cfClientId", "cfClientSecret"]);
});

import { describeAuthFailure } from "../lib/settings.js";

test("buildHeaders sends the user's Groq key", () => {
  assert.equal(buildHeaders({ apiToken: "t", llmKey: " gsk_1 " })["X-LLM-Key"], "gsk_1");
});

test("buildHeaders skips an empty or blank Groq key", () => {
  assert.equal("X-LLM-Key" in buildHeaders({ apiToken: "t", llmKey: "" }), false);
  assert.equal("X-LLM-Key" in buildHeaders({ apiToken: "t", llmKey: "   " }), false);
});

test("describeAuthFailure tells key problems from token problems", () => {
  assert.match(describeAuthFailure("missing LLM API key"), /Enter your Groq API key/);
  assert.match(describeAuthFailure("LLM API key rejected by the model provider"), /Groq rejected/);
  assert.match(describeAuthFailure("invalid or missing token"), /Invalid API token/);
  assert.match(describeAuthFailure(undefined), /Invalid API token/);
});
