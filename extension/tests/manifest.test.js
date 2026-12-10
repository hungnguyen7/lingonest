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
