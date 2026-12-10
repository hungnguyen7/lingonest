export const DEFAULTS = {
  serverUrl: "",
  apiToken: "",
  llmKey: "", // the user's own Groq key, sent as X-LLM-Key; kept in local storage, not synced
  cfClientId: "",
  cfClientSecret: "",
  historyEnabled: true,
  explainLang: "vi",
  selectionBubble: true,
  bubbleBlocklist: "",
};

// Saved by the settings form's Save button. Preferences save on change instead,
// so a stale form never overwrites them (e.g. a site hidden from the bubble).
export const SERVER_KEYS = ["serverUrl", "apiToken", "llmKey", "cfClientId", "cfClientSecret"];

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

export function buildHeaders({ apiToken, llmKey, cfClientId, cfClientSecret }) {
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiToken}`,
  };
  if (llmKey?.trim()) headers["X-LLM-Key"] = llmKey.trim();
  if (cfClientId && cfClientSecret) {
    headers["CF-Access-Client-Id"] = cfClientId;
    headers["CF-Access-Client-Secret"] = cfClientSecret;
  }
  return headers;
}

// A 401 is either the server's API token or the user's Groq key: the detail says which.
export function describeAuthFailure(detail) {
  const d = String(detail ?? "");
  if (d === "missing LLM API key") return "Enter your Groq API key in LingoNest settings.";
  if (/LLM API key rejected/.test(d)) return "Groq rejected your API key. Check it in LingoNest settings.";
  return "Invalid API token. Check LingoNest settings.";
}

export async function loadSettings() {
  return { ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) };
}
