// Custom rewrite styles: a name plus a free-text instruction, stored one per key in
// chrome.storage.sync ("style:<id>"). Classic script shared by the background worker,
// the popup, the settings page and the in-page panel via globalThis.
(() => {
  const LIMITS = { name: 40, instruction: 300, count: 20 };
  const PREFIX = "style:"; // storage key prefix, and picker value prefix

  const chars = (s) => [...(s || "")].length; // code points, like lib/prompts.js counts a style

  // Returns a message for the first problem, or null when the style can be saved.
  function validateStyle({ name, instruction }, existingCount, isNew) {
    const n = (name || "").trim(), i = (instruction || "").trim();
    if (!n) return "Give the style a name.";
    if (chars(n) > LIMITS.name) return `The name can be at most ${LIMITS.name} characters.`;
    if (!i) return "Describe how to write.";
    if (chars(i) > LIMITS.instruction) return `The description can be at most ${LIMITS.instruction} characters.`;
    if (isNew && existingCount >= LIMITS.count) return `You can keep at most ${LIMITS.count} styles.`;
    return null;
  }

  function fromStorage(items) {
    return Object.entries(items || {})
      .filter(([k, v]) => k.startsWith(PREFIX) && v && typeof v === "object")
      .map(([, v]) => v)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }

  function newStyle({ name, instruction }) {
    return { id: crypto.randomUUID(), name: name.trim(), instruction: instruction.trim(), createdAt: Date.now() };
  }

  // Picker value ("formal" or "style:<id>") → request fields. A deleted style falls back to Formal.
  function toRequest(value, styles) {
    if (!String(value).startsWith(PREFIX)) return { tone: value || "formal" };
    const s = (styles || []).find((x) => PREFIX + x.id === value);
    return s ? { style: s.instruction, styleName: s.name } : { tone: "formal" };
  }

  // Items of the right-click Rewrite submenu: presets, then the styles after a separator.
  function rewriteMenu(styles) {
    const items = globalThis.LingoTones.TONES.map((t) => ({ id: `rewrite:${t.id}`, title: t.label }));
    if (!styles?.length) return items;
    return [...items, { id: "rewrite-sep", type: "separator" },
      ...styles.map((s) => ({ id: `rewrite:${PREFIX}${s.id}`, title: s.name }))];
  }

  // "rewrite:style:<id>" → { kind: "rewrite", arg: "style:<id>" }
  function parseMenuId(id) {
    const s = String(id), i = s.indexOf(":");
    return i < 0 ? { kind: s, arg: undefined } : { kind: s.slice(0, i), arg: s.slice(i + 1) };
  }

  const rewriteLabel = ({ tone, styleName }) => styleName || globalThis.LingoTones.toneLabel(tone);

  globalThis.LingoStyles = { LIMITS, PREFIX, chars, validateStyle, fromStorage, newStyle, toRequest, rewriteLabel,
    rewriteMenu, parseMenuId };
})();
