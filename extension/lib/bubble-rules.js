// Rules for the selection bubble (classic script: content script + tests).
(() => {
  const MAX_CHARS = 5000;

  function normalizeHost(entry) {
    let h = entry.trim().toLowerCase();
    if (!h || h.startsWith("#")) return "";
    if (h.includes("://")) {
      try { h = new URL(h).hostname; } catch { return ""; }
    }
    h = h.split("/")[0].split(":")[0]; // drop path and port
    return h.replace(/^\*\./, "").replace(/^www\./, "");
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

  // Where to anchor the bubble after a keyboard selection. Inside a text field the
  // page selection has no rects, so use the field's bottom-left corner.
  function keyboardPoint({ fieldRect, rangeRects }) {
    if (fieldRect) return { x: fieldRect.left, y: fieldRect.bottom };
    const r = rangeRects[rangeRects.length - 1];
    return r ? { x: r.right, y: r.bottom } : null;
  }

  globalThis.LingoBubbleRules = { hostBlocked, shouldShow, addToBlocklist, keyboardPoint };
})();
