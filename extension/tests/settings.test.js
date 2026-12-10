import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, KEY_FIELDS, OLD_KEYS, GROQ_ORIGIN, flipLang } from "../lib/settings.js";

test("settings hold the Groq key and no server fields", () => {
  assert.equal(DEFAULTS.llmKey, "");
  for (const k of ["serverUrl", "apiToken", "cfClientId", "cfClientSecret"]) assert.equal(k in DEFAULTS, false, k);
});

test("the key form only saves the Groq key, never preferences", () => {
  assert.deepEqual(KEY_FIELDS, ["llmKey"]);
});

test("settings left over from the server version are listed for removal", () => {
  assert.deepEqual(OLD_KEYS, ["serverUrl", "apiToken", "cfClientId", "cfClientSecret"]);
});

test("the host permission covers Groq's API", () => {
  assert.equal(GROQ_ORIGIN, "https://api.groq.com/*");
});

test("flipLang swaps English and Vietnamese", () => {
  assert.equal(flipLang("en"), "vi");
  assert.equal(flipLang("vi"), "en");
});
