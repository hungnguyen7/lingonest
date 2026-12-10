export const DEFAULTS = {
  llmKey: "", // the user's Groq API key; kept in local storage, not synced
  historyEnabled: true,
  explainLang: "vi",
  selectionBubble: true,
  bubbleBlocklist: "",
};

// Saved by the settings form's Save button. Preferences save on change instead,
// so a stale form never overwrites them (e.g. a site hidden from the bubble).
export const KEY_FIELDS = ["llmKey"];

// Settings from the versions that talked to a LingoNest server, removed on update.
export const OLD_KEYS = ["serverUrl", "apiToken", "cfClientId", "cfClientSecret"];

// Covered by the <all_urls> host permission; Firefox lets users withdraw it.
export const GROQ_ORIGIN = "https://api.groq.com/*";

export const flipLang = (lang) => (lang === "en" ? "vi" : "en");

export async function loadSettings() {
  return { ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) };
}
