import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url)));

test("optional host permissions are not redundant with required ones", () => {
  // Chrome warns and drops optional origins already covered by <all_urls>.
  if ((manifest.host_permissions || []).includes("<all_urls>")) {
    assert.deepEqual(manifest.optional_host_permissions || [], []);
  }
});

test("every content script and icon file listed in the manifest exists", () => {
  const files = [
    ...manifest.content_scripts.flatMap((c) => c.js),
    ...Object.values(manifest.icons),
    manifest.background.service_worker,
    manifest.options_page,
    manifest.action.default_popup,
  ];
  for (const f of files) readFileSync(new URL(`../${f}`, import.meta.url));
});

test("at most 4 commands have a suggested shortcut (Chrome refuses to load more)", () => {
  const withKeys = Object.values(manifest.commands).filter((c) => c.suggested_key);
  assert.ok(withKeys.length <= 4, `${withKeys.length} suggested shortcuts`);
});

test("suggested shortcuts are unique", () => {
  const keys = Object.values(manifest.commands).filter((c) => c.suggested_key).map((c) => c.suggested_key.default);
  assert.equal(new Set(keys).size, keys.length);
});
