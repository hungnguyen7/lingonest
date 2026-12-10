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
  assert.deepEqual(SERVER_KEYS, ["serverUrl", "apiToken", "cfClientId", "cfClientSecret"]);
});
