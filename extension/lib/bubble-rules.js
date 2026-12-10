// Rules for the selection bubble (classic script: content script + tests).
(() => {
  const MAX_CHARS = 5000;

  function normalizeHost(entry) {
    let h = entry.trim().toLowerCase();
    if (!h || h.startsWith("#")) return "";
    if (h.includes("://")) {
      try { h = new URL(h).hostname; } catch { return ""; }
    }
    h = h.split("/")[0];
    return h.replace(/^www\./, "");
  }

  const entries = (list) => (list || "").split("\n").map(normalizeHost).filter(Boolean);

  function hostBlocked(hostname, list) {
    const host = normalizeHost(hostname);
    return entries(list).some((e) => host === e || host.endsWith("." + e));
  }

  function shouldShow({ enabled, text, hostname, blocklist }) {
    if (!enabled) return false;
    const t = (text || "").trim();
    if (!t || t.length > MAX_CHARS) return false;
    return !hostBlocked(hostname, blocklist);
  }

  function addToBlocklist(list, hostname) {
    const host = normalizeHost(hostname);
    const text = (list || "").trimEnd();
    if (!host || entries(text).includes(host)) return text;
    return text ? `${text}\n${host}` : host;
  }

  globalThis.LingoBubbleRules = { hostBlocked, shouldShow, addToBlocklist };
})();
