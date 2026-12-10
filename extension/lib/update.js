// Telling Chrome users about a new release. Unpacked extensions never update themselves;
// Firefox installs the signed release on its own, so this is for Chrome, Edge and Brave.

const RELEASES = "https://github.com/hungnguyen7/lingonest/releases/latest/download";
export const UPDATES_URL = `${RELEASES}/updates.json`; // published with every release (Firefox's update manifest)
export const ZIP_URL = `${RELEASES}/lingonest-extension.zip`;
export const UPDATE_KEY = "updateAvailable"; // chrome.storage.local: the newer version, if any
const GECKO_ID = "lingonest@hungnlab.cloud";

const parts = (v) => (typeof v === "string" && /^\d+(\.\d+)*$/.test(v) ? v.split(".").map(Number) : null);

/** true if version a is newer than b ("0.10.0" > "0.9.5"). */
export function isNewer(a, b) {
  const x = parts(a), y = parts(b);
  if (!x || !y) return false;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d > 0;
  }
  return false;
}

/** The highest version listed in a release's updates.json, or null. */
export function latestVersion(json) {
  const list = json?.addons?.[GECKO_ID]?.updates;
  if (!Array.isArray(list)) return null;
  let best = null;
  for (const u of list) if (parts(u?.version) && (!best || isNewer(u.version, best))) best = u.version;
  return best;
}
