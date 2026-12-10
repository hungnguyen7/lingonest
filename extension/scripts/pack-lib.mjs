// Pure helpers for building the release zip (tested in tests/pack.test.js).

// Files that are for development only and never shipped in the extension.
const EXCLUDE = [/^tests\//, /^scripts\//, /^package(-lock)?\.json$/, /^icons\/render\.py$/, /^node_modules\//];

export function releaseFiles(paths) {
  return paths.filter((p) => !EXCLUDE.some((re) => re.test(p))).sort();
}

// Returns null when the git tag matches the manifest version, else a message.
export function checkTag(tag, version) {
  const name = String(tag).replace(/^refs\/tags\//, "");
  if (name === `v${version}`) return null;
  return `Tag ${name} does not match manifest version ${version}: tag it v${version}, or bump the version.`;
}

export const zipNames = (version) => [`lingonest-extension-${version}.zip`, "lingonest-extension.zip"];
