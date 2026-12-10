import { test } from "node:test";
import assert from "node:assert/strict";
import { releaseFiles, checkTag, zipNames } from "../scripts/pack-lib.mjs";

test("releaseFiles drops tests, tooling and dev files", () => {
  const files = ["manifest.json", "content.js", "lib/styles.js", "icons/icon16.png", "icons/render.py",
    "tests/styles.test.js", "scripts/pack.mjs", "scripts/pack-lib.mjs", "package.json", "package-lock.json"];
  assert.deepEqual(releaseFiles(files), ["content.js", "icons/icon16.png", "lib/styles.js", "manifest.json"]);
});

test("checkTag accepts a tag matching the manifest version", () => {
  assert.equal(checkTag("v0.7.0", "0.7.0"), null);
  assert.equal(checkTag("refs/tags/v0.7.0", "0.7.0"), null);
});

test("checkTag explains a mismatch", () => {
  assert.match(checkTag("v0.7.1", "0.7.0"), /0\.7\.1.*0\.7\.0/);
  assert.match(checkTag("0.7.0", "0.7.0"), /v0\.7\.0/);
});

test("zipNames gives a versioned and a latest name", () => {
  assert.deepEqual(zipNames("0.7.0"), ["lingonest-extension-0.7.0.zip", "lingonest-extension.zip"]);
});

import { firefoxManifest, firefoxXpiNames, updatesJson, GECKO_ID } from "../scripts/pack-lib.mjs";
import { readFileSync as readFile } from "node:fs";

const chromeManifest = JSON.parse(readFile(new URL("../manifest.json", import.meta.url)));
const UPDATES = "https://github.com/hungnguyen7/lingonest/releases/latest/download/updates.json";

test("firefoxManifest swaps the service worker for background scripts", () => {
  const m = firefoxManifest(chromeManifest);
  assert.deepEqual(m.background, { scripts: ["background.js"], type: "module" });
});

test("firefoxManifest drops Chrome-only keys", () => {
  const m = firefoxManifest(chromeManifest);
  assert.equal(m.key, undefined);
  assert.equal(m.minimum_chrome_version, undefined);
  assert.equal(m.options_page, undefined);
  assert.deepEqual(m.options_ui, { page: "options.html", open_in_tab: true });
});

test("firefoxManifest sets the gecko id, minimum version and update URL", () => {
  const { gecko } = firefoxManifest(chromeManifest).browser_specific_settings;
  assert.equal(gecko.id, GECKO_ID);
  assert.equal(gecko.strict_min_version, "128.0");
  assert.equal(gecko.update_url, UPDATES);
  assert.ok(gecko.data_collection_permissions.required.length > 0);
});

test("firefoxManifest keeps everything else and leaves its input alone", () => {
  const before = JSON.stringify(chromeManifest);
  const m = firefoxManifest(chromeManifest);
  assert.equal(JSON.stringify(chromeManifest), before);
  for (const k of ["name", "version", "permissions", "host_permissions", "content_scripts", "commands", "action", "icons"]) {
    assert.deepEqual(m[k], chromeManifest[k], k);
  }
});

test("firefoxXpiNames gives a versioned and a latest name", () => {
  assert.deepEqual(firefoxXpiNames("0.8.0"), ["lingonest-firefox-0.8.0.xpi", "lingonest-firefox.xpi"]);
});

test("updatesJson points Firefox at the versioned xpi of the release", () => {
  const u = JSON.parse(updatesJson("0.8.0"));
  assert.deepEqual(u.addons[GECKO_ID].updates, [{
    version: "0.8.0",
    update_link: "https://github.com/hungnguyen7/lingonest/releases/download/v0.8.0/lingonest-firefox-0.8.0.xpi",
  }]);
});
