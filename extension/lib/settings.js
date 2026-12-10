export const DEFAULTS = {
  serverUrl: "",
  apiToken: "",
  cfClientId: "",
  cfClientSecret: "",
  historyEnabled: true,
  explainLang: "vi",
  selectionBubble: true,
  bubbleBlocklist: "",
};

// Saved by the settings form's Save button. Preferences save on change instead,
// so a stale form never overwrites them (e.g. a site hidden from the bubble).
export const SERVER_KEYS = ["serverUrl", "apiToken", "cfClientId", "cfClientSecret"];

export function normalizeServerUrl(raw) {
  const url = new URL(raw.trim());
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Server URL must start with http:// or https://");
  }
  return (url.origin + url.pathname).replace(/\/+$/, "");
}

export function originPattern(serverUrl) {
  return new URL(serverUrl).origin + "/*";
}

export function buildHeaders({ apiToken, cfClientId, cfClientSecret }) {
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiToken}`,
  };
  if (cfClientId && cfClientSecret) {
    headers["CF-Access-Client-Id"] = cfClientId;
    headers["CF-Access-Client-Secret"] = cfClientSecret;
  }
  return headers;
}

export async function loadSettings() {
  return { ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) };
}
