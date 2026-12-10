import { test } from "node:test";
import assert from "node:assert/strict";
import { isNewer, latestVersion, UPDATES_URL, ZIP_URL } from "../lib/update.js";

test("isNewer compares versions part by part", () => {
  assert.equal(isNewer("0.9.1", "0.9.0"), true);
  assert.equal(isNewer("0.10.0", "0.9.5"), true);
  assert.equal(isNewer("1.0", "0.99.9"), true);
  assert.equal(isNewer("0.9.0", "0.9.0"), false);
  assert.equal(isNewer("0.9", "0.9.0"), false);
  assert.equal(isNewer("0.8.9", "0.9.0"), false);
});

test("isNewer ignores anything that is not a version", () => {
  assert.equal(isNewer("", "0.9.0"), false);
  assert.equal(isNewer(undefined, "0.9.0"), false);
  assert.equal(isNewer("v1.0.0", "0.9.0"), false);
});

const updates = (versions) => ({ addons: { "lingonest@hungnlab.cloud": {
  updates: versions.map((version) => ({ version, update_link: `https://x/${version}.xpi` })) } } });

test("latestVersion reads the highest version in the release's updates.json", () => {
  assert.equal(latestVersion(updates(["0.9.0"])), "0.9.0");
  assert.equal(latestVersion(updates(["0.9.0", "0.10.0", "0.9.5"])), "0.10.0");
});

test("latestVersion is null for anything unexpected", () => {
  assert.equal(latestVersion({}), null);
  assert.equal(latestVersion(null), null);
  assert.equal(latestVersion(updates([])), null);
  assert.equal(latestVersion({ addons: { "lingonest@hungnlab.cloud": { updates: [{ version: 3 }] } } }), null);
});

test("update links point at the latest GitHub release", () => {
  assert.equal(UPDATES_URL, "https://github.com/hungnguyen7/lingonest/releases/latest/download/updates.json");
  assert.equal(ZIP_URL, "https://github.com/hungnguyen7/lingonest/releases/latest/download/lingonest-extension.zip");
});
