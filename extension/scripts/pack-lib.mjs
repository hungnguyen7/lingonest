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

// ---- Firefox ----------------------------------------------------------------------------
// The Chrome manifest is the source; the Firefox package gets this transformed copy.

export const GECKO_ID = "lingonest@hungnlab.cloud";
const RELEASES = "https://github.com/hungnguyen7/lingonest/releases";

export function firefoxManifest(chrome) {
  const { key, minimum_chrome_version, options_page, background, ...rest } = chrome;
  return {
    ...rest,
    background: { scripts: [background.service_worker], type: background.type },
    options_ui: { page: options_page, open_in_tab: true },
    browser_specific_settings: {
      gecko: {
        id: GECKO_ID,
        strict_min_version: "128.0", // current ESR; MV3 host permissions are granted on install
        update_url: `${RELEASES}/latest/download/updates.json`,
        // The text you select is sent to the LingoNest server you set up.
        data_collection_permissions: { required: ["websiteContent"] },
      },
    },
  };
}

export const firefoxXpiNames = (version) => [`lingonest-firefox-${version}.xpi`, "lingonest-firefox.xpi"];

export function updatesJson(version) {
  const link = `${RELEASES}/download/v${version}/${firefoxXpiNames(version)[0]}`;
  return JSON.stringify({ addons: { [GECKO_ID]: { updates: [{ version, update_link: link }] } } }, null, 2) + "\n";
}
