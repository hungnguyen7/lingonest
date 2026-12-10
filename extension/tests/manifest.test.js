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

test("suggested shortcuts use Ctrl+Shift and avoid browser and editor shortcuts", () => {
  // Chrome: T reopen tab, N incognito, W/Q close, R hard reload, B/O bookmarks, I/J/C devtools,
  // A tab search, D bookmark all, M profiles, G find previous. Editors: V paste plain, Z redo.
  // Linux IBus: U unicode input.
  const taken = new Set("TNWQRBOIJCADMGVZU");
  for (const [name, c] of Object.entries(manifest.commands)) {
    if (!c.suggested_key) continue;
    const m = c.suggested_key.default.match(/^Ctrl\+Shift\+([A-Z0-9])$/);
    assert.ok(m, `${name}: ${c.suggested_key.default} is not Ctrl+Shift+<key>`);
    assert.ok(!taken.has(m[1]), `${name}: Ctrl+Shift+${m[1]} clashes with a built-in shortcut`);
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
