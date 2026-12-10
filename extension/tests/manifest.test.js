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

test("no command has a default shortcut: users pick their own", () => {
  // Defaults clash with other extensions and with browser shortcuts (Firefox's own
  // Ctrl+Shift+E/Y, for one), and a clash silently leaves the command unassigned.
  for (const [name, c] of Object.entries(manifest.commands)) {
    assert.equal(c.suggested_key, undefined, `${name} has a suggested_key`);
  }
});

test("manifest has a fixed key so the extension id does not depend on the folder", () => {
  assert.match(manifest.key || "", /^MII[A-Za-z0-9+/=]+$/);
});

test("every file the background injects is shipped", async () => {
  const { releaseFiles } = await import("../scripts/pack-lib.mjs");
  const bg = readFileSync(new URL("../background.js", import.meta.url), "utf8");
  const injected = [...bg.matchAll(/"((?:ui|lib)\/[\w-]+\.js|content\.js)"/g)].map((m) => m[1]);
  const shipped = new Set(releaseFiles(injected));
  for (const f of injected) assert.ok(shipped.has(f), f);
});
