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
